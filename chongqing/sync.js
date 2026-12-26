/* A room is opened by a fragment, never by a public identifier embedded in the guide. */
(function(){
 'use strict';
 const endpoint='https://cq-trio-2027-d9gjv8c5065176928-1412593633.ap-shanghai.app.tcloudbase.com/cqsync';
 const ns='cq:2027:v1:',reKey=/^[a-f0-9]{64}$/;
 const enc=typeof TextEncoder==='function'?new TextEncoder():null;
 const dec=typeof TextDecoder==='function'?new TextDecoder():null;
 const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
 const fresh=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
 const sha=async s=>crypto.subtle.digest('SHA-256',enc.encode(s));
 const readLocal=k=>{try{return localStorage.getItem(ns+k)}catch{return null}};
 const writeLocal=(k,v)=>{if(v===null)localStorage.removeItem(ns+k);else localStorage.setItem(ns+k,v)};
 const equal=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
 const isSeat=x=>[0,1,2].includes(x);
 const parseURL=raw=>{
  if(reKey.test(raw))return raw;
  try{const u=new URL(raw);
   if(u.origin!==location.origin||u.pathname.replace(/(?:index|connect)\.html$/,'')!==location.pathname.replace(/index\.html$/,''))return '';
   return u.hash.match(/^#join=([a-f0-9]{64})$/)?.[1]||'';
  }catch{return ''}
 };
 // An unclaimed invitation survives a reload only in this tab. Don't put it in a query string.
 const tabKey=ns+'joining';
 function tabInvite(value){
  try{
   if(value===null)sessionStorage.removeItem(tabKey);
   else if(value&&reKey.test(value))sessionStorage.setItem(tabKey,value);
   const stored=sessionStorage.getItem(tabKey);
   if(stored&&reKey.test(stored))return stored;
  }catch{}
  return '';
 }
 const incoming=location.hash.match(/^#join=([a-f0-9]{64})$/)?.[1];
 if(incoming){
  tabInvite(incoming);
  history.replaceState(null,'',location.pathname+location.search+'#team');
 }
 function start({change,notice}){
  let secret='',proof='',cryptKey=null,slot=null,device='',code='',base={},draft={},rev=-1;
  let seats=[false,false,false],mode='guest',synced=0,running=false,timer=null,writeChain=Promise.resolve();
  let online=false,epoch=0,memberKey='',localOK=true,lastCheck=0,locked=false;
  let busy=false,claim=null,seen=new Set();
  let errorCode='',ready=false,seatsKnown=false;
  const pending=()=>Object.keys(draft);
  const stalled=()=>mode==='removed'||mode==='blocked';
  const current=g=>{if(g!==epoch)throw Error('changed')};
  const readClaim=()=>{
   try{
    const c=JSON.parse(readLocal('claim:'+proof));
    if(isSeat(c?.slot)&&/^[a-f0-9]{32}$/.test(c.code))return c;
   }catch{}
   return null;
  };
  const snapshot=()=>{
   const data=Object.assign(Object.create(null),base);
   for(const [k,d] of Object.entries(draft)){if(d.next===null)delete data[k];else data[k]=d.next}
   return data
  };
  const view=()=>({data:snapshot(),me:slot,mode,seats,online,synced,rev,hasInvite:!!secret,
   errorCode,errorText:errorCode?userError(Error(errorCode)):'',seatsKnown:seatsKnown&&online,
   localOK,pending:pending().length,pendingSeat:claim?.slot??null,busy,
   discardable:stalled()&&pending().length>0,canWrite:isSeat(slot)&&!busy&&!locked&&rev>=0&&mode!=='removed',
   conflicts:pending().filter(k=>draft[k].conflict)});
  const update=()=>change(view());
  function userError(e){
   return ({changed:'身份正在切换，请稍后重试。',local:'设备未能暂存恢复码。请使用允许本地存储的普通浏览器。',taken:'这个位置已有人使用，请选另一个空位或输入你自己的恢复码。',access:'邀请链接无效，请复制完整的三人邀请链接。',member:'该身份未通过验证，请用原恢复码重新加入。',size:'数据量超过同步上限，请先导出账单并整理记录。',payload:'本次记录无法保存，请检查内容。',corrupt:'无法解密共享内容，已停止覆盖，请核对邀请。',
    missing:'浏览器无法启用安全加密，请复制完整邀请到手机系统浏览器打开。',
    denied:'同步请求被拒绝，请用系统浏览器打开完整邀请。',
    timeout:'同步请求超时，请稍后重试或切换网络。',
    network:'连不上同步服务，请切换 Wi-Fi 和移动网络后重试。',
    response:'返回内容异常，请检查网络是否需要登录，再重试。',
    service:'云端服务暂时不可用，请稍后重试。'
   })[e.message]||'暂时无法同步，请稍后重试。'
  }
  function persist(k,v){try{writeLocal(k,v)}catch{if(localOK)notice('浏览器不允许保存数据，请更换普通浏览模式，并保管好恢复码。');localOK=false}}
  async function rpc(action,fields={}){
   const ctrl=new AbortController(),id=setTimeout(()=>ctrl.abort(),12500);
   try{
    let r,o;
    try{
     r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},
      body:JSON.stringify({action,proof,seat:slot,device,...fields}),credentials:'omit',
      referrerPolicy:'no-referrer',cache:'no-store',signal:ctrl.signal,redirect:'error'});
     if(r.status===408||r.status===504)throw Error('timeout');
     if(r.status>=500||r.status===429)throw Error('service');
     o=await r.json();
    }catch(e){
     if(ctrl.signal.aborted||e.name==='AbortError'||e.message==='timeout')throw Error('timeout');
     if(r?.status===401||r?.status===403)throw Error('denied');
     if(e.message==='service')throw e;
     throw Error(e.name==='SyntaxError'?'response':'network');
    }
    if(!r.ok||o?.error){
     if(['access','member','taken','conflict','size','payload','identity'].includes(o?.error))throw Error(o.error);
     if(r.status===401||r.status===403||o?.error==='origin')throw Error('denied');
     throw Error('service');
    }
    if(!o||typeof o!=='object'||Array.isArray(o))throw Error('response');
    if(['status','read'].includes(action)&&(!Array.isArray(o.seats)||o.seats.length!==3||!o.seats.every(v=>typeof v==='boolean')))throw Error('response');
    if(['claim','read','write'].includes(action)&&(!Number.isSafeInteger(o.rev)||o.rev<0))throw Error('response');
    if((action==='claim'||(action==='read'&&fields.rev!==o.rev))&&!(o.rev===0&&o.cipher===null)&&typeof o.cipher!=='string')throw Error('response');
    if(action==='release'&&o.released!==true)throw Error('response');
    return o;
   }finally{clearTimeout(id)}
  }
  async function seal(value,tag){
   let iv,cipher;
   try{
    iv=crypto.getRandomValues(new Uint8Array(12));
    cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('cq/1:'+tag)},cryptKey,enc.encode(JSON.stringify(value)));
   }catch{throw Error('missing')}
   const buf=new Uint8Array(12+cipher.byteLength);buf.set(iv);buf.set(new Uint8Array(cipher),12);
   let raw='';for(let i=0;i<buf.length;i+=8192)raw+=String.fromCharCode(...buf.subarray(i,i+8192));
   return btoa(raw)
  }
  async function open(cipher,tag){
   try{
    const a=Uint8Array.from(atob(cipher),v=>v.charCodeAt(0));
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:a.subarray(0,12),additionalData:enc.encode('cq/1:'+tag)},cryptKey,a.subarray(12));
    const data=JSON.parse(dec.decode(plain));
    if(!data||Array.isArray(data)||typeof data!=='object')throw Error();
    return data
   }catch{throw Error('corrupt')}
  }
  // Persist in order. Never cache a different seat's pending edits under a new identity.
  function save(){
   if(!memberKey||rev<0)return Promise.resolve();
   const dest=memberKey,gen=epoch,known=new Set(seen),record=JSON.parse(JSON.stringify({base,rev,draft,synced}));
   writeChain=writeChain.catch(()=>{}).then(async()=>{
    const commit=async()=>{
     if(gen!==epoch)return;
     // Only lock the brief local read/merge/write, never network or the tab lifetime.
     const other=readLocal(dest);
     if(other){
      try{
       const newer=await open(other,dest);
       if(gen!==epoch)return;
       if(newer.rev>record.rev){
        record.base=newer.base;record.rev=newer.rev;record.synced=newer.synced;
       }
       for(const [k,d] of Object.entries(newer.draft||{})){
        if(!known.has(d.id)&&!record.draft[k])record.draft[k]=d;
       }
      }catch{}
     }
     if(gen!==epoch)return;
     const c=await seal(record,dest);
     if(gen===epoch)persist(dest,c);
    };
    if(navigator.locks?.request)await navigator.locks.request(ns+dest,commit);
    else await commit();
   });
   return writeChain;
  }
  let lastActive=Date.now();
  function interact(){const idle=Date.now()-lastActive>120000;lastActive=Date.now();if(idle&&!running&&online&&secret)schedule(10)}
  for(const type of ['pointerdown','keydown','touchstart'])document.addEventListener(type,interact,{passive:true});
  function pollDelay(){
   const inactive=Date.now()-lastActive;
   return inactive>300000?45000:inactive>120000?18000:isSeat(slot)?2600:7000
  }
  function schedule(delay=2600){
   clearTimeout(timer);
   if(!secret||!ready||locked||busy||mode==='removed'||mode==='invalid'||(document.hidden&&!pending().length))return;
   timer=setTimeout(pump,delay);
  }
  function reconcile(fromCache=false){
   for(const k of pending()){
    const d=draft[k];
    // A pre-send snapshot cannot tell whether an interrupted write arrived.
    if(fromCache&&'inFlight' in d&&(d.sentAtRev===undefined||d.sentAtRev>=rev))continue;
    if(equal(base[k],d.next))delete draft[k];
    else if('inFlight' in d&&equal(base[k],d.inFlight))d.before=d.inFlight;
    else if(!equal(base[k],d.before))d.conflict=true;
    delete d.inFlight;delete d.sentAtRev;
   }
  }
  async function accept(o,gen){
   if(gen!==epoch)return;
   let changed=false;
   if(o.seats&&(!seatsKnown||!equal(o.seats,seats))){seats=o.seats;seatsKnown=true;changed=true}
   if(o.rev!==undefined&&o.rev!==rev){
    const freshData=o.rev===0&&o.cipher===null?{}:await open(o.cipher,o.rev);
    if(gen!==epoch)return;
    if(!Number.isSafeInteger(o.rev)||o.rev<rev)throw Error('corrupt');
    base=freshData;rev=o.rev;
    reconcile();
    changed=true;
   }
   const nextMode=isSeat(slot)?'joined':'choose';
   const refresh=!online||mode!==nextMode;
   mode=nextMode;online=true;errorCode='';synced=Date.now();
   if(changed)await save();
   if(gen===epoch&&(changed||refresh))update();
  }
  function problem(e){
   const last=mode;
   online=false;errorCode=e.message;
   if(e.message==='access'){mode='invalid';tabInvite(null)}
   else if(e.message==='member'){mode='removed';locked=true}
   else if(e.message==='corrupt'||e.message==='payload'||e.message==='size'){mode='blocked';locked=true}
   else mode='offline';
   if(mode!==last&&mode!=='offline')notice(userError(e));
   update();
  }
  async function pump(){
   if(running||busy||locked||!secret||!ready||mode==='invalid')return;
   running=true;const gen=epoch;
   try{
    if(!isSeat(slot)){await accept(await rpc('status'),gen);return}
    for(let attempt=0;attempt<6&&gen===epoch;attempt++){
     const keys=pending().filter(k=>!draft[k].conflict);
     if(rev<0||!keys.length||!online||attempt){
      await accept(await rpc('read',{rev}),gen);
      if(gen!==epoch)return;
     }
     const entries=pending().filter(k=>!draft[k].conflict).map(k=>[k,draft[k].next,draft[k].id]);
     if(!entries.length)break;
     const result=Object.assign(Object.create(null),base);
     for(const [k,v] of entries){
      if(v===null)delete result[k];else result[k]=v;
      draft[k].inFlight=v;draft[k].sentAtRev=rev;
     }
     const blob=await seal(result,rev+1);
     if(gen!==epoch)return;
     if(blob.length>320000)throw Error('size');
     try{
      const saved=await rpc('write',{rev,cipher:blob});
      if(gen!==epoch)return;
      base=result;rev=saved.rev;
      for(const [k,v,id] of entries){
       if(draft[k]?.id===id)delete draft[k];else if(draft[k]){draft[k].before=v;delete draft[k].inFlight;delete draft[k].sentAtRev}
      }
      synced=Date.now();mode='joined';online=true;errorCode='';await save();if(gen!==epoch)return;update();
      if(!pending().some(k=>!draft[k].conflict))break;
     }catch(e){
      if(gen!==epoch)return;
      if(e.message!=='conflict')throw e;
      for(const [k] of entries)if(draft[k]){delete draft[k].inFlight;delete draft[k].sentAtRev}
     }
    }
   }catch(e){if(gen===epoch)problem(e)}
   finally{
    if(gen===epoch){running=false;lastCheck=Date.now();schedule(!online?6500:pending().some(k=>!draft[k].conflict)?80:pollDelay())}
   }
  }
  async function bind(key){
   if(busy)throw Error('身份正在切换，请稍候。');
   if(readLocal('invite')!==key)tabInvite(key);
   const gen=++epoch;busy=true;secret=key;slot=null;running=false;locked=true;online=false;
   proof='';cryptKey=null;claim=null;seen=new Set();synced=0;ready=false;seatsKnown=false;errorCode='';
   rev=-1;base={};draft={};mode='checking';memberKey='';code='';device='';seats=[false,false,false];clearTimeout(timer);update();
   try{
    if(!enc||!dec||typeof crypto==='undefined'||!crypto.subtle||!crypto.getRandomValues)throw Error('missing');
    const newProof=hex(await sha('cq/1:access:'+key));
    const newKey=await crypto.subtle.importKey('raw',await sha('cq/1:vault:'+key),'AES-GCM',false,['encrypt','decrypt']);
    current(gen);proof=newProof;cryptKey=newKey;
    let profile;
    try{profile=JSON.parse(readLocal('seat:'+proof))}catch{}
    if(isSeat(profile?.slot)&&/^[a-f0-9]{32}$/.test(profile?.code)){
     const marker=await deviceId(profile.slot,profile.code);
     current(gen);slot=profile.slot;code=profile.code;device=marker;memberKey='cache:'+device;
     const c=readLocal(memberKey);
     if(c){
      try{
       const old=await open(c,memberKey);current(gen);
       if(!Number.isSafeInteger(old.rev)||!old.base||!old.draft)throw Error('corrupt');
       base=old.base;rev=old.rev;draft=old.draft;synced=old.synced;
       seen=new Set(Object.values(draft).map(d=>d.id));reconcile(true);
      }catch{current(gen);notice('已跳过损坏的本地副本，重新取云端记录。')}
     }
     if(readLocal('invite')===key)tabInvite(null);
    }else claim=readClaim();
    ready=true;
   }catch{
    if(gen===epoch)problem(Error('missing'));
    return;
   }finally{
    if(gen===epoch){busy=false;locked=false;update()}
   }
   if(gen===epoch)await pump();
  }
  async function deviceId(i,c){return hex(await sha('cq/1:seat:'+secret+':'+i+':'+c))}
  async function join(i,nick,restore){
   if(busy)throw Error('身份正在切换，请稍候。');
   if(!navigator.locks?.request)return claimSeat(i,nick,restore);
   return navigator.locks.request(ns+'claim:'+proof,{ifAvailable:true},async lock=>{
    if(!lock)throw Error('另一页正在加入，请稍后重试。');
    if(!isSeat(slot)&&!busy&&readLocal('seat:'+proof))return bind(secret);
    return claimSeat(i,nick,restore);
   });
  }
  async function claimSeat(i,nick,restore){
   if(busy||locked||!cryptKey)throw Error('身份正在切换，请稍候。');
   if(!isSeat(i)||!secret||isSeat(slot))throw Error('请选择空位。');
   restore=(restore||'').trim().toLowerCase();
   if(restore&&!/^[a-f0-9]{32}$/.test(restore))throw Error('恢复码应是32位，请复制完整。');
   claim=readClaim()||claim;
   if(claim&&(claim.slot!==i||(restore&&restore!==claim.code)))throw Error('上次加入结果还未确认，请先重试原位置，无需再填恢复码。');
   const recovery=claim?.code||restore||fresh(16);
   const gen=++epoch;clearTimeout(timer);locked=true;busy=true;running=false;
   try{
    const marker=await deviceId(i,recovery);current(gen);
    const other=readClaim();
    if(other&&(other.slot!==i||other.code!==recovery)){claim=other;throw Error('changed')}
    // Persist BEFORE claim. A lost HTTP response can safely be retried with this marker.
    const cached=JSON.stringify({slot:i,code:recovery});
    persist('claim:'+proof,cached);
    if(!restore&&readLocal('claim:'+proof)!==cached)throw Error('local');
    claim={slot:i,code:recovery};update();
    const row=await rpc('claim',{seat:i,device:marker});current(gen);
    slot=i;code=recovery;device=marker;memberKey='cache:'+marker;seats[i]=true;
    persist('seat:'+proof,cached);
    if(readLocal('seat:'+proof)===cached){
     persist('invite',secret);
     if(readLocal('invite')===secret)tabInvite(null);
     persist('claim:'+proof,null);
    }
    claim=null;
    await accept(row,gen);current(gen);
    locked=false;busy=false;update();
    if(nick)await put('name.'+i,nick);
    if(gen===epoch)schedule(0);
   }catch(e){
    if(gen!==epoch)throw Error(userError(Error('changed')));
    running=false;busy=false;locked=false;
    if(['taken','access','identity'].includes(e.message)){
     claim=null;persist('claim:'+proof,null);
    }
    if(isSeat(slot))problem(e);else{if(e.message!=='taken')problem(e);else update();schedule(0)}
    throw Error(userError(e));
   }
  }
  async function put(k,v){
   if(!view().canWrite)throw Error('请先加入三人小组。');
   if(!/^(?:route|name\.[012]|vote\.[012]\.[A-Za-z0-9_-]{1,48}|fav\.[012]\.[A-Za-z0-9_-]{1,48}|bill\.[a-f0-9]{32}|done\.[A-Za-z0-9_-]{1,48})$/.test(k))throw Error('记录名称无效。');
   if(draft[k]?.conflict)throw Error('这项有同步冲突，请先在同行页确认。');
   if(JSON.stringify(v)?.length>1200)throw Error('记录太长。');
   const old=draft[k];
   draft[k]={id:fresh(12),before:old?old.before:base[k]??null,next:v,...(old&&'inFlight'in old?{inFlight:old.inFlight,sentAtRev:old.sentAtRev}:{})};
   seen.add(draft[k].id);update();await save();schedule(0);
  }
  async function resolve(k,useMine){
   if(!view().canWrite||!draft[k]?.conflict)return;
   if(useMine)draft[k]={next:draft[k].next,before:base[k]??null,id:fresh(12)};
   else delete draft[k];
   if(useMine)seen.add(draft[k].id);
   await save();update();schedule(0);
  }
  function exportDrafts(){
   return JSON.stringify({version:1,seat:slot,rev,records:pending().map(k=>({
    key:k,previous:draft[k].before,value:draft[k].next,remote:base[k]??null,conflict:!!draft[k].conflict
   }))},null,2);
  }
  async function leave(release=false,discard=false){
   if(busy)throw Error('身份正在切换，请稍候。');
   if(pending().length&&!(discard&&stalled()))throw Error('还有记录未同步，先联网或处理冲突。');
   if(claim&&!isSeat(slot))throw Error('上次加入结果还未确认，请先重试原位置。');
   const gen=++epoch;clearTimeout(timer);busy=true;running=false;update();
   if(release&&isSeat(slot)){
    try{await rpc('release');current(gen)}
    catch(e){if(gen===epoch){busy=false;problem(e);schedule(0)}throw Error(userError(e))}
   }
   tabInvite(null);
   if(memberKey)persist(memberKey,null);
   if(proof&&(!isSeat(slot)||readLocal('seat:'+proof)===JSON.stringify({slot,code})))persist('seat:'+proof,null);
   if(readLocal('invite')===secret&&!readLocal('seat:'+proof))persist('invite',null);
   history.replaceState(null,'',location.pathname+'?v=11#team');
   location.reload();
  }
  window.addEventListener('storage',e=>{
   if(!proof||busy)return;
   if(e.key===ns+'seat:'+proof||e.key===null){
    if(isSeat(slot)){
     if(readLocal('seat:'+proof)!==JSON.stringify({slot,code})){
      ++epoch;running=false;clearTimeout(timer);problem(Error('member'));
     }
    }else if(readLocal('seat:'+proof))bind(secret).catch(problem);
   }else if(e.key===ns+memberKey&&memberKey&&!locked)schedule(50);
   else if(e.key===ns+'claim:'+proof&&!isSeat(slot)){claim=readClaim();update()}
  });
  function resume(){if(!document.hidden&&secret){lastActive=Date.now();schedule(15)}}
  window.addEventListener('online',resume);window.addEventListener('pageshow',resume);
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('offline',()=>{if(secret&&ready&&!busy&&!locked&&mode!=='invalid')problem(Error('network'))});
  const saved=readLocal('invite');
  const initialize=incoming||tabInvite()||saved;
  if(initialize&&reKey.test(initialize))bind(initialize).catch(problem);
  else update();
  function retry(){
   if(busy||!secret||locked||mode==='invalid'||mode==='removed')return;
   // A failed WebCrypto initialization never produced a proof. Rebuild it before any I/O.
   if(!ready)return bind(secret).catch(problem);
   if(running)return;
   mode='checking';errorCode='';update();schedule(0);
  }
  return {view,join,put,leave,resolve,exportDrafts,abandon:()=>leave(false,true),retry,
   enter:async raw=>{const k=parseURL(raw.trim());if(!k)throw Error('请粘贴包含 #join= 的完整邀请链接。');if(isSeat(slot))throw Error('当前已加入。');if(claim&&secret!==k)throw Error('请先重试原位置。');await bind(k)},
   getCode:()=>code,
   invite:()=>secret&&mode!=='invalid'?location.origin+location.pathname.replace(/index\.html$/,'')+'connect.html?v=11&p=J#join='+secret:''};
 }
 window.cqSync={start};
})();

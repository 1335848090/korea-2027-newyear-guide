/* Three-person CNY ledger. Stored amounts and all intermediate values are integer fen. */
(function(){
  'use strict';
  const people=[0,1,2], categories=['餐饮','交通','住宿','门票','机票','购物','其他'];
  const isMember=i=>people.includes(i);
  const validAmount=x=>Number.isSafeInteger(x)&&x>0&&x<=999999999;
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=cents=>'¥'+Math.floor(Math.abs(cents)/100).toLocaleString('zh-CN')+'.'+String(Math.abs(cents)%100).padStart(2,'0');
  const moneyInput=cents=>Math.floor(cents/100)+'.'+String(cents%100).padStart(2,'0');
  const day=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
  const zero=()=>[0,0,0];
  const instances=new WeakMap();
  function parseCents(value){
    const v=String(value).trim().replace('。','.').replace('．','.');
    if(!/^(?:[0-9]{1,7}(?:\.[0-9]{1,2})?|\.[0-9]{1,2})$/.test(v))return null;
    const [yuan,fen='']=v.split('.');
    const n=Number(yuan)*100+Number(fen.padEnd(2,'0'));
    return validAmount(n)?n:null;
  }
  function validDate(value){
    return typeof value==='string'&&/^[12]\d{3}-\d\d-\d\d$/.test(value)&&
      Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
  }
  function validate(r){
    if (!r||!validAmount(r.cents)||!isMember(r.payer)||!validDate(r.date)||!isMember(r.author)||
        !Number.isSafeInteger(r.created)||r.created<0||typeof r.note!=='string'||r.note.length>48)return false;
    const users=r.participants;
    if(!Array.isArray(users)||!users.length||users.length>3||!users.every(isMember)||new Set(users).size!==users.length)return false;
    if(r.kind==='payment')return users.length===1&&users[0]!==r.payer&&r.category==='还款';
    return r.kind==='expense'&&categories.includes(r.category);
  }
  function split(cents,payer,participants){
    const order=people.filter(i=>participants.includes(i)&&i!==payer);
    if(participants.includes(payer))order.unshift(payer);
    const result=zero();
    order.forEach((i,k)=>{result[i]=Math.floor(cents/order.length)+(k<cents%order.length?1:0)});
    return result;
  }
  function reconcile(balances){
    const v=balances.slice(),due=[];
    // For three people there can be at most two debtors or two creditors.
    for(let n=0;n<2;n++){
      const from=v.findIndex(x=>x<0),to=v.findIndex(x=>x>0);
      if(from===-1||to===-1)break;
      const cents=Math.min(-v[from],v[to]);
      due.push({from,to,cents});v[from]+=cents;v[to]-=cents;
    }
    return due;
  }
  function compute(records){
    const paid=zero(),share=zero(),credited=zero(),rows=[];
    let total=0,count=0,invalid=0;
    for(const [id,row] of Object.entries(records||{})){
      if(row==null)continue;
      if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(id)||!validate(row)){invalid++;continue}
      const r={...row,id};
      if(r.kind==='expense'){
        r.parts=split(r.cents,r.payer,r.participants);
        total+=r.cents;count++;paid[r.payer]+=r.cents;
        people.forEach(i=>share[i]+=r.parts[i]);
      }else{
        credited[r.payer]+=r.cents;credited[r.participants[0]]-=r.cents;
      }
      rows.push(r);
    }
    const balances=people.map(i=>paid[i]-share[i]+credited[i]);
    rows.sort((a,b)=>b.date.localeCompare(a.date)||b.created-a.created||a.id.localeCompare(b.id));
    return {total,count,invalid,rows,paid,share,credited,balances,due:reconcile(balances)};
  }
  function freshId(){
    return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  }
  const noteText=v=>v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim();
  function snapshot(r){
    return r&&JSON.stringify([r.cents,r.payer,r.participants,r.date,r.category,r.note,r.author,r.created,r.kind]);
  }
  function mount(container,{getState,put,notify=()=>{}}){
    if(instances.has(container))return instances.get(container);
    let view='all',draft=null,busy=false,previous='';
    const root=document.createElement('div');
    root.className='cq-aa';
    container.replaceChildren(root);
    const chips=mode=>people.map(i=>'<label><input type="'+(mode==='payer'?'radio':'checkbox')+'" name="'+mode+'" value="'+i+'"><span data-aawho="'+i+'"></span></label>').join('');
    root.innerHTML=[
      '<div class="aa-ticket"><div><div data-aa="label">三人消费合计</div><strong data-aa="total">¥0.00</strong></div><button type="button" data-aa="add" data-action="add">＋ 记一笔</button></div>',
      '<div class="aa-muted" data-aa="hint"></div><div data-aa="status" role="status"></div>',
      '<form hidden data-aa="form" class="aa-entry" autocomplete="off" novalidate>',
      '<div class="aa-line"><b data-aa="title">新增花费</b><button type="button" data-action="cancel" class="aa-link">取消</button></div>',
      '<p class="aa-muted" data-aa="paymentHint" hidden></p>',
      '<label>金额（元）<input name="amount" type="text" inputmode="decimal" placeholder="0.00" maxlength="10" required></label>',
      '<div class="aa-fields"><label>日期<input type="date" name="date" required></label>',
      '<label data-aa="category">类别<select name="category">'+categories.map(t=>'<option>'+t+'</option>').join('')+'</select></label></div>',
      '<div data-aa="selectors"><fieldset><legend>谁先付的</legend><div class="aa-chips">'+chips('payer')+'</div></fieldset>',
      '<fieldset><legend>谁来分摊 · 可多选</legend><div class="aa-chips">'+chips('part')+'</div></fieldset>',
      '<p class="aa-split" data-aa="preview"></p></div>',
      '<label>备注（选填）<input name="note" type="text" maxlength="48" placeholder="例如，三人晚饭"></label>',
      '<div data-aa="error" role="alert"></div><button type="submit" data-aa="save">保存花费</button></form>',
      '<div data-aa="summary"></div>',
      '<div class="aa-line aa-sub"><b>怎么结清</b><button type="button" class="aa-link" data-aa="copy" data-action="copy">复制结算清单</button></div>',
      '<div data-aa="dues"></div><textarea data-aa="manual" rows="7" readonly hidden aria-label="手动复制结算清单"></textarea>',
      '<div class="aa-line aa-sub"><b>收支明细</b><span class="aa-muted" data-aa="number"></span></div>',
      '<div data-aa="tabs" class="aa-tabs" role="group" aria-label="查看全组或成员的账目"></div>',
      '<div data-aa="rows"></div>',
      '<details><summary>分摊和还款怎么算？</summary><p>每笔精确到分。先均分，余下的分优先计入参与分摊的付款人，再按成员顺序分配。未参与分摊也可以代付。</p><p>待收金额等于垫付减去应摊，再加已还出、减已收到。已还款只影响余额，消费合计不变。三人最多两笔即可结清。</p><p>只记录已实际完成的还款，程序不会发起转账。改动已结算的花费后，余额会重新计算。备注会给同行人看到，别写账号、证件或订单号。</p></details>'
    ].join('');
    const q=k=>root.querySelector('[data-aa="'+k+'"]');
    const form=q('form'),field=k=>form.elements.namedItem(k);
    const checkboxes=Array.from(form.querySelectorAll('[name=part]'));
    const participants=()=>checkboxes.filter(c=>c.checked).map(c=>Number(c.value));
    function state(){
      const s=getState()||{};
      const names=people.map(i=>noteText(typeof s.names?.[i]==='string'?s.names[i]:'').slice(0,22)||'成员'+(i+1));
      return {...s,names,allowed:!!s.canWrite&&isMember(s.me),...compute(s.records)};
    }
    function say(msg){
      q('status').textContent=msg;
      notify(msg);
    }
    const error=msg=>{q('error').textContent=msg};
    function conflict(s){
      if(!draft)return '';
      if(!s.allowed||s.me!==draft.me)return '当前成员或写入权限已改变。请先恢复身份，或取消本次填写。';
      if(draft.id&&draft.original!==snapshot(s.records?.[draft.id]))return '这笔账已在另一台设备改动或删除。请复制要保留的内容，取消后按新明细重新编辑。';
      if(draft.payment&&(s.invalid||JSON.stringify(s.due)!==draft.settled))return '结算金额有变，请取消后按最新结算清单核对。';
      return '';
    }
    function preview(s){
      if(!draft||draft.payment)return;
      const x=parseCents(field('amount').value),members=participants();
      if(!members.length){q('preview').textContent='请至少选择一位参与人。';return}
      const parts=x&&split(x,Number(field('payer').value),members);
      q('preview').textContent=parts?members.map(i=>s.names[i]+' '+money(parts[i])).join('　'):'输入金额，预览 '+members.length+' 人分摊。';
    }
    function setBusy(value){
      busy=value;
      for(const node of form.elements)node.disabled=value;
      for(const btn of root.querySelectorAll('button[data-action=add],button[data-action=edit],button[data-action=pay],button[data-action=drop]'))btn.disabled=value;
      q('save').disabled=value||!!conflict(state());
    }
    function closeForm(){
      draft=null;form.hidden=true;form.reset();error('');
    }
    function start(s,row=null,payment=null){
      if(!s.allowed||busy)return;
      if(draft){
        if((row&&draft.id===row.id)||(!row&&!payment&&!draft.id&&!draft.payment)){
          form.scrollIntoView({block:'center'});return;
        }
        if(!window.confirm('放弃正在填写的内容，切换到另一笔？'))return;
      }
      form.reset();error('');
      draft={me:s.me,id:row?.id,original:snapshot(row),payment,settled:JSON.stringify(s.due)};
      q('title').textContent=payment?'登记实际还款':row?'修改花费':'新增花费';
      q('save').textContent=payment?'确认登记还款':row?'保存修改':'保存花费';
      q('paymentHint').hidden=!payment;q('category').hidden=!!payment;q('selectors').hidden=!!payment;
      q('paymentHint').textContent=payment?s.names[payment.from]+' → '+s.names[payment.to]+'。可登记部分还款，最高 '+money(payment.cents)+'。仅记账，不发起转账。':'';
      field('amount').value=row||payment?moneyInput((row||payment).cents):'';
      field('date').value=row?.date||day();
      field('note').value=row?.note||'';
      field('note').placeholder=payment?'例如，已线下结清':'例如，三人晚饭';
      field('category').value=row?.category||categories[0];
      field('payer').value=String(row?.payer??s.me);
      checkboxes.forEach((c,i)=>c.checked=row?row.participants.includes(i):true);
      form.hidden=false;preview(s);setBusy(false);
      field('amount').focus({preventScroll:true});field('amount').select();form.scrollIntoView({block:'center'});
    }
    async function write(id,r,success){
      if(busy)return;
      const inside=draft!=null;
      setBusy(true);
      try{
        const result=await put(id,r);
        if(result===false)throw Error();
        if(inside)closeForm();
        previous='';render();say(success);
      }catch{
        const msg='这次没有保存。请核对网络和成员权限，检查明细后再试。';
        if(inside)error(msg);else say(msg);
      }finally{setBusy(false)}
    }
    function save(event){
      event.preventDefault();
      if(!draft||busy)return;
      const s=state(),problem=conflict(s);
      if(problem)return error(problem);
      const cents=parseCents(field('amount').value);
      if(!validAmount(cents))return error('请输入 0.01 到 9,999,999.99 元，最多两位小数。');
      const pay=draft.payment;
      if(pay&&cents>pay.cents)return error('还款不能超过当前待还的 '+money(pay.cents)+'。');
      const date=field('date').value;
      if(!validDate(date))return error('请填写有效日期。');
      const original=draft.id&&s.records[draft.id];
      const record={
        kind:pay?'payment':'expense',date,cents,note:noteText(field('note').value),
        payer:pay?pay.from:Number(field('payer').value),
        participants:pay?[pay.to]:participants(),
        category:pay?'还款':field('category').value,
        author:original?original.author:s.me,created:original?original.created:Date.now()
      };
      if(!record.participants.length)return error('请选择至少一位参与分摊的成员。');
      if(!validate(record))return error('请检查付款人、参与人和备注。');
      if(pay&&!window.confirm('确认 '+s.names[pay.from]+' 已实际还给 '+s.names[pay.to]+' '+money(cents)+'？仅记录这笔还款。'))return;
      if(original&&original.author!==s.me&&!window.confirm('这笔由 '+s.names[original.author]+' 记录，确认替同行人修改？'))return;
      return write(draft.id||freshId(),record,pay?'还款已记录，余额已重算。':original?'花费已更新。':'已记下这笔花费。');
    }
    function balanceLabel(v){
      return v===0?'已平账':(v>0?'待收 ':'待还 ')+money(v);
    }
    function render(){
      const s=state();
      if(!isMember(s.me)&&view==='me')view='all';
      const key=JSON.stringify([s.rows,s.invalid,s.me,s.allowed,s.names,view]);
      if(key===previous)return;
      previous=key;
      q('status').textContent='';q('manual').hidden=true;q('manual').value='';
      const n=i=>esc(s.names[i]),who=i=>n(i)+(i===s.me?'（我）':'');
      q('label').textContent='三人消费合计 · '+s.count+' 笔';
      q('total').textContent=money(s.total);
      q('add').hidden=!s.allowed;
      q('hint').textContent=s.allowed?'仅汇总已记录的消费，预算单独计算。':'当前只读，请先选择自己的成员身份并加入同行小组。';
      root.querySelectorAll('[data-aawho]').forEach(e=>e.textContent=s.names[Number(e.dataset.aawho)]);
      q('summary').innerHTML='<div class="aa-stat aa-head"><span>成员</span><span>垫付</span><span>应摊</span><span>剩余</span></div>'+people.map(i=>{
        const v=s.balances[i];
        return '<div class="aa-stat"><b>'+who(i)+'</b><span>'+money(s.paid[i])+'</span><span>'+money(s.share[i])+'</span>'+
          '<b class="'+(v>0?'aa-receive':v<0?'aa-owe':'aa-zero')+'">'+(s.invalid?'待核账':balanceLabel(v))+'</b></div>';
      }).join('');
      q('copy').hidden=!!s.invalid||!s.rows.length;
      q('dues').innerHTML=s.invalid?'<div class="aa-warning">有 '+s.invalid+' 笔数据格式异常，暂未计入。请核对后再结算。</div>':
        s.due.length?s.due.map(t=>'<div class="aa-transfer"><span>'+n(t.from)+' <span aria-label="还给">→</span> '+n(t.to)+'</span><b>'+money(t.cents)+'</b>'+
          (s.allowed?'<button type="button" class="aa-alt" data-action="pay" data-source="'+t.from+'" data-target="'+t.to+'" data-cents="'+t.cents+'">登记已还</button>':'')+'</div>').join('')+
          '<p class="aa-muted">只登记真实还款，支持部分还款。可在明细中撤销。</p>':
          '<div class="aa-balanced">'+(s.rows.length?'已结清，三人之间无需再转账。':'记下第一笔后，这里会列出谁该还给谁。')+'</div>';
      q('tabs').innerHTML=['全部',...people.map(i=>who(i))].map((name,k)=>{
        const v=k===0?'all':String(k-1);
        return '<button type="button" aria-pressed="'+(v===view)+'" data-action="tab" data-tab="'+v+'">'+name+'</button>';
      }).join('');
      const filter=view==='all'?null:Number(view);
      const subset=s.rows.filter(r=>filter===null||r.payer===filter||r.participants.includes(filter));
      q('number').textContent=subset.length+' 条记录';
      q('rows').innerHTML=(filter!==null?'<p class="aa-muted">'+n(filter)+' 的实际消费 '+money(s.share[filter])+'，包含本人垫付或参与的记录。</p>':'')+
        (subset.length?subset.map(r=>{
          const pay=r.kind==='payment';
          const memo=esc(noteText(r.note));
          const profile=pay?n(r.payer)+' → '+n(r.participants[0]):n(r.payer)+' 付 · '+people.filter(i=>r.participants.includes(i)).map(i=>n(i)+' '+money(r.parts[i])).join(' / ');
          const title=pay?'已还款':esc(r.category);
          return '<div class="aa-item"><div class="aa-line"><b><span class="aa-tag'+(pay?' aa-tpay':'')+'">'+title+'</span>'+memo+'</b><b>'+money(r.cents)+'</b></div>'+
            '<div class="aa-part">'+profile+'</div><div class="aa-line"><small>'+r.date+' · '+n(r.author)+' 记</small>'+
            (s.allowed?'<div class="aa-edit">'+(!pay?'<button type="button" class="aa-link" data-action="edit" data-id="'+r.id+'">编辑</button>':'')+
              '<button type="button" class="aa-link aa-owe" data-action="drop" data-id="'+r.id+'">'+(pay?'撤销还款':'删除')+'</button></div>':'')+'</div></div>';
        }).join(''):'<p class="aa-muted">'+(s.rows.length?'这个成员还没有相关账目。':'还没有花费，三人可轮流记录。')+'</p>');
      if(draft){
        const issue=conflict(s);error(issue);q('save').disabled=busy||!!issue;preview(s);
        if(draft.payment){
          const p=draft.payment;
          q('paymentHint').textContent=s.names[p.from]+' → '+s.names[p.to]+'。最高 '+money(p.cents)+'，仅登记已完成的还款。';
        }
      }
    }
    async function copySummary(s){
      if(!s.rows.length||s.invalid)return;
      const list=['重庆三人行 · AA 结算','消费合计 '+money(s.total)+'（'+s.count+' 笔）',
        ...people.map(i=>s.names[i]+'　垫付 '+money(s.paid[i])+' / 应摊 '+money(s.share[i])+' / '+balanceLabel(s.balances[i])),
        ...(s.due.length?s.due.map(d=>s.names[d.from]+' → '+s.names[d.to]+' '+money(d.cents)):['已结清'])].join('\n');
      try{await navigator.clipboard.writeText(list);say('已复制结算清单。')}
      catch{const box=q('manual');box.value=list;box.hidden=false;box.focus();box.select();say('请长按所选文字复制结算清单。')}
    }
    root.addEventListener('click',ev=>{
      const b=ev.target.closest('[data-action]');
      if(!b||!root.contains(b)||busy)return;
      const s=state(),a=b.dataset.action;
      if(a==='cancel'){closeForm();q('add').focus({preventScroll:true});return}
      if(a==='copy')return copySummary(s);
      if(a==='tab'){view=b.dataset.tab;render();return}
      if(!s.allowed)return;
      if(a==='add')return start(s);
      if(a==='pay'){
        const t=s.due.find(v=>v.from===Number(b.dataset.source)&&v.to===Number(b.dataset.target)&&v.cents===Number(b.dataset.cents));
        if(!t||s.invalid){render();say('金额已变化，请重新核对。');return}
        return start(s,null,t);
      }
      const row=s.rows.find(v=>v.id===b.dataset.id);
      if(!row){render();return}
      if(a==='edit'&&row.kind==='expense')return start(s,row);
      if(a==='drop'){
        if(draft){form.scrollIntoView({block:'center'});return error('请先保存或取消正在填写的账目，再删除其他记录。')}
        const pay=row.kind==='payment';
        const description=pay?s.names[row.payer]+' 还给 '+s.names[row.participants[0]]:s.names[row.payer]+' 垫付的'+row.category;
        if(!window.confirm('确认'+(pay?'撤销':'删除')+' '+row.date+' '+description+' '+money(row.cents)+'？三人的余额会重新计算。'))return;
        return write(row.id,null,pay?'已撤销还款记录。':'已删除花费。');
      }
    });
    form.addEventListener('input',()=>{const s=state();error(conflict(s));preview(s)});
    form.addEventListener('submit',save);
    const instance={render};
    instances.set(container,instance);
    render();return instance;
  }
  const api={mount,validate,compute,parseCents};
  if(typeof window!=='undefined')window.tripLedger=api;
  if(typeof module!=='undefined'&&typeof module.exports==='object')module.exports=api;
})();

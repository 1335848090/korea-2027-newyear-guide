(() => {
  'use strict';
  const root=new URL('./',document.currentScript.src);
  const ua=navigator.userAgent;
  const ios=/iPhone|iPad|iPod/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const android=/Android/i.test(ua);
  const embedded=/MicroMessenger|QQ\/|DingTalk|Weibo|AlipayClient|FBAV|XiaoHongShu/i.test(ua);
  const running=()=>navigator.standalone===true || matchMedia('(display-mode: standalone)').matches;
  let installEvent=null, ui=null, job=false, registration=null, pending=false, lastStatus=null;
  const get=id=>ui.querySelector('[data-cqi="'+id+'"]');
  const showPrompt=()=>{ if(ui)get('prompt').hidden=!(installEvent&&!running()&&!embedded); };
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();installEvent=event;showPrompt();
  });
  window.addEventListener('appinstalled',()=>{
    installEvent=null; showPrompt();
    if(ui)get('info').textContent='浏览器已开始安装，稍后可从桌面打开。';
  });
  const canCache='serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(root.protocol);
  function register(){
    if(!canCache||pending)return;
    pending=true;
    navigator.serviceWorker.register(new URL('sw.js',root),{scope:root.pathname,updateViaCache:'none'})
      .then(r=>{
        registration=r;
        const watch=worker=>worker?.addEventListener('statechange',()=>{
          if(worker.state==='activated'||worker.state==='redundant')refresh();
        });
        watch(r.installing);r.addEventListener('updatefound',()=>watch(r.installing));
      })
      .catch(()=>{})
      .finally(()=>{pending=false;refresh()});
  }
  function request(action){
    return new Promise((resolve,reject)=>{
      const w=registration?.active;
      if(!w){reject(new Error('尚未就绪'));return}
      const chan=new MessageChannel();
      let timer;
      function finish(cb,message){
        clearTimeout(timer);chan.port1.close();cb(message);
      }
      function arm(){
        clearTimeout(timer);
        timer=setTimeout(()=>finish(reject,new Error('缓存超时')),action==='cq-save'?55000:7000);
      }
      chan.port1.onmessage=e=>{
        const d=e.data;
        if (d.progress) {
          arm();get('progress').max=d.total;get('progress').value=d.count+d.failed;
          get('state').textContent='已保存 '+d.count+' / '+d.total+' 份配图，完成前请保持页面打开。';
        }else if(d.error)finish(reject,new Error('缓存无法更新'));
        else finish(resolve,d);
      };
      arm();w.postMessage({action},[chan.port2]);
    });
  }
  function draw(d){
    const save=get('save'),state=get('state'),progress=get('progress');
    save.hidden=false;save.disabled=false;progress.hidden=true;
    if(!canCache) {
      state.textContent='当前浏览器不支持离线保存。请用系统浏览器打开，或直接保存下方 PDF。';
      save.hidden=true;return;
    }
    if(!d){
      state.textContent=pending||registration?.installing?'正在准备离线攻略…':'暂时无法检查离线内容。联网后重试，或用下方 PDF。';
      save.textContent='重新检查';save.disabled=pending||!!registration?.installing;
      return;
    }
    if(!d.shell){
      state.textContent='离线文字资源不完整。请联网重新打开，或另存下方 PDF。';save.textContent='重新检查';return;
    }
    if(d.count===d.total){
      state.textContent='此浏览器已保存攻略正文和全部 '+d.total+' 份配图。断网时可以查看。';
      save.hidden=true;
    }else{
      state.textContent='此浏览器已保存正文和 '+d.count+' / '+d.total+' 份配图。';
      save.textContent='保存全部离线配图';
      if(!navigator.onLine){
        state.textContent+=' 联网后可继续补齐。';save.disabled=true;
      }
    }
  }
  async function refresh(){
    if(!ui||job)return;
    try{lastStatus=await request('cq-status');}catch{lastStatus=null}
    if(!job)draw(lastStatus);
  }
  async function download(){
    if(job)return;
    if(!lastStatus?.shell){register();await refresh();return}
    job=true;get('save').disabled=true;get('progress').hidden=false;get('progress').removeAttribute('value');
    get('state').textContent='正在保存攻略配图…';
    try{
      lastStatus=await request('cq-save');draw(lastStatus);
      if(lastStatus.count<lastStatus.total)get('state').textContent+=' 网络或存储空间不足时，可稍后继续。';
    }catch{
      draw(lastStatus);
      get('state').textContent='下载未完成。请检查网络与手机空间后重试，已保存的配图会保留。';
    }finally{job=false}
  }
  function build(){
    ui=document.createElement('dialog');
    ui.id='cqInstallDialog';ui.setAttribute('aria-labelledby','cqiTitle');
    ui.innerHTML=`<div class="cqiBar"><img alt="" width="46" height="46"><div><strong id="cqiTitle">重庆三人行</strong><small>桌面入口与离线攻略</small></div><button type="button" class="cqiClose" data-cqi="close" aria-label="关闭" autofocus>×</button></div>
      <div class="cqiBody">
       <p class="cqiBanner" data-cqi="embedded" hidden></p>
       <h3 data-cqi="heading">添加到主屏幕</h3>
       <p data-cqi="steps"></p>
       <button data-cqi="prompt" type="button" hidden>安装到桌面</button>
       <p class="cqiInfo" data-cqi="info" role="status"></p>
       <p class="cqiNote">桌面图标只在本机添加。首次从桌面打开如未进入原来的小队，请粘贴原邀请链接，选原位并输入恢复码。</p>
       <div class="cqiSplit"><h3>断网也能查行程</h3>
       <p data-cqi="state" class="cqiInfo" aria-live="polite"></p>
       <progress data-cqi="progress" hidden></progress>
       <button type="button" data-cqi="save" disabled>检查离线状态</button>
       <p class="cqiNote">全部配图约 13 MB，建议连 Wi-Fi 保存。实时同步、在线地图、天气及外部链接仍需联网。浏览器清理空间后可能需要重新保存。</p></div>
       <div class="cqiDocs"><a href="./guide.pdf" target="_blank" rel="noopener">完整攻略 PDF</a><a href="./play.pdf" target="_blank" rel="noopener">5 页速览 PDF</a></div>
       <p class="cqiNote">PDF 需单独打开并保存到手机。</p>
      </div>`;
    ui.querySelector('img').src=new URL('icon-192.png',root).href;
    get('close').onclick=()=>ui.close();
    get('save').onclick=download;
    get('prompt').onclick=async()=>{
      const event=installEvent;
      if(!event)return;
      installEvent=null;showPrompt();
      try {
        await event.prompt();
        const result=await event.userChoice;
        get('info').textContent=result?.outcome==='accepted'?'已确认安装，稍后查看桌面。':'已取消。可随时用浏览器菜单添加。';
      }catch{get('info').textContent='请按上方说明使用浏览器菜单添加。'}
    };
    if(embedded){
      get('embedded').hidden=false;
      get('embedded').textContent='请先点右上角「…」→「在浏览器中打开」。若地址栏已不含邀请，请先在同行页复制完整邀请链接，在'+(ios?' Safari ':'系统浏览器')+'中打开。';
    }
    document.body.appendChild(ui);
  }
  function open(){
    if(!ui)build();
    get('heading').textContent=running()?'已从桌面打开':'添加到主屏幕';
    get('steps').textContent=running()?'可直接从图标进入攻略。':
      ios?'在 Safari 中打开，点「分享」→「添加到主屏幕」。如有「作为网页 App 打开」，请启用后点「添加」。':
      android?'在 Chrome 或系统浏览器点右上角「⋮」→「添加到主屏幕」或「安装应用」。若只提供快捷方式，也可先添加图标。':
      '用手机打开邀请链接即可添加到桌面。电脑端也可在 Chrome 或 Edge 的地址栏、菜单中找「安装」或「创建快捷方式」。';
    showPrompt();
    if(!ui.open)ui.showModal();
    if(!registration)register();
    refresh();
  }
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-install]')){e.preventDefault();open()}
  });
  if(canCache){
    let controlled=!!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      refresh();
      if (controlled&&!document.getElementById('cqiUpdate')) {
        const reload=document.createElement('button');
        reload.type='button';reload.id='cqiUpdate';reload.textContent='新版攻略已准备好，点此刷新';
        reload.onclick=()=>location.reload();
        document.body.appendChild(reload);
      }
      controlled=true;
    });
    window.addEventListener('online',()=>{if(!registration)register();refresh()});
    window.addEventListener('offline',refresh);
    register();
  }
})();

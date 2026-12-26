/* 重庆三人行 · 地图与附近。经纬度仅保存在页面内存里。 */
(function () {
  'use strict';
  const city = [29.5636, 106.576];
  const layerNames = { all:'全部', s:'景点交通', p:'机位', f:'美食', fav:'收藏', day:'当天' };
  const type = { s:'游', p:'拍', f:'吃' };
  const labels = { s:'景点交通', p:'拍照机位', f:'美食' };
  const safe = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[ch]));
  const coords = p => [p.lat, p.lng];
  const byId = (a,b) => a.id.localeCompare(b.id, 'zh-CN', {numeric:true});
  const distance = (a,b) => {
    const rad = Math.PI/180;
    const y = Math.sin((b.lat-a.lat)*rad/2);
    const x = Math.sin((b.lng-a.lng)*rad/2);
    return 12742000 * Math.asin(Math.min(1,Math.sqrt(y*y+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*x*x)));
  };
  const pretty = n => n < 50 ? '不足 50 m' : n < 1000 ? Math.round(n/10)*10+' m' : (n/1000).toFixed(1)+' km';
  function mount(container, api) {
    const POI = window.tripGeo || [], lookup = new Map(POI.map(x => [x.id, x]));
    if (!POI.length) {
      container.textContent='地点清单未加载，请联网刷新后重试。';
      return {render(){},open(){}};
    }
    const L = window.L;
    const view = document.createElement('div');
    view.className='cqm';
    container.replaceChildren(view);
    const q = sel => view.querySelector(sel);
    const callout = msg => { if (typeof api.notify==='function') api.notify(msg); };
    let mode='map', filter='all', area='', radius=1000, center=null, selected=null;
    let lastState, pointRows=[], count=8, shownGroup=[], gpsPending=false, gpsToken=0;
    let map, markers, water, tiles, fallTimer, badTiles=0, online=false, openMap=true, seen=false;
    const areaList = [...new Set(POI.map(p=>p.area))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
    const options = list => list.map(p => '<option value="'+safe(p.id)+'">'+type[p.id[0]]+' · '+safe(p.name)+'</option>').join('');
    const station = [...POI].sort((a,b)=>'spf'.indexOf(a.id[0])-'spf'.indexOf(b.id[0]) || byId(a,b));
    view.innerHTML = `
      <div class="cm-top"><div class="cm-modes"><button type="button" data-cmode="map">行程地图</button>
        <button type="button" data-cmode="nearby">找附近</button></div><button type="button" class="cm-link" data-cact="reset">重置</button>
      </div>
      <div class="cm-near" hidden>
        <div class="cm-locate"><button type="button" data-cact="gps">定位我的位置</button>
          <select data-cfield="center" aria-label="手动选择附近中心">
          <option value="">手选地标作中心</option>
          <optgroup label="常用位置">${options(['s9','s10','s26','s47','s51','s18','s34','s8'].map(i=>lookup.get(i)).filter(Boolean))}</optgroup>
          <optgroup label="全部地点">${options(station)}</optgroup></select>
        </div>
        <div class="cm-state" role="status"></div>
        <div class="cm-radius" role="group" aria-label="附近半径">
          <button type="button" data-crad="500">500 m</button><button type="button" data-crad="1000">1 km</button>
          <button type="button" data-crad="2000">2 km</button><button type="button" data-crad="0">不限</button>
        </div>
      </div>
      <div class="cm-filters" role="group" aria-label="筛选地点">
      ${Object.entries(layerNames).map(([key,name])=>'<button type="button" data-clayer="'+key+'">'+name+'</button>').join('')}
      </div>
      <div class="cm-search">
        <input type="search" data-cfield="find" placeholder="搜店名、景点或片区" aria-label="搜索行程地点">
        <select data-cfield="area" aria-label="选择片区"><option value="">全部片区</option>${areaList.map(a=>'<option>'+safe(a)+'</option>').join('')}</select>
      </div>
      <div class="cm-day"></div>
      <div class="cm-toolbar">
        <button type="button" data-cact="home">回主城</button><button type="button" data-cact="fit">看全部结果</button>
        <button type="button" data-cact="tiles">切至街道图</button>
        <button type="button" data-cact="fold">收起地图</button>
      </div>
      <div class="cm-plot">
        <div class="cm-map" aria-label="重庆地点地图，详细地点也可使用下面的列表浏览"></div>
        <div class="cm-key" aria-hidden="true"><i class="cm-s">游</i><i class="cm-p">拍</i><i class="cm-f">吃</i><i class="cm-many">数</i>聚合</div>
      </div>
      <div class="cm-credit"><span data-cnote></span> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a> · <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener noreferrer">ODbL</a></div>
      <div class="cm-choice" hidden></div>
      <div class="cm-guide"></div>
      <div class="cm-header"><strong></strong><span></span></div>
      <div class="cm-list"></div><button type="button" data-cact="more" hidden>再看 8 处</button>
      <div class="cm-foot">仅点击定位才读取位置，不上传到同行房间。切到街道图会请求当前区域的在线瓦片。<a target="_blank" rel="noopener noreferrer" href="geo-notes.md">数据说明</a></div>`;
    const field = key=>q('[data-cfield="'+key+'"]');
    const btn = key=>q('[data-cact="'+key+'"]');
    const activeCenter = ()=>mode==='nearby'&&center;
    const fave = p => (lastState.favs||[]).map((v,i)=>Array.isArray(v)&&v.includes(p.id)?i:-1).filter(i=>i>=0);
    const mine = p => lastState.me!=null && fave(p).includes(lastState.me);
    const inDay = p => (lastState.dayIds||[]).includes(p.id);
    const dtext = p => !activeCenter()?'':'约 '+pretty(distance(p,center));
    const term = p => [p.name,p.area,p.poi,p.anchor,p.food,p.category,p.kind,p.dish].filter(Boolean).join(' ').toLowerCase();
    let gpsMessage='';
    function results(){
      const kw=field('find').value.toLowerCase().trim();
      return POI.filter(p=>(!kw||term(p).includes(kw))&&(!area||p.area===area)&&
        (filter==='all'||filter===p.id[0]||(filter==='fav'&&fave(p).length)||(filter==='day'&&inDay(p)))&&
        (!activeCenter()||!radius||distance(p,center)<=radius)
      ).sort((a,b)=>{
        if(activeCenter())return distance(a,center)-distance(b,center)||byId(a,b);
        if(filter==='day')return lastState.dayIds.indexOf(a.id)-lastState.dayIds.indexOf(b.id);
        if(filter==='fav')return fave(b).length-fave(a).length||byId(a,b);
        return Number(inDay(b))-Number(inDay(a))||byId(a,b);
      });
    }
    function setBaseText(text){
      q('[data-cnote]').textContent=text;
      btn('tiles').textContent=online?'切至示意图':'切至街道图';
      q('.cm-plot').classList.toggle('cm-online',online);
    }
    function offline(reason=''){
      clearTimeout(fallTimer);
      online=false;
      if(map&&tiles){map.removeLayer(tiles);tiles=null;}
      if(map&&water&&!map.hasLayer(water))water.addTo(map);
      setBaseText(reason||'本地位置示意 · 河道与地标');
    }
    function street(){
      if(!map)return;
      if(!navigator.onLine||location.protocol!=='https:'&&location.protocol!=='http:'){
        offline('当前离线，已显示本地示意');return;
      }
      badTiles=0;online=true;
      const layer=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
        maxZoom:18, maxNativeZoom:18, updateWhenIdle:true, keepBuffer:1, referrerPolicy:'origin'
      });
      tiles=layer;setBaseText('街道图加载中…');
      const fail=()=>{if(tiles===layer)offline('街道图不可用，已显示本地示意');};
      layer.on('tileerror',()=>{if(++badTiles>=3)fail();});
      layer.on('tileload',()=>{
        if(tiles!==layer)return;
        clearTimeout(fallTimer);
        if(map.hasLayer(water))map.removeLayer(water);
        setBaseText('街道图');
      });
      fallTimer=setTimeout(fail,8500);layer.addTo(map);
    }
    function initMap(){
      if(!L){
        q('.cm-toolbar').hidden=q('.cm-plot').hidden=true;
        setBaseText('未加载地图组件，可直接查看列表');return;
      }
      if(map)return;
      map=L.map(q('.cm-map'),{
        center:city,zoom:13,minZoom:7,maxZoom:18,zoomControl:false,attributionControl:false,preferCanvas:true,
        scrollWheelZoom:false,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false,
        worldCopyJump:false,keyboard:true
      });
      L.control.zoom({position:'topright',zoomInTitle:'放大',zoomOutTitle:'缩小'}).addTo(map);
      L.control.scale({imperial:false,maxWidth:90,position:'bottomleft'}).addTo(map);
      water=L.layerGroup();
      for(const path of window.tripWater||[]){
        L.polyline(path,{color:'#a2d3d5',weight:11,opacity:0.9,interactive:false}).addTo(water);
        L.polyline(path,{color:'#70b6bf',weight:1,opacity:0.7,interactive:false}).addTo(water);
      }
      markers=L.layerGroup().addTo(map);
      offline();
      map.on('moveend zoomend',drawMarks);
      if('ResizeObserver' in window)new ResizeObserver(()=>{
        if(q('.cm-map').clientWidth>0){map.invalidateSize({animate:false});drawMarks();}
      }).observe(q('.cm-map'));
    }
    const focus=(where,z=16)=>{
      if(map&&where)map.setView([where.lat,where.lng],z,{animate:false});
    };
    function rangeView(list){
      if(!map||!list.length)return;
      map.fitBounds(L.latLngBounds(list.map(coords)),{padding:[38,38],maxZoom:16,animate:false});
    }
    function recenter(){
      if(!map||!openMap)return;
      map.invalidateSize({animate:false});
      if(selected){focus(selected);return;}
      if(activeCenter()){
        if(radius){map.fitBounds(L.latLng(center.lat,center.lng).toBounds(radius*2),{padding:[20,20],maxZoom:17,animate:false});}
        else focus(center,14);
      } else if(area||field('find').value.trim()||filter==='fav'||filter==='day')rangeView(pointRows);
      else map.setView(city,13,{animate:false});
    }
    function drawMarks(){
      if(!map||!openMap||!map.getSize().x)return;
      markers.clearLayers();
      if(activeCenter()&&radius)L.circle(coords(center),{radius,color:'#186b99',weight:1.4,dashArray:'6 6',fillOpacity:.055,interactive:false}).addTo(markers);
      const groups=[];
      for(const p of pointRows){
        const xy=map.latLngToContainerPoint(coords(p));
        if(!map.getBounds().pad(.12).contains(coords(p)))continue;
        const group=groups.find(g=>g.xy.distanceTo(xy)<39);
        if(!group)groups.push({xy,points:[p]});
        else group.points.push(p);
      }
      const occupied=[];
      if(!online){
        for(const label of [[29.57856,106.577,'江北嘴'],[29.5488,106.572,'长江'],[29.569,106.554,'嘉陵江'],[29.5588,106.592,'南岸'],[29.5612,106.5688,'解放碑'],[29.5628,106.5787,'小什字'],[29.5569,106.5706,'较场口'],[29.565,106.574,'洪崖洞'],[29.582,106.53,'观音桥'],[29.5795,106.5867,'弹子石'],[29.5586,106.566,'渝中'],[29.556,106.592,'南岸'],[29.557,106.527,'鹅岭'],[29.504,106.5,'动物园'],[29.58,106.443,'磁器口'],[29.712,106.65,'江北机场'],[29.753,105.792,'大足'],[29.4379,107.793,'武隆']]){
          const pos=map.latLngToContainerPoint(label.slice(0,2));
          if(pos.x<33||pos.x>map.getSize().x-33||pos.y<12||pos.y>map.getSize().y-23)continue;
          if(groups.some(g=>g.xy.distanceTo(pos)<41)||occupied.some(o=>o.distanceTo(pos)<68))continue;
          occupied.push(pos);
          L.marker(label.slice(0,2),{interactive:false,keyboard:false,icon:L.divIcon({html:label[2],iconSize:[76,18],className:'cm-region'}),zIndexOffset:-300}).addTo(markers);
        }
      }
      for(const g of groups){
        const list=g.points,p=list.find(v=>v.id===selected?.id)||list[0];
        const chosen=selected?.id===p.id;
        const k=list.every(v=>v.id[0]===p.id[0])?p.id[0]:'many';
        const title=list.length>1?[...new Set(list.map(v=>v.area))].slice(0,2).join('、')+' · '+list.length+'处':p.name;
        const marker=L.marker(coords(p),{title,alt:title,keyboard:true,autoPanOnFocus:false,zIndexOffset:chosen?1200:0,
          icon:L.divIcon({className:'cm-dot cm-'+k+(chosen?' cm-picked':''),html:'<span>'+(list.length>1?list.length:type[k])+'</span>'+(list.some(v=>fave(v).length)?'<b>♥</b>':''),iconSize:[35,35]})});
        marker.on('click',()=>{
          if(list.length===1){select(p.id,false);return;}
          const same=list.every(v=>v.lat===p.lat&&v.lng===p.lng);
          if(!same&&map.getZoom()<map.getMaxZoom())rangeView(list);
          selected=null;shownGroup=list;displayChoice(true);drawMarks();
        });
        marker.addTo(markers);
        marker.getElement()?.setAttribute('aria-label',title);
      }
      if(!online){
        for(const g of groups){
          const pos=g.xy, size=map.getSize();
          if(pos.x<36||pos.x>size.x-36||pos.y<16||pos.y>size.y-65)continue;
          const candidate=pos.add([0,29]);
          if(groups.some(h=>g!==h&&Math.abs(h.xy.x-candidate.x)<55&&Math.abs(h.xy.y-candidate.y)<31)||occupied.some(o=>o.distanceTo(candidate)<72))continue;
          const name=g.points[0].area;
          if(!name||name.length>6)continue;
          occupied.push(candidate);
          L.marker(map.containerPointToLatLng(candidate),{interactive:false,keyboard:false,icon:L.divIcon({html:safe(name),iconSize:[84,18],className:'cm-region cm-sub'}),zIndexOffset:-300}).addTo(markers);
        }
      }
      if(activeCenter())L.marker(coords(center),{icon:L.divIcon({className:'cm-here',iconSize:[15,15],html:''}),keyboard:false,interactive:false,zIndexOffset:2000}).addTo(markers);
    }
    function listing(p){
      const f=fave(p).length;
      return '<button type="button" class="cm-item" data-cid="'+p.id+'">'+
        '<i class="cm-'+p.id[0]+'">'+type[p.id[0]]+'</i><span><b>'+safe(p.name)+'</b>'+
        '<small>'+safe(p.area)+' · '+safe(p.accuracy)+(inDay(p)?' · 当天':'')+(f?' · ♥ '+f:'')+'</small></span><em>'+safe(dtext(p)||'查看')+' ›</em></button>';
    }
    function displayChoice(scroll=false){
      const d=q('.cm-choice');d.hidden=!selected&&!shownGroup.length;
      if(d.hidden){d.innerHTML='';return;}
      const title=selected?selected.name:'这里有 '+shownGroup.length+' 个地点';
      d.innerHTML='<div class="cm-head"><strong>'+safe(title)+'</strong><button type="button" class="cm-link" data-cact="close">收起 ×</button></div>';
      if(selected){
        const p=selected;
        const people=fave(p).map(i=>safe(lastState.names?.[i]||'同伴'+(i+1)));
        const url='https://uri.amap.com/search?'+new URLSearchParams({keyword:p.poi,city:'重庆',src:'chongqing-guide'}).toString();
        d.innerHTML+='<div class="cm-intro">'+safe(labels[p.id[0]])+' · '+safe(p.area)+(activeCenter()?' · 直线'+safe(dtext(p)):'')+'</div>'+
          '<p>'+safe(p.accuracy)+'，参考「'+safe(p.anchor)+'」。约 '+safe(p.radius)+' 米范围仅作提示，按名称在高德核对入口。</p>'+
          (people.length?'<div class="cm-saved">♥ '+people.join('、')+' 收藏</div>':'')+
          '<div class="cm-actions"><a href="'+safe(url)+'" target="_blank" rel="noopener noreferrer">高德找入口 ↗</a>'+
          '<button type="button" data-cact="around">搜周边</button>'+
          '<button type="button" data-cact="fav" aria-pressed="'+mine(p)+'">'+(mine(p)?'♥ 已收藏':'♡ 收藏')+'</button>'+
          '<button type="button" data-cact="go">攻略详情</button></div>';
      }else{
        d.innerHTML+='<div class="cm-group">'+shownGroup.map(listing).join('')+'</div>';
      }
      if(scroll)requestAnimationFrame(()=>d.scrollIntoView({block:'nearest',behavior:'auto'}));
    }
    function select(id,zoom=true){
      const p=lookup.get(id);if(!p)return;
      selected=p;shownGroup=[];
      if(zoom&&openMap)focus(p,16);
      displayChoice(true);drawMarks();
    }
    function render(fit=false){
      lastState=api.getState()||{};
      if(!seen)return;
      pointRows=results();
      if(selected&&!pointRows.includes(selected))selected=null;
      shownGroup=shownGroup.filter(v=>pointRows.includes(v));
      q('.cm-near').hidden=mode!=='nearby';
      for(const [attrib,key] of [['cmode',mode],['clayer',filter],['crad',String(radius)]]){
        view.querySelectorAll('[data-'+attrib+']').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset[attrib]===key)));
      }
      btn('gps').disabled=gpsPending;
      btn('gps').textContent=gpsPending?'正在定位…':center?.gps?'重新定位':'定位我的位置';
      q('.cm-state').textContent=gpsMessage||(center?'附近中心 · '+center.name+(center.gps?'（设备精度约 '+center.radius+' m）':'（按地标坐标）'):'先定位或手选地标。选择前只显示地点清单。');
      q('.cm-day').textContent=filter==='day'?'已选 '+(lastState.dayLabel||'当天')+' · 按当前路线和餐单更新':filter==='fav'?'三人的收藏合集 · ♥ 数字为收藏人数':'';
      q('.cm-plot').hidden=!openMap||!L;
      btn('fold').textContent=openMap?'收起地图':'展开地图';
      for(const a of ['fit','tiles','home'])btn(a).hidden=!openMap;
      if(fit&&L)recenter();
      q('.cm-guide').textContent=activeCenter()?'按参考点的直线距离排序。餐馆可能共用片区位置，坡度、跨江和楼层会增加步行距离。':'点数字看聚集地点，点列表看详情。餐馆多按片区估算，手机导航请认店名和分店。';
      q('.cm-header strong').textContent=(activeCenter()?'附近':'匹配')+' '+pointRows.length+' 处';
      q('.cm-header span').textContent=activeCenter()?'参考点由近到远':'地图范围外也列出';
      q('.cm-list').innerHTML=pointRows.length?pointRows.slice(0,count).map(listing).join(''):
        '<p class="cm-none">'+(filter==='fav'?'暂未找到收藏。试试清空筛选，或先在地点详情点收藏。':filter==='day'?'当天没有匹配地点，可换日期或清空筛选。':'没有匹配地点。换成更大半径或清空筛选试试。')+'</p>';
      btn('more').hidden=count>=pointRows.length;
      displayChoice();drawMarks();
    }
    function restart(){
      filter='all';area='';field('find').value='';field('area').value='';
      selected=null;shownGroup=[];count=8;
    }
    function closeSelection(){selected=null;shownGroup=[];count=8;}
    function useCenter(p){
      if(!p)return;
      gpsToken++;gpsPending=false;gpsMessage='';
      center=p;mode='nearby';field('center').value=p.id||'';
      const layer=filter;restart();if(layer!=='all')filter=layer;render(true);
    }
    function gps(){
      const fail='定位未成功。可手选地标，或在系统浏览器打开并允许定位。';
      if(!navigator.geolocation||!window.isSecureContext){
        gpsMessage=fail;render();return;
      }
      const seq=++gpsToken;
      gpsMessage='正在读取手机位置…';gpsPending=true;render();
      if(online)offline('已切至本地示意，保护当前位置');
      const onFail=()=>{
        if(seq!==gpsToken)return;
        gpsPending=false;gpsMessage=fail+(center?' 仍按'+center.name+'排序。':'');render();
      };
      try{
        navigator.geolocation.getCurrentPosition(pos=>{
          if(seq!==gpsToken)return;
          const {latitude:lat,longitude:lng,accuracy}=pos.coords;
          if(!Number.isFinite(lat)||!Number.isFinite(lng)){onFail();return;}
          if(Math.abs(lat-29.56)>1.5||Math.abs(lng-106.57)>2.2){
            gpsPending=false;gpsMessage='你目前离行程区域较远。请手选重庆地标作为中心。';
            center=null;field('center').value='';render(true);return;
          }
          useCenter({name:'我的位置',gps:true,lat,lng,radius:Math.round(accuracy||0)});
        },onFail,{timeout:12000,maximumAge:30000,enableHighAccuracy:true});
      }catch(_){onFail();}
    }
    const actions={
      gps,
      reset(){gpsToken++;gpsPending=false;gpsMessage='';center=null;radius=1000;field('center').value='';restart();render(true);},
      more(){count+=8;render();},
      close(){selected=null;shownGroup=[];displayChoice();drawMarks();},
      home(){map.setView(city,13);},
      fit(){if(pointRows.length)rangeView(pointRows);else callout('目前没有匹配结果');},
      fold(){openMap=!openMap;render(openMap);},
      tiles(){if(online)offline();else street();},
      around(){if(selected){filter='all';useCenter(selected);q('.cm-top').scrollIntoView({block:'start'});}},
      go(){if(selected)api.navigate(selected.id);},
      async fav(){
        if(!selected)return;
        if(!lastState.canWrite||lastState.me==null){callout('先进入三人房间并选择自己的身份，再收藏');return;}
        const el=btn('fav'),id=selected.id;
        el.disabled=true;
        try{await api.toggleFav(id);}
        catch(_){callout('收藏未保存，请检查连接后再试');}
        finally{el.disabled=false;render();}
      }
    };
    view.addEventListener('click',e=>{
      const b=e.target.closest('button');
      if(!b)return;
      const x=b.dataset;
      if(x.cact){actions[x.cact]?.();return;}
      if(x.cid){select(x.cid);return;}
      if(x.cmode){mode=x.cmode;closeSelection();render(true);return;}
      if(x.clayer){filter=x.clayer;closeSelection();render(true);return;}
      if(x.crad){radius=Number(x.crad);closeSelection();render(true);}
    });
    field('area').onchange=e=>{area=e.target.value;closeSelection();render(true);};
    field('find').oninput=()=>{closeSelection();render(true);};
    field('center').onchange=e=>{
      if(e.target.value)useCenter(lookup.get(e.target.value));
      else actions.reset();
    };
    function open(requested='map',id){
      mode=requested==='nearby'?'nearby':'map';
      if(!seen){seen=true;initMap();}
      openMap=true;
      if(id&&lookup.has(id)){
        restart();
        if(mode==='nearby')useCenter(lookup.get(id));
        else selected=lookup.get(id);
      }
      render(true);
      requestAnimationFrame(()=>{
        if(!map)return;
        map.invalidateSize({animate:false});recenter();drawMarks();
      });
    }
    return {render:()=>render(false),open};
  }
  window.tripMap={mount};
})();

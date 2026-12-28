(() => {
  'use strict';
  const {library, turn, createGL, photonBudget, lights} = window.studio;
  const $ = id => document.getElementById(id);
  const front = [[1,0,0],[0,1,0],[0,0,1]], home = [-4,-5,-6];
  const names = {
    five:'五重花形', six:'六重花形', seven:'七重花形', round:'圆形明亮式',
    star:'六角星', emerald:'祖母绿式', pear:'梨形', lantern:'冬灯', oval:'椭圆', tide:'潮汐'
  };
  const colors = [
    ['无色','#e9edf1',[.06,.06,.06]], ['春樱','#eebcd4',[.08,.24,.12]],
    ['紫藤','#b093ee',[.52,1.18,.12]], ['冰蓝','#8dbef6',[1.11,.52,.13]],
    ['松绿','#54c6ad',[1.65,.12,.67]], ['琥珀','#ffc461',[.04,.36,1.7]],
    ['石榴','#df5263',[.08,1.7,1.12]]
  ];
  let cut, shade, mode, tilt, wire, ground, probing, pose;
  const mesh = () => library[cut].mesh;
  const color = () => colors[shade][2];
  const ui = {shapes:{},petals:{},colors:{},lights:{}};
  const shapeKeys = ['five','round','star','emerald','pear','lantern','oval'];
  const family = ['five','six','seven','tide'];
  function option(group,key,label,select) {
    const b = document.createElement('button');
    b.title=label;
    b.setAttribute('aria-label',label);
    b.onclick=()=>{ select(key); sync(); dirty(); };
    b.textContent=label;
    $(group).appendChild(b);
    ui[group][key]=b;
    return b;
  }
  // The triangle buffers contain coplanar diagonals. Remove those before
  // drawing either an outline button or the actual cut in the light diagram.
  const cache = new WeakMap();
  function edges(model){
    if(cache.has(model))return cache.get(model);
    const raw = new Float32Array(Uint8Array.from(atob(model.vertices), c=>c.charCodeAt(0)).buffer);
    const map = new Map();
    for(let i=0;i<raw.length;i+=18){
      const normal=Array.from(raw.slice(i+3,i+6));
      for(let j=0;j<3;j++){
        const u=i+j*6, v=i+((j+1)%3)*6;
        const a=Array.from(raw.slice(u,u+3)), b=Array.from(raw.slice(v,v+3));
        const key=[a.join(),b.join()].sort().join('/');
        const other=map.get(key);
        if(!other)map.set(key,{a,b,n:normal});
        else if(other.n.every((f,k)=>Math.abs(f-normal[k])<1e-6))map.delete(key);
        else other.m=normal;
      }
    }
    const list=[...map.values()];
    cache.set(model,list);
    return list;
  }
  function toCamera([x,y,z],basis){
    return basis[0].map((v,i)=>x*v+y*basis[1][i]+z*basis[2][i]);
  }
  function project([x,y,z]){
    const k=6.64/(.9765*(6.8-z));
    return [x*k,y*k];
  }
  function line(c,a,b){
    c.moveTo(...a);c.lineTo(...b);
  }
  function outline(canvas,model,basis,icon){
    const s=canvas.width=canvas.height=icon?148:1280;
    const ctx=canvas.getContext('2d');
    const sc=s/(icon?2.31:4.24);
    const at=p=>{
      const [x,y]=project(toCamera(p,basis));return [s/2+x*sc,s/2-y*sc];
    };
    const faces=edges(model);
    ctx.beginPath();
    for(const {a,b,n,m} of faces){
      const point=toCamera(a,basis);
      function sees(normal){
        if(!normal)return false;
        const [i,j,k]=toCamera(normal,basis);
        return (6.8-point[2])*k>point[0]*i+point[1]*j;
      }
      if(sees(n)||sees(m))line(ctx,at(a),at(b));
    }
    ctx.strokeStyle=icon?'#d5edff':'#142436c4';ctx.lineWidth=icon?2.2:5;ctx.stroke();
    if(!icon){ctx.strokeStyle='#e9f8ff';ctx.lineWidth=2;ctx.stroke()}
  }
  for(const id of shapeKeys){
    const b=option('shapes',id,names[id],v=>{cut=v;resetPick()});
    const icon=document.createElement('canvas');
    outline(icon,library[id].mesh,front,true);
    b.replaceChildren(icon);
  }
  for(const [i,id] of family.entries()){
    option('petals',id,['五重','六重','七重','潮汐'][i],v=>{cut=v;resetPick()});
  }
  colors.forEach(([name,hex],i)=>{
    const b=option('colors',i,name,v=>{shade=v});
    const swatch=document.createElement('span');
    swatch.style.setProperty('--t',hex);
    b.replaceChildren(swatch);
  });
  ['棚灯','散射','射灯','六灯','八灯'].forEach((n,i)=>option('lights',i,n,v=>{mode=v}));
  function pressed(id,on){$(id).setAttribute('aria-pressed',String(on))}
  function sync(){
    const floral=family.includes(cut);
    const current={shapes:floral?'five':cut,petals:cut,colors:shade,lights:mode};
    for(const [g,buttons] of Object.entries(ui)){
      for(const [key,b] of Object.entries(buttons)){
        b.setAttribute('aria-pressed',String(String(current[g])===key));
      }
    }
    $('name').textContent=names[cut];
    $('facets').textContent=mesh().hull.length+' 个刻面';
    $('tint').textContent=colors[shade][0];
    $('petals').hidden=!floral;
    $('design').hidden=probing;$('probe').hidden=!probing;
    $('stage').classList.toggle('pick',probing);
    $('lines').hidden=!wire||ground;
    $('budget').hidden=!ground;
    $('target').hidden=!probing||ground;
    pressed('make',!probing);pressed('inspect',probing);
    pressed('wire',wire);pressed('floor',ground);
    $('floor').querySelector('span').textContent=ground?'放回宝石':'只看桌面';
    if(!ground&&wire)outline($('lines'),mesh(),pose,false);
    if(probing&&!ground)trace();
  }

  // The ray tab follows one central sample, even when the live view changes
  // resolution. The two starting columns straddle a change in the exit path.
  const base=[351,210], grid=512;
  let shifted, pick, band, origin, lastRay;
  function resetPick(){pick=base.slice();origin=pick.slice();shifted=false}
  function ray([x,y]){
    return window.gemRay(mesh().hull,pose,(x+.5-grid/2)*2.12/grid,(grid/2-y-.5)*2.12/grid,color());
  }
  function usePick(x,y){
    const p=[Math.round(x),Math.round(y)];
    if(!ray(p))return;
    pick=p;origin=p.slice();shifted=false;
    trace();
  }
  function trace(){
    let hit=ray(pick);
    if(!hit){pick=origin=[256,255];shifted=false;hit=ray(pick)}
    if(!hit)return;
    lastRay=hit;
    $('target').style.left=(pick[0]+.5)/grid*100+'%';
    $('target').style.top=(pick[1]+.5)/grid*100+'%';
    const counts=hit.bands.map(t=>t.points.length-1);
    document.querySelectorAll('.bands button').forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(i===band));
      b.querySelector('strong').textContent=counts[i];
      b.title=['红','绿','蓝'][i]+'光 · 碰壁 '+counts[i]+' 次，其中全反射 '+hit.bands[i].tir+' 次';
    });
    const tip=band<0?'内部碰壁次数 · 点颜色单看一路':
      '其中 '+hit.bands[band].tir+' 次全反射'+(hit.bands[band].stopped==='limit'?' · 达到追踪上限':'');
    $('legend').textContent='('+pick.join(', ')+')　'+tip;
    $('step').innerHTML=shifted?'挪回刚才的位置 <span>←</span>':'向右挪一个像素 <span>→</span>';
    $('step').disabled=!shifted&&!ray([origin[0]+1,origin[1]]);
    plot();
  }
  function plot(){
    const canvas=$('plot');
    if(!lastRay||!canvas.clientWidth)return;
    const w=canvas.width=canvas.clientWidth*2,h=canvas.height=canvas.clientHeight*2;
    const ctx=canvas.getContext('2d');
    // A slightly oblique side projection, preserving the actual path angles in 3D.
    const view=turn(front,0,-76,-21);
    const side=p=>toCamera(p,view);
    const lines=edges(mesh()).map(({a,b,n,m})=>({
      a:side(toCamera(a,pose)),b:side(toCamera(b,pose)),
      front:side(toCamera(n,pose))[2]>0||(m&&side(toCamera(m,pose))[2]>0)
    }));
    const pts=lines.flatMap(l=>[l.a,l.b]);
    const extent=i=>[Math.min(...pts.map(p=>p[i])),Math.max(...pts.map(p=>p[i]))];
    const [x0,x1]=extent(0),[y0,y1]=extent(1);
    const s=Math.min((w-32)/(x1-x0),(h-40)/(y1-y0));
    const screen=([x,y])=>[w/2+(x-(x0+x1)/2)*s,h/2-(y-(y0+y1)/2)*s];
    for(const near of [false,true]){
      ctx.beginPath();
      for(const l of lines)if(Boolean(l.front)===near)line(ctx,screen(l.a),screen(l.b));
      ctx.strokeStyle=near?'#9cb9d6aa':'#a1c2e52e';ctx.lineWidth=near?1.45:1.1;ctx.stroke();
    }
    ctx.globalCompositeOperation='lighter';
    const rgb=['#fa675d','#52eab0','#629dff'];
    for(let i=0;i<3;i++){
      if(band>=0&&i!==band)continue;
      const path=lastRay.bands[i].points.map(p=>screen(side(p)));
      ctx.strokeStyle=ctx.fillStyle=rgb[i];ctx.lineWidth=band<0?2.7:3.1;
      ctx.globalAlpha=band<0 ? .74 : .9;ctx.beginPath();
      path.forEach(([x,y])=>ctx.lineTo(x,y));ctx.stroke();
      for(const [x,y] of path.slice(1)){ctx.beginPath();ctx.arc(x,y,3.2,0,2*Math.PI);ctx.fill()}
    }
    const start=screen(side(lastRay.entry));
    ctx.globalAlpha=1;ctx.fillStyle='white';
    ctx.beginPath();ctx.arc(...start,7,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#fff9';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.arc(...start,13,0,Math.PI*2);ctx.stroke();
  }
  $('step').onclick=()=>{
    stop();ground=false;
    shifted=!shifted;pick=[origin[0]+Number(shifted),origin[1]];
    sync();dirty();
  };
  let seed=7;
  $('find').onclick=()=>{
    stop();ground=false;
    // Choose among actual adjacent samples on the current cut. No cached scores.
    let rank=-Infinity,choice;
    for(let j=0;j<80;j++){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      const p=[70+(seed%370),66+((seed>>>16)%380)];
      const a=ray(p),b=ray([p[0]+1,p[1]]);
      if(!a||!b)continue;
      const n=a.bands.map(t=>t.points.length),m=b.bands.map(t=>t.points.length);
      const value=Math.max(...n)+Math.max(...n.map((count,i)=>Math.abs(m[i]-count)));
      if(value>rank){rank=value;choice=p}
    }
    band=-1;
    if(choice)usePick(...choice);
    sync();dirty();
  };
  document.querySelectorAll('.bands button').forEach(b=>b.onclick=()=>{
    band=band===+b.dataset.band?-1:+b.dataset.band;trace();
  });
  let renderer, fallback=false, moving=false, pointer=null, scheduled=false, rendering=false;
  let version=0, sample=0, deadline=0, lastTime=0, speed=0, movingSize=384;
  function schedule(){
    if(!renderer||scheduled||rendering||document.hidden||$('viewer').open)return;
    scheduled=true;requestAnimationFrame(frame);
  }
  function dirty(){
    version++;sample=0;deadline=performance.now()+135;schedule();
  }
  function fail(){
    renderer=null;fallback=true;wire=true;ground=false;
    $('floor').disabled=$('wire').disabled=$('spin').disabled=true;
    $('status').hidden=false;
    $('status').style.bottom='0';
    sync();
    $('status').textContent='试切需要 WebGL 2。仍可选好配方，点「写信送人」保存。';
  }
  async function frame(now){
    scheduled=false;
    if(document.hidden||$('viewer').open||!renderer)return;
    if(moving){
      tilt[0]=(tilt[0]+Math.min(50,now-lastTime)*.018)%360;
      moved();
    }
    lastTime=now;
    const id=version,refine=now>=deadline&&!moving;
    const side=Math.round($('surface').getBoundingClientRect().width);
    const size=refine?Math.min(1000,Math.max(512,side*2)):movingSize;
    const view=Math.min(2048,Math.round(side*2*Math.min(window.devicePixelRatio||1,2)));
    rendering=true;
    try{
      renderer.change(mesh(),color(),ground);
      const started=performance.now();
      await renderer.draw({pose,size,view,mode,refine,sample});
      if(!refine){
        const time=performance.now()-started;
        speed=speed ? .84*speed+.16*time : time;
        if(speed>23)movingSize=Math.max(224,movingSize-32);
        if(speed<12)movingSize=Math.min(512,movingSize+32);
      }
      if(id===version){
        $('status').hidden=true;
        if(ground)$('budget').textContent=photonBudget(refine,mode).count.toLocaleString('en-US')+
          ' 条采样光线　·　'+(refine?'静止':'转动中');
      }
    }catch(error){console.error(error);fail();return}
    finally{rendering=false}
    if(id!==version||moving)schedule();
    else if(!refine)setTimeout(()=>{if(id===version)schedule()},Math.max(0,deadline-performance.now()+4));
    else if(++sample<5)schedule();
  }
  function moved(){
    pose=turn(front,...tilt);
    if(wire&&!ground)outline($('lines'),mesh(),pose,false);
    if(probing&&!ground)trace();
    dirty();
  }
  function stop(){
    moving=false;
    $('spin').setAttribute('aria-pressed','false');
    $('spin').querySelector('span').textContent='慢转';
    $('spin').querySelector('path').setAttribute('d','M8 5v14l11-7Z');
  }
  $('spin').onclick=()=>{
    if(moving){stop();dirty();return}
    moving=true;lastTime=performance.now();$('spin').setAttribute('aria-pressed','true');
    $('spin').querySelector('span').textContent='暂停';
    $('spin').querySelector('path').setAttribute('d','M8 5v14m8-14v14');
    schedule();
  };
  $('reset').onclick=()=>{
    stop();tilt=home.slice();resetPick();band=-1;moved();
  };
  $('wire').onclick=()=>{wire=!wire;ground=false;sync();dirty()};
  $('floor').onclick=()=>{ground=!ground;wire=false;sync();dirty()};
  function tab(light){
    stop();ground=false;wire=fallback;probing=light;
    sync();dirty();
  }
  $('make').onclick=()=>tab(false);
  $('inspect').onclick=$('rayLink').onclick=()=>tab(true);
  const stage=$('stage');
  stage.onpointerdown=e=>{
    if(!e.isPrimary)return;
    stop();stage.setPointerCapture(e.pointerId);
    pointer={x:e.clientX,y:e.clientY,tilt:tilt.slice(),id:e.pointerId,drag:false};
  };
  stage.onpointermove=e=>{
    if(e.pointerId!==pointer?.id)return;
    const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
    if(Math.hypot(dx,dy)>4)pointer.drag=true;
    if(!pointer.drag)return;
    const k=158/$('surface').clientWidth;
    tilt=[(pointer.tilt[0]+dx*k)%360,(pointer.tilt[1]+dy*k)%360,pointer.tilt[2]];
    moved();
  };
  stage.onpointerup=e=>{
    if(pointer?.id!==e.pointerId)return;
    if(!pointer.drag&&probing&&!ground){
      const b=$('surface').getBoundingClientRect();
      usePick((e.clientX-b.x)/b.width*grid-.5,(e.clientY-b.y)/b.height*grid-.5);
    }
    pointer=null;dirty();
  };
  stage.onlostpointercapture=()=>pointer=null;
  stage.onkeydown=e=>{
    const arrow={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key];
    if(!arrow)return;
    e.preventDefault();stop();
    if(probing&&!e.shiftKey&&!ground)usePick(pick[0]+arrow[0],pick[1]+arrow[1]);
    else{tilt[0]=(tilt[0]+arrow[0]*4)%360;tilt[1]=(tilt[1]+arrow[1]*4)%360;moved()}
  };
  const letter=$('letter'),viewer=$('viewer');
  function recipe(){
    return {
      title:$('title').value.trim(),to:$('to').value,message:$('message').value,from:$('from').value,
      cut:library[cut].cut,color:color(),light:lights[mode],tilt:tilt.map(x=>+x.toFixed(5))
    };
  }
  $('write').onclick=()=>{
    stop();ground=false;wire=fallback;sync();dirty();
    $('notice').textContent='';letter.showModal();
  };
  document.querySelectorAll('dialog .close').forEach(b=>b.onclick=()=>b.closest('dialog').close());
  function file(kind){
    const cfg=recipe();
    try{
      const html=window.giftHTML(cfg,mesh());
      if(kind==='preview'){
        viewer.querySelector('iframe').srcdoc=html;viewer.showModal();
        return;
      }
      const exported=kind==='html'?html:JSON.stringify(cfg,null,2)+'\n';
      const type=kind==='html'?'text/html':'application/json';
      const url=URL.createObjectURL(new Blob([exported],{type:type+';charset=utf-8'}));
      const a=document.createElement('a');
      a.href=url;a.download=(cfg.title||names[cut]).replace(/[\\/:*?"<>|]/g,'_')+'.'+kind;
      a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
      $('notice').textContent=kind==='html'?'送人只需要这个 HTML 文件。':'配方也含有信件，请自行保管。';
    }catch(e){$('notice').textContent=e.message}
  }
  $('note').onsubmit=e=>{e.preventDefault();file('html')};
  $('openGift').onclick=()=>file('preview');
  $('json').onclick=()=>file('json');
  viewer.onclose=()=>{viewer.querySelector('iframe').removeAttribute('srcdoc');dirty()};
  window.addEventListener('resize',()=>{sync();dirty()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)dirty()});
  // A second README link in the same tab changes only the fragment.
  // Reset the camera and sample together without reloading the letter form.
  function openView(){
    const view=location.hash.slice(1), spectrum=view==='spectrum';
    if(view && !Object.hasOwn(library,view) &&
       !['spectrum','floor','blue','rose','ray','next'].includes(view) && cut)return;
    stop();
    cut=spectrum?'tide':Object.hasOwn(library,view)?view:view==='rose'?'lantern':'five';
    shade=view==='blue'?3:view==='rose'?1:view==='lantern'?5:0;
    mode=spectrum?2:cut==='lantern'?1:4;
    tilt=cut==='lantern'?[0,-4,0]:home.slice();
    pose=turn(front,...tilt);
    wire=fallback||view==='lantern';
    ground=!fallback&&(spectrum||view==='floor');
    probing=view==='ray'||view==='next';
    resetPick();band=-1;
    if(view==='next'){shifted=true;pick[0]++}
    sync();dirty();
  }
  window.addEventListener('hashchange',openView);
  openView();
  createGL($('stone'),fail).then(driver=>{renderer=driver;dirty()}).catch(e=>{console.error(e);fail()});
})();

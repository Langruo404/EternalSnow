function turn(basis,x,y,z=0) {
  function pair(a,b,angle){
    const r=angle*Math.PI/180;
    return [a*Math.cos(r)-b*Math.sin(r),a*Math.sin(r)+b*Math.cos(r)];
  }
  return basis.map(([i,j,k])=>{
    [i,j]=pair(i,j,z);[j,k]=pair(j,k,y);[k,i]=pair(k,i,x);
    return [i,j,k];
  });
}
const front=[[1,0,0],[0,1,0],[0,0,1]],home=turn(front,...@tilt@);
const stone=$('#stone'), gift=$('#gift'), letter=$('#letter'), panel=$('#settings'),
  poster=$('#poster'), proxy=$('#proxy'), status=$('small'), reduced=matchMedia('(prefers-reduced-motion: reduce)');
let scene=@scene@,holder=@holder@,zoomGoal=1,zoomRAF=0;
let canvas=$('canvas'),pose=home,mode=@mode@,zoom=1,spin=null,device=null,loading=false,unavailable=false;
let active=false,busy=false,raf=0,wake=0,nextTime=0,dirty=false,settle=0,sample=0;
let measuring=0,measureStart=0,revision=0,fallback=false,notice=0,visible=true;
const touches=new Map();
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const canDraw=()=>active && visible && !document.hidden && !unavailable;
const currentLights=lightBlocks.slice();
const homeView=()=>!scene && !holder && pose===home && !spin && currentLights[mode]===lightBlocks[mode];
const baked=()=>POSTERS[mode]?.startsWith('data:image/webp');
const onPoster=()=>unavailable || (baked() && homeView() && zoom===1);
const settingsKey='eternal-snow.studio.fps';
const hasLetter=[...letter.querySelectorAll('p')].some(p=>p.textContent.trim());
$('#reread').hidden=!hasLetter;
if(Array.from($('h1').textContent).length>12)gift.classList.add('long-title');
const fillKey='eternal-snow.studio.fill.';
const levels=Array($('#scenes').children.length).fill(0);
let tableLight=1;
const slider=$('#brightness');
let fps=0,advised=60,refresh=60,lastRate=0,lastRender=0;
let untilReview=8,frameCost=12,liveSize=0,stillSize=0;
let costs=[],intervals=[],probed=false,lastProbe=0,displaySamples=[],probeRAF=0;
try {
  for(let i=1;i<levels.length;i++){
    const value=Number(localStorage.getItem(fillKey+i) ?? localStorage.getItem('personal-gem.fill.'+i));
    if(Number.isInteger(value) && Math.abs(value)<=100)levels[i]=value;
  }
  const pref=Number(localStorage.getItem(settingsKey) ?? localStorage.getItem('personal-gem.fps'));
  if([24,30,60,120].includes(pref))fps=pref;
} catch {}
function ui(){
  for(const b of $('#rates').children)b.setAttribute('aria-pressed',Number(b.dataset.fps)===fps);
  $('#rate').textContent=lastRate?lastRate+' FPS':'';
  $('#advice').textContent=unavailable?'当前仅支持静态欣赏':measuring?'测速中…':probed?
    '推荐 '+advised+' 帧':'转动时自动测速';
  $('#measure').disabled=!!measuring || unavailable;
  $('#details').textContent=device ? [device.name,probed?refresh+' Hz':'',lastRender?lastRender+' px':''].filter(Boolean).join(' · '):
    (unavailable?'静态预览':onPoster()?'正面使用预渲染图':'正在准备切面…');
}
function inform(message,ms=1500){
  clearTimeout(notice);
  status.textContent=message;
  if(ms)notice=setTimeout(()=>status.textContent='',ms);
}
function loadPoster(){
  if(poster.dataset.mode!==String(mode)){
    poster.src=POSTERS[mode];
    poster.dataset.mode=mode;
  }
  poster.hidden=false;
}
function showPoster(){
  if(!POSTERS[mode] || (!baked() && !unavailable))return;
  loadPoster();
  canvas.hidden=true;
  // The cached image contains both the gem and the floor. Isolate its opaque
  // part while the GPU starts, or for devices with no 3D context.
  proxy.hidden=zoom===1;
  // A vector fallback contains no floor to preserve behind the zoomed image.
  if(!proxy.hidden && !baked())poster.hidden=true;
  if(!proxy.hidden && proxy.dataset.mode!==String(mode)){
    proxy.src=poster.src;
    proxy.dataset.mode=mode;
  }
}
function togglePanel(open){
  if(open){openTray();editLights(false);}
  panel.hidden=!open;
  $('#tune').setAttribute('aria-expanded',open);
  if(open)ui();
}
$('#tune').onclick=()=>togglePanel(panel.hidden);
$('#rates').onclick=e=>{
  if(e.target.dataset.fps==null)return;
  fps=Number(e.target.dataset.fps);
  try{localStorage.setItem(settingsKey,String(fps))}catch{}
  nextTime=0;ui();
};
function spinUI(){
  $('#rock').setAttribute('aria-pressed',!!spin?.rock);
  const btn=$('#auto'),rotating=!!spin && !spin.rock;
  btn.setAttribute('aria-pressed',rotating);
  btn.setAttribute('aria-label',rotating?'暂停':'自动旋转');
  const [go,pause]=btn.querySelectorAll('path');
  go.toggleAttribute('hidden',rotating);pause.toggleAttribute('hidden',!rotating);
}
function stop(){
  spin=null;spinUI();lastRate=lastProbe=0;intervals.length=0;
}
const landscape=()=>matchMedia('(max-height:670px) and (orientation:landscape)').matches;
function closeDistance(){
  const width=stone.clientWidth;
  const room=landscape()?gift.clientHeight*.52:$('footer').offsetTop-gift.clientHeight*.493-12;
  return clamp(Math.min(gift.clientWidth*1.03/width,room/(width*(holder?.49:.46))),1.08,1.46);
}
function positionStone(){
  // The camera dollies towards the cut, never towards the receiving surface.
  // Only the invisible pointer target (and the static fallback) use CSS scale.
  const y=gift.clientHeight*.493,radius=stone.clientWidth*zoom*(holder?.49:.46);
  const header=$('header');
  gift.classList.toggle('enlarged',!landscape() && y-radius<header.offsetTop+header.offsetHeight+12);
  gift.classList.toggle('tight',!landscape() && y+radius>$('footer').offsetTop-74);
  stone.style.setProperty('--scale',zoom);
}
function setZoom(value,animate=false){
  cancelAnimationFrame(zoomRAF);zoomRAF=0;
  const from=zoom;
  zoomGoal=clamp(value,1,1.78);
  if(zoomGoal<1.015)zoomGoal=1;
  $('#plus').toggleAttribute('hidden',zoomGoal>1);
  $('#zoom').setAttribute('aria-pressed',zoomGoal>1);
  $('#zoom').setAttribute('aria-label',$('#zoom').title=zoomGoal>1?'缩小':'放大');
  const start=performance.now();
  function move(now){
    const t=Math.min(1,Math.max(0,(now-start)/290));
    zoom=t===1?zoomGoal:from+(zoomGoal-from)*t*t*(3-2*t);
    zoomRAF=t<1?requestAnimationFrame(move):0;
    positionStone();
    if(unavailable || (!device && homeView()))showPoster();
    if(!unavailable)request();
  }
  if(animate && !reduced.matches && zoomGoal!==from)zoomRAF=requestAnimationFrame(move);
  else move(start+290);
}
function cancel(){
  clearTimeout(wake);cancelAnimationFrame(raf);
  raf=wake=nextTime=0;
}
function suspend(){
  touches.clear();stop();cancel();
  if(zoomRAF){
    cancelAnimationFrame(zoomRAF);zoomRAF=0;zoom=zoomGoal;
  }
  cancelAnimationFrame(probeRAF);probeRAF=measuring=0;
  revision++;
  dirty=false;sample=0;settle=0;
}
function resume(){
  if(!canDraw())return;
  positionStone();
  if(onPoster())showPoster();
  else request();
}
function reset(){
  suspend();pose=holder===1?gripHome:home;setZoom(1);
  if(!unavailable)inform('');
  ui();
}
function probeDisplay(){
  if(probeRAF || !canDraw())return;
  displaySamples=[];
  let prev=0;
  function tick(now){
    if(prev && now>prev)displaySamples.push(now-prev);
    prev=now;
    if(displaySamples.length<18){probeRAF=requestAnimationFrame(tick);return;}
    probeRAF=0;
    const ms=displaySamples.sort((a,b)=>a-b)[3];
    refresh=[24,30,50,60,75,90,120,144,165,240].reduce((a,b)=>
      Math.abs(b-1000/ms)<Math.abs(a-1000/ms)?b:a);
    if(probed)evaluateBudget();
  }
  probeRAF=requestAnimationFrame(tick);
}
function targetSize(){
  return Math.round(clamp(stone.clientWidth*devicePixelRatio,320,896)/16)*16;
}
function evaluateBudget(){
  if(!costs.length)return;
  const sorted=[...costs].sort((x,y)=>x-y);
  frameCost=sorted[Math.floor(sorted.length*.75)];
  // Time one completed frame at a fixed reference size. Leave headroom for presentation.
  const possible=Math.min(refresh,900/Math.max(frameCost,1));
  // Prefer even display cadence. 50 and 90 are native refresh options only.
  const caps=[120,60,30,24];
  if(refresh===90 || refresh===50)caps.unshift(refresh);
  const pick=caps.find(rate=>rate<=possible+1) || 24;
  // Hysteresis avoids jumping between two caps at the edge of the frame budget.
  if(!probed || measuring || refresh<advised || possible<advised*.90 ||
     (pick>advised && (possible>=pick*1.05 || refresh===pick)))advised=pick;
  probed=true;
  if(!panel.hidden)ui();
}
function track(cost,size,now){
  const reference=targetSize();
  // 2 ms covers fixed overhead (submission and the photon pass).
  costs.push(2+Math.max(0,cost-2)*(reference/size)**2);
  if(costs.length>30)costs.shift();
  if(--untilReview<=0){
    untilReview=20;evaluateBudget();
  }
  if(lastProbe && now-lastProbe<300){
    intervals.push(now-lastProbe);
    if(intervals.length>25)intervals.shift();
    if(intervals.length>=5){
      lastRate=Math.round(1000*intervals.length/intervals.reduce((a,b)=>a+b));
      if(!panel.hidden)ui();
    }
  }
  lastProbe=now;
}
function movingSize(){
  const ideal=targetSize();
  if(!probed || measuring)return Math.min(ideal,640);
  const budget=800/Math.min(refresh,fps||advised);
  const wanted=clamp(Math.round(ideal*Math.sqrt(budget/frameCost)/32)*32,192,ideal);
  if(!liveSize || liveSize>ideal || Math.abs(wanted-liveSize)>liveSize*.1)liveSize=wanted;
  return liveSize;
}
function request(immediate=true){
  if(nextTime===settle)nextTime=0;
  revision++;sample=0;settle=performance.now()+145;
  if(onPoster() && !measuring){cancel();dirty=false;showPoster();return;}
  dirty=true;
  if(immediate && wake){clearTimeout(wake);wake=0;}
  schedule();
}
function fail(error){
  console.warn('Eternal Snow',error);
  device=null;busy=loading=false;
  const fresh=document.createElement('canvas');
  fresh.hidden=true;canvas.replaceWith(fresh);canvas=fresh;
  showPoster();
  if(!fallback){
    fallback=true;
    if(canDraw())request();
    return;
  }
  suspend();unavailable=true;pose=home;
  selectScene(0,0);showPoster();
  openTray();$('#surface').disabled=$('#mount').disabled=true;
  $('#auto').disabled=$('#rock').disabled=true;
  $('#restore').hidden=true;
  for(const label of editor.querySelectorAll('label'))label.hidden=true;
  editLights(false);
  inform(baked()?'此设备可切换光源、放大欣赏':'此设备显示静态切面示意图',0);ui();
}
async function init(){
  if(loading)return;
  loading=true;
  const current=canvas;
  const delayed=setTimeout(()=>{if(canDraw())inform('正在准备…',0)},320);
  try{
    const lost=()=>{if(canvas===current)fail('GPU context lost')};
    const driver=await (fallback?createGL:renderer)(current,lost);
    if(current!==canvas)return;
    device=driver;driver.firstFrame=true;loading=false;inform('');
    fallback=driver.name==='WebGL 2';
    ui();schedule();
  }catch(err){if(current===canvas)fail(err)}
  finally{clearTimeout(delayed)}
}
function schedule(){
  if(!canDraw() || raf || wake || busy || loading || (!spin && !dirty && !measuring))return;
  if(!device){init();return;}
  const delay=nextTime-performance.now()-1000/refresh;
  if(delay>8)wake=setTimeout(()=>{wake=0;schedule()},delay);
  else raf=requestAnimationFrame(frame);
}
async function frame(now){
  raf=0;
  if(!canDraw() || busy || !device)return;
  if(!measuring && now<nextTime-1){schedule();return;}
  if(spin){
    if(!spin.start)spin.start=now;
    const angle=spin.rock?4*Math.sin((now-spin.start)*Math.PI/2600):Math.min(360,(now-spin.start)*.012);
    if(angle>=360)pose=spin.from;
    else if(holder===1){
      const [flip,swing,twist]=gripAngles(spin.from);
      pose=gripPose([flip+angle,swing,twist]);
    }else pose=turn(spin.from,angle,0);
    if(angle>=360){stop();request();return;}
    sample=0;settle=now+145;
  }
  const refine=!measuring && !spin && now>=settle;
  const step=1000/(fps||advised);
  nextTime=refine || measuring ? 0 : (nextTime && now-nextTime<step?nextTime:now)+step;
  if(!refine)sample=0;
  const basePixels=stone.clientWidth*Math.max(1.55,devicePixelRatio);
  if(refine && !sample){
    // A slow motion frame must not turn a close inspection into a 384px
    // enlargement. Keep a floor tied to the apparent size of the foreground.
    const qualityFloor=clamp(Math.ceil(stone.clientWidth*zoom*2.4),384,1024);
    const budget=probed?clamp(Math.floor(targetSize()*Math.sqrt(95/frameCost)),qualityFloor,1536):1536;
    stillSize=Math.min(budget,Math.ceil(basePixels*zoom));
  }
  const size=refine?stillSize:movingSize();
  // The settled table has one pixel grid, regardless of the foreground budget.
  const view=Math.min(device.limit,refine?Math.min(3072,2*Math.ceil(basePixels)):Math.min(2048,2*size));
  const token=revision, driver=device, start=performance.now(),test=measuring>0;
  busy=true;dirty=false;
  try{
    // Only the tweezers need space beyond the central square.
    const reach=holder===1?clamp(.54+gift.clientWidth/(4*stone.clientWidth),1,1.85):1;
    const width=Math.min(driver.limit,Math.round(view*reach));
    canvas.style.width=200*width/view+'%';
    if(holder===1)canvas.style.setProperty('--square',100*view/width+'%');
    const frontOnly=baked() && homeView() && !test && zoom>1;
    // A settled map belongs to the pose, light and support. Moving the
    // foreground camera alone cannot change any of its photon landings.
    const last=driver.floor,lights=currentLights[mode];
    const reuseFloor=!spin && !test && last?.pose===pose && last.mode===mode && last.lights===lights &&
      last.scene===scene && last.holder===holder;
    if(!sample && !frontOnly && !reuseFloor)
      driver.floor=refine?{pose,mode,scene,holder,lights}:null;
    const pending=driver.draw({pose,mode,scene,holder,size,view,width,sample,refine,
      zoom,frontOnly,reuseFloor,tableLight,lights});
    if(frontOnly)loadPoster();else poster.hidden=true;
    canvas.hidden=false;proxy.hidden=true;
    await pending;
  }catch(e){if(driver===device)fail(e);return;}
  if(driver!==device)return;
  busy=false;
  if(!canDraw())return;
  lastRender=size;
  if(!refine && (spin || test || now<settle)){
    if(!probeRAF && !displaySamples.length)probeDisplay();
    if((!test || measuring>3) && !driver.firstFrame)track(performance.now()-start,size,now);
    driver.firstFrame=false;
  }
  if(test && measuring){
    // An idle adapter can take over a second to regain its steady throughput.
    // Only the recent samples count. Bound the probe on slower devices.
    if(measuring===1)measureStart=start;
    measuring++;
    const elapsed=performance.now()-measureStart;
    if((elapsed>=2250 && measuring>=22) || elapsed>=3000){
      costs=costs.slice(-18);
      measuring=0;
      evaluateBudget();lastRate=lastProbe=0;intervals.length=0;
      if(onPoster())showPoster();else request();
      ui();
    }
  }else if(token===revision && !spin && !measuring){
    if(refine)sample++;
    if(sample<5){
      dirty=true;
      if(!refine && performance.now()<settle)nextTime=settle;
    }else{sample=nextTime=0;lastRate=lastProbe=0;intervals.length=0;ui();}
  }
  schedule();
}
$('#measure').onclick=()=>{
  stop();cancel();costs=[];untilReview=8;measuring=1;revision++;sample=0;
  probeDisplay();ui();schedule();
};
function interruptTest(){
  if(measuring){measuring=0;ui();request();}
}
function play(rock){
  interruptTest();
  if(spin?.rock===rock)stop();else spin={from:pose,start:0,rock};
  spinUI();request();
}
$('#auto').onclick=()=>play(false);
$('#rock').onclick=()=>play(true);
$('#zoom').onclick=()=>setZoom(zoomGoal>1?1:closeDistance(),true);
$('#reset').onclick=reset;
let lastRig=rigs[mode]?mode:4;
const styles=[...$('#lights').children];
const editor=$('#lightPanel'),controls=[...editor.querySelectorAll('input')];
const defaults={rotation:0,spread:1,gain:1,fill:1};
const tuning=rigs.map(()=>({...defaults}));
// The order of the buttons is also the order used by the next-light shortcut.
const styleMode=button=>button.id==='multi'?lastRig:Number(button.dataset.mode);
function updateLights(){
  gift.dataset.mode=mode;
  for(const b of styles)b.setAttribute('aria-pressed',styleMode(b)===mode);
  for(const b of $('#rigs').children)b.setAttribute('aria-pressed',Number(b.dataset.mode)===lastRig);
  $('#six').toggleAttribute('hidden',lastRig!==3);
  $('#eight').toggleAttribute('hidden',lastRig!==4);
  const options=tuning[lastRig];
  for(const input of controls){
    const angle=input.id==='rotation';
    input.value=Math.round(options[input.id]*(angle?1:100));
    input.style.setProperty('--fraction',100*(input.value-input.min)/(input.max-input.min)+'%');
    input.nextElementSibling.value=input.value+(angle?'°':'%');
  }
  const {dx,dy}=keyLight(mode,currentLights[mode]);
  stone.style.setProperty('--key-gain',Math.min(1,options.gain));
  stone.style.setProperty('--light-x',(50-10*dx)+'%');
  stone.style.setProperty('--light-y',(50+10*dy)+'%');
}
function editLights(open){
  if(open){openTray();togglePanel(false);}
  editor.hidden=!open;
  gift.classList.toggle('editing',open);
  $('#adjust').setAttribute('aria-expanded',open);
  $('#multi').setAttribute('aria-expanded',open);
  positionStone();
}
function chooseLight(next,open=false){
  openTray();mode=next;
  if(rigs[mode])lastRig=mode;
  if(editor.hidden===open)editLights(open);
  updateLights();
  request();
}
$('#lights').onclick=e=>{
  const btn=e.target.closest('button');
  if(!btn)return;
  const toggle=btn.id==='multi' && mode===lastRig;
  chooseLight(styleMode(btn),toggle && editor.hidden);
};
$('#compare').onclick=()=>{
  interruptTest();if(spin)stop();
  const index=styles.findIndex(b=>styleMode(b)===mode);
  chooseLight(styleMode(styles[(index+1)%styles.length]));
};
$('#adjust').onclick=()=>chooseLight(lastRig,editor.hidden);
$('#rigs').onclick=e=>{
  const btn=e.target.closest('button');
  if(btn)chooseLight(Number(btn.dataset.mode),true);
};
function tuneLight(){
  const options=tuning[lastRig];
  const original=Object.keys(defaults).every(key=>options[key]===defaults[key]);
  currentLights[lastRig]=original?lightBlocks[lastRig]:packLights(rigs[lastRig],options);
  updateLights();request();
}
editor.oninput=e=>{
  const input=e.target;
  tuning[lastRig][input.id]=Number(input.value)/(input.id==='rotation'?1:100);
  tuneLight();
};
$('#restore').onclick=()=>{
  tuning[lastRig]={...defaults};
  tuneLight();
};
const main=$('main');
function decorate(){
  if(active && scene)main.dataset.scene=scene;
  else delete main.dataset.scene;
  if(active && holder)main.dataset.holder=holder;
  else delete main.dataset.holder;
  updateFill();
}
function updateFill(){
  const surface=active?scene:0;
  const level=levels[surface];
  slider.value=level;
  $('#tableFill').hidden=!surface;
  // Paper is a reflector, not a light table. Start below the white point
  // and leave room for positive fill, including on the reflected paths.
  const gain=2**(level/(level<0?25:50));
  tableLight=(surface===1?.60:1)*gain;
  // Compress display highlights towards white instead of clipping them.
  const transmission=Math.sqrt(Math.min(tableLight,1/tableLight));
  const veil=$('#backlight');
  veil.style.background=tableLight>1?'white':'black';
  veil.style.opacity=1-transmission;
  const tone=[0,.94,.35,.84,.90,.75][surface]*transmission+(tableLight>1?1-transmission:0);
  main.classList.toggle('light',tone>.55);
  main.classList.toggle('dim',!!surface && tone<=.55);
  slider.setAttribute('aria-valuetext',level?Math.round(gain*100)+'%':'原亮度');
}
function adjustFill(){
  if(!scene)return;
  levels[scene]=slider.valueAsNumber;
  updateFill();
  interruptTest();
  request();
}
function saveFill(){
  if(scene)try{localStorage.setItem(fillKey+scene,String(levels[scene]))}catch{}
}
slider.oninput=adjustFill;
slider.onchange=saveFill;
$('#restoreFill').onclick=()=>{
  slider.value=0;adjustFill();saveFill();
};
function selectScene(surface,grip){
  if(unavailable && (surface || grip))return;
  if(surface===scene && holder===grip)return;
  const changeGrip=holder!==grip;
  if(changeGrip && spin)stop();
  interruptTest();
  scene=surface;holder=grip;
  if(changeGrip){
    if(holder===1){
      if(pose===home)pose=gripHome;
      else if(!Object.values(viewpoints).includes(pose))pose=gripPose(gripAngles(pose));
    }else if(pose===gripHome)pose=home;
  }
  decorate();
  selectOption($('#surface'),$('#scenes'),scene);
  selectOption($('#mount'),$('#holders'),holder);
  showAngle();
  positionStone();
  request();
}
$('#scenes').onclick=e=>{
  const btn=e.target.closest('button');
  if(btn)selectScene(Number(btn.dataset.scene),holder);
};
$('#holders').onclick=e=>{
  const btn=e.target.closest('button');
  if(btn)selectScene(scene,Number(btn.dataset.holder));
};
// A recipe may start rotated or upside down. Keep the handle within reach
// on pickup and reset, restoring the authored angle when the tool is put down.
const [homeFlip,homeSwing,homeTwist]=gripAngles(home);
const gripHome=Math.abs(homeSwing)<=32 && Math.abs(homeTwist+6)<=20
  ? home : gripPose([homeFlip,homeSwing,-6]);
const crown=Math.abs(homeFlip)<20 && Math.abs(homeSwing)<20?gripHome:gripPose([-5,-4,-6]);
const viewpoints={'-5':crown,90:gripPose([90,-4,-6]),175:gripPose([175,-4,-6])};
$('#angles').onclick=e=>{
  const btn=e.target.closest('button');
  if(!btn)return;
  stop();interruptTest();
  pose=viewpoints[btn.dataset.angle];showAngle();
  request();
};
function rotate(dx,dy,roll=0){
  if(unavailable)return;
  interruptTest();if(spin)stop();pose=holder===1?wrist(pose,dx,dy,roll):turn(pose,dx,dy,roll);
  request();
}
let lastTap=null,down=null;
function distance(){
  const [a,b]=touches.values();
  return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
}
stone.onpointerdown=e=>{
  if(e.button!==0 || touches.size>=2)return;
  interruptTest();
  if(spin){stop();request();}
  stone.setPointerCapture(e.pointerId);
  touches.set(e.pointerId,e);
  down=touches.size===1?e:null;
};
stone.onpointermove=e=>{
  const prev=touches.get(e.pointerId);
  if(!prev)return;
  if(down && prev===down && Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)<3)return;
  const before=touches.size>1?distance():0;
  touches.set(e.pointerId,e);
  if(before){setZoom(zoom*distance()/before);return;}
  const scale=160/stone.clientWidth/zoom;
  if(prev.clientX!==e.clientX || prev.clientY!==e.clientY)
    rotate((e.clientX-prev.clientX)*scale,(e.clientY-prev.clientY)*scale);
};
stone.onpointerup=e=>{
  if(down && e.timeStamp-down.timeStamp<300 && Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)<6){
    if(lastTap && e.timeStamp-lastTap.timeStamp<340 && Math.hypot(e.clientX-lastTap.clientX,e.clientY-lastTap.clientY)<28){
      $('#zoom').click();lastTap=null;
    }else lastTap=e;
  }
  touches.delete(e.pointerId);down=null;
};
stone.onlostpointercapture=e=>touches.delete(e.pointerId);
stone.addEventListener('wheel',e=>{
  openTray();e.preventDefault();setZoom(zoom*Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-120,120)*.0028));
},{passive:false});
window.addEventListener('keydown',e=>{
  if(!active || e.ctrlKey || e.metaKey || e.altKey)return;
  if(e.code==='KeyC'){
    if(!e.repeat)$('#compare').click();
    return;
  }
  if(e.target.type==='range' && e.key.startsWith('Arrow'))return;
  if(/^[1-6]$/.test(e.key))$('#scenes').children[Number(e.key)-1].click();
  else if(/^[7-9]$/.test(e.key))$('#holders').children[Number(e.key)-7].click();
  else if(e.key==='Escape'){
    if(current){const trigger=current;openTray();trigger.focus();}
    else if(!editor.hidden){editLights(false);$('#adjust').focus();}
    else if(!panel.hidden){togglePanel(false);$('#tune').focus();}
    else if(gift.classList.contains('quiet'))setQuiet(false);
    else if(zoomGoal>1)setZoom(1,true);
    else if(hasLetter)$('#reread').click();
  }else if(e.key.startsWith('Arrow') || ['KeyQ','KeyE'].includes(e.code)){
    e.preventDefault();
    if(current && trayFor(current).contains(e.target) && e.key.startsWith('Arrow')){
      const row=current.id==='surface'?$('#scenes'):trayFor(current);
      const options=[...row.querySelectorAll('button')];
      const step=e.key==='ArrowLeft' || e.key==='ArrowUp'?-1:1;
      options[(options.indexOf(e.target)+step+options.length)%options.length].focus();
      return;
    }
    openTray();const s=e.shiftKey?10:2;
    rotate(s*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),
           s*((e.key==='ArrowDown')-(e.key==='ArrowUp')),s*((e.code==='KeyQ')-(e.code==='KeyE')));
  }else if(e.code==='Space' && e.target===stone){
    e.preventDefault();if(!e.repeat)$('#auto').click();
  }
});
let opening=false;
letter.onclick=async()=>{
  if(opening || active)return;
  opening=true;
  if(!reduced.matches)await letter.animate([{opacity:1},{opacity:0}],{duration:330}).finished;
  letter.hidden=true;gift.hidden=false;active=true;opening=false;decorate();
  positionStone();
  stone.focus({preventScroll:true});
  resume();
};
$('#reread').onclick=()=>{
  if(!hasLetter)return;
  active=false;editLights(false);decorate();suspend();setQuiet(false);gift.hidden=true;letter.hidden=false;
  if(!reduced.matches)letter.animate([{opacity:0},{opacity:1}],{duration:330});
  $('#open span').textContent='返回宝石';
  $('#open').setAttribute('aria-label','返回宝石');$('#open').focus({preventScroll:true});
};
document.addEventListener('visibilitychange',()=>document.hidden?suspend():resume());
window.addEventListener('pagehide',suspend);
window.addEventListener('pageshow',resume);
new IntersectionObserver(([e])=>{visible=e.isIntersecting;if(visible)resume();else suspend()}).observe(stone);
new ResizeObserver(()=>{
  if(!active)return;
  positionStone();
  if(!onPoster())request(false);
}).observe(gift);
if(holder===1)pose=gripHome;
installMenu();updateLights();if(onPoster())showPoster();ui();
if(!hasLetter || location.hash==='#gem'){
  letter.hidden=true;gift.hidden=false;active=true;decorate();resume();
}

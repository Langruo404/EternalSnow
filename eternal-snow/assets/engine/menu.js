// A tap leaves the choices open for comparison. Sliding directly from a
// selector to an option performs a single change and closes the row.
const selectors=[...document.querySelectorAll('#display [aria-controls]')];
const trayFor=button=>document.getElementById(button.getAttribute('aria-controls'));
let current=null;
function openTray(button=null){
  if(current===button)return;
  if(current){
    current.setAttribute('aria-expanded','false');
    trayFor(current).hidden=true;
  }
  current=button;
  if(current){
    togglePanel(false);editLights(false);
    current.setAttribute('aria-expanded','true');
    trayFor(current).hidden=false;
    if(current.id==='mount')showAngle();
  }
}
function showAngle(){
  for(const b of $('#angles').children){
    const selected=!spin && pose===viewpoints[b.dataset.angle];
    b.setAttribute('aria-pressed',selected);
  }
}
function selectOption(button,group,value){
  const option=group.children[value];
  for(const b of group.children)b.setAttribute('aria-pressed',b===option);
  if(button.id!=='surface')button.replaceChildren(option.firstElementChild.cloneNode(true));
  button.title=button.dataset.label+' · '+option.title;
  button.setAttribute('aria-label',button.title);
}
function setQuiet(value){
  openTray();
  togglePanel(false);editLights(false);
  gift.classList.toggle('quiet',value);
  if(value)stone.focus({preventScroll:true});
}
function installMenu(){
  for(const b of document.querySelectorAll('.choices button'))b.title=b.getAttribute('aria-label');
  for(const trigger of selectors){
    trigger.dataset.label=trigger.getAttribute('aria-label');
    const tray=trayFor(trigger);
    let press=null;
    function highlight(option){
      press.option?.classList.remove('target');
      press.option=option;
      option?.classList.add('target');
    }
    trigger.oncontextmenu=e=>e.preventDefault();
    trigger.onpointerdown=e=>{
      if(!e.isPrimary || e.button!==0)return;
      press={id:e.pointerId,open:current===trigger,x:e.clientX,y:e.clientY};
      trigger.setPointerCapture(e.pointerId);
      openTray(trigger);
    };
    trigger.onpointermove=e=>{
      if(press?.id!==e.pointerId || current!==trigger)return;
      if(Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)press.moved=true;
      const b=document.elementFromPoint(e.clientX,e.clientY)?.closest('button');
      highlight(b && !b.disabled && tray.contains(b)?b:null);
    };
    trigger.onpointerup=e=>{
      if(press?.id!==e.pointerId)return;
      trigger.onpointermove(e);
      const {option,open,moved}=press;
      highlight(null);press=null;
      if(current!==trigger)return;
      if(option)option.click();
      if(option || open || moved)openTray();
    };
    trigger.onlostpointercapture=e=>{
      if(press?.id!==e.pointerId)return;
      highlight(null);press=null;
      if(trigger===current)openTray();
    };
    trigger.onclick=e=>{
      // Keyboard and assistive activation have no preceding pointer gesture.
      if(e.detail!==0)return;
      openTray(current===trigger?null:trigger);
      if(current)(tray.querySelector('[aria-pressed=true]') || tray.querySelector('button'))?.focus();
    };
  }
  selectOption($('#surface'),$('#scenes'),scene);
  selectOption($('#mount'),$('#holders'),holder);

  let blank=null;
  document.addEventListener('pointerdown',e=>{
    blank=e.target===gift && !current && panel.hidden && editor.hidden && e.button===0?e:null;
    if(!e.target.closest('.choices,#display [aria-controls]'))openTray();
    if(!editor.hidden && !e.target.closest('#lightPanel,#tools,#lights,#stone'))editLights(false);
    if(!panel.hidden && !panel.contains(e.target) && !$('#tune').contains(e.target))togglePanel(false);
  },true);
  gift.addEventListener('pointerup',e=>{
    if(e.target===gift && blank?.pointerId===e.pointerId &&
       Math.hypot(e.clientX-blank.clientX,e.clientY-blank.clientY)<7)
      setQuiet(!gift.classList.contains('quiet'));
    blank=null;
  });
  gift.addEventListener('focusin',e=>{
    if(e.target!==stone)gift.classList.remove('quiet');
    if(current && e.target!==current && !trayFor(current).contains(e.target))openTray();
  });
  $('#tools').addEventListener('click',e=>{
    if(e.target.closest('button:not([aria-controls])'))openTray();
  });
}

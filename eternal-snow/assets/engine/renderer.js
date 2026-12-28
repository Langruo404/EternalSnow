// The same camera, optical tables and sampling pattern drive both backends.
const SHADERS=@shaders@, CUTS=@cut@, POSTERS=@posters@;
const TABLES=CUTS[0], HULL=TABLES.hull;
const jitter=[[0,0,0,0],[-.33,.16,.011,.017],[.33,-.16,-.011,-.017],
              [.16,.33,.017,-.011],[-.16,-.33,-.017,.011]];
const materials=@materials@, absorb=materials[0][1];
const floorSize=448;
const maxPhotons=3*131072;
// The same ceiling for motion, stationary samples and baked front views.
const maxHits=64;
const bytes=name=>Uint8Array.fromBase64 ? Uint8Array.fromBase64(TABLES[name]) :
  Uint8Array.from(atob(TABLES[name]),c=>c.charCodeAt(0));
// Equirectangular radiance. Paint the panels once at startup. Both shaders
// decode each channel as 64 * s^4. Azimuth and elevation below are in degrees.
function environment(){
  const w=1024,h=512,pixels=new Uint8Array(w*h*3);
  const encode=x=>Math.min(255,Math.round(255*Math.sqrt(Math.sqrt(x/64))));
  const ramp=x=>Math.min(1,Math.max(0,x));
  for(let y=0;y<h;y++){
    const elevation=(y+.5)*180/h-90;
    const ambient=.013+.09*ramp((elevation+65)/102)+.033*Math.cos(elevation*.15);
    const base=encode(Math.max(.012,ambient));
    pixels.fill(base,3*y*w,3*(y+1)*w);
  }
  // Slant the edges slightly so the bands cross both the table and kite facets.
  function panel(az,el,width,height,power,slope=0,warmth=0){
    const xRadius=width*w/720,yRadius=height*h/360;
    const centerY=(el+90)*h/180-.5;
    for(let y=Math.max(0,Math.ceil(centerY-yRadius));y<=Math.min(h-1,centerY+yRadius);y++){
      const dy=(y-centerY)/yRadius;
      const centerX=(az+180)*w/360-.5+(y-centerY)*slope;
      for(let x=Math.ceil(centerX-xRadius);x<=centerX+xRadius;x++){
        const distance=Math.max(Math.abs(dy),Math.abs(x-centerX)/xRadius);
        const radiance=power*(1-.4*distance*distance)*ramp((1-distance)*16);
        const k=3*(y*w+(x&(w-1)));
        pixels[k]=Math.max(pixels[k],encode(radiance*(1+warmth)));
        pixels[k+1]=Math.max(pixels[k+1],encode(radiance));
        pixels[k+2]=Math.max(pixels[k+2],encode(radiance*(1-warmth)));
      }
    }
  }
  // The key is above the same side as the light casting the floor caustics.
  panel(146,49,48,30,3.7,.45,-.05);
  panel(148,50,8,6,25,.45);
  panel(106,45,6,53,6,.45);
  panel(-31,53,68,23,1.7,-.72,.09);
  panel(-33,39,69,2.8,9,-.72,.1);
  panel(-124,34,17,62,5.5,-.38,-.13);
  panel(-107,30,5,53,2.8,-.38);
  panel(52,29,23,42,4.3,.24,.04);
  panel(11,12,14,48,1.8,.46);
  panel(177,10,48,8,1.4,-.2);
  panel(-58,4,7,40,6,.8);
  panel(48,71,43,4.7,4,-.9);
  panel(-155,68,39,5,3.3,.4);
  // Reflections in the lower half of the light tent.
  panel(-143,-28,56,40,.81,.3,-.09);
  panel(90,-41,57,22,.76,.35,.12);
  panel(-17,-38,33,50,.64,-.42);
  panel(153,-19,9,36,3,-.55);
  return pixels;
}
const rotated=pose=>new Float32Array(HULL.flatMap(([x,y,z,h])=>
  [0,1,2].map(i=>x*pose[0][i]+y*pose[1][i]+z*pose[2][i]).concat(h)));
function photonBudget(refine,mode) {
  const count=refine?maxPhotons:3*8192;
  const radius=refine?(mode===2?8:11):23;
  return {count,radius,energy: .040*(maxPhotons/count)*(121/(radius*radius))};
}
const $=selector=>document.querySelector(selector);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function renderer(canvas,failed) {
  // WebGPU needs a secure context. WebGL also works for ordinary HTTP previews.
  if (navigator.gpu) {
    try {
      const adapter=await navigator.gpu.requestAdapter();
      if (adapter && !adapter.info?.isFallbackAdapter && adapter.info?.architecture!=='swiftshader')
        return await createGPU(canvas,adapter,failed);
    } catch(error) { console.warn('WebGPU',error); }
  }
  return createGL(canvas,failed);
}

struct Frame {
 pose: mat3x3f,
 absorb: vec3f,
 size: f32,
 view: f32,
 depth: u32,
 split: u32,
 mode: u32,
 jitter: vec4f,
 radius: f32,
 energy: f32,
 samples: u32,
 scene: u32,
 holder: u32,
 aspect: f32,
 zoom: f32,
 frontOnly: u32,
 table: vec3f,
 tableLight: f32,
 support: array<vec4f,8>,
 shadow: vec2f,
 upperJaw: vec4f,
 lowerJaw: vec4f,
 ring: vec4f,
 ringCenter: vec4f,
 tint: vec3f,
}
struct Lamp { center:vec4f, peak:vec4f, flux:vec4f }
struct Lights { ambient:vec4f, lights:array<Lamp,8> }
@group(0) @binding(11) var<uniform> rig:Lights;
struct Node { a:vec4f, b:vec4f }
struct Triangle { plane:vec4f, x:vec4f, y:vec4f }
struct Hit { normal:vec3f, t:f32, engraving:bool }
struct Photon { center:vec2f, flux:vec3f }
@group(0) @binding(0) var<uniform> u:Frame;
@group(0) @binding(1) var<storage,read> tree:array<Node>;
@group(0) @binding(2) var<storage,read> faces:array<Triangle>;
@group(0) @binding(3) var<uniform> hull:array<vec4f,COUNT>;
@group(0) @binding(4) var<storage,read_write> rays:array<Photon>;
@group(0) @binding(5) var tent:texture_2d<f32>;
@group(0) @binding(6) var envSampler:sampler;
@group(0) @binding(7) var floorMap:texture_2d<f32>;
@group(0) @binding(8) var clampSampler:sampler;
@group(0) @binding(10) var layers:texture_2d_array<f32>;
@group(0) @binding(9) var<uniform> rotated:array<vec4f,COUNT>;

// The second BVH starts immediately after the full mesh's root subtree.
fn intersect(origin:vec3f, direction:vec3f, inside:bool)->Hit{
 let p=origin*u.pose;
 let d=direction*u.pose;
 var t=100.;
 var n=vec3f(0.);
 var engraving=false;
 if inside {
  var face=0u;
  for(var i=0u;i<COUNTu;i++){
   let f=hull[i];
   let nd=dot(d,f.xyz);
   let h=(f.w-dot(p,f.xyz))/max(nd,.00001);
   if nd>=.00001 && h>=.000012 && h<t {t=h;face=i;}
  }
  n=hull[face].xyz;
  if !ENGRAVED {return Hit(u.pose*n,t,false);}
 }
 let inv=1./select(d,vec3f(1e-9),abs(d)<vec3f(1e-9));
 let split=u.split;
 var node=select(0u,split,inside);
 let end=select(split,arrayLength(&tree),inside);
 let signDir=select(-1.,1.,inside);
 while node<end {
  let box=tree[node];
  let a=(box.a.xyz-p)*inv;
  let b=(box.b.xyz-p)*inv;
  let lo=min(a,b);
  let hi=max(a,b);
  if max(max(lo.x,lo.y),max(lo.z,0.))>min(min(hi.x,hi.y),min(hi.z,t)){
   node=u32(box.b.w);continue;
  }
  node++;
  if box.a.w<0. {continue;}
  let code=u32(box.a.w);
  let first=code/8u;
  for(var i=first;i<first+code%8u;i++){
   let f=faces[i].plane;
   let nd=dot(d,f.xyz);
   if nd*signDir<.00001 {continue;}
   let h=(f.w-dot(p,f.xyz))/nd;
   if h<.000012 || h>=t {continue;}
   let q=vec4f(p+d*h,1.);
   let x=dot(q,faces[i].x);
   let y=dot(q,faces[i].y);
   if min(x,y)>=-.00002 && x+y<=1.00002 {t=h;n=f.xyz;engraving=inside;}
  }
 }
 return Hit(u.pose*n,t,engraving);
}
var<private> seed:u32;
fn rand()->f32{
 seed=seed*1664525u+1013904223u;
 var h=seed;
 h=(h^(h>>16u))*2246822519u;
 h=(h^(h>>13u))*3266489917u;
 return f32(h^(h>>16u))/4294967296.;
}
// A triplet shares its launch ray up to (and including) the first hit.
@group(0) @binding(12) var<storage,read> order:array<u32>;
struct Beam { origin:vec3f, direction:vec3f, power:vec3f, entry:Hit }
fn launch(index:u32)->Beam {
 seed=index;
 let ox=f32(seed*3242174889u)/4294967296.;
 let oy=f32(seed*2447445414u)/4294967296.;
 let dx=rand();
 let dy=rand();
 let key=select(vec2f(.69,-.46),vec2f(-.57,-.54),u.mode==2u);
 let width=select(select(.087,.47,u.mode==1u),.022,u.mode==2u);
 var d=normalize(vec3f(key+(vec2f(dx,dy)-.5)*width,-1.));
 var o=vec3f(ox*2.4-1.2,oy*2.4-1.2,0.)-d*1.6;
 var power=vec3f(u.energy);
 if u.mode>=3u {
   let pick=rand();
   var j=0u;
   while j+1u<u32(rig.ambient.z) && pick>rig.lights[j].peak.w {j++;}
   let lamp=rig.lights[j];
   let axis=normalize(lamp.center.xyz);
   let right=normalize(cross(vec3f(0,1,0),axis));
   let up=cross(axis,right);
   let angle=6.2831853*(dx-.5);
   let radial=lamp.flux.w*sqrt(-log2(max(dy,1e-8)));
   let start=lamp.center.xyz+radial*(cos(angle)*right+sin(angle)*up);
   let aim=2.4*((ox-.5)*right+(oy-.5)*up);
   d=normalize(aim-start);
   o=aim-d*1.6;
   power*=lamp.flux.rgb*sq(sq(dot(d,axis)));
 }
 return Beam(o,d,power,intersect(o,d,false));
}
fn scatter(i:u32,beam:Beam){
 rays[i]=Photon(vec2f(2.),vec3f(0.));
 let channel=i%3u;
 let entry=beam.entry;
 let o=beam.origin;
 var d=beam.direction;
 let n=array(1.589,1.594,1.602)[channel];
 if entry.t>=10. {return;}
 var p=o+entry.t*d;
 d=refract(d,entry.normal,1./n);
 var len=0.;
 for(var k=0;k<7;k++){
  let hit=intersect(p,d,true);
  if hit.t>=10. {return;}
  len+=hit.t;p+=hit.t*d;
  let e=refract(d,-hit.normal,n);
  if dot(e,e)>.1 {
   if e.z<-.02 {
    let s=p+e*((-u.table.x-p.z)/e.z);
    var flux=vec3f(0.);
    flux[channel]=beam.power[channel]*exp(-u.absorb[channel]*len*.78);
    rays[i]=Photon(s.xy/2.12,flux);
   }
   return;
  }
  d=reflect(d,hit.normal);
 }
}

@compute @workgroup_size(64)
fn photons(@builtin(global_invocation_id) id:vec3u){
 scatter(id.x,launch(id.x/3u));
}

// Keep the original splat order, even though the dispatch is spatially sorted.
var<workgroup> beams:array<Beam,32>;
@compute @workgroup_size(96)
fn refinePhotons(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index) lane:u32){
 let first=group.x*32u;
 if lane<32u { beams[lane]=launch(order[first+lane]); }
 workgroupBarrier();
 let j=lane/3u;
 scatter(3u*order[first+j]+lane%3u,beams[j]);
}

// Read the computed photon buffer as instanced vertex data, variable radius.
struct Spot { @builtin(position) pos:vec4f, @location(0) uv:vec2f, @location(1) flux:vec3f }
@vertex fn splat(@builtin(vertex_index) i:u32,@location(0) center:vec2f,@location(1) flux:vec3f)->Spot{
 let uv=vec2f(f32(i&1u),f32(i>>1u))-.5;
 let xy=center+uv*(2.*u.radius/448.);
 // Positive world y points up in clip space for both the gem and the
 // caustics. screen() already maps the top of the render target to v=0.
 return Spot(vec4f(xy,0.,1.),uv,flux);
}
@fragment fn glow(v:Spot)->@location(0) vec4f{
 return vec4f(v.flux*exp(-16.*dot(v.uv,v.uv)),1.);
}
fn sq(x:f32)->f32{return x*x;}
fn fres(a:f32,b:f32,n:f32)->f32{
 return .5*(sq((a-n*b)/(a+n*b))+sq((n*a-b)/(n*a+b)));
}
fn lighting(p:vec3f,d:vec3f)->vec3f{
 let l=normalize(d+.29*p);
 let s=textureSampleLevel(tent,envSampler,vec2f(atan2(l.y,l.x)/6.283185,asin(clamp(l.z,-1.,1.))/3.141593)+.5,0.).rgb;
 let original=64.*s*s*s*s;
 if u.mode==1u {
   let windowLight=smoothstep(-.35,.94,dot(l,vec3f(-.66,.36,.66)));
   return .55*original+vec3f(.98,1.,1.04)*(.048+.57*windowLight);
 }
 if u.mode==2u {
   let beam=clamp(dot(l,normalize(vec3f(.57,.54,1.))),0.,1.);
   return .48*original+vec3f(1.,.89,.73)*(19.*pow(beam,110.)+.034);
 }
 if u.mode==0u {return original;}
 var radiance=rig.ambient.x*original+rig.ambient.y;
 for(var i=0u;i<u32(rig.ambient.z);i++){
   let lamp=rig.lights[i];
   let c=lamp.center.xyz;
   let delta=c-p;
   let den=dot(d,c);
   let offset=d*(dot(delta,c)/max(den,.0001))-delta;
   radiance+=lamp.peak.rgb*exp2(-dot(offset,offset)*lamp.center.w);
 }
 return radiance;
}
// Finite table below the stone, plus the angle occupied by the nearby metal.
fn studio(p:vec3f,d:vec3f)->vec3f{
 var sky=lighting(p,d);
 if u.scene>0u && d.z<-.01 {
   let hit=p.xy+d.xy*((-u.table.x-p.z)/d.z);
   let coverage=(1.-smoothstep(1.7,5.,length(hit)))*smoothstep(.02,.35,-d.z);
   let shade=smoothstep(.18,1.32,length(hit));
   var bounce=vec3f(.32,.36,.4);
   if u.scene==1u {bounce=vec3f(.57,.57,.55);}
   if u.scene==2u {bounce=vec3f(.118,.124,.14);}
   if u.scene==3u {bounce=vec3f(.51,.385,.251);}
   if u.scene==4u {bounce=vec3f(.84,.95,1.09);}
   else {bounce*=.44+.56*shade;}
   sky=mix(sky,bounce*u.tableLight,coverage*select(.73,.86,u.scene==4u));
 }
 if u.holder!=0u {
   let o=p*u.pose;
   let r=d*u.pose;
   if u.holder==1u && abs(r.y)>.02 {
     let jaw=select(u.lowerJaw,u.upperJaw,r.y>0.);
     let t=(jaw.y-o.y)/r.y;
     let q=(o+t*r-jaw.xyz)/jaw.w;
     if t>0. && q.x>-.08 && q.x<3. && abs(q.z)<.065+.064*q.x {
       sky=mix(sky,vec3f(.19,.23,.28),.83);
     }
   }else if u.holder==2u && r.z<-.02 {
     let t=(u.ring.z-o.z)/r.z;
     let q=(o.xy+t*r.xy-u.ringCenter.xy)/u.ring.xy;
     if t>0. && abs(length(q)-1.)<1.3*u.ring.w/min(u.ring.x,u.ring.y) {
       sky=mix(sky,vec3f(.52,.32,.14),.87);
     }
   }
 }
 return sky;
}
fn band(pos:vec3f,dir:vec3f,N:vec3f,n:f32,extinction:f32,sky:vec3f,glint:f32)->vec3f{
 var p=pos;
 let a=max(0.,-dot(N,dir));
 let b=sqrt(1.-(1.-a*a)/(n*n));
 let f=fres(a,b,n);
 var result=sky*f*select(1.,.36,N.z>.91)+glint;
 var d=refract(dir,N,1./n);
 var path=0.;
 var weight=1.-f;
 for(var k=0u;k<u.depth;k++){
  let hit=intersect(p,d,true);
  if hit.t>=10. {break;}
  let norm=hit.normal;
  path+=hit.t;p+=hit.t*d;
  if hit.engraving {result+=weight*vec3f(.34,.42,.49)*exp(-u.absorb*path)*(.45+.55*abs(norm.y));weight*=.65;}
  let co=dot(norm,d);
  let z=1.-n*n*(1.-co*co);
  if z>0. {
   let b2=sqrt(z);
   let fr=fres(b2,co,n);
   result+=weight*(1.-fr)*studio(p,n*d+norm*(b2-n*co))*exp(-u.absorb*path);
   weight*=fr;
  }
  // Absorption continues during total internal reflection.
  if weight*exp(-extinction*path)<.001 {break;}
  d=reflect(d,norm);
 }
 return result;
}
struct Surface {
 @builtin(position) pos:vec4f,
 @location(0) point:vec3f,
 @location(1) @interpolate(flat) normal:vec3f,
}
@vertex fn cut(@location(0) corner:vec3f,@location(1) normal:vec3f)->Surface {
 let p=u.pose*corner;
 let w=6.8-p.z*u.zoom;
 let offset=u.jitter.zw;
 let xy=(offset*w+(p.xy-offset)*6.64)/(.9765*1.06)-2.*u.jitter.xy*w/u.size;
 return Surface(vec4f(xy,(.5-.5*p.z)*w,w),p,u.pose*normal);
}
@fragment fn gem(face:Surface)->@location(0) vec4f {
 let p=face.point;
 let d=normalize(p-vec3f(u.jitter.zw,6.8/u.zoom));
 var v=face.normal;
 for(var i=0u;i<COUNTu;i++){
  let q=rotated[i];
  let e=q.w-dot(q.xyz,p);
  if e<.0024 && e>0. && dot(face.normal,q.xyz)<.9999 {v+=q.xyz*sq(1.-e/.0024);}
 }
 let N=normalize(v);
 let r=reflect(d,N);
 let h=normalize(r+p*.32);
 let sky=studio(p,r);
 var glint=clamp(h.z*2.,0.,1.)*(5.*exp(-sq((h.y-.34*h.x+.5)/.018)-sq((h.x-.55)/.32))
   +3.*exp(-sq((h.y-.59)/.045)-sq((h.x+.47)/.16)));
 if u.mode==1u {glint*=.16;}
 if u.mode>=3u {glint=0.;}
 var light=band(p,d,N,1.594,u.absorb.g,sky,glint);
 {
  light.r=band(p,d,N,1.589,u.absorb.r,sky,glint).r;
  light.b=band(p,d,N,1.602,u.absorb.b,sky,glint).b;
 }
 let a=1.-exp(-pow(light*1.54,vec3f(1.17)));
 let rgb=select(a*12.92,1.055*pow(a,vec3f(1./2.4))-.055,a>vec3f(.0031308));
 return vec4f(rgb,1.);
}

struct Screen { @builtin(position) pos:vec4f, @location(0) uv:vec2f }
@vertex fn screen(@builtin(vertex_index) i:u32)->Screen{
 let p=vec2f(select(-1.,3.,i==1u),select(-1.,3.,i==2u));
 return Screen(vec4f(p,0.,1.),p*vec2f(.5,-.5)+.5);
}
@fragment fn reduceLight(v:Screen)->@location(0) vec4f{
 return textureSampleLevel(floorMap,clampSampler,v.uv,0.);
}
@fragment fn show(v:Screen)->@location(0) vec4f{
 let uv=select(v.pos.xy/u.view,v.uv,u.scene==0u && u.holder==0u);
 let p=(uv-.5)*4.24;
 var stone=vec4f(0.);
 // The foreground camera moves independently of the table.
 if max(abs(p.x),abs(p.y))<1.06*u.zoom {
   let st=(uv-.5)*(2./u.zoom)+.5;
   for(var i=0u;i<u.samples;i++){
     stone+=textureSampleLevel(layers,clampSampler,st,i,0.);
   }
   stone/=f32(u.samples);
 }
 if u.frontOnly!=0u || stone.a>.9999 {return stone;}
 if uv.x>1. {return vec4f(0.);}
 if u.scene!=0u || u.holder!=0u {
   // Fragment positions count down. Projected supports and splats use world +Y.
   let pos=p*vec2f(1.,-1.)*(1.+u.table.x/6.8);
   var dist=-10.;
   for(var i=0u;i<8u;i++){
     let edge=u.support[i];
     let w=dot(edge.xy,pos);
     dist=max(dist,max(edge.z-w,w-edge.w));
   }
   let shade=1.-smoothstep(-u.shadow.x,u.shadow.x,dist);
   let ao=exp(-2.1*dot(pos,pos));
   let contact=pos-u.table.yz;
   let seat=exp(-23.*dot(contact,contact));
   let veil=1.-smoothstep(1.12,2.,length(p*vec2f(.98,1.25)));
   var dark=shade*u.shadow.y;
   dark/=.55+.45*u.tableLight;
   dark+=select(.37*ao+.40*seat,.09*ao,u.holder==1u);
   dark*=select(select(select(1.,.6,u.holder==1u),.38,u.scene==5u),.36,u.scene==4u);
   // World +Y is up. The splat now uses the same clip space as the stone.
   let coord=pos*vec2f(1.,-1.)/4.24+.5;
   let sharp=textureSampleLevel(floorMap,clampSampler,coord,0.).rgb;
   let soft=textureSampleLevel(floorMap,clampSampler,coord,2.8).rgb;
   let wash=mix(sharp,soft,select(select(.30,.61,u.scene==2u),.82,u.scene==4u));
   let gain=select(select(select(.73,.26,u.scene==5u),1.3,u.scene==2u),.49,u.scene==4u)*select(1.,.58,u.holder==1u);
   let caustic=(1.-exp(-wash*gain*select(1.56,.71,u.mode==1u)))*select(.74,.95,u.scene==2u || u.scene==0u);
   let peak=max(caustic.r,max(caustic.g,caustic.b));
   let pigment=mix(caustic,peak*u.tint,.15);
   let a=peak+min(.87,dark)*(1.-peak);
   let rgb=pigment+vec3f(.04,.095,.165)*dark*(1.-peak)*min(1.,sqrt(u.tableLight));
   return stone+(1.-stone.a)*vec4f(rgb,a)*veil;
 }
 let focus=textureSampleLevel(floorMap,clampSampler,uv,0.).rgb;
 let halo=textureSampleLevel(floorMap,clampSampler,uv,2.8).rgb;
 let veil=1.-smoothstep(1.04,1.98,length(p*vec2f(1.,1.29)));
 let wash=focus*.72+halo*.72;
 let peak=max(wash.r,max(wash.g,wash.b));
 let energy=mix(wash,peak*u.tint,.15)*veil*select(1.3,.66,u.mode==1u);
 var rgb=vec3f(1.)-exp(-energy*vec3f(1.36,1.16,1.04));
  rgb/=1.+1.24*max(rgb.r,max(rgb.g,rgb.b));
 let a=max(rgb.r,max(rgb.g,rgb.b));
 return stone+(1.-stone.a)*vec4f(rgb,a);
}

struct Fixture {
 @builtin(position) @invariant pos:vec4f,
 @location(0) point:vec3f,
 @location(1) normal:vec3f,
 @location(2) local:vec3f,
}
@vertex fn fixture(@location(0) corner:vec3f,@location(1) normal:vec3f)->Fixture {
 let p=u.pose*corner;
 let w=6.8/u.zoom-p.z;
 let xy=p.xy*6.64/(.9765*2.12);
 let clip=vec4f((xy.x+w)/u.aspect-w,xy.y,.5*w-.21*p.z,w);
 return Fixture(clip,p,u.pose*normal,corner);
}
@fragment fn occlude(face:Fixture)->@location(0) vec4f {
 return vec4f(0.);
}
// Match the projected strip-light and bevel filters in metal.frag.
fn strip(x:f32,width:f32)->f32{
 let g=vec2f(dpdx(x),dpdy(x));
 let spread=width*width+dot(g,g)/6.;
 return width*inverseSqrt(spread)*exp(-x*x/spread);
}
fn brushing(phase:f32)->f32{
 return sin(phase)*(1.-smoothstep(1.8,3.2,fwidth(phase)));
}
// Same roughness and pixel footprint as metal.frag.
fn reflectedPatches(point:vec3f,r:vec3f)->vec3f{
 let x=dpdx(r);
 let y=dpdy(r);
 let blur=select(.006,.014,u.holder==1u)+(dot(x,x)+dot(y,y))/6.;
 var sum=vec3f(0.);
 for(var i=0u;i<u32(rig.ambient.z);i++){
   let lamp=rig.lights[i];
   let delta=lamp.center.xyz-point;
   let inv=1./max(dot(delta,delta),.0001);
   let offset=r-delta*sqrt(inv);
   let radius2=lamp.flux.w*lamp.flux.w*inv;
   let width=radius2+blur;
   sum+=lamp.peak.rgb*(radius2/width)*exp2(-dot(offset,offset)/width);
 }
 return 1.2*(1.-exp(-.45*sum));
}
@fragment fn metal(face:Fixture)->@location(0) vec4f {
 let v=normalize(vec3f(0.,0.,6.8/u.zoom)-face.point);
 let n=normalize(face.normal);
 let r=reflect(-v,n);
 let s=dot(r,vec3f(.31,.87,.38));
 let t=dot(r,vec3f(.92,-.2,.34));
 let broad=select(1.,1.65,u.mode==1u);
 var level=.135+.38*smoothstep(-.7,.74,r.y)+.12*max(0.,r.z);
 level+=.48*strip(s-.53,.24*broad)+.63*strip(s+.62,.096*broad)+.45*strip(t-.18,.085*broad);
 level*=1.-.79*strip(s+.19,.14);
 var flash=.7*strip(s-.71,.038*broad)+.55*strip(t+.6,.046*broad);
 if u.mode==2u {flash+=1.6*pow(max(0.,dot(r,normalize(vec3f(.57,.54,1.)))),28.);}
 let tint=select(vec3f(1.12,.88,.58),vec3f(.86,.91,.96),u.holder==1u);
 var base=vec3f(.86,.91,.95);
 if u.scene==0u {base=vec3f(.21,.26,.36);}
 if u.scene==3u {base=vec3f(.98,.85,.68);}
 if u.scene==2u {base=vec3f(.54);}
 if u.tableLight<=1. {base*=sqrt(u.tableLight);}
 else {base=mix(vec3f(1.),base,inverseSqrt(u.tableLight));}
 var light=vec3f(level+flash);
 if u.mode>=3u {light=level*sqrt(2.2*rig.ambient.x)+reflectedPatches(face.point,r);}
 var rgb=tint*light+.18*base*max(0.,-r.z);
 let facing=dot(n,v);
 rgb=mix(base*.50,rgb,smoothstep(.08,.55,abs(facing)));
 let nearGem=1.-smoothstep(.82,1.19,length(face.point));
 rgb=mix(rgb,rgb*(vec3f(.06)+.94*u.tint),nearGem*max(0.,-dot(normalize(face.point),r)));
 if u.holder==1u {
   let p=face.local;
   let grain=brushing(p.z*790.+p.x*3.)+brushing(p.z*412.+p.y*299.);
   rgb+=vec3f(.022*grain);
   let groove=abs(fract(p.x*13.)-.5);
   rgb*=1.-.27*smoothstep(1.57,1.63,p.x)*(1.-smoothstep(.05,.17,groove));
 }
 let coverage=clamp(.5*abs(facing)/max(fwidth(facing),1e-4),0.,1.);
 return vec4f(saturate(rgb)*coverage,coverage);
}

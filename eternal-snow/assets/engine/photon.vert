#version 300 es
precision highp float;
#include
float intersectMesh(vec3 p,vec3 d,out vec3 n,float signDir){
 float t=100.;
 vec3 inv=1./mix(d,vec3(1e-9),lessThan(abs(d),vec3(1e-9)));
 int node=0;
 while(node<split){
  vec4 a=texelFetch(tree,ivec2(0,node),0),b=texelFetch(tree,ivec2(1,node),0);
  vec3 u=(a.xyz-p)*inv,v=(b.xyz-p)*inv,lo=min(u,v),hi=max(u,v);
  if(max(max(lo.x,lo.y),max(lo.z,0.))>min(min(hi.x,hi.y),min(hi.z,t))){
   node=int(b.w);continue;
  }
  node++;
  if(a.w<0.)continue;
  int start=int(a.w)/8;
  for(int i=start;i<start+int(a.w)%8;i++){
   vec4 f=texelFetch(planes,ivec2(0,i),0);
   float nd=dot(d,f.xyz);
   if(nd*signDir<.00001)continue;
   float h=(f.w-dot(p,f.xyz))/nd;
   if(h<.000012||h>=t)continue;
   vec4 q=vec4(p+d*h,1.);
   float x=dot(q,texelFetch(planes,ivec2(1,i),0));
   float y=dot(q,texelFetch(planes,ivec2(2,i),0));
   if(min(x,y)>=-.00002&&x+y<=1.00002){t=h;n=f.xyz;}
  }
 }
 return t;
}
out vec3 flux;
#lights
uniform float radius,energy,height;
uint seed;
float rand(){
 seed=seed*1664525u+1013904223u;
 uint h=seed;
 h=(h^(h>>16))*2246822519u;
 h=(h^(h>>13))*3266489917u;
 return float(h^(h>>16))/4294967296.;
}
void main(){
 gl_Position=vec4(2,2,0,1);gl_PointSize=radius;flux=vec3(0);
 // Keep the wavelengths correlated. A thin source leaves spectral edges on the velvet.
 int band=gl_VertexID%3;
 seed=uint(gl_VertexID/3);
 float ox=float(seed*3242174889u)/4294967296.;
 float oy=float(seed*2447445414u)/4294967296.;
 float dx=rand()-.5,dy=rand()-.5;
 vec2 key=lightMode==2?vec2(-.57,-.54):vec2(.69,-.46);
 float width=lightMode==2?.022:(lightMode==1?.47:.087);
 vec3 d=normalize(vec3(key+vec2(dx,dy)*width,-1));
 vec3 o=vec3(ox*2.4-1.2,oy*2.4-1.2,0)-d*1.6,N;
 float power=energy;
 if(lightMode>=3){
   float pick=rand();
   int j=0;
   while(j+1<int(ambient.z)&&pick>lights[j].peak.w)j++;
   Lamp lamp=lights[j];
   vec3 axis=normalize(lamp.center.xyz);
   vec3 right=normalize(cross(vec3(0,1,0),axis)),up=cross(axis,right);
   // Sample the same Gaussian disk as lighting(), then aim at a plane
   // through the stone. The two cosines and inverse square give cos^4.
   float angle=6.2831853*dx;
   float radial=lamp.flux.w*sqrt(-log2(max(.5+dy,1e-8)));
   vec3 start=lamp.center.xyz+radial*(cos(angle)*right+sin(angle)*up);
   vec3 target=2.4*((ox-.5)*right+(oy-.5)*up);
   d=normalize(target-start);
   o=target-d*1.6;
   power*=lamp.flux[band]*sq(sq(dot(d,axis)));
 }
 float t=intersectMesh(o*pose,d*pose,N,-1.);
 if(t>=10.)return;
 N=pose*N;
 vec3 p=o+t*d;
 float n=band==0?1.589:(band==1?1.594:1.602);
 d=refract(d,N,1./n);
 float len=0.;
 for(int k=0;k<7;k++){
  t=exitHit(p,d,N);
  if(t>=10.)return;
  len+=t;p+=t*d;
  vec3 e=refract(d,-N,n);
  if(dot(e,e)>.1){
   if(e.z<-.02){
    vec3 s=p+e*((-height-p.z)/e.z);
    gl_Position=vec4(s.xy/2.12,0,1);
    flux[band]=power*exp(-absorb[band]*len*.78);
   }
   return;
  }
  d=reflect(d,N);
 }
}

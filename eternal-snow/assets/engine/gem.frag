#version 300 es
precision highp float;
uniform float zoom;
#include
#lights
layout(std140) uniform CameraPlanes {vec4 plane[COUNT];};
#lighting
uniform vec4 jitter;
uniform int scene,holder;
uniform vec4 fixtureData[4];
uniform float height,tableLight;
uniform bool fine;

uniform int depth;
out vec4 color;

// Trace the exit direction to a finite patch of table. At shallow angles
// the original studio remains visible. A lit diffuser also transmits from below.
vec3 studio(vec3 p,vec3 d){
 vec3 sky=lighting(p,d);
 if(scene>0 && d.z<-.01){
   vec2 hit=p.xy+d.xy*((-height-p.z)/d.z);
   float coverage=(1.-smoothstep(1.7,5.,length(hit)))*smoothstep(.02,.35,-d.z);
   float shade=smoothstep(.18,1.32,length(hit));
   vec3 bounce=scene==1?vec3(.57,.57,.55):scene==2?vec3(.118,.124,.14):
     scene==3?vec3(.51,.385,.251):scene==4?vec3(.84,.95,1.09):vec3(.32,.36,.4);
   if(scene!=4)bounce*=.44+.56*shade;
   sky=mix(sky,bounce*tableLight,coverage*(scene==4?.86:.73));
 }
 if(holder!=0){
   vec3 o=p*pose,r=d*pose;
   // Approximate the angular extent of the jaws or the fitted gallery.
   if(holder==1 && abs(r.y)>.02){
     vec4 jaw=r.y>0.?fixtureData[0]:fixtureData[1];
     float t=(jaw.y-o.y)/r.y;
     vec3 q=(o+t*r-jaw.xyz)/jaw.w;
     if(t>0. && q.x>-.08 && q.x<3. && abs(q.z)<.065+.064*q.x)
       sky=mix(sky,vec3(.19,.23,.28),.83);
   }else if(holder==2 && r.z<-.02){
     vec4 ring=fixtureData[2];
     float t=(ring.z-o.z)/r.z;
     vec2 coord=(o.xy+t*r.xy-fixtureData[3].xy)/ring.xy;
     if(t>0. && abs(length(coord)-1.)<1.3*ring.w/min(ring.x,ring.y))
       sky=mix(sky,vec3(.52,.32,.14),.87);
   }
 }
 return sky;
}
// Only the internal paths depend on wavelength.
vec3 traceBand(vec3 p,vec3 d,vec3 N,float n,float extinction,vec3 sky,float glint){
 float a=max(0.,-dot(N,d)),b=sqrt(1.-(1.-a*a)/(n*n));
 float f=fres(a,b,n);
 vec3 result=sky*f*(N.z>.91?.36:1.)+glint;
 d=refract(d,N,1./n);
 float path=0.,weight=1.-f;
 for(int k=0;k<depth;k++){
  vec3 norm;
  float t=exitHit(p,d,norm);
  if(t>=10.)break;
  path+=t;p+=t*d;
  if(etched>.5){result+=weight*vec3(.34,.42,.49)*exp(-absorb*path)*(.45+.55*abs(norm.y));weight*=.65;}
  float co=dot(norm,d),z=1.-n*n*(1.-co*co);
  if(z>0.){
   float b2=sqrt(z),fr=fres(b2,co,n);
   result+=weight*(1.-fr)*studio(p,n*d+norm*(b2-n*co))*exp(-absorb*path);
   weight*=fr;
  }
  // Absorption continues during total internal reflection.
  if(weight*exp(-extinction*path)<.001)break;
  d=reflect(d,norm);
 }
 return result;
}
in vec3 point;
flat in vec3 facet;
void main(){
 vec3 p=point,d=normalize(p-vec3(jitter.zw,6.8/zoom)),v=facet,N=facet;
 for(int i=0;i<COUNT;i++){
  vec4 q=plane[i];
  float e=q.w-dot(q.xyz,p);
  if(e<.0024&&e>0.&&dot(N,q.xyz)<.9999)v+=q.xyz*sq(1.-e/.0024);
 }
 N=normalize(v);
 vec3 r=reflect(d,N),h=normalize(r+p*.32);
 vec3 sky=studio(p,r);
 float glint=clamp(h.z*2.,0.,1.)*(5.*exp(-sq((h.y-.34*h.x+.5)/.018)-sq((h.x-.55)/.32))
   +3.*exp(-sq((h.y-.59)/.045)-sq((h.x+.47)/.16)));
 if(lightMode==1)glint*=.16;
 if(lightMode>=3)glint=0.;
 vec3 light=traceBand(p,d,N,1.594,absorb.g,sky,glint);
 if(fine){
  light.r=traceBand(p,d,N,1.589,absorb.r,sky,glint).r;
  light.b=traceBand(p,d,N,1.602,absorb.b,sky,glint).b;
 }
 vec3 a=1.-exp(-pow(light*1.54,vec3(1.17)));
 vec3 rgb=mix(a*12.92,1.055*pow(a,vec3(1./2.4))-.055,greaterThan(a,vec3(.0031308)));
 color=vec4(rgb,1.);
}

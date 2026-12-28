#version 300 es
precision highp float;
uniform highp sampler2DArray layers;
uniform sampler2D floorMap;
uniform float viewSize,zoom,tableLight;
uniform bool frontOnly;
uniform int samples,lightMode,scene,holder;
uniform vec4 support[8];
uniform vec3 table;
uniform vec2 shadow;
uniform vec3 tint;

out vec4 color;
void main(){
 vec2 uv=gl_FragCoord.xy/viewSize;
 vec2 p=(uv-.5)*4.24;
 vec4 gem=vec4(0.);
 // Only the foreground follows the eye. The table keeps its reference camera.
 if(max(abs(p.x),abs(p.y))<1.06*zoom){
   vec2 st=(uv-.5)*(2./zoom)+.5;
   for(int i=0;i<samples;i++){
     gem+=textureLod(layers,vec3(st,float(i)),0.);
   }
   gem/=float(samples);
 }
 if(frontOnly || gem.a>.9999){color=gem;return;}
 if(uv.x>1.){color=vec4(0.);return;}
 if(scene!=0 || holder!=0){
   vec2 pos=p*(1.+table.x/6.8);
   float dist=-10.;
   for(int i=0;i<8;i++){
     vec4 edge=support[i];
     float w=dot(edge.xy,pos);
     dist=max(dist,max(edge.z-w,w-edge.w));
   }
   float shade=1.-smoothstep(-shadow.x,shadow.x,dist);
   float ao=exp(-2.1*dot(pos,pos));
   vec2 contact=pos-table.yz;
   float seat=exp(-23.*dot(contact,contact));
   float veil=1.-smoothstep(1.12,2.,length(p*vec2(.98,1.25)));
   float dark=shade*shadow.y;
   // Fill reaches the key's shadow. Contact occlusion still blocks both.
   dark/=.55+.45*tableLight;
   dark+=holder==1?.09*ao:.37*ao+.40*seat;
   dark*=scene==4?.36:scene==5?.38:holder==1?.6:1.;
   vec2 coord=pos/4.24+.5;
   vec3 sharp=textureLod(floorMap,coord,0.).rgb;
   vec3 soft=textureLod(floorMap,coord,2.8).rgb;
   vec3 wash=mix(sharp,soft,scene==4?.82:scene==2?.61:.30);
   float gain=(scene==4?.49:scene==2?1.3:scene==5?.26:.73)*(holder==1?.58:1.);
   vec3 caustic=(1.-exp(-wash*gain*(lightMode==1?.71:1.56)))*(scene==2 || scene==0?.95:.74);
   float peak=max(caustic.r,max(caustic.g,caustic.b));
   vec3 pigment=mix(caustic,peak*tint,.15);
   float a=peak+min(.87,dark)*(1.-peak);
   vec3 rgb=pigment+vec3(.04,.095,.165)*dark*(1.-peak)*min(1.,sqrt(tableLight));
   color=gem+(1.-gem.a)*vec4(rgb,a)*veil;
   return;
 }
 vec3 focus=textureLod(floorMap,uv,0.).rgb;
 vec3 halo=textureLod(floorMap,uv,2.8).rgb;
 float veil=1.-smoothstep(1.04,1.98,length(p*vec2(1.,1.29)));
 vec3 wash=focus*.72+halo*.72;
 vec3 glow=mix(wash,tint*max(wash.r,max(wash.g,wash.b)),.15)*veil*(lightMode==1?.66:1.3);
 vec3 rgb=vec3(1.)-exp(-glow*vec3(1.36,1.16,1.04));
  rgb/=1.+1.24*max(rgb.r,max(rgb.g,rgb.b));
 float a=max(rgb.r,max(rgb.g,rgb.b));
 color=gem+(1.-gem.a)*vec4(rgb,a);
}

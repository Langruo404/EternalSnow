#version 300 es
precision highp float;
uniform float zoom,tableLight;
in vec3 point,facet,local;
#lights
uniform int holder,scene;
uniform vec3 tint;
out vec4 color;
// Filter narrow light strips over the local pixel footprint, conserving area.
float strip(float x,float width){
  vec2 g=vec2(dFdx(x),dFdy(x));
  float spread=width*width+dot(g,g)/6.;
  return width*inversesqrt(spread)*exp(-x*x/spread);
}
float brushing(float phase){
  return sin(phase)*(1.-smoothstep(1.8,3.2,fwidth(phase)));
}
// Convolve each patch with the metal's roughness and this pixel's reflected
// directions. Keep the integrated intensity as a narrow highlight broadens.
vec3 reflectedPatches(vec3 r){
  vec3 x=dFdx(r),y=dFdy(r);
  float blur=(holder==1?.014:.006)+(dot(x,x)+dot(y,y))/6.;
  vec3 sum=vec3(0.);
  for(int i=0;i<int(ambient.z);i++){
    Lamp lamp=lights[i];
    vec3 delta=lamp.center.xyz-point;
    float inv=1./max(dot(delta,delta),.0001);
    vec3 offset=r-delta*sqrt(inv);
    float radius2=lamp.flux.w*lamp.flux.w*inv;
    float width=radius2+blur;
    sum+=lamp.peak.rgb*(radius2/width)*exp2(-dot(offset,offset)/width);
  }
  return 1.2*(1.-exp(-.45*sum));
}
void main(){
  vec3 v=normalize(vec3(0,0,6.8/zoom)-point);
  vec3 n=normalize(facet);
  vec3 r=reflect(-v,n);
  float s=dot(r,vec3(.31,.87,.38));
  float t=dot(r,vec3(.92,-.2,.34));
  float broad=lightMode==1?1.65:1.;
  float level=.135+.38*smoothstep(-.7,.74,r.y)+.12*max(0.,r.z);
  level+=.48*strip(s-.53,.24*broad)+.63*strip(s+.62,.096*broad)+.45*strip(t-.18,.085*broad);
  level*=1.-.79*strip(s+.19,.14);
  float flash=.7*strip(s-.71,.038*broad)+.55*strip(t+.6,.046*broad);
  if(lightMode==2)flash+=1.6*pow(max(0.,dot(r,normalize(vec3(.57,.54,1.)))),28.);
  vec3 metal=holder==1?vec3(.86,.91,.96):vec3(1.12,.88,.58);
  vec3 base=scene==0?vec3(.21,.26,.36):scene==3?vec3(.98,.85,.68):scene==2?vec3(.54):vec3(.86,.91,.95);
  base=tableLight<=1.?base*sqrt(tableLight):mix(vec3(1.),base,inversesqrt(tableLight));
  vec3 light=vec3(level+flash);
  if(lightMode>=3)light=level*sqrt(2.2*ambient.x)+reflectedPatches(r);
  vec3 rgb=metal*light+.18*base*max(0.,-r.z);
  // At grazing incidence the bevel reflects the table behind the stone.
  float facing=dot(n,v);
  rgb=mix(base*.50,rgb,smoothstep(.08,.55,abs(facing)));
  // The nearest metal reflects the current stone.
  float nearGem=1.-smoothstep(.82,1.19,length(point));
  rgb=mix(rgb,rgb*(.06+.94*tint),nearGem*max(0.,-dot(normalize(point),r)));
  if(holder==1){
    float grain=brushing(local.z*790.+local.x*3.)+brushing(local.z*412.+local.y*299.);
    rgb+=.022*grain;
    float groove=abs(fract(local.x*13.)-.5);
    rgb*=1.-.27*smoothstep(1.57,1.63,local.x)*(1.-smoothstep(.05,.17,groove));
  }
  // On a rounded edge, facing² is locally proportional to silhouette distance.
  float coverage=clamp(.5*abs(facing)/max(fwidth(facing),1e-4),0.,1.);
  color=vec4(clamp(rgb,0.,1.)*coverage,coverage);
}

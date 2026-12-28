uniform sampler2D tent;
vec3 lighting(vec3 p,vec3 d){
 vec3 l=normalize(d+.29*p);
 vec3 s=textureLod(tent,vec2(atan(l.y,l.x)/6.283185,asin(clamp(l.z,-1.,1.))/3.141593)+.5,0.).rgb;
 vec3 original=64.*s*s*s*s;
 if(lightMode==1){
   float windowLight=smoothstep(-.35,.94,dot(l,vec3(-.66,.36,.66)));
   return .55*original+vec3(.98,1.,1.04)*(.048+.57*windowLight);
 }
 if(lightMode==2){
   float beam=clamp(dot(l,normalize(vec3(.57,.54,1.))),0.,1.);
   return .48*original+vec3(1.,.89,.73)*(19.*pow(beam,110.)+.034);
 }
 if(lightMode==0)return original;
 vec3 radiance=ambient.x*original+ambient.y;
 for(int i=0;i<int(ambient.z);i++){
   vec3 c=lights[i].center.xyz,delta=c-p;
   float den=dot(d,c);
   vec3 offset=d*(dot(delta,c)/max(den,.0001))-delta;
   radiance+=lights[i].peak.rgb*exp2(-dot(offset,offset)*lights[i].center.w);
 }
 return radiance;
}

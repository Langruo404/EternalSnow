uniform highp sampler2D planes,tree;
uniform int split;
float etched=0.;
float innerHit(vec3 p,vec3 d,inout vec3 n,float t){
 etched=0.;
 vec3 inv=1./mix(d,vec3(1e-9),lessThan(abs(d),vec3(1e-9)));
 int node=split;
 while(node<textureSize(tree,0).y){
  // Let lanes find their next leaf before entering the triangle loop.
  int code=-1;
  do {
   vec4 a=texelFetch(tree,ivec2(0,node),0),b=texelFetch(tree,ivec2(1,node),0);
   vec3 u=(a.xyz-p)*inv,v=(b.xyz-p)*inv,lo=min(u,v),hi=max(u,v);
   bool hit=max(max(lo.x,lo.y),max(lo.z,0.))<=min(min(hi.x,hi.y),min(hi.z,t));
   node=hit?node+1:int(b.w);
   if(hit)code=int(a.w);
  }while(code<0 && node<textureSize(tree,0).y);
  if(code<0)break;
  int start=code>>3;
  for(int i=start;i<start+(code&7);i++){
   vec4 f=texelFetch(planes,ivec2(0,i),0);
   float nd=dot(d,f.xyz);
   if(nd<.00001)continue;
   float h=(f.w-dot(p,f.xyz))/nd;
   if(h<.000012||h>=t)continue;
   vec4 q=vec4(p+d*h,1.);
   float x=dot(q,texelFetch(planes,ivec2(1,i),0));
   float y=dot(q,texelFetch(planes,ivec2(2,i),0));
   if(min(x,y)>=-.00002&&x+y<=1.00002){t=h;n=f.xyz;etched=1.;}
  }
 }
 return t;
}
uniform vec3 absorb;
uniform mat3 pose;

float sq(float x){return x*x;}
float fres(float a,float b,float n){
 return .5*(sq((a-n*b)/(a+n*b))+sq((n*a-b)/(n*a+b)));
}
uniform vec4 hull[COUNT];
float exitHit(vec3 p,vec3 d,out vec3 N){

 vec3 normal=vec3(0),o=p*pose,r=d*pose;
 // The convex polished envelope bounds the distance to every recess.
 float t=100.;
 int face=0;
 for(int i=0;i<ACTIVE;i++){
  vec4 f=hull[i];
  float nd=dot(r,f.xyz);
  float h=(f.w-dot(o,f.xyz))/nd;
  if(nd>=.00001&&h>=.000012&&h<t){t=h;face=i;}
 }
 normal=hull[face].xyz;
 if(ENGRAVED)t=innerHit(o,r,normal,t);
 N=pose*normal;
 return t;
}

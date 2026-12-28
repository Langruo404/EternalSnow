#version 300 es
precision highp float;
uniform float zoom;
layout(location=0) in vec3 corner;
layout(location=1) in vec3 normal;
uniform mat3 pose;
uniform vec4 jitter;
uniform float size;
out vec3 point;
flat out vec3 facet;
void main(){
  point=pose*corner;
  facet=pose*normal;
  // Keep the entire gem in its layer. The composite applies the in-plane
  // magnification, so the raster pass only needs the change in perspective.
  float w=6.8-point.z*zoom;
  vec2 xy=(jitter.zw*w+(point.xy-jitter.zw)*6.64)/(.9765*1.06)-2.*jitter.xy*w/size;
  gl_Position=vec4(xy,-point.z*w,w);
}

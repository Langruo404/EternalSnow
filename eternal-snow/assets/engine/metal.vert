#version 300 es
precision highp float;
uniform float zoom;
layout(location=0) in vec3 corner;
layout(location=1) in vec3 normal;
uniform mat3 pose;
uniform float aspect;
out vec3 point,facet,local;
void main(){
  point=pose*corner;
  facet=pose*normal;
  local=corner;
  float w=6.8/zoom-point.z;
  vec2 xy=point.xy*6.64/(.9765*2.12);
  gl_Position=vec4((xy.x+w)/aspect-w,xy.y,-point.z*.42,w);
}

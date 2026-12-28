uniform int lightMode;
struct Lamp { vec4 center,peak,flux; };
layout(std140) uniform Lights {
  vec4 ambient;
  Lamp lights[8];
};

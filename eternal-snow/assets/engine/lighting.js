// Camera space. +x right, +y up, +z towards the viewer. The stone fits inside
// a unit sphere. Each patch faces the origin. Width is its angular FWHM there.
const maxLights=8;
const warm=[1,.96,.91],neutral=[1,1,1];
function lamp(azimuth,tilt,width,peak,color=neutral,distance=6.67){
  return {azimuth,tilt,width,peak,color,distance};
}
const rigs=[
  null,null,null, // studio, diffuse and spotlight modes
  {fill:.39,base:.018,lamps:[
    lamp(150,32,2.81,75,warm),lamp(60,75,2.47,58.5,warm),
    lamp(180,20,2.81,62.25,warm),lamp(-35.54,23.28,2.81,75,warm),
    lamp(-162.51,59.97,2.81,62.25,warm),lamp(76.22,57.93,2.81,60,warm)
  ]},
  // Light from below left, two near-axis patches for the crown, and
  // oblique accents. All eight are white. Warm edges come from the stone.
  {fill:.31,base:.010,lamps:[
    lamp(225,36,2.3,130),lamp(210,12,2,110),lamp(15,12,2,120),lamp(90,24,2,85),
    lamp(60,42,2.4,130),lamp(165,42,2.3,120),lamp(76.22,57.93,2.7,90),lamp(180,20,2.6,100)
  ]}
];
const radians=Math.PI/180;
const patchRadius=width=>Math.tan(width*radians/2);
// One std140 block shared by GL and WGSL. Directional flux at the centre of
// the stone is proportional to peak * pi * tan(width/2)^2 / ln(2).
function packLights(rig,{rotation=0,spread=1,fill=1,gain=1}={}){
  const block=new Float32Array(4+12*maxLights);
  if(!rig)return block;
  const weights=rig.lamps.map(l=>l.peak*Math.max(...l.color)*patchRadius(l.width)**2);
  const sum=weights.reduce((a,b)=>a+b,0);
  block.set([rig.fill*fill,rig.base*fill,rig.lamps.length,gain]);
  let cumulative=0;
  rig.lamps.forEach(({azimuth,tilt,width,peak,color,distance},i)=>{
    const phi=(azimuth+rotation)*radians,theta=tilt*radians;
    const r=distance*Math.sin(theta),radius=distance*patchRadius(width)*spread;
    const max=Math.max(...color);
    cumulative+=weights[i];
    block.set([r*Math.cos(phi),r*Math.sin(phi),distance*Math.cos(theta),1/(radius*radius),
      ...color.map(v=>v*peak*gain/(spread*spread)),cumulative/sum,
      ...color.map(v=>v/max*gain*sum*Math.PI/Math.LN2),radius],4+12*i);
  });
  return block;
}
const lightBlocks=rigs.map(rig=>packLights(rig));
// Project onto z = -height using xy + (z + height) * [dx,dy].
// spread is the tangent of the half-maximum angular radius at the origin.
function keyLight(mode,block=lightBlocks[mode]){
  if(mode<3)return {dx:mode===2?-.57:.69,dy:mode===2?-.54:-.46,
                    spread:[.087,.47,.022][mode]/2};
  const [x,y,z]=block.subarray(4,7);
  return {dx:-x/z,dy:-y/z,spread:block[15]/Math.hypot(x,y,z)};
}

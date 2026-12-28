// SPDX-License-Identifier: LicenseRef-MITNC-1.1
// Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
// Gem Ray 0WZGFW4: hazy sushi wink rice come duck

// Run from the project root with node tests/ray.mjs. No GPU required.
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

globalThis.window={};
await import('../docs/studio/ray.js');
const {gemRay}=window;
const front=[[1,0,0],[0,1,0],[0,0,1]],clear=[0,0,0];
const cube=[[1,0,0,.5],[-1,0,0,.5],[0,1,0,.5],[0,-1,0,.5],[0,0,1,.5],[0,0,-1,.5]];
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,`${actual} != ${expected}`);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
assert.equal(gemRay(cube,front,.55,0,clear),null);

// A normally incident ray crosses one unit per bounce. At either surface
// we can predict the reflected fraction and each transmitted energy exactly.
const color=[0,.75,10],normal=gemRay(cube,front,0,0,color);
const oblique=gemRay(cube,front,.25,.1,clear);
const incident=oblique.entry.map((c,i)=>c-[0,0,6.8][i]);
for(const [i,n] of [1.589,1.594,1.602].entries()){
  const fr=((n-1)/(n+1))**2;
  const band=normal.bands[i];
  assert.equal(band.stopped,'cutoff');
  assert.equal(band.tir,0);
  assert.equal(band.exits.length,[3,2,1][i]);
  for(const {index,direction,weight} of band.exits){
    close(weight,(1-fr)**2*fr**(index-1)*Math.exp(-index*color[i]));
    close(direction[2],(-1)**index);
    close(band.points[index][2],direction[2]/2);
  }
  // Snell's law at entry, and no net deflection through parallel faces.
  const {points,exits}=oblique.bands[i];
  const inside=points[1].map((c,j)=>c-points[0][j]);
  for(const axis of [0,1]){
    const slope=incident[axis]/Math.hypot(...incident);
    close(n*inside[axis]/Math.hypot(...inside),slope);
    close(exits[0].direction[axis],slope);
  }
}

// Hit a side wall before the base. Extinction can stop the path even on
// that first total reflection. Just inside the bevel the ray tilts inward.
const side=gemRay(cube,front,.53,0,[0,0,1000]).bands;
assert.equal(side[0].tir,1);
assert.equal(side[0].exits[0].index,2);
assert.equal(side[2].tir,1);
assert.equal(side[2].exits.length,0);
assert.equal(side[2].stopped,'cutoff');
const edge=gemRay(cube,front,.4988*6.64/(.9765*6.3),0,clear);
assert.ok(edge.bands[1].points[1][0]<edge.entry[0]);

// Rotate actual cuts with the viewer's column convention. Reproject each
// entry and check every internal hit in the original cut's coordinates.
const control=readFileSync('eternal-snow/assets/engine/control.js','utf8');
const turn=Function(control.split('const front=')[0]+'\nreturn turn')();
const cuts=JSON.parse(execFileSync(process.env.PYTHON||'python3',['-B','-c',`
import sys, json
sys.path.insert(0,'eternal-snow/scripts')
from facets import make_cut
shapes=('brilliant','emerald','hexagon','oval','pear','flower')
print(json.dumps([make_cut({'shape':shape})['hull'] for shape in shapes]))
`]));
let hits=0,limits=0;
for(const hull of cuts)for(const pose of [front,turn(front,-17,21,33),turn(front,90,15,-40)]){
  let count=0;
  for(let i=0;i<10;i++)for(let j=0;j<10;j++){
    const x=.175*i-.75,y=.175*j-.81;
    const ray=gemRay(hull,pose,x,y,clear);
    if(!ray)continue;
    count++;
    const [u,v,w]=ray.entry;
    close(6.64*u/(.9765*(6.8-w)),x);
    close(6.64*v/(.9765*(6.8-w)),y);
    for(const {points,exits,tir,stopped} of ray.bands){
      assert.deepEqual(points[0],ray.entry);
      assert.equal(points.length,1+tir+exits.length);
      if(stopped==='limit'){
        assert.equal(points.length,65);
        limits++;
      }else assert.equal(stopped,'cutoff');
      for(const p of points){
        const local=pose.map(axis=>dot(axis,p));
        close(Math.max(...hull.map(q=>dot(q,local)-q[3])),0);
      }
      for(const {direction} of exits)close(Math.hypot(...direction),1);
      hits+=points.length-1;
    }
  }
  assert.ok(count>0 && count<100);
}
assert.ok(limits>0);
console.log({cuts:cuts.length,hits,limits});

// The two samples in the README are adjacent in the 512² centre pass.
await import('../docs/studio/engine.js');
const {library}=window.studio;
const camera=turn(front,-4,-5,-6);
for(const [x,expected] of [[351,[5,5,5]],[352,[53,43,5]]]){
  const ray=gemRay(library.five.mesh.hull,camera,(x+.5-256)*2.12/512,(255.5-210)*2.12/512,[.06,.06,.06]);
  assert.deepEqual(ray.bands.map(path=>path.points.length-1),expected);
}

await import('./absorption.mjs');

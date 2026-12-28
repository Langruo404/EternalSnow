// SPDX-License-Identifier: LicenseRef-MITNC-1.1
// Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
// Gem Absorption H0FRA7U: hatch task grab chili blend stem

// Run with node tests/absorption.mjs. Compare the studio's attenuation
// to Beer–Lambert transmission using distances measured from the polyline.
import {strict as assert} from 'node:assert';
globalThis.window ??= {};
await import('../docs/studio/ray.js');
await import('../docs/studio/engine.js');
const {library,turn}=window.studio;
const front=[[1,0,0],[0,1,0],[0,0,1]];

// One fixed oblique view per cut. Angles are degrees, (x,y) are in camera space.
const probes=[
  ['five',28.552509,-17.252409,-19.415085,0.10698,-0.116051],
  ['six',-24.090173,-24.575403,-34.609645,0.006519,0.149265],
  ['seven',14.156646,17.811287,54.768028,-0.003747,0.112564],
  ['tide',3.759494,17.094152,-76.394728,-0.030972,0.100985],
  ['lantern',1.471859,0.877311,-130.273894,-0.11985,0.058662],
  ['pear',-18.743302,-16.373428,69.517404,-0.142648,-0.036965],
  ['emerald',-12.947381,-26.07323,63.317348,-0.139893,-0.105011],
  ['star',14.864023,-23.92957,3.228663,-0.13604,-0.074679],
  ['round',4.058322,5.18631,-45.80022,0.08763,0.145115],
  ['oval',23.258818,-17.32831,-126.192426,0.03876,0.009861]
];
assert.deepEqual(probes.map(row=>row[0]).sort(),Object.keys(library).sort());
const absorption=[.5,2,4];
let samples=0,worst=0;
for(const [shape,a,b,c,x,y] of probes){
  const hull=library[shape].mesh.hull,pose=turn(front,a,b,c);
  const clear=window.gemRay(hull,pose,x,y,[0,0,0]);
  const dyed=window.gemRay(hull,pose,x,y,absorption);
  assert.ok(clear && dyed,shape);
  for(const [i,band] of dyed.bands.entries()){
    // Absorption can shorten a trace but cannot move its intersections.
    const other=clear.bands[i];
    assert.deepEqual(band.points,other.points.slice(0,band.points.length));
    const distance=[0];
    for(let k=1;k<band.points.length;k++){
      const delta=band.points[k].map((v,j)=>v-band.points[k-1][j]);
      distance.push(distance[k-1]+Math.hypot(...delta));
    }
    for(const [j,exit] of band.exits.entries()){
      const ref=other.exits[j];
      assert.equal(exit.index,ref.index);
      const expected=ref.weight*Math.exp(-absorption[i]*distance[exit.index]);
      worst=Math.max(worst,Math.abs(exit.weight-expected));
      samples++;
    }
  }
}
assert.ok(samples>0 && worst<1e-10);
console.log({cuts:probes.length,exitWeights:samples,maxAbsoluteError:worst});

// SPDX-License-Identifier: LicenseRef-MITNC-1.1
// Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
// Gem Fixture 8BPK65F: froth slush crush array buck ahead

// Run from the project root with node tests/fixture.mjs. No GPU required.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const specs=['brilliant','flower','hexagon','oval','emerald','pear'].map(shape=>({shape}));
for(const shape of ['oval','emerald','pear'])
  for(const ratio of [1.1,2])specs.push({shape,ratio});
for(const file of ['examples/lantern.json','eternal-snow/assets/demo.json'])
  specs.push(JSON.parse(readFileSync(file, 'utf8')).cut);
specs.push({shape:'custom',planes:[[1,0,0,.65],[-1,0,0,.8],[0,1,0,.9],[0,-1,0,.7],[0,0,1,.25],[0,0,-1,.5]]});
const cuts=JSON.parse(execFileSync(process.env.PYTHON||'python3',['-B','-c',`
import sys, json
sys.path.insert(0,'eternal-snow/scripts')
from facets import make_cut
print(json.dumps([make_cut(c) for c in json.load(sys.stdin)]))
`],{input:JSON.stringify(specs),maxBuffer:2**24}));

const code=readFileSync('eternal-snow/assets/engine/display.js','utf8');
let jawError=0,seatError=0,railGap=Infinity;
for(const [index,{hull,vertices}] of cuts.entries()){
  const bytes=()=>Uint8Array.from(Buffer.from(vertices,'base64'));
  const fit=Function('HULL','bytes',code+'\nreturn {fixtureMesh,fixtureOptics}')(hull,bytes);
  const params=fit.fixtureOptics();
  assert.equal(params.length,16);
  assert.ok(params.every(Number.isFinite));
  assert.strictEqual(params,fit.fixtureOptics());
  const signed=(x,y,z)=>{
    let best=-Infinity;
    for(const f of hull)best=Math.max(best,x*f[0]+y*f[1]+z*f[2]-f[3]);
    return best;
  };
  assert.ok(params[1]>0 && params[5]<0 && params[8]>0 && params[9]>0);
  for(let offset of [0,4])assert.ok(Math.abs(signed(...params.slice(offset,offset+3)))<1e-6);
  const label=JSON.stringify(specs[index]);
  for(const holder of [1,2]){
    const mesh=fit.fixtureMesh(holder);
    // Mesh packs two jaws, or two gallery tubes followed by four prongs.
    const rail=128*16*6*6;
    const offset=holder===1?0:2*rail;
    const n=holder===1?2:4;
    const length=(mesh.length-offset)/n;
    assert.ok(mesh.every(Number.isFinite));
    for(let start=0;start<mesh.length;start+=start<offset?rail:length){
      const stop=start+(start<offset?rail:length);
      let gap=Infinity,nmin=1;
      for(let i=start;i<stop;i+=6){
        const x=mesh[i],y=mesh[i+1],z=mesh[i+2];
        nmin=Math.min(nmin,Math.hypot(mesh[i+3],mesh[i+4],mesh[i+5]));
        gap=Math.min(gap,signed(x,y,z));
        if((i-start)%18===0){
          gap=Math.min(gap,signed((x+mesh[i+6]+mesh[i+12])/3,(y+mesh[i+7]+mesh[i+13])/3,(z+mesh[i+8]+mesh[i+14])/3));
        }
      }
      assert.ok(nmin>.9999,label+' invalid surface normal');
      if(holder===1){
        assert.ok(Math.abs(gap)<1e-6,label+' jaw gap '+gap);
        jawError=Math.max(Math.abs(gap),jawError);
      }else if(start<offset){
        assert.ok(gap>=0,label+' gallery penetration '+gap);
        railGap=Math.min(gap,railGap);
      }else{
        // Contact within 0.5 pixels at a 1000 px gem diameter. Also test
        // triangle centres above, to catch facets crossing the pavilion.
        assert.ok(Math.abs(gap)<.001,label+' prong gap '+gap);
        seatError=Math.max(Math.abs(gap),seatError);
      }
    }
  }
}
console.log({cuts:specs.length,jawError,seatError,railGap});

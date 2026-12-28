# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
# Gem Display 52J9BGW: glad repay visor issue aqua rival

"""Verify each presentation mode on the actual generated shaders and page."""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'eternal-snow/scripts'))
from make import BACKGROUNDS, HOLDERS, LIGHTS, build

MATRIX = """async () => {
  const {createGL,home,turn,gripAngles,wrist,gripPose,packLights,rigs}=fixture;
  const canvas=document.createElement('canvas'), gl=await createGL(canvas,()=>{throw Error('lost GL')});
  const context=canvas.getContext('webgl2');
  const pose=turn(home,11,14), size=144, view=288;
  const pixels=new Uint32Array(view*view);
  const frames=new Set();
  async function raster(mode,scene,holder,overrides={}){
    await gl.draw({pose,mode,scene,holder,view,size,refine:false,sample:0,...overrides,
      save:()=>context.readPixels(0,0,view,view,context.RGBA,context.UNSIGNED_BYTE,
                                  new Uint8Array(pixels.buffer))});
    const err=context.getError();
    if(err||!(pixels[view*(view/2)+view/2]>>>24))throw Error('draw '+[mode,scene,holder,err]);
    let hash=2166136261;
    for (const v of pixels)hash=Math.imul(hash^v,16777619);
    return hash;
  }
  for(let mode=0;mode<5;mode++)
    for(let scene=0;scene<6;scene++)
      for(let holder=0;holder<3;holder++)
        frames.add(await raster(mode,scene,holder));
  const original=await raster(4,1,2);
  for(const options of [{rotation:35},{fill:.2},{spread:2},{gain:.2}]){
    const next=await raster(4,1,2,{lights:packLights(rigs[4],options)});
    if(next===original)throw Error('lamp control did not affect output '+JSON.stringify(options));
  }
  if(await raster(4,1,2,{tableLight:.25})===original)throw Error('table light inactive');
  for(let holder=0;holder<3;holder++){
    await raster(4,1,holder);
    const far=pixels.slice();
    await raster(4,1,holder,{zoom:1.4,reuseFloor:true});
    let same=0,changed=0;
    for(let y=0;y<view;y++)for(let x=0;x<view;x++){
      const i=y*view+x;
      if(x<view*.4 && Math.hypot(x-view/2,y-view/2)>view*.39){
        if(far[i]!==pixels[i])throw Error('zoom moved the floor');
        if(far[i])same++;
      }
      if(far[i]!==pixels[i])changed++;
    }
    if(!same||changed<1000)throw Error('zoom did not isolate foreground');
  }
  const [,swing,twist]=gripAngles(wrist(gripPose([0,0,-6]),600,0,-500));
  if(Math.abs(swing-32)>.001 || Math.abs(twist+26)>.001)throw Error('grip stops');
  return frames.size;
}"""


def check_page(browser, params, interactive=False):
    page=browser.new_page(viewport={'width':1040,'height':780}, offline=True, reduced_motion='reduce')
    try:
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.set_default_timeout(10000)
        marker='\n})();'
        source=build(params)
        assert source.count(marker)==1
        page.set_content(source.replace(marker,'''
          window.fixture={createGL,home,turn,gripAngles,wrist,gripPose,packLights,rigs,
            state:()=>[scene,holder,mode,pose],idle:()=>!(busy||loading||dirty||spin||zoomRAF)};
        '''+marker))
        n=page.evaluate(MATRIX)
        assert n==len(LIGHTS)*len(BACKGROUNDS)*len(HOLDERS), n
        if interactive:
            for field, selector in [('to', '.to'), ('from', '.signature'), ('message', '.words')]:
                assert page.locator('#letter '+selector).inner_text() == params[field]
            page.click('#open')
            page.wait_for_selector('canvas:visible')
            page.wait_for_function('fixture.idle()')
            assert page.evaluate('fixture.state().slice(0,3)')==[1,1,3]
            page.click('#surface')
            page.locator('#brightness').fill('42')
            page.click('[data-scene="2"]')
            assert page.input_value('#brightness')=='0'
            page.click('[data-scene="1"]')
            assert page.input_value('#brightness')=='42'
            page.click('#mount')
            page.click('#angles [data-angle="175"]')
            pose=page.evaluate('fixture.state()[3]')
            page.click('#adjust')
            page.locator('#rotation').fill('42')
            page.click('#rigs [data-mode="4"]')
            assert page.input_value('#rotation')=='0'
            page.click('#rigs [data-mode="3"]')
            assert page.input_value('#rotation')=='42'
            assert page.evaluate('fixture.state()')==[1,1,3,pose]
            page.click('#restore')
            assert page.input_value('#rotation')=='0'
            page.click('#surface')
            for i in range(len(BACKGROUNDS)):
                page.click(f'#scenes [data-scene="{i}"]')
                assert page.evaluate('fixture.state()')==[i,1,3,pose]
            page.click('#mount')
            page.click('#holders [data-holder="2"]')
            page.wait_for_function('fixture.idle()')
            assert page.evaluate('fixture.state()')==[5,2,3,pose]
            page.click('#reread')
            assert page.locator('main[data-scene]').count()==0
            page.click('#open')
            assert page.locator('main[data-scene="5"][data-holder="2"]').count()
            page.mouse.click(55,200)
            assert page.is_hidden('#tools')
            page.mouse.click(55,200)
            assert page.is_visible('#tools')
        assert not errors,errors
        return n
    finally:
        page.close()


if __name__=='__main__':
    with sync_playwright() as play:
        browser=play.chromium.launch(executable_path=os.getenv('CHROME'),args=[
            '--ignore-gpu-blocklist','--use-angle=vulkan','--use-vulkan=native','--enable-features=Vulkan'])
        cases=[{'shape':s} for s in ('brilliant','oval','pear','flower','emerald','hexagon')]
        cases.append(json.loads((ROOT/'examples/lantern.json').read_text())['cut'])
        count=0
        note = {
            'to': 'Window 629KVK5: raft awake aloft jolly glass steam',
            'from': 'Studio G1CLVQC: filth/life/morse/yodel/woven/blurt',
            'message': 'Paper N3XUNDS: skies case axis crib clip zoom\n@holder@ <&> 💎',
        }
        for i,spec in enumerate(cases):
            n=check_page(browser,dict(cut=spec,light='six',background='paper',holder='tweezers',**note),i==0)
            count+=n
            print(spec['shape'],n,flush=True)
        print('display combinations verified',count)
        browser.close()

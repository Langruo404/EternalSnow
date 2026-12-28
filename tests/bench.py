# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
# Gem Bench RFDFR1A: mount stung fall perm tiara ranch

"""Offline Chromium/WebGL2 acceptance and timing for a single exported HTML.

Run with Python + Playwright. CHROME can override the browser executable.
Frame intervals are submissions, not panel refreshes. GPU queries cover first
draw to final composite, in a separate pass. The optional MiB reading is one
sample of the entire Chromium GPU process. No screenshots are saved.
"""
import argparse
import json
import math
import os
from pathlib import Path
from statistics import median
import subprocess
import sys
import xml.etree.ElementTree as ET

from playwright.sync_api import sync_playwright


# Observe the unmodified page, including the asynchronous GL fence. No readPixels
# or per-frame querying of GL state during the pacing measurements.
PROBE = r"""
Object.defineProperty(navigator, 'gpu', {value: undefined});
const b = window.bench = {frames:[], queries:[], timed:false};
const proto = WebGL2RenderingContext.prototype;
let rays=0, side=0, map=0, pixels=0, start=0, query=null;
const pending = new Map();
function watch(name, hook) {
  const orig=proto[name];
  proto[name]=function(...args) {return hook(this, ()=>orig.apply(this,args), ...args)};
}
watch('viewport', (gl,run,x,y,w)=>{side=w;return run()});
watch('drawArrays', (gl,run,kind,first,n)=>{
  if (!b.gl) {
    b.gl=gl;
    const info=gl.getExtension('WEBGL_debug_renderer_info');
    b.renderer=info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    b.ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }
  if (!start) {
    start=performance.now();
    if (b.timed && b.ext) {
      query=gl.createQuery();
      gl.beginQuery(b.ext.TIME_ELAPSED_EXT,query);
    }
  }
  if (kind===gl.POINTS) {rays=n;map=side}
  else if(n>3) pixels=side;
  const out=run();
  if(query && kind===gl.TRIANGLES && n===3) {
    gl.endQuery(b.ext.TIME_ELAPSED_EXT);
    b.queries.push([query,pixels]);query=null;
  }
  return out;
});
watch('fenceSync', (gl,run)=>{
  const fence=run(), row={start,at:performance.now(),rays,map,pixels};
  b.frames.push(row);pending.set(fence,row);
  rays=map=pixels=start=0;
  return fence;
});
watch('clientWaitSync', (gl,run,fence)=>{
  const result=run();
  if (pending.has(fence) && [gl.ALREADY_SIGNALED,gl.CONDITION_SATISFIED].includes(result)) {
    pending.get(fence).done=performance.now();pending.delete(fence);
  }
  return result;
});
b.settled = n => {
  const a=b.frames.slice(n).slice(-5);
  return a.length===5 && a[0].rays===393216 && a[0].map===448 &&
         a.slice(1).every(i=>!i.rays) && a.every(i=>i.done) &&
         performance.now()-a[4].done>=120;
};
b.results = () => {
  const gl=b.gl, ext=b.ext;
  if (!ext) return null;
  if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw Error('disjoint GPU clock');
  return b.queries.map(([q,px])=>{
    if(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)) throw Error('GPU timer pending');
    const ms=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;
    gl.deleteQuery(q);return [ms,px];
  });
};
addEventListener('click',event=>{
  if(event.target.closest('#open')) b.open=performance.now();
},true);
addEventListener('pointermove',event=>{
  if(event.buttons && !b.drag) b.drag=performance.now();
},true);
"""


def gpu_process(browser):
    """Sample only this browser's GPU process, never total VRAM on the host."""
    client = browser.new_browser_cdp_session()
    try:
        rows = client.send('SystemInfo.getProcessInfo')['processInfo']
        pids = {str(p['id']) for p in rows if p['type'].lower() == 'gpu'}
        raw = subprocess.check_output(['nvidia-smi', '-q', '-x'], timeout=4,
                                      stderr=subprocess.DEVNULL)
        sizes = [int(i.findtext('used_memory').split()[0])
                 for i in ET.fromstring(raw).iter('process_info')
                 if i.findtext('pid') in pids and i.findtext('used_memory', '').endswith(' MiB')]
        return sum(sizes) if sizes else None
    except (OSError, subprocess.SubprocessError, ET.ParseError):
        return None
    finally:
        client.detach()


def distribution(values):
    return {'n': len(values), 'p50': round(median(values), 2),
            'p95': round(sorted(values)[math.ceil(.95 * len(values)) - 1], 2)}


def count(page):
    return page.evaluate('bench.frames.length')


def settle(page, n):
    page.wait_for_function('n=>bench.settled(n)', arg=n)


def stopped(page):
    n = count(page)
    page.wait_for_timeout(420)
    assert count(page) == n, 'continued drawing at rest'


def center(page):
    box = page.locator('#stone').bounding_box()
    return box['x'] + box['width'] / 2, box['y'] + box['height'] / 2


def patch(page):
    x, y = center(page)
    return page.screenshot(clip={'x': x-80, 'y': y-80, 'width': 160, 'height': 160})


def pacing(page, cap):
    page.click(f'#rates [data-fps="{cap}"]')
    page.wait_for_timeout(280)
    n = count(page)
    page.wait_for_timeout(1250)
    frames = page.evaluate('n=>bench.frames.slice(n)', n)
    assert len(frames) > 2, 'rotation stalled'
    assert all(f['rays'] == 24576 and f['map'] == 448 for f in frames)
    times = [f['at'] for f in frames]
    fps = 1000 * (len(times) - 1) / (times[-1] - times[0])
    assert not cap or fps < cap * 1.10, (cap, fps)
    intervals = [b - a for a, b in zip(times, times[1:])]
    return {'fps': round(fps, 1), 'interval_ms': distribution(intervals),
            'side_px': sorted({f['pixels'] for f in frames})}


def select_light(page, mode):
    if mode < 3:
        page.click(f'#lights [data-mode="{mode}"]')
        return
    if not page.is_visible('#lightPanel'):
        page.click('#adjust')
    page.click(f'#rigs [data-mode="{mode}"]')


def desktop(page, browser):
    page.click('#open')
    page.wait_for_function("""()=>{
      const poster=document.querySelector('#poster');
      const live=bench.frames[0]?.done;
      if(!live && !(poster && poster.offsetWidth && poster.naturalWidth)) return false;
      bench.first=live || performance.now();bench.poster=!live;return true
    }""")
    result = page.evaluate("""()=>({open_to_image_ms:Math.round(bench.first-bench.open),
      poster_first:bench.poster, dom_ms:Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd)})""")
    x, y = center(page)
    before = patch(page)
    page.mouse.move(x, y)
    page.mouse.down()
    n = count(page)
    page.mouse.move(x+82, y+52, steps=8)
    page.mouse.up()
    settle(page, n)
    stopped(page)
    assert patch(page) != before, 'drag left image unchanged'
    result.update(page.evaluate("""()=>({
      renderer:bench.renderer,
      drag_to_fence_ms:Math.round(bench.frames.find(f=>f.start>=bench.drag).done-bench.drag),
      still_px:bench.frames.at(-1).pixels})"""))
    software = ('swiftshader', 'llvmpipe', 'software', 'lavapipe')
    renderer = result['renderer']
    assert renderer and not any(s in renderer.lower() for s in software), renderer
    result['browser_gpu_process_still_MiB'] = gpu_process(browser)
    images = set()
    initial = page.locator('#lights [aria-pressed="true"]').get_attribute('data-mode')
    original = int(page.locator('#rigs [aria-pressed="true"]').get_attribute('data-mode')
                   if initial == 'multi' else initial)
    for i in range(1, 6):
        n = count(page)
        select_light(page, (original+i) % 5)
        settle(page, n)
        images.add(patch(page))
    assert len(images) == 5, 'identical light renders'
    if page.is_visible('#lightPanel'):
        page.click('#adjust')
    n = count(page)
    page.click('#zoom')
    # Foreground dolly reuses the settled caustics from the same pose.
    page.wait_for_function('''n=>bench.frames.length>=n+5 &&
        bench.frames.slice(-5).every(f=>f.done && !f.rays) &&
        performance.now()-bench.frames.at(-1).done>160''',arg=n)
    assert page.evaluate('n=>bench.frames.slice(n).every(f=>!f.rays)',n)
    assert page.get_attribute('#zoom', 'aria-pressed') == 'true'
    assert patch(page) not in images
    page.click('#reset')
    assert page.get_attribute('#zoom', 'aria-pressed') == 'false'
    page.click('#auto')
    page.click('#tune')
    page.wait_for_function('n=>bench.frames.length>=n+32', arg=count(page))
    result['caps'] = {str(rate): pacing(page, rate) for rate in (24, 30, 60, 120, 0)}
    result['auto_advice'] = page.inner_text('#advice')
    assert '推荐' in result['auto_advice']
    page.click('#tune')
    page.evaluate('bench.timed=true')
    page.wait_for_function('n=>bench.frames.length>=n+36', arg=count(page))
    page.evaluate('bench.timed=false')
    n = count(page)
    page.click('#auto')
    settle(page, n)
    stopped(page)
    times = page.evaluate('bench.results()')
    result['gpu_draw_ms'] = distribution([t for t, _ in times]) if times else None
    result['gpu_side_px'] = sorted({px for _, px in times}) if times else None
    assert page.evaluate('bench.gl.getError()===0')
    page.click('#auto')
    page.click('#reread')
    page.wait_for_selector('#open')
    stopped(page)
    return result


def touch(page):
    page.wait_for_selector('#stone')
    client = page.context.new_cdp_session(page)
    x, y = center(page)

    def event(kind, *points):
        touches = [dict(id=i, x=a, y=b) for i, (a, b) in enumerate(points)]
        client.send('Input.dispatchTouchEvent', {'type': 'touch' + kind, 'touchPoints': touches})

    event('Start', (x - 45, y), (x + 45, y))
    event('Move', (x - 75, y), (x + 75, y))
    event('End')
    page.wait_for_selector('#zoom[aria-pressed="true"]')
    page.tap('#reset')
    n = count(page)
    event('Start', (x, y))
    for i in range(1, 7):
        event('Move', (x + i * 7, y + i * 5))
    event('End')
    settle(page, n)
    assert page.is_visible('canvas') and page.evaluate('bench.gl.getError()===0')
    for w, h in [(390, 844), (320, 568), (844, 390)]:
        page.set_viewport_size({'width': w, 'height': h})
        page.wait_for_timeout(150)
        for selector in ('#tune', '#reread', '#auto', '#reset', '#zoom', '#lights'):
            box = page.locator(selector).bounding_box()
            assert box and 0 <= box['x'] <= w - box['width'] + .1, (selector, box)
            assert 0 <= box['y'] <= h - box['height'] + .1, (selector, box)


def fallback(page):
    """A GPU-less visitor must get baked views or an explicit compatibility hint."""
    # Baked pages initialize only on interaction. Others may already be disabled.
    page.evaluate("document.querySelector('#auto').click()")
    page.wait_for_selector('#auto:disabled')
    assert not count(page)
    if page.is_visible('#poster'):
        views = set()
        for i in range(5):
            select_light(page,i)
            page.evaluate("document.querySelector('#poster').decode()")
            views.add(patch(page))
        assert len(views) == 5
        return 'five static views'
    assert 'WebGL' in page.inner_text('[role=status]')
    return 'compatibility hint'


def webgpu_probe(browser, path):
    """Invoke the exported WGSL renderer directly, including on CI adapters."""
    page = browser.new_page(offline=True)
    page.goto(path.resolve().as_uri())
    html, marker, end = path.read_text(encoding='utf-8').rpartition('})();')
    assert marker, 'Could not expose renderer'
    page.set_content(html + 'window.probe={createGPU,home,turn};' + marker + end)
    result = page.evaluate("""async()=>{
      const adapter=await navigator.gpu?.requestAdapter() ||
        await navigator.gpu?.requestAdapter({forceFallbackAdapter:true});
      if(!adapter) return null;
      const {vendor,architecture,isFallbackAdapter}=adapter.info;
      const canvas=document.createElement('canvas'), calls=[];
      let failed=false;
      const dispatch=GPUComputePassEncoder.prototype.dispatchWorkgroups;
      GPUComputePassEncoder.prototype.dispatchWorkgroups=function(...args) {
        calls.push(args[0]);return dispatch.apply(this,args);
      };
      const driver=await probe.createGPU(canvas,adapter,()=>failed=true);
      const frames=new Set();
      for(const [mode,angle,refine,sample,scene=0,holder=0] of [
        [0,0,false,0],[1,0,false,0],[2,0,false,0],[3,0,false,0],[4,0,false,0],
        [3,16,false,0,1,1],[4,16,false,0,2,2],[4,16,true,0,2,2],[4,16,true,1,2,2]]){
        const done=driver.draw({pose:probe.turn(probe.home,angle,0),size:160,view:320,
                                mode,refine,sample,scene,holder});
        if(!refine) frames.add(canvas.toDataURL());
        await done;
      }
      if(failed || frames.size!==7 || calls.join()!=='384,384,384,384,384,384,384,4096')
        throw Error('WebGPU output or dispatch failed '+frames.size+' '+calls);
      return {vendor,architecture,isFallbackAdapter,distinct:frames.size,workgroups:calls};
    }""")
    page.close()
    return result


def run(path, test_webgpu):
    args = ['--ignore-gpu-blocklist']
    if sys.platform.startswith('linux'):
        args += ['--use-angle=vulkan', '--use-vulkan=native', '--enable-features=Vulkan']
    result = {'bytes': path.stat().st_size}
    with sync_playwright() as p:
        browser = p.chromium.launch(args=args, executable_path=os.getenv('CHROME'))
        result['chromium'] = browser.version
        for mode in ('desktop', 'touch', 'fallback'):
            mobile = mode == 'touch'
            errors, network = [], []
            viewport = dict(width=390, height=844) if mobile else dict(width=1280, height=800)
            page = browser.new_page(viewport=viewport, device_scale_factor=3 if mobile else 1,
                                    has_touch=mobile, is_mobile=mobile, reduced_motion='reduce', offline=True)
            page.set_default_timeout(15000)
            page.add_init_script(PROBE)
            if mode == 'fallback':
                page.add_init_script("HTMLCanvasElement.prototype.getContext=()=>null")
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('request', lambda r: network.append(r.resource_type)
                    if r.url.startswith(('http:', 'https:')) else None)
            page.goto(path.resolve().as_uri() + ('' if mode == 'desktop' else '#gem'))
            if mode == 'fallback':
                result['no_gpu'] = fallback(page)
            elif mobile:
                touch(page)
            else:
                result.update(desktop(page, browser))
            assert not network and not errors, (network, errors)
            page.close()
        browser.close()
        if test_webgpu:
            # Test the second shader implementation independently of native GL.
            # Software validation carries no WebGPU performance implication.
            args = ['--enable-unsafe-webgpu', '--use-angle=swiftshader',
                    '--use-vulkan=swiftshader', '--enable-features=Vulkan']
            software = p.chromium.launch(args=args, executable_path=os.getenv('CHROME'))
            result['webgpu'] = webgpu_probe(software, path)
            software.close()
            assert result['webgpu'], 'No WebGPU adapter'
    return dict(result, offline=True, lights=5, still_samples=5, idle=True, touch_emulation=True)


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run without -O to enable acceptance checks')
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('html', type=Path)
    parser.add_argument('--webgpu', action='store_true', help='Also run the WGSL smoke test in SwiftShader')
    args = parser.parse_args()
    print(json.dumps(run(args.html, args.webgpu), ensure_ascii=False, separators=(',', ':')))

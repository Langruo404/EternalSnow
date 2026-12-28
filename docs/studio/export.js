(() => {
  'use strict';

  // Match make.silhouette for devices with neither WebGPU nor WebGL 2.
  // Each triangle has three packed float32 vertices (position, face normal).
  function silhouettes(mesh, {color, tilt}) {
    const bytes = Uint8Array.from(atob(mesh.vertices), c => c.charCodeAt(0));
    const vertices = new DataView(bytes.buffer);
    const rotations = tilt.map(a => [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)]);
    const rotate = (a, b, [c, s]) => [a * c - b * s, a * s + b * c];
    function transform(offset) {
      let [x, y, z] = [0, 4, 8].map(i => vertices.getFloat32(offset + i, true));
      [x, y] = rotate(x, y, rotations[2]);
      [y, z] = rotate(y, z, rotations[1]);
      [z, x] = rotate(z, x, rotations[0]);
      return [x, y, z];
    }

    const faces = [];
    for (let start = 0; start < bytes.length; start += 72) {
      const [x, y, z] = transform(start + 12);
      if (z <= 0) continue;
      const points = [0, 24, 48].map(i => {
        const [u, v] = transform(start + i);
        return (u * 465).toFixed(2) + ',' + (-v * 465).toFixed(2);
      });
      faces.push({x, y, z, points: points.join(' ')});
    }

    const directions = [[-.6, .5], [-.9, .2], [.6, .3], [-.42, -.8], [.23, .94]];
    return directions.map(([dx, dy]) => {
      let svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1000 -1000 2000 2000">';
      for (const {x, y, z, points} of faces) {
        const light = .2 + .7 * Math.abs(x * dx + y * dy + z * .43) + .17 * Math.cos(14 * x - 18 * y);
        const fill = '#' + color.map(v => {
          const value = Math.min(255, Math.floor(24 + 243 * light * Math.exp(-v * .88)));
          return value.toString(16).padStart(2, '0');
        }).join('');
        svg += `<polygon points="${points}" fill="${fill}" stroke="${fill}" stroke-width="1.5"/>`;
      }
      return 'data:image/svg+xml;base64,' + btoa(svg + '</svg>');
    });
  }

  const entities = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;', '\n': '<br>'};
  const escape = text => text.replace(/[&<>"'\n]/g, c => entities[c]);
  const json = value => JSON.stringify(value).replace(/</g, '\\u003c');

  window.giftHTML = function giftHTML(recipe, mesh) {
    const {page, defaults, lights} = offlineGiftTemplate;
    const config = {...defaults, ...recipe};
    const {color, tilt, light, title} = config;
    const mode = lights.indexOf(light);
    if (mode < 0) throw new Error('light 可选 ' + lights.join(' / '));
    for (const [key, lo, hi] of [['color', 0, 4], ['tilt', -360, 360]]) {
      const values = config[key];
      if (!Array.isArray(values) || values.length !== 3 ||
          !values.every(v => Number.isFinite(v) && v >= lo && v <= hi))
        throw new Error(`${key} 需要三个 ${lo} 至 ${hi} 的数字`);
    }

    const slots = {};
    for (const [key, limit] of [['title', 24], ['to', 64], ['from', 64], ['message', 600]]) {
      const text = config[key];
      if (typeof text !== 'string' || Array.from(text).length > limit || text.includes('\0'))
        throw new Error(`${key} 需要不超过 ${limit} 个字符的文字`);
      slots[key] = escape(text);
    }
    if (title && (!title.trim() || /[\r\n]/.test(title)))
      throw new Error('请给宝石取一个单行名字');
    slots.heading = title ? `<h1>${slots.title}</h1>` : '<h1 hidden></h1>';
    if (!title) slots.title = '宝石';
    slots.mode = mode;
    slots.color = json(color);
    slots.tilt = json(tilt);
    slots.cut = json([mesh]);
    slots.posters = json(silhouettes(mesh, config));
    // One callback pass preserves literal @slots@ and $ sequences in letters.
    return page.replace(/@([a-z]+)@/g, (_, key) => slots[key]);
  };
})();

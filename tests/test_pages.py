# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
# Gem Pages STFJD7Y: decaf watch gore shape tilt coma

import re
import zipfile
from unittest import TestCase

from tools.studio import studio_engine
from tools.pages import BUNDLE, DOCS, EXAMPLES, ROOT, SKILL, TDM, build, links, pages


class TestPages(TestCase):
    def test_downloadable_skill(self):
        with zipfile.ZipFile(DOCS / BUNDLE) as package:
            expected = {p.relative_to(ROOT).as_posix() for p in SKILL.rglob('*')
                        if p.is_file() and '__pycache__' not in p.parts
                        and not p.name.startswith('.')}
            installed = [name for name in package.namelist() if name.startswith(SKILL.name + '/')]
            self.assertCountEqual(installed, expected)
            for path in expected:
                self.assertTrue(package.read(path) == (ROOT / path).read_bytes(), path)

    def test_workshop_download(self):
        with zipfile.ZipFile(DOCS / BUNDLE) as bundle:
            expected = {'workshop.html', 'examples/spring.json', 'examples/lantern.json'}
            for page in ('workshop.html', 'index.html'):
                expected.update(re.findall(r'(?:src|href)="([^"#]+)(?:#[^"]*)?"',
                                           (DOCS / page).read_text(encoding='utf-8')))
            expected.discard('data:,')
            workshop = [name for name in bundle.namelist() if not name.startswith(SKILL.name + '/')]
            self.assertCountEqual(workshop, expected)
            for name in expected:
                base = ROOT if name.startswith('examples/') else DOCS
                self.assertTrue(bundle.read(name) == (base / name).read_bytes(), name)

    def test_site_preferences(self):
        rules = (DOCS / 'robots.txt').read_text(encoding='utf-8').splitlines()
        self.assertEqual([s for s in rules if s and not s.startswith('#')],
                         ['User-agent: ClaudeBot', 'Disallow: /'])
        for name in EXAMPLES:
            self.assertEqual((DOCS / (name + '.html')).read_text(encoding='utf-8').count(TDM), 1)
        self.assertNotIn(TDM, build({'message': 'A private note'}))

    def test_standalone_license(self):
        license_text = (ROOT / 'LICENSE').read_text(encoding='utf-8')
        for path in (ROOT / 'eternal-snow/LICENSE', DOCS / 'LICENSE.txt'):
            self.assertEqual(path.read_text(encoding='utf-8'), license_text)
        self.assertEqual(build({}).count(license_text), 1)
        for name in ('index.html', 'workshop.html'):
            self.assertIn('rel="license" href="LICENSE.txt"', (DOCS / name).read_text(encoding='utf-8'))

    def test_readme_targets(self):
        local = links((ROOT / "README.md").read_text(encoding="utf-8"), "docs")
        url = "https://owner.github.io/eternal-snow/"
        published = links(local, url)
        self.assertIn(url + BUNDLE, published)
        self.assertEqual(links(published, "docs"), local)
        self.assertEqual(links(published, url), published)
        for name in EXAMPLES:
            filename = name + ".html"
            self.assertIn(url + filename, published)
            self.assertTrue((DOCS / filename).is_file())
        self.assertEqual(set(re.findall(r'<a href="docs/(\w+)\.html(?:#\w+)?">', local)),
                         {"index", "spring", "tide", "lantern", "workshop"})

    def test_caption_and_fragment_survive_rebinding(self):
        caption = 'Plinth FI4IW49: gave unit civic draw fancy clad'
        hint = 'Iridescence 92IE9DO: chant, sect, swing, baton, bully, slam'
        sample = f'[{caption}](docs/tide.html#gem)\n<a href="docs/rose.html#gem">{hint}</a>'
        source = sample + '\n' + (ROOT / 'README.md').read_text(encoding='utf-8')
        url = 'https://example.org/gems/'
        published = links(source, url)
        self.assertTrue(published.startswith(sample.replace('docs/', url)))
        self.assertTrue(links(published, 'docs') == links(source, 'docs'))

    def test_workshop_renderer(self):
        saved = (DOCS / 'studio/engine.js').read_text(encoding='utf-8')
        # Compare the shader sources and the runtime, ignoring mesh rounding.
        def code(data):
            return data.split('const SHADERS=', 1)[1]
        self.assertTrue(code(saved) == code(studio_engine()), 'Run python3 tools/pages.py')

    def test_showcase_links_open_the_stone_in_the_picture(self):
        readme = links((ROOT / 'README.md').read_text(encoding='utf-8'), 'docs')
        self.assertIn('<a href="docs/index.html">', readme)
        photos = re.findall(r'media/snow-([a-z]+)\.webp\)\]\(docs/([^)]*)\)', readme)
        self.assertEqual(photos, [
            ('face', 'index.html'), ('paper', 'index.html#paper'),
            ('backgrounds', 'index.html#surfaces'), ('fill', 'index.html#fill'),
            ('tweezers', 'index.html#tweezers'), ('mount', 'index.html#prongs'),
            ('lights', 'index.html#lights'), ('fps', 'index.html#fps'),
        ])
        self.assertEqual(readme.count('docs/tide.html#gem'), 2)
        self.assertNotIn('location.replace(', (SKILL / 'assets/demo.html').read_text(encoding='utf-8'))

    def test_live_examples(self):
        for name, html in pages().items():
            saved = (DOCS / (name + ".html")).read_text(encoding="utf-8")
            # Ignore platform differences in rounded vertex buffers and SVG previews.
            def without_buffers(text):
                return re.sub(r", CUTS=.*?, POSTERS=.*?;\n", ";\n", text, count=1)
            self.assertTrue(without_buffers(saved) == without_buffers(html),
                            f"{name} is stale, run python3 tools/pages.py")

    def test_engraved_snow_viewer(self):
        snow = (DOCS / 'index.html').read_text(encoding='utf-8')
        for marker in ('<h1>永雪</h1>', 'id="stone"', 'id="holders"', 'id="lightPanel"',
                       'id="measure"', 'createGL(', 'createGPU(', 'innerHit(', 'openView('):
            self.assertTrue(marker in snow, marker)
        self.assertFalse('framesWebP' in snow or 'id="letter"' in snow)
        self.assertEqual(snow.count((ROOT / 'LICENSE').read_text(encoding='utf-8')), 1)

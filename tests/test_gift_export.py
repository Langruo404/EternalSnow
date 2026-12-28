# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
# Gem Gift_Export S28D9W9: buzz hung score marry slug swipe

import json
import shutil
import subprocess
from unittest import TestCase, skipUnless

from tools.gift_template import LIGHTS, ROOT, build, check, gift_template

STUDIO = ROOT / 'docs/studio'


class TestBrowserGift(TestCase):
    def test_current_template(self):
        self.assertTrue((STUDIO / 'template.js').read_text(encoding='utf-8') == gift_template(),
                        'Run python3 tools/gift_template.py')

    @skipUnless(shutil.which('node'), 'Browser export comparison requires Node.js')
    def test_browser_matches_skill(self):
        letter = '@code@ @heading@ @mode@ $& $1 $\'\n</script><img onerror="alert(1)">💎'
        cases = [
            {},
            {'title': '', 'cut': {'shape': 'pear'}, 'light': 'spot'},
            {'to': 'Parcel RS36JGN: maker trio react alarm trap mousy', 'from': 'Signatory HRII5DN: stuff-thus-stark-aroma-lunch-rash',
             'message': 'Dedication 1YJWUVX: spend chop acid trick derby sport\n@license@ 💎 & <雪>', 'light': 'six'},
            {'title': '@title@ <"宝石">', 'to': '$&', 'from': '@to@', 'message': letter,
             'cut': {'shape': 'emerald'}, 'color': [0.1, 0.8, 3], 'tilt': [5, -12, 7],
             'light': 'studio'},
        ]
        args = [(recipe, check(recipe)[1]) for recipe in cases]
        script = 'globalThis.window=globalThis;\n' + gift_template()
        script += (STUDIO / 'export.js').read_text(encoding='utf-8')
        script += '\nfor (const args of ' + json.dumps(args) + ') console.log(JSON.stringify(giftHTML(...args)));'
        output = subprocess.run(['node', '-'], input=script, capture_output=True,
                                text=True, check=True).stdout.splitlines()
        self.assertEqual(len(output), len(cases))
        license_text = (ROOT / 'LICENSE').read_text(encoding='utf-8')
        for recipe, line in zip(cases, output):
            page = json.loads(line)
            self.assertEqual(page.count(license_text), 1)
            if '@license@' in recipe.get('message', ''):
                self.assertTrue('<br>@license@ 💎 &amp; &lt;雪&gt;' in page)
            self.assertEqual(page.count('</script>'), 1)
            before, tail = page.split(', CUTS=', 1)
            cut, tail = tail.split(', POSTERS=', 1)
            posters, after = tail.split(';\n', 1)
            images = json.loads(posters)
            self.assertEqual(len(set(images)), len(LIGHTS))
            self.assertTrue(all(s.startswith('data:image/svg+xml;base64,') for s in images))
            # JS and Python can spell the same floating point value differently.
            expected, rest = build(recipe, images).split(', CUTS=', 1)
            mesh, code = rest.split(', POSTERS=', 1)
            self.assertEqual(json.loads(cut), json.loads(mesh))
            self.assertTrue(before == expected and code == posters + ';\n' + after)

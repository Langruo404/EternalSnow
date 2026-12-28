# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
# Gem Gift Template WIN6L8M: sauna tamer trend bash hedge bride

"""Prepare the skill's standalone gift page for offline browser exports."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'eternal-snow/scripts'))
from make import LIGHTS, build, check


def gift_template():
    defaults, mesh = check({})
    # Distinct sample text lets the count check below catch a missing or
    # repeated letter field, even if the same @token@ occurs in the engine.
    labels = {
        'to': 'Envelope PBA9KRE: stray decal clump ocean bask trial',
        'message': 'Inscription QAERU18: gown-rinse-thump-cable-bonus-treat',
        'from': 'Signet RLAPJYE: outer plaza body badge mute slang',
    }
    posters = ['@posters@'] * len(LIGHTS)
    page = build(dict(labels, title='@title@'), posters)

    def compact(value):
        return json.dumps(value, separators=(',', ':'))

    # Replace only the known data positions, failing the build if the engine
    # layout changes. No example stone, letter or poster travels with the page.
    slots = {
        **{text: f'@{key}@' for key, text in labels.items()},
        '<h1>@title@</h1>': '@heading@',
        compact([mesh]): '@cut@',
        compact(posters): '@posters@',
        compact(defaults['color']): '@color@',
        compact(defaults['tilt']): '@tilt@',
        'mode=' + str(LIGHTS.index(defaults['light'])) + ',': 'mode=@mode@,',
    }
    for value, slot in slots.items():
        if page.count(value) != 1:
            raise ValueError(f'Expected one position for {slot} in the gift page')
        page = page.replace(value, slot)
    data = {'page': page, 'defaults': defaults, 'lights': LIGHTS}
    return 'const offlineGiftTemplate=' + compact(data) + ';\n'


if __name__ == '__main__':
    dest = ROOT / 'docs/studio/template.js'
    dest.parent.mkdir(exist_ok=True)
    dest.write_text(gift_template(), encoding='utf-8')

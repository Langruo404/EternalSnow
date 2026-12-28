# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
# Gem Accept 9V2FACG: lyric drive rule spied finch false

"""Build the public examples in docs/ for GitHub Pages.

Before publishing, run python3 tools/pages.py --url https://OWNER.github.io/REPO/
with the real Pages root. Select main /docs in Settings > Pages. Pass --url docs
to restore local links. The build also syncs the license for standalone installs.
On shared domains the host owner must merge the printed rule into /robots.txt.
"""
import argparse
import json
import re
import sys
import zipfile
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'eternal-snow/scripts'))
from make import build

DOCS = ROOT / 'docs'
EXAMPLES = ('index', 'spring', 'tide', 'lantern', 'rose', 'workshop')
TDM = '<meta name="tdm-reservation" content="1">'
SKILL = ROOT / 'eternal-snow'
BUNDLE = 'personal-gem.zip'
TARGETS = tuple(key + '.html' for key in EXAMPLES) + (BUNDLE,)


def resource_archive():
    """Bundle the offline workshop and a self-contained, installable skill."""
    members = ['LICENSE', 'SKILL.md', 'agents/openai.yaml',
               'assets/demo.html', 'assets/demo.json', 'assets/cuts.jpg']
    for pattern in ('scripts/*.py', 'references/*.md', 'assets/engine/*'):
        members.extend(p.relative_to(SKILL).as_posix() for p in SKILL.glob(pattern)
                       if p.is_file() and not p.name.startswith('.') and not p.is_symlink())
    files = {f'{SKILL.name}/{name}': SKILL / name for name in members}
    # Only public assets. Avoid nesting the downloads or copying local builds.
    for name in ('workshop.html', 'index.html', 'snow.js', 'snow.webp', 'LICENSE.txt',
                 'studio/studio.css', 'studio/engine.js', 'studio/ray.js',
                 'studio/workshop.js', 'studio/template.js', 'studio/export.js'):
        files[name] = DOCS / name
    for name in ('examples/spring.json', 'examples/lantern.json'):
        files[name] = ROOT / name
    result = BytesIO()
    with zipfile.ZipFile(result, 'w') as package:
        for name, path in sorted(files.items()):
            entry = zipfile.ZipInfo(name)
            entry.external_attr = 0o100644 << 16
            package.writestr(entry, path.read_bytes(), zipfile.ZIP_DEFLATED)
    return result.getvalue()


def pages():
    spring, lantern = [
        json.loads((ROOT / 'examples' / (k + '.json')).read_text(encoding='utf-8'))
        for k in ('spring', 'lantern')
    ]
    # Only the public Tide demo has the README's preset links. Keep its
    # renderer private to the page and leave exported letters untouched.
    tide = (SKILL / 'assets/demo.html').read_text(encoding='utf-8')
    end = '\n})();\n</script>'
    if tide.count(end) != 1:
        raise ValueError('Check the demo script boundary before adding showroom views')
    views = (ROOT / 'tools/showcase.js').read_text(encoding='utf-8')
    gifts = {
        'spring': build(spring),
        'lantern': build(lantern),
        'rose': build(dict(lantern, color=spring['color'])),
        'tide': tide.replace(end, '\n' + views + end),
    }
    # Reserve mining rights on our examples, without setting preferences on
    # personal letters created by users in the offline renderer or workshop.
    charset = '<meta charset="utf-8">'
    return {key: page.replace(charset, charset + '\n' + TDM, 1) for key, page in gifts.items()}


def links(text, url):
    base = url.rstrip('/') + '/'
    parts = urlsplit(base)
    if url != 'docs' and (parts.scheme != 'https' or not parts.hostname or parts.query
                          or parts.fragment or parts.username or re.search(r'[\s"<>)]', url)):
        raise ValueError('Expected the HTTPS Pages site URL or "docs" for local links')
    for name in TARGETS:
        pattern = r'(href="|\]\()(?:docs/|https://[^\s"<>)]*/)' + re.escape(name) + r'(?=["#)])'
        text, count = re.subn(pattern, lambda match: match[1] + base + name, text)
        if not count:
            raise ValueError('Missing README link for ' + name)
    return text


if __name__ == '__main__':
    from gift_template import gift_template
    from studio import studio_engine

    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--url', help='Project site root, e.g. https://owner.github.io/eternal-snow/')
    args = p.parse_args()
    # Both the skill folder and the Pages site ship without the repository root.
    license_text = (ROOT / 'LICENSE').read_bytes()
    (ROOT / 'eternal-snow/LICENSE').write_bytes(license_text)
    (DOCS / 'LICENSE.txt').write_bytes(license_text)
    readme = ROOT / 'README.md'
    if args.url:
        updated = links(readme.read_text(encoding='utf-8'), args.url)
    (DOCS / 'studio' / 'template.js').write_text(gift_template(), encoding='utf-8')
    (DOCS / 'studio' / 'engine.js').write_text(studio_engine(), encoding='utf-8')
    for name, html in pages().items():
        (DOCS / (name + '.html')).write_text(html, encoding='utf-8')
    (DOCS / BUNDLE).write_bytes(resource_archive())
    if args.url:
        readme.write_text(updated, encoding='utf-8')
        base = urlsplit(args.url.rstrip('/') + '/')
        if base.hostname and base.path != '/':
            print(f'Merge into https://{base.netloc}/robots.txt for this project only')
            print(f'User-agent: ClaudeBot\nDisallow: {base.path}')

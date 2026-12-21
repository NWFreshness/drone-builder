#!/usr/bin/env python3
"""Build the Drone Lab pages into self-contained HTML files (no network or external tools needed).

    python3 build.py          # write drone-assembly.html, drone-lab.html, drone-flight.html
    python3 build.py --check  # verify the built HTML files match src/ (exit 1 if stale)

src/drone-assembly.html gets core.js, drones-data.js, drone-draw.js inlined plus the
version-controlled Colorfigures head/body extras from src/assembly-extras.html.
The hub and the flight simulator get the shared JS files inlined directly.
"""
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
SRC = HERE / 'src'
EXTRAS = SRC / 'assembly-extras.html'

HEAD_MARK = '<!-- HEAD -->\n'
BODY_MARK = '\n<!-- BODY -->\n'

SHARED_SCRIPTS = ['core.js', 'drones-data.js', 'drone-draw.js']
TARGETS = [
    ('drone-assembly.html', True),
    ('drone-lab.html', False),
    ('drone-flight.html', False),
]


def load_extras():
    raw = EXTRAS.read_text(encoding='utf-8')
    if not raw.startswith(HEAD_MARK) or BODY_MARK not in raw:
        raise ValueError(f'Invalid marker format in {EXTRAS.name}')
    head_end = raw.index(BODY_MARK)
    head = raw[len(HEAD_MARK):head_end]
    body = raw[head_end + len(BODY_MARK):]
    if body.endswith('\n'):
        body = body[:-1]
    return head, body


def inline_scripts(page, names):
    for name in names:
        pattern = re.compile(r'<script\s+src="' + re.escape(name) + r'"\s*>\s*</script>')
        match = pattern.search(page)
        if match:
            content = (SRC / name).read_text(encoding='utf-8')
            page = page[:match.start()] + '<script>\n' + content + '\n</script>' + page[match.end():]
    return page


def render(filename, with_extras=False):
    page = (SRC / filename).read_text(encoding='utf-8')
    page = inline_scripts(page, SHARED_SCRIPTS)
    if with_extras:
        head_extra, body_extra = load_extras()
        head_idx = page.index('</head>')
        page = page[:head_idx] + head_extra + page[head_idx:]
        body_idx = page.index('</body>')
        page = page[:body_idx] + body_extra + page[body_idx:]
    return page


def main(argv):
    check_mode = '--check' in argv
    unknown = [a for a in argv if a != '--check']
    if unknown:
        print(f'Unknown argument(s): {" ".join(unknown)}', file=sys.stderr)
        print('Usage: python3 build.py [--check]', file=sys.stderr)
        return 2

    stale = []
    for filename, with_extras in TARGETS:
        src_path = SRC / filename
        if not src_path.exists():
            continue
        out_path = HERE / filename
        expected = render(filename, with_extras=with_extras)
        if check_mode:
            current = out_path.read_text(encoding='utf-8') if out_path.exists() else None
            if current != expected:
                stale.append(filename)
        else:
            out_path.write_text(expected, encoding='utf-8')
            print('wrote', filename)

    if check_mode:
        if stale:
            print('Stale build output(s): ' + ', '.join(stale), file=sys.stderr)
            print('Run `python3 build.py` to regenerate.', file=sys.stderr)
            return 1
        print('build check OK: all HTML outputs match src/')
    return 0


if __name__ == '__main__':
    raise SystemExit(main(sys.argv[1:]))

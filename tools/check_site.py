# -*- coding: utf-8 -*-
"""
Site validators.

  python tools/check_links.py   every local href/src resolves to a real file
  python tools/check_i18n.py    locale parity + no hardcoded copy left on the
                                multilingual pages + every referenced key exists
"""
import json
import os
import re
import sys
import urllib.parse
from html.parser import HTMLParser
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Pages that participate in the multilingual surface. Every entry is emitted
# into all three trees (root = zh-CN, zh_tw/ = zh-TW, en_us/ = English).
# The remaining HTML files (zh_CN tools/archive) are the Chinese-language
# archive on purpose, and zh_CN/nlwm is a plain redirect stub.
MULTILINGUAL_PAGES = [
    'index.html',
    'resources.html',
    'project.html',
    'ocode.html',
    'about.html',
    'server.html',
    'nlwm/index.html',
    'Wiki/Pinkoc/index.html',
    'Wiki/Pinkoc/Getting_To_Start/index.html',
    'Wiki/Pinkoc/Code_of_Conduct/index.html',
    'Wiki/Pinkoc/Gameplay/index.html',
    'PinFiles/jftw/index.html',
    'PinFiles/jftw/V4.0.0/index.html',
]

MIRROR_TREES = [
    ('', 'zh-CN'),
    ('zh_tw/', 'zh-TW'),
    ('en_us/', 'en'),
]

I18N_PAGES = [tree + page for tree, _loc in MIRROR_TREES for page in MULTILINGUAL_PAGES]

LOCALE_FOR_PAGE = {tree + page: loc for tree, loc in MIRROR_TREES for page in MULTILINGUAL_PAGES}

LINK_RE = re.compile(r'(?:href|src)\s*=\s*["\']([^"\']+)["\']', re.I)


# ---------------------------------------------------------------------------
def check_links():
    files = []
    for dp, dn, fn in os.walk(ROOT):
        if '.git' in dp or '.build' in dp or 'tools' in dp:
            continue
        for f in fn:
            if f.lower().endswith(('.html', '.htm')):
                files.append(os.path.abspath(os.path.join(dp, f)))

    problems = []
    for f in sorted(files):
        rel = os.path.relpath(f, ROOT).replace('\\', '/')
        text = open(f, encoding='utf-8', errors='replace').read()
        for i, ln in enumerate(text.split('\n'), 1):
            for m in LINK_RE.finditer(ln):
                raw = m.group(1).strip()
                if not raw or raw.startswith(('#', 'javascript:', 'mailto:', 'tel:', 'data:')):
                    continue
                if re.match(r'^https?://', raw, re.I):
                    continue
                path = urllib.parse.unquote(raw.split('#')[0].split('?')[0])
                if not path:
                    continue
                if path.startswith('/'):
                    target = os.path.join(ROOT, path.lstrip('/'))
                else:
                    target = os.path.abspath(os.path.join(os.path.dirname(f), path))
                if os.path.exists(target):
                    continue
                for ext in ('.html', '.htm'):
                    if os.path.exists(target + ext):
                        break
                else:
                    if os.path.exists(os.path.join(target, 'index.html')):
                        continue
                    problems.append((rel, i, raw, 'ABS' if path.startswith('/') else 'REL'))
    return problems


# ---------------------------------------------------------------------------
class CopyScanner(HTMLParser):
    """Flags CJK text nodes / attributes that are not driven by data-i18n."""

    ALLOW_TEXT_IDS = {'flipText'}          # rendered from the i18n dictionary by JS
    ALLOW_TEXT_ATTRS = {'data-qa-lang-label', 'data-qa-lang-list'}
    CHECKED_ATTRS = ('aria-label', 'placeholder', 'title', 'alt')
    CJK = re.compile(r'[\u4e00-\u9fff]')

    def __init__(self, page):
        super().__init__(convert_charrefs=True)
        self.page = page
        self.stack = []
        self.skip = 0
        self.issues = []

    # -- helpers ----------------------------------------------------------
    def managed(self):
        for tag, attrs, _ in self.stack:
            if any(a.startswith('data-i18n') for a in attrs):
                return True
            if attrs.get('id') in self.ALLOW_TEXT_IDS:
                return True
            if any(a in self.ALLOW_TEXT_ATTRS for a in attrs):
                return True
            # Language names in the static switcher are natively-written on
            # purpose (简体中文 / 繁體中文 / English).
            cls = attrs.get('class') or ''
            if 'lang-menu' in cls:
                return True
        return False

    # -- parser hooks ------------------------------------------------------
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in ('script', 'style'):
            self.skip += 1
            self.stack.append((tag, attrs, True))
            return
        if tag not in ('br', 'img', 'input', 'meta', 'link', 'hr', 'source', 'area', 'base', 'col', 'embed', 'track', 'wbr'):
            self.stack.append((tag, attrs, False))
        self.check_attrs(attrs)

    def handle_endtag(self, tag):
        if tag in ('script', 'style') and self.skip:
            self.skip -= 1
        while self.stack:
            t, _a, _s = self.stack.pop()
            if t == tag:
                break

    def handle_startendtag(self, tag, attrs):
        self.check_attrs(dict(attrs))

    def handle_data(self, data):
        if self.skip:
            return
        text = data.strip()
        if not text or not self.CJK.search(text):
            return
        if self.managed():
            return
        line = self.getpos()[0]
        self.issues.append((line, text[:60]))

    def check_attrs(self, attrs):
        if self.skip:
            return
        has_i18n_attr = 'data-i18n-attr' in attrs
        for name in self.CHECKED_ATTRS:
            value = attrs.get(name)
            if value and self.CJK.search(value) and not has_i18n_attr:
                self.issues.append((self.getpos()[0], '[%s] %s' % (name, value[:50])))


def check_i18n():
    src = open(os.path.join(ROOT, 'assets', 'i18n-data.js'), encoding='utf-8').read()
    payload = src.split('window.QA_I18N_DATA =', 1)[1].strip().rstrip(';').strip()
    data = json.loads(payload)

    locales = list(data)
    base_keys = set(data[locales[0]])
    report = {'locales': locales, 'parity': [], 'missing_keys': [], 'hardcoded': []}

    for loc in locales:
        miss = base_keys - set(data[loc])
        extra = set(data[loc]) - base_keys
        if miss or extra:
            report['parity'].append((loc, sorted(miss), sorted(extra)))

    for page in I18N_PAGES:
        full = os.path.join(ROOT, page)
        if not os.path.exists(full):
            report['hardcoded'].append((page, 0, 'PAGE MISSING'))
            continue
        text = open(full, encoding='utf-8').read()
        # the tree and the declared locale must agree
        want = LOCALE_FOR_PAGE[page]
        m = re.search(r'<html[^>]*data-qa-locale="([^"]+)"', text)
        if not m:
            report['hardcoded'].append((page, 0, 'MISSING data-qa-locale'))
        elif m.group(1) != want:
            report['hardcoded'].append((page, 0, 'LOCALE MISMATCH: %s != %s' % (m.group(1), want)))
        # hreflang alternates must cover all three trees
        for hreflang, marker in (('zh-TW', '/zh_tw/'), ('en', '/en_us/')):
            if not re.search(r'rel="alternate" hreflang="%s" href="[^"]*%s' % (hreflang, marker), text):
                report['hardcoded'].append((page, 0, 'MISSING hreflang %s' % hreflang))
        for m2 in re.finditer(r'data-i18n(?:-html|-json|-attr)?="([^"]+)"', text):
            for key in re.split(r'[;,]', m2.group(1)):
                key = key.split(':')[-1].strip()
                if not key:
                    continue
                for loc in locales:
                    if key not in data[loc]:
                        report['missing_keys'].append((page, key, loc))
        scanner = CopyScanner(page)
        scanner.feed(text)
        for line, snippet in scanner.issues:
            report['hardcoded'].append((page, line, snippet))
    return report


# ---------------------------------------------------------------------------
def main():
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    ok = True

    if which in ('all', 'links'):
        problems = check_links()
        print('== links ==')
        for rel, line, raw, kind in problems:
            ok = False
            print('  MISSING %-3s %s L%d -> %s' % (kind, rel, line, raw))
        print('   broken links:', len(problems))

    if which in ('all', 'i18n'):
        rep = check_i18n()
        print('== i18n ==')
        print('   locales:', ', '.join(rep['locales']))
        for loc, miss, extra in rep['parity']:
            ok = False
            print('   PARITY %s missing=%s extra=%s' % (loc, miss, extra))
        for page, key, loc in rep['missing_keys']:
            ok = False
            print('   MISSING KEY %s in %s (%s)' % (key, page, loc))
        for page, line, snippet in rep['hardcoded']:
            ok = False
            print('   HARDCODED %s L%s: %s' % (page, line, snippet))
        print('   parity issues:', len(rep['parity']),
              '| missing keys:', len(rep['missing_keys']),
              '| hardcoded:', len(rep['hardcoded']))

    print('RESULT:', 'OK' if ok else 'FAIL')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()

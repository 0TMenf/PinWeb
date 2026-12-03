# -*- coding: utf-8 -*-
"""
Migrate the legacy zh_CN subtree:

  * every pictographic emoji becomes a `qa-icon` glyph (site-wide requirement),
  * `assets/qa-icons.css` is linked from each page,
  * hyperlinks that pointed at files which do not exist are repaired,
  * the stale duplicate `zh_CN/ocode.html` becomes a redirect to the
    canonical root page.

These pages are the archived Chinese-language tools; their copy stays in
Chinese on purpose (they are the zh_CN locale archive, not part of the
multilingual navigation surface).
"""
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Longest keys first so that VS16 sequences are handled before bare codepoints.
EMOJI = {
    '🥔': 'potato', '🌐': 'globe', '🎮': 'gamepad', '📚': 'book', '🤔': 'thinking',
    '📁': 'folder', '📂': 'folder-open', '📦': 'package', '😭': 'sad', '😈': 'devil',
    '😱': 'scream', '🤫': 'shush', '😡': 'angry', '😨': 'fear', '😎': 'cool',
    '🎉': 'celebrate', '🌟': 'star', '🐔': 'chicken', '✔️': 'check', '✔': 'check',
    '✓': 'check', '🚨': 'alert', '⚠️': 'warning', '⚠': 'warning', '🏠': 'house',
    '🚀': 'rocket', '📜': 'scroll', '▼': 'chevron-down', '▶': 'chevron-right',
    '☀️': 'sun', '☀': 'sun', '🌙': 'moon', '🌍': 'earth', '☁️': 'cloud',
    '☁': 'cloud', '📍': 'pin', '🧩': 'puzzle', '🟩': 'square',
    '🇨🇳': 'language', '🇺🇸': 'language', '©️': 'copyright',
}
ORDERED = sorted(EMOJI.items(), key=lambda kv: -len(kv[0]))

# legacy file -> relative prefix to the site root
FILES = {
    'zh_CN/OCode/atg.html': '../../',
    'zh_CN/OCode/wlw.html': '../../',
    'zh_CN/OCode/kgPanalyze.html': '../../',
    'zh_CN/OCode/78analyze.html': '../../',
    'zh_CN/OCode/2778.html': '../../',
    'zh_CN/OCode/FlyLLG1_2_CN.html': '../../',
    'zh_CN/OCode/FlyLLG_1_2_EN.html': '../../',
    'zh_CN/OCode/NGShop.html': '../../',
    'zh_CN/OldHTML/91md.html': '../../',
    'zh_CN/OldHTML/index.html': '../../',
    'zh_CN/OldHTML/about.html': '../../',
    'zh_CN/OldHTML/community.html': '../../',
    'zh_CN/OldHTML/rules.html': '../../',
    'zh_CN/OldHTML/support.html': '../../',
    'zh_CN/PMC/2yd.html': '../../',
    'zh_CN/maps.html': '../',
    'zh_CN/friendPa/91love.html': '../',
    'zh_CN/PinFiles/jftw/UD/index.html': '../',
}


def qa(name):
    return '<i class="qa-icon qa-icon--%s" aria-hidden="true"></i>' % name


def replace_emoji(text):
    for glyph, name in ORDERED:
        if glyph in text:
            text = text.replace(glyph, qa(name))
    return text


def inject_css(text, prefix):
    link = '    <link rel="stylesheet" href="%sassets/qa-icons.css" />\n' % prefix
    if 'qa-icons.css' in text:
        return text
    if '</head>' in text:
        return text.replace('</head>', link + '</head>', 1)
    if '<head>' in text:
        return text.replace('<head>', '<head>\n' + link, 1)
    return link + text


def process(path, prefix, edits=None):
    full = os.path.join(ROOT, path)
    text = open(full, encoding='utf-8').read()
    original = text
    text = replace_emoji(text)
    text = inject_css(text, prefix)
    for old, new in (edits or []):
        if old in text:
            text = text.replace(old, new)
        else:
            print('  !! pattern not found in %s: %r' % (path, old[:70]))
    if text != original:
        open(full, 'w', encoding='utf-8', newline='\n').write(text)
        print('updated', path)
    else:
        print('unchanged', path)


TEXT_TO_HTML = [
    # emoji inside strings rendered with `textContent` must become markup that
    # the browser actually renders, so those assignments switch to innerHTML.
    ('descriptionElement.textContent = desc;', 'descriptionElement.innerHTML = desc;'),
]

LINK_FIXES = {
    # the English mirrors of these two tools do not exist -> drop the dead link
    'zh_CN/OCode/kgPanalyze.html': [
        ('<div class="headline">\n        <a href=analyze_ur_78_EN.html>English</a>\n    </div>', ''),
        ('<a href=analyze_ur_78_EN.html>English</a>', ''),
    ],
    'zh_CN/OCode/78analyze.html': [
        ('<div class="headline">\n        <a href=analyze_ur_78_EN.html>English</a>\n    </div>', ''),
        ('<a href=analyze_ur_78_EN.html>English</a>', ''),
    ],
    # the MC client installer lives one level up in the archive
    'zh_CN/PinFiles/jftw/UD/index.html': [
        ('href="https://www.pinkoc.top/zh_CN/PinFiles/index.html"', 'href="../index.html"'),
    ],
}


def rewrite_stub_pages():
    """The two PinFiles stub pages get clean, working listings."""
    pin_index = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>PinFiles</title>
    <link rel="icon" href="../Pinkoc.ico" type="image/x-icon">
    <link rel="stylesheet" href="../assets/qa-icons.css">
    <style>
        body {
            font-family: 'Segoe UI', 'PingFang SC', sans-serif;
            background: #f6f8fa;
            color: #24292e;
            display: flex;
            flex-direction: column;
            align-items: center;
            padding: 60px 20px;
            margin: 0;
            min-height: 100vh;
        }
        h1 { font-size: 28px; margin-bottom: 26px; letter-spacing: 1px; }
        .list { display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 420px; }
        .list a {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 14px 20px;
            background: #fff;
            border: 1px solid #d0d7de;
            border-radius: 12px;
            color: #24292e;
            text-decoration: none;
            font-weight: 600;
            transition: all 0.2s ease;
        }
        .list a:hover { border-color: #0969da; transform: translateY(-2px); box-shadow: 0 6px 16px rgba(0,0,0,0.08); }
        .list a .qa-icon { color: #0969da; font-size: 18px; }
        .back { margin-top: 26px; font-size: 14px; }
        .back a { color: #0969da; text-decoration: none; }
        .back a:hover { text-decoration: underline; }
    </style>
</head>
<body>
    <h1>PinFiles</h1>
    <div class="list">
        <a href="./jftw/index.html"><i class="qa-icon qa-icon--folder" aria-hidden="true"></i> 机房偷玩</a>
        <a href="./jftw/UD/index.html"><i class="qa-icon qa-icon--package" aria-hidden="true"></i> Pinkoc 客户端</a>
        <a href="./Blood102.zip" download><i class="qa-icon qa-icon--package" aria-hidden="true"></i> Blood 整合包 v1.0.2</a>
    </div>
    <div class="back"><a href="../../resources.html">返回资源页</a></div>
</body>
</html>
"""
    jftw_index = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>PinFiles · 机房偷玩</title>
    <link rel="icon" href="../../../Pinkoc.ico" type="image/x-icon">
    <link rel="stylesheet" href="../../../assets/qa-icons.css">
    <style>
        body {
            font-family: 'Segoe UI', 'PingFang SC', sans-serif;
            background: #f6f8fa;
            color: #24292e;
            display: flex;
            flex-direction: column;
            align-items: center;
            padding: 60px 20px;
            margin: 0;
            min-height: 100vh;
        }
        h1 { font-size: 26px; margin-bottom: 26px; letter-spacing: 1px; }
        .list { display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 460px; }
        .list a {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 14px 20px;
            background: #fff;
            border: 1px solid #d0d7de;
            border-radius: 12px;
            color: #24292e;
            text-decoration: none;
            font-weight: 600;
            transition: all 0.2s ease;
        }
        .list a:hover { border-color: #0969da; transform: translateY(-2px); box-shadow: 0 6px 16px rgba(0,0,0,0.08); }
        .list a .qa-icon { color: #0969da; font-size: 18px; }
        .back { margin-top: 26px; font-size: 14px; }
        .back a { color: #0969da; text-decoration: none; }
        .back a:hover { text-decoration: underline; }
    </style>
</head>
<body>
    <h1>机房偷玩</h1>
    <div class="list">
        <a href="./UD/index.html"><i class="qa-icon qa-icon--package" aria-hidden="true"></i> U盘直装包</a>
        <a href="../../../PinFiles/jftw/V4.0.0/index.html"><i class="qa-icon qa-icon--gamepad" aria-hidden="true"></i> 游戏</a>
        <a href="../../../PinFiles/jftw/index.html"><i class="qa-icon qa-icon--cubes" aria-hidden="true"></i> 软件</a>
    </div>
    <div class="back"><a href="../index.html">返回上一级</a></div>
</body>
</html>
"""
    for rel, content in (
        ('zh_CN/PinFiles/index.html', pin_index),
        ('zh_CN/PinFiles/jftw/index.html', jftw_index),
    ):
        with open(os.path.join(ROOT, rel), 'w', encoding='utf-8', newline='\n') as fh:
            fh.write(content)
        print('rewrote', rel)


def rewrite_zh_ocode_redirect():
    """zh_CN/ocode.html was superseded by the root ocode.html."""
    redirect = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="refresh" content="0; url=../ocode.html">
    <title>更多项目 - Pinkoc</title>
</head>
<body>
    <p><a href="../ocode.html">更多项目 - Pinkoc</a></p>
</body>
</html>
"""
    with open(os.path.join(ROOT, 'zh_CN', 'ocode.html'), 'w', encoding='utf-8', newline='\n') as fh:
        fh.write(redirect)
    print('rewrote zh_CN/ocode.html (redirect to ../ocode.html)')


def main():
    for path, prefix in FILES.items():
        edits = list(TEXT_TO_HTML) if path.startswith('zh_CN/OCode/') else []
        edits += LINK_FIXES.get(path, [])
        process(path, prefix, edits)
    rewrite_stub_pages()
    rewrite_zh_ocode_redirect()


if __name__ == '__main__':
    main()

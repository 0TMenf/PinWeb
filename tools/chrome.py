# -*- coding: utf-8 -*-
"""
Shared chrome (navbar / modals / footer / script) used by the generated pages.

Every page built from this module:
  * ships the same navigation, language picker and dark-mode toggle,
  * drives every visible string through `data-i18n`,
  * uses `qa-icon` for every pictographic glyph (no emoji anywhere).
"""
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# (i18n key, href, FA icon) - href is relative to the page's own directory,
# so callers prepend their asset prefix.
NAV_ITEMS = [
    ('nav.home', 'index.html', 'fas fa-home'),
    ('nav.resources', 'resources.html', 'fas fa-folder'),
    ('nav.server', 'server.html', 'fas fa-wifi'),
    ('nav.projects', 'project.html', 'fas fa-code'),
    ('nav.about', 'about.html', 'fas fa-exclamation-circle'),
]

# Static zh-CN fallbacks so the generated markup is complete even before JS runs.
ZH = {
    'nav.home': '首页',
    'nav.resources': '资源',
    'nav.server': '服务器',
    'nav.projects': '项目',
    'nav.about': '关于',
    'lang.toggle': '切换语言',
    'theme.toggle': '切换深色模式',
    'lang.title': '选择语言',
    'lang.desc': '选择你的语言',
    'join.title': '选一个吧',
    'join.desc': '加入我们喵',
    'join.qq': 'QQ群',
    'join.discord': 'Discord',
    'join.button': '加入我们',
    'footer.copyright': '© Pinkoc | 2022-2026',
    'footer.back': '回到首页',
}

FOOTER_ICONS_FULL = (
    '<a href="https://github.com/0TMenf" target="_blank" rel="noopener noreferrer" aria-label="GitHub"><i class="fab fa-github"></i></a>\n'
    '            <a href="https://bilibili.com" target="_blank" rel="noopener noreferrer" aria-label="Bilibili"><i class="fab fa-bilibili"></i></a>\n'
    '            <a href="https://qm.qq.com/q/lRuaApp57O" target="_blank" rel="noopener noreferrer" aria-label="QQ"><i class="fab fa-qq"></i></a>\n'
    '            <a href="https://discord.gg/aGJXhF2j" target="_blank" rel="noopener noreferrer" aria-label="Discord"><i class="fab fa-discord"></i></a>\n'
    '            <a href="https://twitter.com" target="_blank" rel="noopener noreferrer" aria-label="X"><i class="fab fa-twitter"></i></a>\n'
    '            <a href="https://youtube.com" target="_blank" rel="noopener noreferrer" aria-label="YouTube"><i class="fab fa-youtube"></i></a>'
)

FOOTER_ICONS_MIN = (
    '<a href="https://github.com/0TMenf" target="_blank" rel="noopener noreferrer" aria-label="GitHub"><i class="fab fa-github"></i></a>\n'
    '            <a href="https://qm.qq.com/q/lRuaApp57O" target="_blank" rel="noopener noreferrer" aria-label="QQ"><i class="fab fa-qq"></i></a>\n'
    '            <a href="https://discord.gg/aGJXhF2j" target="_blank" rel="noopener noreferrer" aria-label="Discord"><i class="fab fa-discord"></i></a>'
)

QQ_URL = 'https://qm.qq.com/q/lRuaApp57O'
DISCORD_URL = 'https://discord.gg/aGJXhF2j'


def render_nav(prefix, active):
    rows = []
    for key, href, icon in NAV_ITEMS:
        cls = ' class="active"' if key == active else ''
        rows.append(
            '                <a href="%s%s"%s><i class="%s"></i> <span data-i18n="%s">%s</span></a>'
            % (prefix, href, cls, icon, key, ZH[key])
        )
    return '\n'.join(rows)


def navbar(prefix, active):
    return (
        '    <header class="navbar">\n'
        '        <div class="nav-left">\n'
        '            <a href="%sindex.html" class="nav-logo">\n'
        '                <img src="%slogo.png" alt="Pinkoc" />\n'
        '                <span>Pinkoc</span>\n'
        '            </a>\n'
        '        </div>\n'
        '\n'
        '        <div class="nav-center">\n'
        '            <button class="lang-btn" id="langToggle" aria-label="%s" data-i18n-attr="aria-label:lang.toggle">\n'
        '                <i class="fas fa-globe"></i>\n'
        '                <span data-qa-lang-label>中文</span>\n'
        '            </button>\n'
        '\n'
        '            <button class="theme-toggle" id="themeToggle" aria-label="%s" data-i18n-attr="aria-label:theme.toggle">\n'
        '                <i class="fas fa-moon" id="themeIcon"></i>\n'
        '            </button>\n'
        '        </div>\n'
        '\n'
        '        <div class="nav-right">\n'
        '            <div class="nav-links">\n'
        '%s\n'
        '            </div>\n'
        '        </div>\n'
        '    </header>\n'
    ) % (prefix, prefix, ZH['lang.toggle'], ZH['theme.toggle'], render_nav(prefix, active))


def lang_modal():
    return (
        '    <div class="modal-overlay" id="langModal">\n'
        '        <div class="modal-box">\n'
        '            <button class="close-btn" id="langModalCloseBtn">&times;</button>\n'
        '            <div class="modal-icon"><i class="qa-icon qa-icon--globe" aria-hidden="true"></i></div>\n'
        '            <h3 data-i18n="lang.title">%s</h3>\n'
        '            <p class="modal-desc" data-i18n="lang.desc">%s</p>\n'
        '            <div class="modal-options" data-qa-lang-list></div>\n'
        '        </div>\n'
        '    </div>\n'
    ) % (ZH['lang.title'], ZH['lang.desc'])


def join_modal():
    return (
        '    <div class="modal-overlay" id="joinModal">\n'
        '        <div class="modal-box">\n'
        '            <button class="close-btn" id="modalCloseBtn">&times;</button>\n'
        '            <div class="modal-icon"><i class="qa-icon qa-icon--potato" aria-hidden="true"></i></div>\n'
        '            <h3 data-i18n="join.title">%s</h3>\n'
        '            <p class="modal-desc" data-i18n="join.desc">%s</p>\n'
        '            <div class="modal-options">\n'
        '                <button class="modal-btn qq" id="qqBtn"><i class="fab fa-qq"></i> <span data-i18n="join.qq">%s</span></button>\n'
        '                <button class="modal-btn discord" id="discordBtn"><i class="fab fa-discord"></i> <span data-i18n="join.discord">%s</span></button>\n'
        '            </div>\n'
        '        </div>\n'
        '    </div>\n'
    ) % (ZH['join.title'], ZH['join.desc'], ZH['join.qq'], ZH['join.discord'])


def join_button(icon, key, fallback):
    return (
        '        <div class="qa-join-section">\n'
        '            <button class="qa-join-btn" data-qa-join>\n'
        '                <i class="qa-icon qa-icon--%s" aria-hidden="true"></i>\n'
        '                <span data-i18n="%s">%s</span>\n'
        '            </button>\n'
        '        </div>\n'
    ) % (icon, key, fallback)


SHARED_SCRIPT = """    <script>
        (function () {
            'use strict';

            var themeToggle = document.getElementById('themeToggle');
            var themeIcon = document.getElementById('themeIcon');

            function getStoredTheme() {
                try { return localStorage.getItem('pinkoc_theme') || 'light'; } catch (_) { return 'light'; }
            }

            function setTheme(theme) {
                var isDark = theme === 'dark';
                document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
                if (themeIcon) themeIcon.className = isDark ? 'fas fa-sun' : 'fas fa-moon';
                try { localStorage.setItem('pinkoc_theme', theme); } catch (_) {}
            }

            if (themeToggle) {
                themeToggle.addEventListener('click', function () {
                    var current = document.documentElement.getAttribute('data-theme') || 'light';
                    setTheme(current === 'dark' ? 'light' : 'dark');
                });
            }

            var langToggle = document.getElementById('langToggle');
            var langModal = document.getElementById('langModal');
            var langModalCloseBtn = document.getElementById('langModalCloseBtn');

            function openLangModal() {
                if (!langModal) return;
                langModal.classList.add('active');
                document.body.style.overflow = 'hidden';
            }

            function closeLangModal() {
                if (!langModal) return;
                langModal.classList.remove('active');
                document.body.style.overflow = '';
            }

            if (langToggle) {
                langToggle.addEventListener('click', function (e) {
                    e.stopPropagation();
                    openLangModal();
                });
            }
            if (langModalCloseBtn) langModalCloseBtn.addEventListener('click', closeLangModal);
            if (langModal) {
                langModal.addEventListener('click', function (e) {
                    if (e.target === langModal) closeLangModal();
                });
            }
            document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape' && langModal && langModal.classList.contains('active')) closeLangModal();
            });

%(join_block)s

            QA_I18N.init();

            requestAnimationFrame(function () {
                var app = document.getElementById('app');
                if (app) app.classList.add('show');
            });
        })();
    </script>
"""

JOIN_SCRIPT = """
            var joinModal = document.getElementById('joinModal');
            if (joinModal) {
                var modalCloseBtn = document.getElementById('modalCloseBtn');
                var qqBtn = document.getElementById('qqBtn');
                var discordBtn = document.getElementById('discordBtn');

                function openJoin() {
                    joinModal.classList.add('active');
                    document.body.style.overflow = 'hidden';
                }
                function closeJoin() {
                    joinModal.classList.remove('active');
                    document.body.style.overflow = '';
                }
                if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeJoin);
                joinModal.addEventListener('click', function (e) {
                    if (e.target === joinModal) closeJoin();
                });
                document.addEventListener('keydown', function (e) {
                    if (e.key === 'Escape' && joinModal.classList.contains('active')) closeJoin();
                });
                if (qqBtn) qqBtn.addEventListener('click', function (e) {
                    e.stopPropagation();
                    window.open('%(qq)s', '_blank', 'noopener');
                    closeJoin();
                });
                if (discordBtn) discordBtn.addEventListener('click', function (e) {
                    e.stopPropagation();
                    window.open('%(discord)s', '_blank', 'noopener');
                    closeJoin();
                });
                document.querySelectorAll('[data-qa-join]').forEach(function (btn) {
                    btn.addEventListener('click', function (e) {
                        e.preventDefault();
                        openJoin();
                    });
                });
            }
""" % {'qq': QQ_URL, 'discord': DISCORD_URL}


def shared_script(with_join=True):
    block = JOIN_SCRIPT if with_join else '            /* no join modal on this page */\n'
    return SHARED_SCRIPT % {'join_block': block}


# Component styles that some of the source pages never had. Appended to every
# generated page so the language picker / modals / join button always render.
CHROME_CSS = """
        /* ===== qa chrome additions (generated) ===== */
        .lang-btn {
            display: flex;
            align-items: center;
            gap: 6px;
            background: var(--bg-btn);
            color: var(--text-primary);
            border: 1px solid var(--border-color);
            padding: 6px 14px 6px 12px;
            border-radius: 40px;
            font-size: 14px;
            font-weight: 500;
            cursor: pointer;
            transition: all 0.25s ease;
            font-family: inherit;
            white-space: nowrap;
            text-decoration: none;
        }
        .lang-btn:hover {
            transform: translateY(-2px);
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06);
        }
        .lang-btn i {
            font-size: 16px;
            color: var(--text-highlight);
        }

        .modal-overlay {
            display: none;
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.45);
            backdrop-filter: blur(6px);
            z-index: 9999;
            justify-content: center;
            align-items: center;
        }
        .modal-overlay.active { display: flex; }

        .modal-box {
            background: var(--bg-modal);
            border-radius: 40px;
            padding: 44px 48px 40px;
            max-width: 420px;
            width: 90%;
            box-shadow: var(--shadow-modal, 0 40px 80px rgba(0, 0, 0, 0.20));
            text-align: center;
            position: relative;
        }
        .modal-box .close-btn {
            position: absolute;
            top: 16px;
            right: 20px;
            background: none;
            border: none;
            font-size: 28px;
            color: var(--text-muted);
            cursor: pointer;
            line-height: 1;
            padding: 4px 8px;
            font-family: inherit;
        }
        .modal-box .close-btn:hover { color: var(--text-primary); }
        .modal-box .modal-icon { font-size: 48px; margin-bottom: 4px; }
        .modal-box h3 {
            font-size: 24px;
            font-weight: 800;
            color: var(--text-primary);
            margin-bottom: 6px;
        }
        .modal-box .modal-desc {
            color: var(--text-muted);
            font-size: 15px;
            margin-bottom: 24px;
            line-height: 1.5;
        }

        .modal-options { display: flex; flex-direction: column; gap: 12px; }
        .modal-options .modal-btn {
            padding: 14px 20px;
            border-radius: 60px;
            font-size: 17px;
            font-weight: 600;
            border: 2px solid var(--border-modal, #e0e0e0);
            background: var(--bg-modal);
            color: var(--text-primary);
            cursor: pointer;
            transition: all 0.25s ease;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 12px;
            font-family: inherit;
            text-decoration: none;
        }
        .modal-options .modal-btn:hover {
            border-color: var(--text-primary);
            background: var(--bg-btn);
            transform: translateY(-2px);
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.06);
        }
        .modal-options .modal-btn i { font-size: 20px; }
        .modal-options .modal-btn.qq { border-color: #2b82d9; color: #2b82d9; }
        .modal-options .modal-btn.qq:hover { background: #eef5ff; border-color: #1a6ec4; color: #1a6ec4; }
        .modal-options .modal-btn.discord { border-color: #5865f2; color: #5865f2; }
        .modal-options .modal-btn.discord:hover { background: #eef0ff; border-color: #4752c4; color: #4752c4; }
        [data-theme="dark"] .modal-options .modal-btn.qq:hover {
            background: #1a2a3a; border-color: #3a8ae0; color: #5a9ae8;
        }
        [data-theme="dark"] .modal-options .modal-btn.discord:hover {
            background: #1a1e3a; border-color: #6a77f2; color: #7a87f5;
        }

        .qa-join-section {
            width: 100%;
            display: flex;
            justify-content: center;
            padding: 12px 0 8px;
        }
        .qa-join-btn {
            padding: 16px 44px;
            border-radius: 60px;
            font-size: 18px;
            font-weight: 600;
            background: var(--bg-btn-primary);
            color: var(--text-btn-primary);
            border: none;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            box-shadow: var(--shadow-btn);
            transition: all 0.3s cubic-bezier(0.23, 1, 0.32, 1);
            font-family: inherit;
        }
        .qa-join-btn:hover {
            transform: translateY(-3px) scale(1.02);
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
        }
        .qa-join-btn:active { transform: translateY(0) scale(0.98); }
        .qa-join-btn .qa-icon { font-size: 1.1em; }

        .project-item.info-card { cursor: default; }

        .about-body {
            width: 100%;
            max-width: 720px;
            display: flex;
            flex-direction: column;
            gap: 16px;
            margin-bottom: 8px;
        }
        .about-body p {
            font-size: 15px;
            line-height: 1.9;
            color: var(--text-secondary);
            transition: color var(--transition-theme);
        }
        .about-body p strong { color: var(--text-primary); font-weight: 700; }
        .about-body p em {
            font-style: normal;
            font-weight: 700;
            color: var(--text-highlight);
        }

        .back-link {
            width: 100%;
            display: flex;
            justify-content: center;
            margin-top: 44px;
        }
        .back-link a {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 14px 34px;
            border-radius: 60px;
            font-size: 16px;
            font-weight: 600;
            text-decoration: none;
            color: var(--text-btn-secondary);
            border: 2px solid var(--border-btn);
            background: transparent;
            transition: all 0.3s cubic-bezier(0.23, 1, 0.32, 1);
            font-family: inherit;
        }
        .back-link a:hover {
            border-color: var(--text-primary);
            background: var(--bg-btn);
            transform: translateY(-3px);
        }
"""


def extract_style(path):
    """Return the inner CSS of the first <style> block of `path`."""
    src = open(path, encoding='utf-8').read()
    match = re.search(r'<style>(.*?)</style>', src, re.S)
    if not match:
        raise SystemExit('no <style> block in %s' % path)
    return match.group(1).rstrip() + '\n'


def head_block(title_attr, title_fallback, css):
    return (
        '<!DOCTYPE html>\n'
        '<html lang="zh-CN">\n'
        '<head>\n'
        '    <meta charset="UTF-8" />\n'
        '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n'
        '    <link rel="icon" href="Pinkoc.png" type="image/x-icon" />\n'
        '    <title data-i18n="%s">%s</title>\n'
        '    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" />\n'
        '    <link rel="stylesheet" href="assets/qa-icons.css" />\n'
        '    <link rel="stylesheet" href="assets/site.css" />\n'
        '    <style>\n'
        '%s'
        '    </style>\n'
        '</head>\n'
    ) % (title_attr, title_fallback, css)


def build_page(out_path, prefix, title_attr, title_fallback, css, body, with_join, active):
    """Assemble one page. `prefix` points from the page to the site root."""
    css = css + '\n' + CHROME_CSS
    head = head_block(title_attr, title_fallback, css)
    # Rewrite the asset links so they resolve from the page's own directory.
    head = head.replace('href="assets/', 'href="%sassets/' % prefix)
    head = head.replace('href="Pinkoc.png"', 'href="%sPinkoc.png"' % prefix)

    parts = [head, '<body>\n\n', navbar(prefix, active), '\n', body]
    parts.append('\n')
    parts.append(lang_modal())
    if with_join:
        parts.append('\n')
        parts.append(join_modal())
    parts.append('\n')
    parts.append('    <script src="%sassets/i18n-data.js"></script>\n' % prefix)
    parts.append('    <script src="%sassets/i18n.js"></script>\n' % prefix)
    parts.append(shared_script(with_join))
    parts.append('\n</body>\n</html>\n')

    html = ''.join(parts)
    out = os.path.join(ROOT, out_path)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write(html)
    print('wrote', os.path.relpath(out, ROOT), '(%d bytes)' % len(html.encode('utf-8')))

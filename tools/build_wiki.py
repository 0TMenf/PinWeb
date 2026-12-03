# -*- coding: utf-8 -*-
"""
Generate the four Wiki pages (home / quick start / rules / game modes) plus a
Wiki landing redirect.

The wiki CSS is reused verbatim from the original home page; the markup is
rebuilt so every string is i18n-driven and every glyph is a qa-icon. The ten
dead `example3.html` links in the sidebar become anchors into the new Game
modes page.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chrome import ROOT, extract_style  # noqa: E402

WIKI_HOME = os.path.join(ROOT, 'Wiki', 'Pinkoc', 'index.html')
CSS_WIKI = extract_style(WIKI_HOME)
# The original stylesheet kept the sun/moon glyphs inside two unused custom
# properties; the theme icon is now rendered as a qa-icon by the page script,
# so drop the emoji from the CSS entirely.
CSS_WIKI = CSS_WIKI.replace("--theme-icon: '☀️';", "--theme-icon: '';")
CSS_WIKI = CSS_WIKI.replace("--theme-icon: '🌙';", "--theme-icon: '';")

ZH = {
    'lang.toggle': '切换语言',
    'lang.title': '选择语言',
    'lang.desc': '选择你的语言',
    'wiki.theme': '切换主题',
    'wiki.toc': '目录',
    'wiki.nav.home': '首页',
    'wiki.nav.start': '快速开始',
    'wiki.nav.rules': '规则',
    'wiki.nav.gameplay': '关于玩法',
    'wiki.crumb.doc': '文档',
    'wiki.prev': '上一页',
    'wiki.next': '下一页',
    'wiki.gameplay.mode1': '原版生存',
    'wiki.gameplay.mode2': '单方块生存',
    'wiki.gameplay.mode3': 'Blood β',
    'wiki.gameplay.mode4': '小游戏(旧)',
    'wiki.gameplay.mode5': '起床战争',
    'wiki.gameplay.mode6': '空岛战争',
    'wiki.gameplay.mode7': '战桥',
    'wiki.gameplay.mode8': '羊の战争',
    'wiki.gameplay.mode9': 'CS Beta',
    'wiki.gameplay.mode10': '古振兴的阴谋',
}

MODE_ICONS = ['cube', 'square', 'vial', 'puzzle', 'shield', 'cloud', 'bolt', 'heart', 'fire', 'skull']

CHROME_CSS_WIKI = """
        /* ===== qa chrome additions (wiki, generated) ===== */
        :root,
        [data-theme="light"] {
            --bg-modal: #ffffff;
            --border-modal: #d0d7de;
            --shadow-modal: 0 40px 80px rgba(0, 0, 0, 0.20);
            --qa-btn-bg: #f6f8fa;
        }
        [data-theme="dark"] {
            --bg-modal: #151b23;
            --border-modal: #3d444d;
            --shadow-modal: 0 40px 80px rgba(0, 0, 0, 0.60);
            --qa-btn-bg: #21262d;
        }

        .wiki-header-actions {
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .lang-btn {
            display: flex;
            align-items: center;
            gap: 6px;
            background: var(--qa-btn-bg);
            color: var(--text-primary);
            border: 1px solid var(--border-color);
            padding: 6px 12px;
            border-radius: 6px;
            font-size: 14px;
            font-weight: 500;
            cursor: pointer;
            transition: all 0.2s ease;
            font-family: inherit;
            white-space: nowrap;
        }
        .lang-btn:hover {
            background: var(--bg-hover, var(--qa-btn-bg));
            border-color: var(--text-secondary, var(--border-color));
            transform: scale(1.03);
        }
        .lang-btn .qa-icon {
            font-size: 14px;
            color: var(--accent);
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
            border-radius: 24px;
            padding: 36px 40px 34px;
            max-width: 400px;
            width: 90%;
            box-shadow: var(--shadow-modal);
            text-align: center;
            position: relative;
        }
        .modal-box .close-btn {
            position: absolute;
            top: 12px;
            right: 16px;
            background: none;
            border: none;
            font-size: 26px;
            color: var(--text-muted);
            cursor: pointer;
            line-height: 1;
            padding: 4px 8px;
            font-family: inherit;
        }
        .modal-box .close-btn:hover { color: var(--text-primary); }
        .modal-box .modal-icon { font-size: 40px; margin-bottom: 4px; }
        .modal-box .modal-icon .qa-icon { color: var(--accent); }
        .modal-box h3 {
            font-size: 21px;
            font-weight: 700;
            color: var(--text-primary);
            margin-bottom: 6px;
        }
        .modal-box .modal-desc {
            color: var(--text-muted);
            font-size: 14px;
            margin-bottom: 20px;
            line-height: 1.5;
        }

        .modal-options { display: flex; flex-direction: column; gap: 10px; }
        .modal-options .modal-btn {
            padding: 12px 18px;
            border-radius: 12px;
            font-size: 15px;
            font-weight: 600;
            border: 1px solid var(--border-modal);
            background: var(--bg-modal);
            color: var(--text-primary);
            cursor: pointer;
            transition: all 0.2s ease;
            display: flex;
            align-items: center;
            justify-content: flex-start;
            gap: 10px;
            font-family: inherit;
            text-decoration: none;
        }
        .modal-options .modal-btn:hover {
            border-color: var(--accent);
            background: var(--bg-hover, var(--qa-btn-bg));
        }
        .modal-options .modal-btn .qa-icon { font-size: 16px; color: var(--accent); }
        .modal-options .modal-btn.is-active {
            border-color: var(--accent);
            color: var(--accent);
        }
        .modal-options .modal-btn.is-active::after {
            content: '\\2713';
            margin-left: auto;
            font-weight: 700;
        }

        .lead {
            font-size: 15px;
            color: var(--text-muted);
        }
        .rule-note {
            font-size: 13px !important;
            color: var(--text-muted) !important;
            background: var(--bg-hover, transparent);
            border-radius: 8px;
            padding: 8px 12px;
        }
        .rule-group {
            border: 1px solid var(--border-light);
            border-radius: 10px;
            padding: 4px 18px 14px;
            margin: 16px 0 20px;
        }
        .rule-title {
            font-weight: 600 !important;
            margin-top: 14px !important;
        }
        .mode-list {
            list-style: none;
            margin: 20px 0 !important;
            padding: 0;
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .mode-list li {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 14px 18px;
            border: 1px solid var(--border-light);
            border-radius: 10px;
            margin-bottom: 0 !important;
            font-weight: 600;
        }
        .mode-list li .qa-icon {
            font-size: 18px;
            color: var(--accent);
            flex: 0 0 auto;
        }
"""


def sidebar(wiki_prefix, active, open_dropdown):
    """wiki_prefix: '' on Wiki/Pinkoc/index.html, '../' from the sub pages."""
    def item(key, href, icon, is_active):
        cls = ' class="nav-item active"' if is_active else ' class="nav-item"'
        return (
            '                <a href="%s%s"%s>\n'
            '                    <span class="nav-icon"><i class="qa-icon qa-icon--%s"></i></span><span data-i18n="%s">%s</span>\n'
            '                </a>\n'
        ) % (wiki_prefix, href, cls, icon, key, ZH[key])

    rows = [item('wiki.nav.home', 'index.html', 'house', active == 'home')]
    rows.append(item('wiki.nav.start', 'Getting_To_Start/index.html', 'rocket', active == 'start'))
    rows.append(item('wiki.nav.rules', 'Code_of_Conduct/index.html', 'scroll', active == 'rules'))

    drop = []
    for i in range(1, 11):
        key = 'wiki.gameplay.mode%d' % i
        drop.append(
            '                      <a href="%sGameplay/index.html#mode%d" class="nav-item sub-item"><span data-i18n="%s">%s</span></a>\n'
            % (wiki_prefix, i, key, ZH[key])
        )
    summary_cls = ' class="nav-item active"' if active == 'gameplay' else ' class="nav-item"'
    rows.append((
        '                <details class="nav-dropdown"%s>\n'
        '                    <summary class="nav-item%s" style="cursor: pointer;">\n'
        '                        <span class="nav-icon"><i class="qa-icon qa-icon--gamepad"></i></span><span data-i18n="wiki.nav.gameplay">%s</span>\n'
        '                        <i class="qa-icon qa-icon--chevron-down arrow-icon" aria-hidden="true"></i>\n'
        '                    </summary>\n'
        '%s'
        '                </details>\n'
    ) % (' open' if open_dropdown else '', summary_cls, ZH['wiki.nav.gameplay'], ''.join(drop)))

    return (
        '    <div class="wiki-container">\n'
        '        <aside class="sidebar">\n'
        '            <div class="sidebar-header">\n'
        '                <h2>\n'
        '                    <span data-i18n="wiki.toc">%s</span>\n'
        '                    <span>v2.0</span>\n'
        '                </h2>\n'
        '            </div>\n'
        '            <nav class="sidebar-nav">\n'
        '%s'
        '            </nav>\n'
        '        </aside>\n'
    ) % (ZH['wiki.toc'], ''.join(rows))


def content_header(wiki_prefix, crumb_key, crumb_fallback):
    return (
        '        <main class="content-area">\n'
        '            <div class="content-header">\n'
        '                <div class="breadcrumb"><i class="qa-icon qa-icon--folder-open" aria-hidden="true"></i> <span data-i18n="wiki.crumb.doc">%s</span> / <span data-i18n="%s">%s</span></div>\n'
        '                <div class="wiki-header-actions">\n'
        '                    <button class="lang-btn" id="langToggle" aria-label="%s" data-i18n-attr="aria-label:lang.toggle">\n'
        '                        <i class="qa-icon qa-icon--globe"></i>\n'
        '                        <span data-qa-lang-label>中文</span>\n'
        '                    </button>\n'
        '                    <button class="theme-toggle" id="themeToggle" aria-label="%s" data-i18n-attr="aria-label:wiki.theme">\n'
        '                        <span class="icon" id="themeIcon"><i class="qa-icon qa-icon--sun"></i></span>\n'
        '                    </button>\n'
        '                </div>\n'
        '            </div>\n'
        '\n'
        '            <div class="content-body">\n'
        '                <div class="wiki-content">\n'
        '%s'
        '                </div>\n'
        '            </div>\n'
    ) % (
        ZH['wiki.crumb.doc'], crumb_key, crumb_fallback,
        ZH['lang.toggle'], ZH['wiki.theme'], '%s',
    )


def content_footer(prev_href, prev_disabled, next_href, next_disabled):
    prev_cls = ' class="nav-link prev disabled"' if prev_disabled else ' class="nav-link prev"'
    next_cls = ' class="nav-link next disabled"' if next_disabled else ' class="nav-link next"'
    return (
        '            <div class="content-footer">\n'
        '                <a href="%s"%s>\n'
        '                    <span class="arrow">‹</span> <span data-i18n="wiki.prev">%s</span>\n'
        '                </a>\n'
        '                <a href="%s"%s>\n'
        '                    <span data-i18n="wiki.next">%s</span> <span class="arrow">›</span>\n'
        '                </a>\n'
        '            </div>\n'
        '        </main>\n'
        '    </div>\n'
    ) % (prev_href, prev_cls, ZH['wiki.prev'], next_href, next_cls, ZH['wiki.next'])


WIKI_SCRIPT = """    <script>
        (function() {
            var html = document.documentElement;
            var toggleBtn = document.getElementById('themeToggle');
            var iconSpan = document.getElementById('themeIcon');

            function getCurrentTheme() {
                return html.getAttribute('data-theme') || 'light';
            }

            function setTheme(theme) {
                html.setAttribute('data-theme', theme);
                if (iconSpan) {
                    iconSpan.innerHTML = (theme === 'dark')
                        ? '<i class="qa-icon qa-icon--moon" aria-hidden="true"></i>'
                        : '<i class="qa-icon qa-icon--sun" aria-hidden="true"></i>';
                }
                try { localStorage.setItem('wiki-theme', theme); } catch (e) { /* ignore */ }
            }

            if (toggleBtn) {
                toggleBtn.addEventListener('click', function() {
                    setTheme(getCurrentTheme() === 'dark' ? 'light' : 'dark');
                });
            }

            var saved = null;
            try { saved = localStorage.getItem('wiki-theme'); } catch (e) { /* ignore */ }
            setTheme(saved || 'light');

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
                langToggle.addEventListener('click', function(e) {
                    e.stopPropagation();
                    openLangModal();
                });
            }
            if (langModalCloseBtn) langModalCloseBtn.addEventListener('click', closeLangModal);
            if (langModal) {
                langModal.addEventListener('click', function(e) {
                    if (e.target === langModal) closeLangModal();
                });
            }
            document.addEventListener('keydown', function(e) {
                if (e.key === 'Escape' && langModal && langModal.classList.contains('active')) closeLangModal();
            });

            QA_I18N.init();
        })();
    </script>
"""

LANG_MODAL_WIKI = """    <div class="modal-overlay" id="langModal">
        <div class="modal-box">
            <button class="close-btn" id="langModalCloseBtn">&times;</button>
            <div class="modal-icon"><i class="qa-icon qa-icon--globe" aria-hidden="true"></i></div>
            <h3 data-i18n="lang.title">%s</h3>
            <p class="modal-desc" data-i18n="lang.desc">%s</p>
            <div class="modal-options" data-qa-lang-list></div>
        </div>
    </div>
""" % (ZH['lang.title'], ZH['lang.desc'])


def build_wiki_page(out_path, asset_prefix, wiki_prefix, active, crumb_key, crumb_fallback,
                    doc_attr, doc_fallback, content, prev, next_):
    head = (
        '<!DOCTYPE html>\n'
        '<html lang="zh-CN" data-theme="light">\n'
        '<head>\n'
        '    <meta charset="UTF-8" />\n'
        '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n'
        '    <title data-i18n="%s">%s</title>\n'
        '    <link rel="icon" href="%sPinkoc.png" type="image/x-icon" />\n'
        '    <link rel="stylesheet" href="%sassets/qa-icons.css" />\n'
        '    <link rel="stylesheet" href="%sassets/site.css" />\n'
        '    <style>\n'
        '%s'
        '%s'
        '    </style>\n'
        '</head>\n'
    ) % (doc_attr, doc_fallback, asset_prefix, asset_prefix, asset_prefix, CSS_WIKI, CHROME_CSS_WIKI)

    prev_href, prev_disabled = prev
    next_href, next_disabled = next_

    parts = [
        head,
        '<body>\n\n',
        sidebar(wiki_prefix, active, active == 'gameplay'),
        '\n',
        content_header(wiki_prefix, crumb_key, crumb_fallback) % content,
        '\n',
        content_footer(prev_href, prev_disabled, next_href, next_disabled),
        '\n',
        LANG_MODAL_WIKI,
        '\n',
        '    <script src="%sassets/i18n-data.js"></script>\n' % asset_prefix,
        '    <script src="%sassets/i18n.js"></script>\n' % asset_prefix,
        WIKI_SCRIPT,
        '\n</body>\n</html>\n',
    ]
    html = ''.join(parts)
    out = os.path.join(ROOT, out_path)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write(html)
    print('wrote', os.path.relpath(out, ROOT), '(%d bytes)' % len(html.encode('utf-8')))


# ---------------------------------------------------------------------------
# Page contents
# ---------------------------------------------------------------------------
HOME_CONTENT = """                    <h1 data-i18n="wiki.home.h1">欢迎!</h1>
                    <p data-i18n-html="wiki.home.p">这是 <strong>Pinkoc 土豆群组</strong> 的 Wiki 文档。<br />如果你想看其他文档，而不是 <strong>Pinkoc 土豆群组</strong> 的文档。<br />你应该前往 <strong><a href="../../project.html">项目</a></strong></p>
                    <h3 data-i18n="wiki.home.h3">随便看看?</h3>
                    <p data-i18n="wiki.home.todo">待补充</p>
                    <img src="../../Photos/滑稽.png" alt="喵" data-i18n-attr="alt:wiki.home.imgAlt" style="max-width:300px;" />
"""

START_CONTENT = """                    <h1 data-i18n="wiki.start.h1">快速开始</h1>
                    <p class="lead" data-i18n-html="wiki.start.lead">在开始游玩 <strong>Pinkoc</strong> 之前，请先确认以下准备：</p>
                    <ul class="checklist" role="list" aria-label="准备事项" data-i18n-attr="aria-label:wiki.start.listLabel">
                      <li data-i18n="wiki.start.item1">你是一个有脑子的人</li>
                      <li data-i18n-html="wiki.start.item2">你已经安装了 <strong>Minecraft Java版</strong> 或 <strong>Minecraft 基岩版</strong></li>
                      <li data-i18n="wiki.start.item3">你有一个稳定且较快的网络连接</li>
                      <li data-i18n-html="wiki.start.item4">你愿意遵守 <a href="../Code_of_Conduct/index.html">规则</a></li>
                    </ul>
"""

RULES_CONTENT = """                    <h1 data-i18n="wiki.rules.h1">规则</h1>
                    <p class="lead" data-i18n-html="wiki.rules.lead">如你开始游玩 <strong>Pinkoc</strong> ，则默认你同意遵守以下规则：</p>
                    <p class="rule-note" data-i18n="wiki.rules.note1">如后面标注[365]，则代表违反规则封号几天。[1 365]则代表第一次违反封365天。</p>
                    <p class="rule-note" data-i18n="wiki.rules.note2">[F]则代表永久 [IP]代表封IP [IPA]代表你当前区/县下的所有IP封禁</p>
                    <ul class="checklist" role="list" aria-label="规则" data-i18n-attr="aria-label:wiki.nav.rules">
                      <li data-i18n="wiki.rules.r1">1. 你不得去尝试盗号、破解他人密码[IPA]</li>
                      <li data-i18n="wiki.rules.r2">2. 你不得利用漏洞刷物品、金币、点卷等物品[IP 365]</li>
                      <li data-i18n="wiki.rules.r3">3. 你不得恶意利用如DDoS 假人 CC攻击服务器[IPA]</li>
                      <li data-i18n="wiki.rules.r4">4. 你不得利用外挂、修改器等工具影响游戏平衡[IP 365]</li>
                      <li data-i18n="wiki.rules.r5">5. 你不得和管理员进行有回报的RMB交易[IPA 以及管理]</li>
                      <li data-i18n="wiki.rules.r6">6. 你不得去伪造他人玩家违规的证据[IPA]</li>
                      <li data-i18n="wiki.rules.r7">7. 你不得去宣传其他服务器，如组团联机或自己开服玩则不符合此条件。[IP 365]</li>
                      <li data-i18n="wiki.rules.r8">8. 你不得去恶心管理员。(如@所有管理说我喜欢你并且邀请共度今晚)[180]</li>
                    </ul>
                    <div class="rule-group">
                      <p class="rule-title" data-i18n="wiki.rules.group.title">组团联机的标准如下 :</p>
                      <p data-i18n="wiki.rules.group.netease">*网易* :</p>
                      <p data-i18n="wiki.rules.group.netease1">- 网易联机大厅</p>
                      <p data-i18n="wiki.rules.group.intl">*国际* :</p>
                      <p data-i18n="wiki.rules.group.intl1">- 列如PCL、BakaXL、HMCL、FCL等通过EasyTier和公网IPv6联机的方式</p>
                      <p data-i18n="wiki.rules.group.intl2">- 拥有公网直接连接方式(如端口转发)但是不会24小时在线，或日活不超过5人。</p>
                      <p data-i18n="wiki.rules.group.intl3">- 组团联机的服务器不允许有任何形式的RMB交易，且不允许有任何形式的广告宣传。</p>
                      <p class="rule-title" data-i18n="wiki.rules.notadv.title">不会被判为宣传服务器的标准如下 :</p>
                      <p data-i18n="wiki.rules.notadv1">- 没有漏出关于服务器的网址、IP、域名等信息。(可以打码。)</p>
                      <p data-i18n="wiki.rules.notadv2">- 漏出了服务器名称。</p>
                      <p data-i18n="wiki.rules.notadv3">- 超大型服务器。(日活大于3000人或基岩版官方推荐服务器，如Hypixel 因为此类根本不需要宣传。)</p>
                      <p class="rule-title" data-i18n="wiki.rules.adv.title">什么会被判为宣传服务器?</p>
                      <p data-i18n="wiki.rules.adv.netease">*网易* :</p>
                      <p data-i18n="wiki.rules.adv.netease1">- 网易租赁服(涉及网易商业利益，统一判做宣传)</p>
                      <p data-i18n="wiki.rules.adv.netease2">- 网易我的山头(涉及网易商业利益，统一判做宣传)</p>
                      <p data-i18n="wiki.rules.adv.intl">*国际* :</p>
                      <p data-i18n="wiki.rules.adv.intl1">- 任何形式的服务器宣传(如QQ群、微信群、贴吧、论坛、B站、抖音、快手等)</p>
                      <p data-i18n="wiki.rules.adv.intl2">- 漏出服务器IP、域名、网址等信息。</p>
                      <p data-i18n="wiki.rules.adv.intl3">- Realms(涉及微软商业利益)</p>
                      <p data-i18n="wiki.rules.adv.intl4">- 自建服务器，日活超过5人。</p>
                    </div>
"""

GAMEPLAY_CONTENT = ["""                    <h1 data-i18n="wiki.gameplay.h1">关于玩法</h1>
                    <p class="lead" data-i18n="wiki.gameplay.lead">服务器目前开放以下玩法。加入服务器后即可在服务器菜单中选择对应玩法。</p>
                    <ul class="mode-list">
"""]
for i, icon in enumerate(MODE_ICONS, start=1):
    key = 'wiki.gameplay.mode%d' % i
    GAMEPLAY_CONTENT.append(
        '                      <li id="mode%d"><i class="qa-icon qa-icon--%s" aria-hidden="true"></i><span data-i18n="%s">%s</span></li>\n'
        % (i, icon, key, ZH[key])
    )
GAMEPLAY_CONTENT.append('                    </ul>\n')
GAMEPLAY_CONTENT = ''.join(GAMEPLAY_CONTENT)


def main():
    build_wiki_page(
        'Wiki/Pinkoc/index.html', '../../', '', 'home',
        'wiki.crumb.home', ZH['wiki.nav.home'],
        'wiki.docTitle.home', '首页 - Wiki 文档',
        HOME_CONTENT,
        prev=('#', True), next_=('Getting_To_Start/index.html', False),
    )
    build_wiki_page(
        'Wiki/Pinkoc/Getting_To_Start/index.html', '../../../', '../', 'start',
        'wiki.nav.start', ZH['wiki.nav.start'],
        'wiki.docTitle.start', '快速开始 - Wiki 文档',
        START_CONTENT,
        prev=('../index.html', False), next_=('../Code_of_Conduct/index.html', False),
    )
    build_wiki_page(
        'Wiki/Pinkoc/Code_of_Conduct/index.html', '../../../', '../', 'rules',
        'wiki.nav.rules', ZH['wiki.nav.rules'],
        'wiki.docTitle.rules', '规则 - Wiki 文档',
        RULES_CONTENT,
        prev=('../Getting_To_Start/index.html', False), next_=('../Gameplay/index.html', False),
    )
    build_wiki_page(
        'Wiki/Pinkoc/Gameplay/index.html', '../../../', '../', 'gameplay',
        'wiki.nav.gameplay', ZH['wiki.nav.gameplay'],
        'wiki.docTitle.gameplay', '关于玩法 - Wiki 文档',
        GAMEPLAY_CONTENT,
        prev=('../Code_of_Conduct/index.html', False), next_=('#', True),
    )

    landing = (
        '<!DOCTYPE html>\n'
        '<html lang="zh-CN">\n'
        '<head>\n'
        '    <meta charset="UTF-8" />\n'
        '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n'
        '    <meta http-equiv="refresh" content="0; url=Pinkoc/index.html" />\n'
        '    <link rel="icon" href="../Pinkoc.png" type="image/x-icon" />\n'
        '    <title>Pinkoc Wiki</title>\n'
        '</head>\n'
        '<body>\n'
        '    <p><a href="Pinkoc/index.html">Pinkoc Wiki</a></p>\n'
        '</body>\n'
        '</html>\n'
    )
    out = os.path.join(ROOT, 'Wiki', 'index.html')
    with open(out, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write(landing)
    print('wrote Wiki/index.html (landing redirect)')


if __name__ == '__main__':
    main()

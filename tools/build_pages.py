# -*- coding: utf-8 -*-
"""
Generate the core pages (index / resources / project / ocode / about / server
plus the Nailong Civilization project page) into all three language trees:

    zh-CN -> site root          (source of truth)
    zh-TW -> zh_tw/<same path>
    en    -> en_us/<same path>

Page CSS is reused verbatim from the pre-rewrite snapshots in .build/*.bak so
the visual design stays exactly as the author made it; only the body markup,
the icon system and the i18n wiring change.

Link policy:
  * links between mirrored pages stay tree-relative (nav, wiki, project...),
  * links into zh-only archives / downloads use root-absolute paths
    (/zh_CN/..., /Photos/... so every tree resolves them correctly).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chrome import (  # noqa: E402
    ROOT, extract_style, build_page, join_button, QQ_URL, DISCORD_URL, ZH,
)

BAK = os.path.join(ROOT, '.build')
SAD3 = '<i class="qa-icon qa-icon--sad" aria-hidden="true"></i>' * 3

CSS_INDEX = extract_style(os.path.join(BAK, 'index.html.bak'))
CSS_RES = extract_style(os.path.join(BAK, 'resources.html.bak'))
CSS_PROJ = extract_style(os.path.join(BAK, 'project.html.bak'))
CSS_OCODE = extract_style(os.path.join(BAK, 'ocode.html.bak'))

# ---------------------------------------------------------------------------
# index.html
# ---------------------------------------------------------------------------
INDEX_BODY = """    <div class="container" id="app">

        <div class="potato-section">
            <div class="potato-wrapper">
                <div class="potato-glow-outer"></div>
                <div class="potato-glow"></div>
                <img class="potato-image"
                src="https://honghemc.cn/images/10.%%20Items/10.%%20Food/Baked_Potato.png"
                alt="Potato"
                width="512"
                height="512" />
            </div>
        </div>

        <div class="title-section">
            <div class="title-line">
                <span class="title-static" data-i18n="index.hero.prefix">做最土豆的</span>
                <span class="title-flip-wrapper">
                    <span class="title-flip" id="flipText">MC服</span>
                </span>
            </div>
        </div>

        <div class="button-section">
            <button class="btn btn-primary" id="joinServerBtn" data-qa-join>
                <i class="qa-icon qa-icon--gamepad" aria-hidden="true"></i>
                <span data-i18n="join.button">加入我们</span>
            </button>
            <a class="btn btn-secondary" href="Wiki/Pinkoc/index.html">
                <i class="qa-icon qa-icon--book" aria-hidden="true"></i>
                <span data-i18n="index.wiki.button">Wiki</span>
            </a>
        </div>

        <div class="intro-cards">
            <div class="intro-card">
                <div class="card-text">
                    <h3><i class="fas fa-cubes"></i> <span data-i18n="index.card.network.title">飞舞网络</span></h3>
                    <p data-i18n-html="index.card.network.text">从火星到梵蒂冈，<span class="highlight">土豆网络</span> 由<span class="highlight">Pinkoc</span>创造。</p>
                </div>
                <div class="card-image">
                    <img src="/fvvwifi.png" alt="网络" data-i18n-attr="alt:index.alt.network" />
                </div>
            </div>

            <div class="intro-card">
                <div class="card-text">
                    <h3><i class="fas fa-microchip"></i> <span data-i18n="index.card.hardware.title">飞舞硬件</span></h3>
                    <p data-i18n-html="index.card.hardware.text"><span class="highlight">不止网络！</span> 服务器完全采用 <span class="highlight">土豆</span>，让你的创意<span class="highlight">卡到不行</span></p>
                </div>
                <div class="card-image">
                    <img src="/fvvserver.jpg" alt="硬件" data-i18n-attr="alt:index.alt.hardware" />
                </div>
            </div>


            <div class="intro-card">
                <div class="card-text">
                    <h3><i class="fas fa-compass"></i> <span data-i18n="index.card.code.title">屎山代码</span></h3>
                    <p data-i18n-html="index.card.code.text">神秘变量，随便取名——<span class="highlight">接手</span> 的<span class="highlight">地狱</span>，<span class="highlight">征服屎山代码</span>，编写属于你的屎山。</p>
                    <p class="card-note" data-i18n="index.card.code.note">并没有使用Claude和GPT(实际上是DeepSeek伪装的)</p>
                </div>
                <div class="card-image">
                    <img src="/potatoserver.png" alt="冒险" data-i18n-attr="alt:index.alt.adventure" />
                </div>
            </div>
        </div>

        <div class="photo-section">
            <div class="photo-wrapper">
                <img src="/potato.png" alt="土豆群组合照" data-i18n-attr="alt:index.alt.group" />
            </div>
            <p class="photo-welcome" data-i18n-html="index.welcome">欢迎来到<span class="qa-welcome-brand">「Pinkoc」</span></p>
        </div>

        <div class="join-section">
            <button class="btn btn-primary" id="joinUsBtn" data-qa-join>
                <i class="qa-icon qa-icon--thinking" aria-hidden="true"></i>
                <span data-i18n="join.button">加入我们</span>
            </button>
        </div>

        <div class="footer-icons">
            <a href="https://github.com/0TMenf" target="_blank" rel="noopener noreferrer" aria-label="GitHub"><i class="fab fa-github"></i></a>
            <a href="%(qq)s" target="_blank" rel="noopener noreferrer" aria-label="QQ"><i class="fab fa-qq"></i></a>
            <a href="%(discord)s" target="_blank" rel="noopener noreferrer" aria-label="Discord"><i class="fab fa-discord"></i></a>
        </div>

        <div class="footer-declaration">
            <span data-i18n="footer.copyright">© Pinkoc | 2022 - 2027</span>
        </div>

    </div>
""" % {'qq': QQ_URL, 'discord': DISCORD_URL}

# Runs after the shared script, so QA_I18N.init() has already applied the
# page's fixed locale before the word list is read.
INDEX_SCRIPT = """    <script>
        (function() {
            'use strict';

            var flipEl = document.getElementById('flipText');
            if (!flipEl) return;

            var wordList = QA_I18N.list('index.hero.words');
            var currentIndex = 0;
            var isFlipping = false;
            var flipInterval = null;

            function flipToNext() {
                if (isFlipping || !wordList.length) return;
                isFlipping = true;

                flipEl.classList.remove('flipping');
                void flipEl.offsetWidth;
                flipEl.classList.add('flipping');

                var midTime = 350;
                setTimeout(function() {
                    currentIndex = (currentIndex + 1) % wordList.length;
                    flipEl.textContent = wordList[currentIndex];
                }, midTime);

                setTimeout(function() {
                    flipEl.classList.remove('flipping');
                    isFlipping = false;
                }, 700);
            }

            function startFlipTimer() {
                if (flipInterval) clearInterval(flipInterval);
                flipInterval = setInterval(flipToNext, 5000);
            }

            document.addEventListener('keydown', function(e) {
                if (e.key === ' ' && e.target === document.body) {
                    e.preventDefault();
                    flipToNext();
                }
            });

            if (wordList.length) {
                flipEl.textContent = wordList[0];
            }
            startFlipTimer();
        })();
    </script>
"""

# ---------------------------------------------------------------------------
# resources.html
# ---------------------------------------------------------------------------
RESOURCES_BODY = """    <div class="container" id="app">

        <!-- 页面头部 -->
        <div class="page-header">
            <h1><i class="fas fa-cloud-download-alt"></i> PinFiles</h1>
            <div class="path"><i class="fas fa-folder-open"></i> <span data-i18n="resources.path">/ *</span></div>
        </div>

        <!-- 文件列表 -->
        <div class="file-grid">
            <a href="PinFiles/jftw/index.html" class="file-item">
                <div class="icon folder"><i class="qa-icon qa-icon--folder"></i></div>
                <div class="info">
                    <div class="name" data-i18n="resources.folder.name">机房偷玩</div>
                    <div class="meta">
                        <span data-i18n="resources.folder.hint">打开文件夹</span>
                    </div>
                </div>
                <div class="action"><i class="fas fa-chevron-right"></i></div>
            </a>

            <a href="/zh_CN/PinFiles/Blood102.zip" class="file-item" download>
                <div class="icon file"><i class="qa-icon qa-icon--package"></i></div>
                <div class="info">
                    <div class="name" data-i18n="resources.modpack.name">Blood 整合包 v1.0.2</div>
                    <div class="meta">
                        <span><i class="qa-icon qa-icon--package"></i> <span data-i18n="resources.modpack.size">113 KB</span></span>
                        <span><i class="qa-icon qa-icon--clock"></i> <span data-i18n="resources.modpack.date">2026-08-04</span></span>
                    </div>
                </div>
                <div class="action"><i class="qa-icon qa-icon--download"></i></div>
            </a>

            <a href="/zh_CN/PinFiles/Blood%%20%%CE%%B2%%201.0.2.zip" class="file-item" download>
                <div class="icon file"><i class="qa-icon qa-icon--package"></i></div>
                <div class="info">
                    <div class="name" data-i18n="resources.beta.name">Blood β 整合包 v1.0.2</div>
                    <div class="meta">
                        <span><i class="qa-icon qa-icon--package"></i> <span data-i18n="resources.beta.size">113 KB</span></span>
                        <span><i class="qa-icon qa-icon--clock"></i> <span data-i18n="resources.beta.date">2026-08-04</span></span>
                    </div>
                </div>
                <div class="action"><i class="qa-icon qa-icon--download"></i></div>
            </a>
        </div>

%(join)s
        <div class="footer-declaration">
            <span data-i18n="footer.copyright">© Pinkoc | 2022 - 2027</span>
        </div>

    </div>
""" % {'join': join_button('thinking', 'join.button', ZH['join.button'])}

# ---------------------------------------------------------------------------
# project.html
# ---------------------------------------------------------------------------
PROJECT_BODY = """    <div class="container" id="app">

        <section class="page-title-section">
            <h1 class="page-title" data-i18n-html="project.title">更多<span class="highlight">项目</span></h1>
            <p class="page-subtitle" data-i18n-html="project.subtitle">可恶啊%(sad3)s 这些只是 <em>_Menf_</em> 的业余爱好，不要说成不务正业 %(sad3)s</p>
        </section>

        <div class="project-list">
            <a href="ocode.html" class="project-item">
                <span class="project-icon"><i class="fas fa-code"></i></span>
                <span class="project-text">
                    <span class="project-title" data-i18n="project.item.ocode">OCode 网页项目</span>
                </span>
                <span class="project-arrow"><i class="fas fa-chevron-right"></i></span>
            </a>

            <a href="server.html" class="project-item">
                <span class="project-icon"><i class="fas fa-server"></i></span>
                <span class="project-text">
                    <span class="project-title" data-i18n="project.item.server">MC服务器</span>
                </span>
                <span class="project-arrow"><i class="fas fa-chevron-right"></i></span>
            </a>

            <a href="nlwm/index.html" class="project-item">
                <span class="project-icon"><i class="qa-icon qa-icon--flask"></i></span>
                <span class="project-text">
                    <span class="project-title" data-i18n="project.item.nailong">奶龙文明</span>
                    <span class="project-desc" data-i18n="project.item.nailong.desc">开发中...</span>
                </span>
                <span class="project-arrow"><i class="fas fa-chevron-right"></i></span>
            </a>
        </div>

        <div class="footer-icons">
            <a href="https://github.com/0TMenf" target="_blank" rel="noopener noreferrer" aria-label="GitHub"><i class="fab fa-github"></i></a>
            <a href="https://bilibili.com" target="_blank" rel="noopener noreferrer" aria-label="Bilibili"><i class="fab fa-bilibili"></i></a>
            <a href="%(qq)s" target="_blank" rel="noopener noreferrer" aria-label="QQ"><i class="fab fa-qq"></i></a>
            <a href="%(discord)s" target="_blank" rel="noopener noreferrer" aria-label="Discord"><i class="fab fa-discord"></i></a>
            <a href="https://twitter.com" target="_blank" rel="noopener noreferrer" aria-label="X"><i class="fab fa-twitter"></i></a>
            <a href="https://youtube.com" target="_blank" rel="noopener noreferrer" aria-label="YouTube"><i class="fab fa-youtube"></i></a>
        </div>

        <div class="footer-declaration">
            <span data-i18n="footer.copyright">© Pinkoc | 2022 - 2027</span> · <a href="index.html" data-i18n="footer.back">回到首页</a>
        </div>

    </div>
""" % {'sad3': SAD3, 'qq': QQ_URL, 'discord': DISCORD_URL}

# ---------------------------------------------------------------------------
# ocode.html
# ---------------------------------------------------------------------------
OCODE_BODY = """    <div class="container" id="app">

        <section class="project-list">
            <h2 class="section-title" data-i18n="ocode.title">更多项目</h2>
            <p class="project-tip" data-i18n-html="ocode.tip">可恶啊%(sad3)s这些只是<em>_Menf_</em>的业余爱好，不要说成不务正业%(sad3)s</p>
            <ul class="project-items">
                <li>
                    <a href="/zh_CN/OCode/NGShop.html">
                        <i class="qa-icon qa-icon--store"></i>
                        <span data-i18n="ocode.item.shop">黑人马克的神秘商店</span>
                    </a>
                </li>
                <li>
                    <a href="/zh_CN/OCode/78analyze.html">
                        <i class="qa-icon qa-icon--calculator"></i>
                        <span data-i18n="ocode.item.len78">78长度计算器</span>
                    </a>
                </li>
                <li>
                    <a href="/zh_CN/OCode/FlyLLG1_2_CN.html">
                        <i class="qa-icon qa-icon--plane"></i>
                        <span data-i18n="ocode.item.fly">起飞模拟器</span>
                    </a>
                </li>
                <li>
                    <a href="/zh_CN/OCode/2778.html">
                        <i class="qa-icon qa-icon--pointer"></i>
                        <span data-i18n="ocode.item.pig">点击猪妞</span>
                    </a>
                </li>
                <li>
                    <a href="/zh_CN/OCode/wlw.html">
                        <i class="qa-icon qa-icon--heart"></i>
                        <span data-i18n="ocode.item.crush">暗恋对象计算器</span>
                    </a>
                </li>
                <li>
                    <a href="/zh_CN/OCode/kgPanalyze.html">
                        <i class="qa-icon qa-icon--scale"></i>
                        <span data-i18n="ocode.item.weight">体重计算器</span>
                    </a>
                </li>
            </ul>
        </section>

        <div class="back-link">
            <a href="project.html">
                <i class="fas fa-arrow-left"></i> <span data-i18n="ocode.back">回到「更多项目」首页</span>
            </a>
        </div>

        <div class="footer-declaration">
            <span data-i18n="footer.copyright">© Pinkoc | 2022 - 2027</span>
        </div>

    </div>
""" % {'sad3': SAD3}

# ---------------------------------------------------------------------------
# about.html - the story requested by the author
# ---------------------------------------------------------------------------
ABOUT_BODY = """    <div class="container" id="app">

        <section class="page-title-section">
            <h1 class="page-title" data-i18n-html="about.title">关于 <span class="highlight">Pinkoc</span></h1>
        </section>

        <div class="about-body">
            <p data-i18n="about.body1">Pinkoc 成立于 2022 年，据说在最初只是几个小学生聚在一起，抱着一台 骁龙410 的破烂学习机去抱着不切实际的幻想组电脑配置单。</p>
            <p data-i18n-html="about.body2">后来，<em>_Menf_</em> 在一台破烂服务器上开了一个 Minecraft 服务器，Pinkoc 的故事便由此开始了...</p>
            <p data-i18n-html="about.body3">站点由 <em>_Menf_</em> 业余维护，欢迎加入 <a href="%(qq)s" target="_blank" rel="noopener noreferrer">QQ 群</a>或 <a href="%(discord)s" target="_blank" rel="noopener noreferrer">Discord</a> 一起折腾。</p>
        </div>

%(join)s
        <div class="footer-icons">
            <a href="https://github.com/0TMenf" target="_blank" rel="noopener noreferrer" aria-label="GitHub"><i class="fab fa-github"></i></a>
            <a href="%(qq)s" target="_blank" rel="noopener noreferrer" aria-label="QQ"><i class="fab fa-qq"></i></a>
            <a href="%(discord)s" target="_blank" rel="noopener noreferrer" aria-label="Discord"><i class="fab fa-discord"></i></a>
        </div>

        <div class="footer-declaration">
            <span data-i18n="footer.copyright">© Pinkoc | 2022 - 2027</span> · <a href="index.html" data-i18n="footer.back">回到首页</a>
        </div>

    </div>
""" % {
    'join': join_button('thinking', 'about.join', ZH['join.button']),
    'qq': QQ_URL,
    'discord': DISCORD_URL,
}

# ---------------------------------------------------------------------------
# server.html
# ---------------------------------------------------------------------------
SERVER_BODY = """    <div class="container" id="app">

        <section class="page-title-section">
            <h1 class="page-title" data-i18n-html="server.title">MC <span class="highlight">服务器</span></h1>
            <p class="page-subtitle" data-i18n="server.lead">欢迎来到 Pinkoc for Minecraft！在这里你可以体验到低延迟、热闹的社区，以及一个极其稳定的服务器环境。</p>
        </section>

        <div class="project-list">
            <div class="project-item info-card">
                <span class="project-icon"><i class="qa-icon qa-icon--server"></i></span>
                <span class="project-text">
                    <span class="project-title" data-i18n="server.info.address">服务器地址</span>
                    <span class="project-desc">mc.pinkoc.top</span>
                </span>
            </div>

            <div class="project-item info-card">
                <span class="project-icon"><i class="qa-icon qa-icon--cubes"></i></span>
                <span class="project-text">
                    <span class="project-title" data-i18n="server.info.version">支持版本</span>
                    <span class="project-desc" data-i18n="server.info.version.value">Minecraft Java 版 / 基岩版</span>
                </span>
            </div>

            <a class="project-item" href="%(qq)s" target="_blank" rel="noopener noreferrer">
                <span class="project-icon"><i class="fab fa-qq"></i></span>
                <span class="project-text">
                    <span class="project-title" data-i18n="server.info.qq">QQ 群</span>
                    <span class="project-desc">516403293</span>
                </span>
                <span class="project-arrow"><i class="fas fa-chevron-right"></i></span>
            </a>

            <div class="project-item info-card">
                <span class="project-icon"><i class="qa-icon qa-icon--gamepad"></i></span>
                <span class="project-text">
                    <span class="project-title" data-i18n="server.info.modes">玩法</span>
                    <span class="project-desc" data-i18n="server.info.modes.value">原版生存、单方块生存、Blood β、起床战争、空岛战争、战桥、羊の战争、CS Beta 等</span>
                </span>
            </div>
        </div>

%(join)s
        <div class="footer-icons">
            <a href="https://github.com/0TMenf" target="_blank" rel="noopener noreferrer" aria-label="GitHub"><i class="fab fa-github"></i></a>
            <a href="%(qq)s" target="_blank" rel="noopener noreferrer" aria-label="QQ"><i class="fab fa-qq"></i></a>
            <a href="%(discord)s" target="_blank" rel="noopener noreferrer" aria-label="Discord"><i class="fab fa-discord"></i></a>
        </div>

        <div class="footer-declaration">
            <span data-i18n="footer.copyright">© Pinkoc | 2022 - 2027</span> · <a href="index.html" data-i18n="footer.back">回到首页</a>
        </div>

    </div>
""" % {
    'join': join_button('gamepad', 'server.join', ZH['join.button']),
    'qq': QQ_URL,
    'discord': DISCORD_URL,
}

# ---------------------------------------------------------------------------
# nlwm/index.html  (奶龙文明)
# ---------------------------------------------------------------------------
NLWM_BODY = """    <div class="container" id="app">

        <section class="page-title-section">
            <h1 class="page-title" data-i18n-html="nlwm.title">奶龙<span class="highlight">文明</span></h1>
            <p class="page-subtitle" data-i18n="nlwm.lead">一个仍在孵化中的世界。</p>
        </section>

        <div class="project-list">
            <div class="project-item info-card">
                <span class="project-icon"><i class="qa-icon qa-icon--flask"></i></span>
                <span class="project-text">
                    <span class="project-title" data-i18n="nlwm.status">开发中...</span>
                    <span class="project-desc" data-i18n="nlwm.body1">立项于 2024 年 2 月，目前处于早期开发阶段：世界观与玩法仍在设计中，敬请期待。</span>
                </span>
            </div>
        </div>

        <div class="back-link">
            <a href="../project.html">
                <i class="fas fa-arrow-left"></i> <span data-i18n="nlwm.back">回到项目页</span>
            </a>
        </div>

        <div class="footer-declaration">
            <span data-i18n="footer.copyright">© Pinkoc | 2022 - 2027</span>
        </div>

    </div>
"""

# ---------------------------------------------------------------------------
# emit every page into the three trees
# ---------------------------------------------------------------------------
TREES = [
    ('zh-CN', '', ''),
    ('zh-TW', 'zh_tw/', '../'),
    ('en', 'en_us/', '../'),
]


def emit(page_rel, prefix_root, title_attr, title_fallback, css, body,
         with_join, active, extra_script=None):
    """Write one page into the root tree and the two mirror trees.

    `page_rel` is the root-relative path inside a tree; `prefix_root` is the
    asset prefix used by the root-tree copy (one level deeper for mirrors).
    """
    for _locale, tree, extra in TREES:
        out_path = tree + page_rel
        prefix = prefix_root if not tree else (extra + prefix_root)
        build_page(out_path, prefix, title_attr, title_fallback, css, body,
                   with_join, active, extra_script=extra_script)


def main():
    # Remove stale copies from the previous structure.
    stale = os.path.join(ROOT, 'zh_CN', 'nlwm', 'index.html')
    if os.path.exists(stale):
        os.remove(stale)

    emit('index.html', '', '', 'Pinkoc', CSS_INDEX, INDEX_BODY,
         with_join=True, active='nav.home', extra_script=INDEX_SCRIPT)
    emit('resources.html', '', 'resources.title', 'Pinkoc · 资源',
         CSS_RES, RESOURCES_BODY, with_join=True, active='nav.resources')
    emit('project.html', '', 'project.docTitle', '更多项目 - Pinkoc',
         CSS_PROJ, PROJECT_BODY, with_join=False, active='nav.projects')
    emit('ocode.html', '', 'project.docTitle', '更多项目 - Pinkoc',
         CSS_OCODE, OCODE_BODY, with_join=False, active='nav.projects')
    emit('about.html', '', 'about.docTitle', '关于 - Pinkoc',
         CSS_PROJ, ABOUT_BODY, with_join=True, active='nav.about')
    emit('server.html', '', 'server.docTitle', 'MC 服务器 - Pinkoc',
         CSS_PROJ, SERVER_BODY, with_join=True, active='nav.server')
    emit('nlwm/index.html', '../', 'nlwm.docTitle', '奶龙文明 - Pinkoc',
         CSS_PROJ, NLWM_BODY, with_join=False, active='nav.projects')


if __name__ == '__main__':
    main()

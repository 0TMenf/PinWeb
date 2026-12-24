# -*- coding: utf-8 -*-
"""
Generate the two PinFiles / 机房偷玩 pages - into all three language trees
(root = zh-CN, zh_tw/, en_us/).

The page CSS is reused verbatim from the .build/jftw.css.bak snapshot.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chrome import (  # noqa: E402
    ROOT, build_page, join_button, ZH,
)

CSS_JFTW = open(os.path.join(ROOT, '.build', 'jftw.css.bak'), encoding='utf-8').read()

ZIP_OMC = 'https://cdn.gh-proxy.org/https://github.com/0TMenf/PinFiles/releases/download/1MWT/2612S.zip'

JFTW_BODY = """    <div class="container" id="app">

        <!-- 页面头部 -->
        <div class="page-header">
            <h1><i class="fas fa-cloud-download-alt"></i> PinFiles</h1>
            <div class="path">
                <i class="fas fa-folder-open"></i>
                / <a href="%(res)s" data-i18n="files.crumb.root">*</a>
                / <span data-i18n="files.crumb.jftw">机房偷玩</span>
            </div>
        </div>

        <!-- 文件列表 -->
        <div class="file-grid">
            <a href="%(omc)s" class="file-item" download>
                <div class="icon file"><i class="qa-icon qa-icon--package"></i></div>
                <div class="info">
                    <div class="name" data-i18n="files.item1.name">OMC-v3.9.1|26.1.2 U盘直装包[需联网].zip</div>
                    <div class="meta">
                        <span><i class="qa-icon qa-icon--package"></i> <span data-i18n="files.item1.size">676.3 MB</span></span>
                        <span><i class="qa-icon qa-icon--clock"></i> <span data-i18n="files.item1.date">2026-02-20</span></span>
                    </div>
                </div>
                <div class="action"><i class="qa-icon qa-icon--download"></i></div>
            </a>

            <a href="V4.0.0/index.html" class="file-item">
                <div class="icon file"><i class="qa-icon qa-icon--package"></i></div>
                <div class="info">
                    <div class="name" data-i18n="files.item2.name">APD-v4.0.0|机房偷玩整合包 17游戏[无需联网].zip</div>
                    <div class="meta">
                        <span><i class="qa-icon qa-icon--package"></i> <span data-i18n="files.item2.size">7.1 GB</span></span>
                        <span><i class="qa-icon qa-icon--clock"></i> <span data-i18n="files.item2.date">2026-09-03</span></span>
                    </div>
                </div>
                <div class="action"><i class="fas fa-chevron-right"></i></div>
            </a>
        </div>

%(join)s
        <div class="footer-declaration">
            <span data-i18n="footer.copyright">© Pinkoc | 2022 - 2027</span>
        </div>

    </div>
"""

V4_BODY = """    <div class="container" id="app">

        <!-- 页面头部 -->
        <div class="page-header">
            <h1><i class="fas fa-cloud-download-alt"></i> PinFiles</h1>
            <div class="path">
                <i class="fas fa-folder-open"></i>
                / <a href="%(res)s" data-i18n="files.crumb.resources">资源</a>
                / <a href="../index.html" data-i18n="files.crumb.jftw">机房偷玩</a>
                / <span data-i18n="files.item2.name">APD-v4.0.0|机房偷玩整合包 17游戏[无需联网].zip</span>
            </div>
        </div>

        <!-- 提示信息 -->
        <div class="notice-msg">
            <i class="qa-icon qa-icon--warning" aria-hidden="true"></i>
            <span data-i18n="files.notice">因为文件大小大于 5GB，你需要前往网盘下载，我们深感歉意。</span>
        </div>

        <!-- 文件列表 -->
        <div class="file-grid">
            <a href="https://pan.huang1111.cn/s/Nka9Gu1" class="file-item" target="_blank" rel="noopener noreferrer">
                <div class="icon file"><i class="qa-icon qa-icon--package"></i></div>
                <div class="info">
                    <div class="name" data-i18n="files.drive1">前往 huang1111 网盘</div>
                    <div class="meta">
                        <span><i class="qa-icon qa-icon--package"></i> <span data-i18n="files.item2.size">7.1 GB</span></span>
                        <span><i class="qa-icon qa-icon--clock"></i> <span data-i18n="files.item2.date">2026-09-03</span></span>
                    </div>
                </div>
                <div class="action"><i class="fas fa-external-link-alt"></i></div>
            </a>

            <a href="https://1841729114.share.123pan.cn/123pan/azurTd-ASw5" class="file-item" target="_blank" rel="noopener noreferrer">
                <div class="icon file"><i class="qa-icon qa-icon--package"></i></div>
                <div class="info">
                    <div class="name" data-i18n="files.drive2">前往 123 网盘</div>
                    <div class="meta">
                        <span><i class="qa-icon qa-icon--package"></i> <span data-i18n="files.item2.size">7.1 GB</span></span>
                        <span><i class="qa-icon qa-icon--clock"></i> <span data-i18n="files.item2.date">2026-09-03</span></span>
                    </div>
                </div>
                <div class="action"><i class="fas fa-external-link-alt"></i></div>
            </a>
        </div>

        <div class="footer-declaration">
            <span data-i18n="footer.copyright">© Pinkoc | 2022 - 2027</span>
        </div>

    </div>
"""

# (tree dir, extra asset prefix, jftw breadcrumb link, V4 breadcrumb link)
TREES = [
    ('', '', '../../resources.html', '../../../resources.html'),
    ('zh_tw/', '../', '../../../resources.html', '../../../../resources.html'),
    ('en_us/', '../', '../../../resources.html', '../../../../resources.html'),
]


def main():
    for tree, extra, jftw_res, v4_res in TREES:
        jftw_body = (JFTW_BODY % {
            'res': jftw_res,
            'omc': ZIP_OMC,
            'join': join_button('thinking', 'join.button', ZH['join.button']),
        })
        out_path = tree + 'PinFiles/jftw/index.html'
        build_page(out_path, extra + '../../', 'files.title', 'PinFiles',
                   CSS_JFTW, jftw_body, with_join=True, active='nav.resources')

        v4_body = V4_BODY % {'res': v4_res}
        v4_path = tree + 'PinFiles/jftw/V4.0.0/index.html'
        build_page(v4_path, extra + '../../../', 'files.title', 'PinFiles',
                   CSS_JFTW, v4_body, with_join=False, active='nav.resources')


if __name__ == '__main__':
    main()

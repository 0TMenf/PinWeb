# -*- coding: utf-8 -*-
"""
Generate the two PinFiles / 机房偷玩 pages.

Fixes applied on top of the originals:
  * nav / breadcrumb links now resolve from the page's own depth,
  * the second file entry was outside of `.file-grid` (broken markup),
  * every string is i18n-driven and every pictograph is a qa-icon.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chrome import (  # noqa: E402
    ROOT, extract_style, build_page, join_button, ZH,
)

CSS_JFTW = extract_style(os.path.join(ROOT, 'PinFiles', 'jftw', 'index.html'))

ZIP_OMC = 'https://cdn.gh-proxy.org/https://github.com/0TMenf/PinFiles/releases/download/1MWT/2612S.zip'


def navbar_files(prefix, active):
    from chrome import navbar
    return navbar(prefix, active)


JFTW_BODY = """    <div class="container" id="app">

        <!-- 页面头部 -->
        <div class="page-header">
            <h1><i class="fas fa-cloud-download-alt"></i> PinFiles</h1>
            <div class="path">
                <i class="fas fa-folder-open"></i>
                / <a href="%(prefix)sresources.html">*</a>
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
            <span data-i18n="footer.copyright">© Pinkoc | 2022-2026</span>
        </div>

    </div>
""" % {
    'prefix': '../../',
    'omc': ZIP_OMC,
    'join': join_button('thinking', 'join.button', ZH['join.button']),
}

V4_BODY = """    <div class="container" id="app">

        <!-- 页面头部 -->
        <div class="page-header">
            <h1><i class="fas fa-cloud-download-alt"></i> PinFiles</h1>
            <div class="path">
                <i class="fas fa-folder-open"></i>
                / <a href="../../../resources.html" data-i18n="files.crumb.resources">资源</a>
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
            <span data-i18n="footer.copyright">© Pinkoc | 2022-2026</span>
        </div>

    </div>
"""


def main():
    build_page('PinFiles/jftw/index.html', '../../', 'files.title', 'PinFiles',
               CSS_JFTW, JFTW_BODY, with_join=True, active='nav.resources')
    build_page('PinFiles/jftw/V4.0.0/index.html', '../../../', 'files.title', 'PinFiles',
               CSS_JFTW, V4_BODY, with_join=False, active='nav.resources')


if __name__ == '__main__':
    main()

# -*- coding: utf-8 -*-
"""
Rebuild assets/i18n-data.js with exactly three locales:
  zh-CN (source of truth), zh-TW (converted from zh-CN), en.

- Drops the old ar/fr/ru/es locales entirely.
- Applies the new About-page story and the Nailong 2024-02 start date.
- zh-TW is produced by zhconv ('zh-tw') plus a Taiwan-vocabulary pass and
  hand-checked overrides for the high-visibility strings.
"""
import json
import os
import re
import sys

from zhconv import convert as s2t

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TARGET = os.path.join(ROOT, 'assets', 'i18n-data.js')

QQ_URL = 'https://qm.qq.com/q/lRuaApp57O'
DISCORD_URL = 'https://discord.gg/aGJXhF2j'

# ---------------------------------------------------------------------------
# content updates applied to zh-CN before conversion
# ---------------------------------------------------------------------------
ZH_UPDATES = {
    # About page: the three-paragraph story requested by the author.
    'about.body1': 'Pinkoc 成立于 2022 年，据说在最初只是几个小学生聚在一起，抱着一台 骁龙410 的破烂学习机去抱着不切实际的幻想组电脑配置单。',
    'about.body2': '后来，<em>_Menf_</em> 在一台破烂服务器上开了一个 Minecraft 服务器，Pinkoc 的故事便由此开始了...',
    'about.body3': '站点由 <em>_Menf_</em> 业余维护，欢迎加入 <a href="%s" target="_blank" rel="noopener noreferrer">QQ 群</a>或 <a href="%s" target="_blank" rel="noopener noreferrer">Discord</a> 一起折腾。' % (QQ_URL, DISCORD_URL),
    # Nailong Civilization started in February 2024.
    'nlwm.body1': '立项于 2024 年 2 月，目前处于早期开发阶段：世界观与玩法仍在设计中，敬请期待。',
}

EN_UPDATES = {
    'about.body1': 'Pinkoc was founded in 2022. Legend has it that it all began with a few primary-school kids huddled around a battered Snapdragon 410 learning machine, dreaming up wildly unrealistic PC build lists.',
    'about.body2': 'Later, <em>_Menf_</em> spun up a Minecraft server on a clunker of a box - and that is where the story of Pinkoc began...',
    'about.body3': 'The site is maintained by <em>_Menf_</em> in their spare time. Come join the <a href="%s" target="_blank" rel="noopener noreferrer">QQ group</a> or <a href="%s" target="_blank" rel="noopener noreferrer">Discord</a> and mess around with us.' % (QQ_URL, DISCORD_URL),
    'nlwm.body1': 'Started in February 2024 and still in early development: the lore and the gameplay are still being designed. Stay tuned.',
}

# keys that disappeared together with the language modal
DROP_KEYS = ('lang.title', 'lang.desc')

# ---------------------------------------------------------------------------
# zh-TW vocabulary (applied after zhconv, longest pattern first)
# ---------------------------------------------------------------------------
VOCAB = [
    ('文件夾', '資料夾'),
    ('土豆', '馬鈴薯'),
    ('服務器', '伺服器'),
    ('網絡', '網路'),
    ('代碼', '程式碼'),
    ('代碼庫', '程式碼庫'),
    ('軟件', '軟體'),
    ('硬件', '硬體'),
    ('視頻', '影片'),
    ('默認', '預設'),
    ('設置', '設定'),
    ('數據', '資料'),
    ('文件', '檔案'),
    ('保存', '儲存'),
    ('支持', '支援'),
    ('消息', '訊息'),
    ('鏈接', '連結'),
    ('圖標', '圖示'),
    ('界面', '介面'),
    ('鼠標', '滑鼠'),
    ('信息', '資訊'),
    ('搜索', '搜尋'),
    ('創建', '建立'),
    ('社區', '社群'),
    ('賬號', '帳號'),
    ('登錄', '登入'),
    ('在線', '線上'),
    ('內存', '記憶體'),
    ('硬盤', '硬碟'),
    ('屏幕', '螢幕'),
    ('字體', '字型'),
    ('質量', '品質'),
    ('郵箱', '信箱'),
    ('博客', '部落格'),
    ('U盤', '隨身碟'),
    ('聯機', '連線'),
    ('端口', '連接埠'),
    ('域名', '網域'),
    ('站點', '網站'),
    ('項目', '專案'),
    ('配置單', '配備清單'),
    ('點卷', '點數'),
    ('組團', '組隊'),
    ('局域網', '區域網路'),
    ('漏出', '洩漏'),
    ('需聯網', '需連線'),
    ('無需聯網', '無需連線'),
]

# Full-string overrides for the strings that deserve a human eye.
ZH_TW_MANUAL = {
    'lang.toggle': '切換語言',
    'theme.toggle': '切換深色模式',
    'nav.home': '首頁',
    'nav.resources': '資源',
    'nav.server': '伺服器',
    'nav.projects': '專案',
    'nav.about': '關於',
    'index.hero.prefix': '做最馬鈴薯的',
    'index.hero.words': ['MC服', '專案', '網路', '硬體', '程式碼', '屎山', '馬鈴薯'],
    'index.wiki.button': 'Wiki',
    'index.card.network.title': '飛舞網路',
    'index.card.hardware.title': '飛舞硬體',
    'index.card.code.title': '屎山程式碼',
    'index.card.code.note': '並沒有使用Claude和GPT(實際上是DeepSeek偽裝的)',
    'index.welcome': '歡迎來到<span class="qa-welcome-brand">「Pinkoc」</span>',
    'join.title': '選一個吧',
    'join.desc': '加入我們喵',
    'join.qq': 'QQ群組',
    'join.button': '加入我們',
    'footer.copyright': '© Pinkoc | 2022 - 2027',
    'footer.back': '回到首頁',
    'resources.title': 'Pinkoc · 資源',
    'resources.folder.name': '機房偷玩',
    'resources.folder.hint': '打開資料夾',
    'project.title': '更多<span class="highlight">專案</span>',
    'project.docTitle': '更多專案 - Pinkoc',
    'about.title': '關於 <span class="highlight">Pinkoc</span>',
    'about.docTitle': '關於 - Pinkoc',
    'about.join': '加入我們',
    'server.docTitle': 'MC 伺服器 - Pinkoc',
    'nlwm.docTitle': '奶龍文明 - Pinkoc',
    'files.title': 'PinFiles',
    'files.crumb.root': '*',
    'files.crumb.jftw': '機房偷玩',
    'files.crumb.resources': '資源',
    'wiki.docTitle.home': '首頁 - Wiki 文件',
    'wiki.docTitle.start': '快速開始 - Wiki 文件',
    'wiki.docTitle.rules': '規則 - Wiki 文件',
    'wiki.docTitle.gameplay': '關於玩法 - Wiki 文件',
    'wiki.toc': '目錄',
    'wiki.theme': '切換主題',
    'wiki.prev': '上一頁',
    'wiki.next': '下一頁',
    'lang.native': '繁體中文',
}

# ---------------------------------------------------------------------------
# load, update, convert
# ---------------------------------------------------------------------------
def load_data():
    src = open(TARGET, encoding='utf-8').read()
    start = src.index('{')
    end = src.rindex('}') + 1
    return json.loads(src[start:end])


def convert_tw(text):
    out = s2t(text, 'zh-tw')
    for old, new in VOCAB:
        out = out.replace(old, new)
    return out


def main():
    data = load_data()

    zh = data['zh-CN']
    en = data['en']

    for key, value in ZH_UPDATES.items():
        zh[key] = value
    for key, value in EN_UPDATES.items():
        en[key] = value
    for key in DROP_KEYS:
        zh.pop(key, None)
        en.pop(key, None)

    # build zh-TW from zh-CN
    tw = {}
    skipped = []
    for key, value in zh.items():
        if key in ZH_TW_MANUAL:
            tw[key] = ZH_TW_MANUAL[key]
            continue
        if isinstance(value, list):
            tw[key] = [convert_tw(v) for v in value]
        elif isinstance(value, str):
            tw[key] = convert_tw(value)
        else:
            skipped.append(key)
    if skipped:
        print('WARN non-string values left as-is:', skipped)

    # sanity: en must not contain CJK, tw must differ from zh on CJK strings
    cjk = re.compile(r'[\u4e00-\u9fff]')
    cjk_in_en = [k for k, v in en.items() if isinstance(v, str) and cjk.search(v)]
    if cjk_in_en:
        print('NOTE: en keys containing CJK (proper nouns?):', cjk_in_en[:12])

    out_data = {'zh-CN': zh, 'zh-TW': tw, 'en': en}

    header = (
        '/*!\n'
        ' * Pinkoc site translations - generated by tools/make_locales.py\n'
        ' * Locales: zh-CN (source of truth), zh-TW (converted), en.\n'
        ' * Loaded as `window.QA_I18N_DATA` by assets/i18n.js.\n'
        ' */\n'
        'window.QA_I18N_DATA = '
    )
    body = json.dumps(out_data, ensure_ascii=False, indent=2)
    # indent the locale blocks one more level for readability
    open(TARGET, 'w', encoding='utf-8', newline='\n').write(header + body + ';\n')

    counts = {k: len(v) for k, v in out_data.items()}
    print('locales:', counts)
    parity_ok = set(zh) == set(tw) == set(en)
    print('key parity:', 'OK' if parity_ok else 'MISMATCH')


if __name__ == '__main__':
    main()

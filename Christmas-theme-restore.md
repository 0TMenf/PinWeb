# 恢复非圣诞节样式

圣诞主题样式集中在 `assets/christmas.css`，横幅交互在
`assets/christmas-banner.js`。共享站点页面通过 `assets/site.css` 中的导入启用样式；
没有加载共享样式的页面则直接链接圣诞样式表。

恢复原样时：

1. 从 `assets/site.css` 删除 `@import url("christmas.css");`。
2. 搜索所有 HTML 文件中的 `christmas.css` 和 `christmas-banner.js`，仅删除圣诞样式表
   `<link>` 与横幅脚本 `<script>` 行。可用
   `rg -n "christmas\\.css|christmas-banner\\.js" --glob "*.html" --glob "*.css"` 找到入口。
3. 删除 `assets/christmas.css` 和 `assets/christmas-banner.js`。

不要删除页面原有的 `assets/site.css` 或其它样式表链接。完成上述步骤后，
各页面会重新使用各自原有的浅色/深色主题；本说明文件可保留或删除。

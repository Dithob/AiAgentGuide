# AiAgentGuide 成书流水线

一份 Markdown 主稿，程序化产出四种成品。**日常只维护笔记源；排版样式只改一处 CSS。**

```
1-知识库/*.md + 2-面试题库/开放题/*.md        ← 笔记源（唯一真源）
        │ node scripts/sync-content.mjs        （改写链接 / 生成 toc.json，Astro 与主稿共用）
        ├──▶ src/content/{kb,qa}/*.md ──▶ astro build ──▶ ../astro/       （Astro 网页书）
        │
        └──▶ node scripts/build-master.mjs ──▶ ../book-src/AiAgentGuide.md （Markdown 主稿）
                                                        │ node scripts/export.mjs
                                                        ├──▶ ../book-export/AiAgentGuide.html  （单文件网页书）
                                                        ├──▶ ../book-export/AiAgentGuide.epub  （EPUB 3）
                                                        └──▶ ../book-export/AiAgentGuide.pdf   （A4 PDF，无头浏览器打印）
```

## 命令

| 命令 | 作用 |
| :--- | :--- |
| `node scripts/sync-content.mjs` | 笔记源 → Astro 内容集合 + `src/data/toc.json` |
| `node scripts/build-master.mjs` | 内容集合 → `../book-src/AiAgentGuide.md`（唯一 Markdown 主稿） |
| `node scripts/export.mjs [html\|epub\|pdf]` | 主稿 → `../book-export/`（不带参数=三种全出） |
| `node node_modules/astro/bin/astro.mjs build` | Astro 内容 → `../astro/`（线上 `/AiAgentGuide/astro/`） |
| `all`（`npm run all`） | 上面四步一条龙 |
| `dev` | 本地开发 Astro 网页书 |

> 本机 npm 若被安全策略拦，直接 `node scripts/xxx.mjs`；Astro 构建用
> `node node_modules/astro/bin/astro.mjs build`（从 `web-book/` 下执行）。

## 路由（`base: /AiAgentGuide/astro`）

| URL | 页面 |
| :--- | :--- |
| `/AiAgentGuide/astro/` | 首页（封面 + 四卷目录） |
| `/AiAgentGuide/astro/book/introduction/` | 前言 · 怎么读这本书 |
| `/AiAgentGuide/astro/book/kb/01/` | 知识点阅读页（01~41） |
| `/AiAgentGuide/astro/book/qa/` | 面试题库总览 |
| `/AiAgentGuide/astro/book/qa/26/` | 开放题分组阅读页（40 组 / 90 题） |

## 主稿约定（`book-src/AiAgentGuide.md`）

- 封面文案 + `## 目录` + 四卷正文 + 面试题库，全部在一个文件里。
- 锚点：`<a id="part-N">` 卷、`<a id="kb-NN">` 知识点、`<a id="qa-NN">` 开放题组、`<a id="o-NN">` 单题、`<a id="qa-index">` 题库总览、`<a id="contents">` 目录。
- `export.mjs` 按这些锚点切章；改主稿时**保留锚点**即可，导出自动跟随。
- 主稿由 `build-master.mjs` 自动生成（会覆盖手工修改）；要手工维护主稿，直接改后跑 `export.mjs` 即可，别再跑 `build-master.mjs`。

## 导出实现要点

- **HTML / PDF**：共用同一份 HTML（内嵌亮色排版 + `@media print` A4 样式）。PDF 用本机 Chrome / Edge 无头 `--print-to-pdf`（环境变量 `CHROME_PATH` 可指定浏览器）。
- **EPUB**：jszip 打包，EPUB3 `nav.xhtml` + 兼容 `toc.ncx`，按章拆分 XHTML，跨章 `#锚点` 自动改写成 `文件.xhtml#锚点`。
- **测试/验算**：EPUB 用 jszip 回读校验；PDF 校验 `%PDF` 头与字节数；改动后建议抽查 `book-export/`。

## 适配位置（改样式只动这几处）

- Astro 网页书：`src/styles/book.css`
- 单文件 HTML / PDF：`scripts/export.mjs` 里的 `HTML_CSS`
- EPUB：`scripts/export.mjs` 里的 `EPUB_CSS`

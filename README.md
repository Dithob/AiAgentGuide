# AI Agent 教程 · 学习笔记

> 📖 **图形化工作台：打开 [`index.html`](index.html)** —— 里面有完整的工作流图、27 章章节地图、选择题→开放题六手法、四级深度表、文件清单。
> 本文件只保留最小必要的说明。

---

## 这是什么

学习 <https://ai-agent-guide.xiaofuge.cn/>（27 章 AI Agent 教程）的笔记体系。
解决的问题：**边学边记容易变成抄书，抄完记不住、面试讲不出来。**

## 目录速览

| 层 | 目录 | 干什么 | 产出 |
| :-- | :--- | :--- | :--- |
| ① 采集 | `0-记录区/` | 边学边记，允许潦草（**你的地盘**） | 正文要点 · 八股原文 · 原题（含我的答案） |
| ② 沉淀 | `1-知识库/` | 按**知识点**重组，不按章节 | 30 秒结论 · 机制 · 易错点 · 📌你的原文 · 🔆强化延伸 |
| ③ 冲刺 | `2-面试题库/` | 选择题去选项化 + 追问原理 | 原题库（备查）+ 开放题口述版（主攻） |
| ④ 测验 | `3-测验/` | 随机组题的分页试卷 | `bank.json`（167 题）+ `index.html` 试卷壳 |
| ⑤ 代码 | `4-code/` | 跟章节配套的实操代码 | `first_agent/`（最小 Agent）· `maodingcode/`（完整运行时） |

**进度**：已记录 ch00~ch28 · 知识库 41 条 · 开放题 90 · 测验 167 题 → 明细见 [`docs/progress.md`](docs/progress.md)

## 每章照做

1. 复制 `0-记录区/_模板-章节记录.md` → `0-记录区/chXX-标题.md`
2. 读的过程中只填「📖 正文要点」
3. 读完立刻做课后选择题：**只用 `~~X~~ Y` 记错题**（我选 X 错，答案是 Y），对的不用抄
4. 疑问用 `> 疑问：……` 写在对应段落旁边，不现场查
5. **标 `==`**：哪些知识点想加强，用 `==……==` 包住标题或关键词
6. 二次整理：原文归并进知识库；高亮项加 🔆 延伸；错题与衍生题进面试题库
7. 做测验：打开 `3-测验/index.html` → 「🔆 强化专项」→ 再「❌ 错题重做」
8. 复习：30 秒看知识库总表 → 3 分钟出声讲开放题

## 记号速查（你在记录区写 → 会得到什么）

| 你写 | 含义 | 整理后你会得到 |
| :-- | :--- | :--- |
| `==……==` | 想加强的知识点 | 知识库「🔆 强化延伸」+ 新的测验题 |
| `~~A~~ B` | 我选 A（错），答案 B | 面试题库错题表 → 错题根治 → 进测验错题池 |
| 原文摘录 | 你认为重要的原文 | 知识库「📌 你的原文记录」，原样收录 |
| `> 疑问：……` | 你想到的问题 | 知识库「❓ 你的疑问解答」+ 自测题 |

> 整理时机：当天只记不整；一章结束或周末做二次整理。
> 记号怎么被加工，是 AI 的活，规则写在 `AGENTS.md`，日常不用管。

## 测验工具

打开 `3-测验/index.html` 就能用（单文件、离线可用）。

| 参数 | 作用 |
| :--- | :--- |
| 题量 | 本次组多少题 |
| 权重 | 按 `w` 加权抽样（关掉=等概率） |
| 去重 | 同一 `concept` 只取一题（关掉=可重复考点） |
| 种子 | 同一种子 → 同一份卷子（可复现）；「换一批」重生种子 |

**改题**：只改 `3-测验/bank.json`，然后 `npm run sync`（= build → test）。`index.html` 是生成产物，别手改。
完整字段与权重规则见 `AGENTS.md`。

网页书每条知识卡页尾有「学完就测」，带参数跳到测验页（`?ch=ch14&from=kb27`）：可以只测刚读完的那一章，题卡解析下面还能点回该章的知识卡。测验页同样支持 `?ch= / ?mode= / ?n= / ?ps= / ?from=kbNN` 深链，当前筛选会写回地址栏。

## 网页书与电子书（Markdown 主稿 → 多格式）

一份 Markdown 主稿，程序化产出四种成品，排版只维护 CSS：

| 成品 | 位置 | 入口 |
| :--- | :--- | :--- |
| Astro 网页书 | `astro/`（线上 `/AiAgentGuide/astro/`，阅读页在其下 `/book/`） | 源码 `web-book/` |
| Markdown 主稿 | `book-src/AiAgentGuide.md` | 唯一主稿（可单独维护） |
| 单文件 HTML | `book-export/AiAgentGuide.html` | 离线可读 |
| EPUB / PDF | `book-export/AiAgentGuide.epub` · `.pdf` | 电子书 / A4 打印 |

流水线与命令见 [`web-book/README.md`](web-book/README.md)：`sync-content` → `build-master` → `export` → `astro build`。

## 多端同步（换设备不丢错题）

1. 测验页工具栏 → **☁️ 同步** → 展开面板
2. GitHub 生成 Personal access token，**只勾 `gist` 一项**
3. 粘进面板 → 点「连接」；每台设备填同一个 token 即可互通

细节见 [`docs/sync.md`](docs/sync.md)。⚠️ token 只存在你的浏览器里，务必只给 `gist` 权限。

## 配套代码

两个 demo 互相独立，跑法不同，见 [`4-code/README.md`](4-code/README.md)：

- `4-code/first_agent/` —— 教学用最小 Agent（循环 + Tracer + 两个工具）
- `4-code/maodingcode/` —— MaoDingCode 完整运行时（Loop / 上下文 / 权限 / MCP / Skills，零第三方依赖）

---

## 文档分区（别再混着放）

| 给谁看 | 文件 | 内容 |
| :--- | :--- | :--- |
| **人** | `README.md`（本文件）· `index.html` · 各笔记目录 | 项目是什么、怎么学、怎么跑 |
| **AI** | [`AGENTS.md`](AGENTS.md) | 协作契约：记号怎么处理、题库流水线、命名规则、禁区 |
| **回顾** | [`docs/`](docs/) | `progress.md` 进度 · `worklog/` 每批干了什么 · `deploy-pages.md` 发布坑 · `sync.md` 同步设计 |

> 以前这些都堆在 README 里，人看的东西和 AI 看的东西混成一团。现在 **Agent 的工作记录一律进 `docs/worklog/`**。

## 发布与两个别删的文件

线上：<https://dithob.github.io/AiAgentGuide/>（GitHub Pages，`main` 分支根目录）

**⚠️ 根目录的 `.nojekyll` 与 `_config.yml` 别删** —— 笔记里有 Jinja2 语法会被 Jekyll 当 Liquid 解析导致构建失败。
原因与排查方法见 [`docs/deploy-pages.md`](docs/deploy-pages.md)。

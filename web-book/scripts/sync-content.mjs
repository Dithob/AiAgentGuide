#!/usr/bin/env node
/**
 * sync-content.mjs — 把根仓库的笔记同步成 Astro 内容集合
 *
 * 源（唯一真源，不复制逻辑、只做格式预处理）：
 *   1-知识库/NN-*.md          → src/content/kb/NN.md
 *   2-面试题库/开放题/NN-*.md → src/content/qa/NN.md
 * 产出：
 *   src/data/toc.json         目录 / 摘要 / 统计（首页、侧栏、题库总览共用）
 *
 * 做四件事：① 解析 H1 与头部元信息写 frontmatter；② 去 H1；③ 相对 .md 链接改写成站内路由；
 * ④ TL;DR 区块包成 callout；任何残留的 .md 相对链接都会让脚本直接报错（避免构建出 404）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BOOK = path.resolve(HERE, '..');
const ROOT = path.resolve(BOOK, '..');
const BASE = (process.env.BOOK_BASE || '/AiAgentGuide/astro/book').replace(/\/$/, '');

const SRC_KB = path.join(ROOT, '1-知识库');
const SRC_QA = path.join(ROOT, '2-面试题库', '开放题');
const OUT_KB = path.join(BOOK, 'src', 'content', 'kb');
const OUT_QA = path.join(BOOK, 'src', 'content', 'qa');
const OUT_DATA = path.join(BOOK, 'src', 'data');

const PARTS = [
  { id: 1, label: '第一卷', title: '模型与 Agent 基础', range: '01 — 09', from: 1, to: 9,
    desc: '模型是 Agent 的地基。这一卷从一次调用怎么计费、一段话怎么被模型读进去讲起，经过提示词写法、外部资料检索和训练过程，回答的是同一个问题：模型拿到输入之后，里面到底发生了什么。' },
  { id: 2, label: '第二卷', title: 'Agent 的骨架与工程基石', range: '10 — 16', from: 10, to: 16,
    desc: '单个模型不会自己查资料，也不会在长任务里回头检查做到哪一步。这一卷讲它还需要补上哪些部件：任务怎样进入循环、每一步的权限该放多宽、工具参数写成什么样模型才不容易调错；也会谈到多个工具怎样接力，以及哪些决定应该交回给人。' },
  { id: 3, label: '第三卷', title: '工程化实践', range: '17 — 25', from: 17, to: 25,
    desc: 'demo 能跑通，离线上稳定还差一截：对话越拖越长，模型开始忘事；上下文塞满了，该留的反而被挤掉；工具一多，选错和死循环也来了。这一卷处理这些工程上的麻烦：记忆存在哪里、上下文怎么裁、ReAct 之后又出现了哪些改进思路，以及沙箱和 Harness 怎样把模型放进一个可控的环境。' },
  { id: 4, label: '第四卷', title: '生产、评测与前沿', range: '26 — 41', from: 26, to: 41,
    desc: '到了生产环境，问题从「能不能做出来」变成「能不能放心交给它」。这一卷谈工具协议 MCP、多 Agent 协作和 LangGraph 这类编排方式，也谈命令行与浏览器里的 Agent 和聊天助手有什么不同；最后落到评估、安全与部署：怎样判断它做得好不好，出了错谁来兜底。' },
];

const stats = { skipped: 0, links: 0 };
const warnings = [];

const rmrf = (dir) => fs.rmSync(dir, { recursive: true, force: true });
const pad = (n) => String(n).padStart(2, '0');

function partOf(num) {
  const n = Number(num);
  return (PARTS.find((p) => n >= p.from && n <= p.to) || PARTS[0]).id;
}

function plain(text) {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/[*_>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function field(block, name) {
  const re = new RegExp('\\*\\*' + name + '\\*\\*[：:]\\s*([^|\\n]+)');
  const m = block.match(re);
  return m ? m[1].replace(/[　\s]+$/g, '').trim() : '';
}

/** 相对 Markdown 链接 → 站内路由（保留 hash） */
function rewriteLinks(md, kind) {
  return md.replace(/\]\(([^)]+)\)/g, (full, rawHref) => {
    let href = rawHref.trim();
    if (/^(https?:|mailto:|tel:|#)/.test(href)) return full;
    const [rawPath, hash] = href.split('#');
    const suffix = hash ? '#' + hash : '';
    let p = rawPath.replace(/^\.\//, '');
    let m;

    const toKb = (n) => `${BASE}/kb/${n}/${suffix}`;
    const toQa = (n) => `${BASE}/qa/${n}/${suffix}`;

    if (kind === 'kb') {
      m = p.match(/^\.\.\/2-面试题库\/开放题\/(\d{2})-[^/]+\.md$/);
      if (m) { stats.links++; return `](${toQa(m[1])})`; }
      if (/^\.\.\/2-面试题库\/开放题\/?$/.test(p)) { stats.links++; return `](${BASE}/qa/)`; }
      m = p.match(/^(\d{2})-[^/]+\.md$/);
      if (m) { stats.links++; return `](${toKb(m[1])})`; }
      m = p.match(/^(?:\.\.\/)*1-知识库\/(\d{2})-[^/]+\.md$/);
      if (m) { stats.links++; return `](${toKb(m[1])})`; }
      if (/^(?:\.\.\/)*README\.md$/.test(p)) { stats.links++; return `](${BASE}/#contents)`; }
      if (/^(?:\.\.\/)*1-知识库\/?$/.test(p)) { stats.links++; return `](${BASE}/#contents)`; }
    } else {
      m = p.match(/^(?:\.\.\/)*1-知识库\/(\d{2})-[^/]+\.md$/);
      if (m) { stats.links++; return `](${toKb(m[1])})`; }
      m = p.match(/^(?:\.\.\/)*开放题\/(\d{2})-[^/]+\.md$/);
      if (m) { stats.links++; return `](${toQa(m[1])})`; }
      if (/^(?:\.\.\/)*开放题\/?$/.test(p)) { stats.links++; return `](${BASE}/qa/)`; }
      if (/^(?:\.\.\/)*README\.md$/.test(p)) { stats.links++; return `](${BASE}/qa/)`; }
      if (p === '02-开放题-口述版.md') { stats.links++; return `](${BASE}/qa/)`; }
    }

    if (/\.md$/i.test(p)) {
      warnings.push(`[${kind}] 未改写的相对 md 链接: ${rawHref}`);
      return full;
    }
    return full;
  });
}

/** TL;DR 区块 → callout（CommonMark 允许 div 内空行后继续解析 Markdown） */
function wrapTldr(body) {
  const lines = body.split('\n');
  const start = lines.findIndex((l) => /^##\s+⚡\s*TL;DR/.test(l));
  if (start === -1) return body;
  let end = -1;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^---\s*$/.test(lines[i]) || /^##\s+/.test(lines[i])) { end = i; break; }
  }
  if (end === -1) end = lines.length;
  const inner = lines.slice(start + 1, end).join('\n').trim();
  const before = lines.slice(0, start).join('\n').replace(/\s+$/, '');
  const after = lines.slice(end).join('\n').replace(/^\s+/, '');
  return `${before}\n\n<div class="tldr">\n<div class="tldr-kicker">⚡ TL;DR · 先看这三行，下面正文是参考资料</div>\n\n${inner}\n\n</div>\n\n${after}`;
}

function stripH1(md) {
  const lines = md.split('\n');
  const i = lines.findIndex((l) => /^#\s+/.test(l));
  if (i === -1) return { h1: '', body: md };
  const h1 = lines[i].replace(/^#\s+/, '').trim();
  const body = lines.slice(0, i).concat(lines.slice(i + 1)).join('\n').replace(/^\s+/, '');
  return { h1, body };
}

function frontmatter(obj) {
  return '---\n' + Object.entries(obj).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n') + '\n---\n\n';
}

function readKB() {
  const files = fs.readdirSync(SRC_KB, { encoding: 'utf8' })
    .filter((f) => /^\d{2}-.+\.md$/.test(f))
    .sort((a, b) => a.localeCompare(b, 'en'));

  return files.map((f) => {
    const num = f.slice(0, 2);
    const raw = fs.readFileSync(path.join(SRC_KB, f), 'utf8').replace(/\r\n/g, '\n');
    const { h1, body: rawBody } = stripH1(raw);
    const title = h1.replace(/^\d+\s*[·:：]\s*/, '').trim() || f.replace(/^\d+-|\.md$/g, '');
    const headBlock = raw.split('\n').slice(0, 14).join('\n');
    const source = field(headBlock, '来源');
    const updated = field(headBlock, '最后核对') || field(headBlock, '整理');
    const tagLine = (raw.match(/\*\*标签\*\*[：:]([^\n]+)/) || [])[1] || '';
    const tags = tagLine.replace(/\*\*.*$/, '').split(/[　\s]+/)
      .map((t) => t.replace(/^#/, '').replace(/[|｜].*$/, '').trim())
      .filter(Boolean).slice(0, 4);
    const tldr = rawBody.match(/\*\*一句话\*\*[：:]\s*([^\n]+)/);
    const summary = tldr ? plain(tldr[1]) : plain(rawBody.split('\n').find((l) => l.trim() && !l.startsWith('>')) || title);

    let body = rewriteLinks(rawBody, 'kb');
    body = wrapTldr(body);
    const chars = body.replace(/\s+/g, '').length;
    const readMin = Math.max(2, Math.round(chars / 360));
    const meta = { num, title, source, updated, tags, part: partOf(num), summary, readMin, chars, kind: 'kb' };
    fs.writeFileSync(path.join(OUT_KB, `${num}.md`), frontmatter(meta) + body, 'utf8');
    return { ...meta };
  });
}

function readQA(kbList) {
  const kbTitle = new Map(kbList.map((k) => [k.num, k.title]));
  const files = fs.readdirSync(SRC_QA, { encoding: 'utf8' })
    .filter((f) => /^\d{2}-.+\.md$/.test(f))
    .sort((a, b) => a.localeCompare(b, 'en'));

  const qa = files.map((f) => {
    const num = f.slice(0, 2);
    const raw = fs.readFileSync(path.join(SRC_QA, f), 'utf8').replace(/\r\n/g, '\n');
    const { h1, body: rawBody } = stripH1(raw);
    const title = kbTitle.get(num) || h1.replace(/^开放题\s*[·:：]?\s*\d*\s*/, '').trim();
    const headLines = raw.split('\n').slice(0, 12).join('\n');
    const ids = [...raw.matchAll(/^###\s+(O-\d+)/gm)].map((m) => m[1]);
    const topLevel = (headLines.match(/\*\*最高级别\*\*[：:]\s*(L\d)/) || [])[1] || '';
    const batch = (headLines.match(/\*\*来源批次\*\*[：:]\s*([^\n]+)/) || [])[1]?.trim() || '';
    const updated = (batch.match(/20\d\d-\d\d-\d\d/) || [])[0] || '';
    const firstQ = (raw.match(/^###\s+O-\d+｜(.+)$/m) || [])[1]?.trim() || '';
    const lvCounts = {};
    for (const m of raw.matchAll(/\*\*级别\*\*[：:]\s*(L\d)/g)) lvCounts[m[1]] = (lvCounts[m[1]] || 0) + 1;
    const questions = [];
    {
      const lines = raw.split('\n');
      let cur = null;
      for (const line of lines) {
        const h = line.match(/^###\s+(O-\d+)｜(.+)$/);
        if (h) { if (cur) questions.push(cur); cur = { id: h[1], title: h[2].trim(), level: '' }; continue; }
        if (cur && !cur.level) {
          const l = line.match(/\*\*级别\*\*[：:]\s*(L\d)/);
          if (l) cur.level = l[1];
        }
      }
      if (cur) questions.push(cur);
    }

    const body = rewriteLinks(rawBody, 'qa');
    const meta = {
      num, title, source: batch, updated, ids, topLevel, count: ids.length,
      part: partOf(num), kind: 'qa',
    };
    fs.writeFileSync(path.join(OUT_QA, `${num}.md`), frontmatter(meta) + body, 'utf8');
    return { ...meta, summary: firstQ, questionLevels: lvCounts, questions };
  });
  return qa;
}

/* ---------------- run ---------------- */
fs.mkdirSync(OUT_KB, { recursive: true });
fs.mkdirSync(OUT_QA, { recursive: true });
fs.mkdirSync(OUT_DATA, { recursive: true });
rmrf(OUT_KB); rmrf(OUT_QA);
fs.mkdirSync(OUT_KB, { recursive: true });
fs.mkdirSync(OUT_QA, { recursive: true });

const kb = readKB();
const qa = readQA(kb);

const levelTotals = {};
let qaTotal = 0;
for (const q of qa) {
  for (const [lv, n] of Object.entries(q.questionLevels)) {
    levelTotals[lv] = (levelTotals[lv] || 0) + n;
    qaTotal += n;
  }
}

const bankPath = path.join(ROOT, '3-测验', 'bank.json');
const bank = fs.existsSync(bankPath) ? JSON.parse(fs.readFileSync(bankPath, 'utf8')) : [];
const quizCount = bank.length;

/* ---------- 书 ↔ 测验的章节映射 ----------
   知识卡头部「来源」里出现的 chNN 就是它所属的章节；第一个 chNN 视为主章。
   （ch01/ch02/ch03/ch13/ch28 一章有多条知识卡；kb28 跨 ch15/ch13/ch28，主章取 ch15。
    题 → 知识卡不可靠（concept 与卡片标题/标签只匹配 47%），所以只做章节级映射。） */
const quizByCh = {};
for (const q of bank) {
  if (q.s === 1) continue;                 // 🔆 派生题 c='star'，不计入章节
  quizByCh[q.c] = (quizByCh[q.c] || 0) + 1;
}
const kbMapByCh = {};
const kbMapByKb = {};
const kbQuiz = {};
for (const k of kb) {
  const chs = [...new Set((k.source || '').match(/ch\d{2}/g) || [])];
  const primary = chs[0] || '';
  kbQuiz[k.num] = { ch: primary, count: quizByCh[primary] || 0, chapters: chs };
  kbMapByKb[k.num] = { ch: primary, chapters: chs, title: k.title, part: k.part };
  if (primary) (kbMapByCh[primary] = kbMapByCh[primary] || []).push({ num: k.num, title: k.title, part: k.part });
}
fs.writeFileSync(path.join(ROOT, '3-测验', 'kb-map.json'),
  JSON.stringify({ generatedAt: new Date().toISOString().slice(0, 10), byCh: kbMapByCh, byKb: kbMapByKb }, null, 2) + '\n', 'utf8');
const recordsCount = fs.readdirSync(path.join(ROOT, '0-记录区'), { encoding: 'utf8' })
  .filter((f) => /^ch\d{2}-.+\.md$/.test(f)).length;

const toc = {
  base: BASE,
  generatedAt: new Date().toISOString().slice(0, 10),
  stats: {
    kb: kb.length,
    qa: qa.length,
    qaTotal,
    records: recordsCount,
    quiz: quizCount,
    chars: kb.reduce((s, k) => s + k.chars, 0),
    levels: levelTotals,
  },
  parts: PARTS.map(({ from, to, ...p }) => p),
  kb: kb.map(({ chars, kind, ...k }) => ({ ...k, quiz: kbQuiz[k.num] })),
  qa: qa.map(({ kind, questionLevels, ...q }) => q),
};
fs.writeFileSync(path.join(OUT_DATA, 'toc.json'), JSON.stringify(toc, null, 2) + '\n', 'utf8');

const totalChars = toc.stats.chars;
console.log(`sync-content: kb ${kb.length} 篇 / ${(totalChars / 10000).toFixed(1)} 万字 · qa ${qa.length} 篇 / ${qaTotal} 题 · 记录 ${recordsCount} 章 · 测验 ${quizCount} 题`);
console.log(`  改写站内链接 ${stats.links} 处 · 级别分布 ${JSON.stringify(levelTotals)} · 测验章节映射 ${Object.keys(kbMapByCh).length} 章`);
if (warnings.length) {
  console.error('\n⚠️ 存在未改写的相对 .md 链接：');
  for (const w of warnings) console.error('  ' + w);
  process.exit(1);
}

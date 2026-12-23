#!/usr/bin/env node
/**
 * build-master.mjs — 把笔记内容汇总成一份可独立维护的 Markdown 主稿
 *
 * 输入：src/content/kb/*.md（41 篇知识点）+ src/content/qa/*.md（40 篇开放题）+ src/data/toc.json
 * 输出：../book-src/AiAgentGuide.md（唯一主稿：封面文案 + 目录 + 四卷正文 + 面试题库）
 *
 * 主稿约定：
 *   - 章节锚点：<a id="kb-NN"></a> / <a id="qa-NN"></a> / <a id="qa-index"></a>
 *   - 卷锚点：<a id="part-N"></a>
 *   - 开放题锚点：<a id="o-NN"></a>（供跨章链接 #o-59 使用）
 * 之后 scripts/export.mjs 只读这份主稿，生成 HTML / EPUB / PDF。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BOOK = path.resolve(HERE, '..');
const ROOT = path.resolve(BOOK, '..');
const OUT_DIR = path.join(ROOT, 'book-src');
const OUT_FILE = path.join(OUT_DIR, 'AiAgentGuide.md');

const toc = JSON.parse(fs.readFileSync(path.join(BOOK, 'src', 'data', 'toc.json'), 'utf8'));
const today = new Date().toISOString().slice(0, 10);

function stripFrontmatter(md) {
  return md.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').replace(/\r\n/g, '\n');
}

function unwrapTldr(md) {
  return md.replace(
    /<div class="tldr">\n<div class="tldr-kicker">([\s\S]*?)<\/div>\n\n([\s\S]*?)\n\n<\/div>/g,
    (_m, kicker, inner) => {
      const quoted = inner
        .split('\n')
        .map((line) => (line.trim() === '' ? '>' : `> ${line}`))
        .join('\n');
      return `> **${kicker.trim()}**\n>\n${quoted}`;
    }
  );
}

const basePrefix = (toc.base || '/AiAgentGuide/astro/book').replace(/\/$/, '');
const rxBase = basePrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function rewriteLinks(md) {
  return md
    .replace(new RegExp(`${rxBase}/qa/(\\d{2})/#o-(\\d+)`, 'gi'), (_m, _n, id) => `#o-${id}`)
    .replace(new RegExp(`${rxBase}/qa/(\\d{2})/?`, 'g'), (_m, n) => `#qa-${n}`)
    .replace(new RegExp(`${rxBase}/kb/(\\d{2})/?(?:#([\\w-]+))?`, 'g'), (_m, n) => `#kb-${n}`)
    .replace(new RegExp(`${rxBase}/qa/?`, 'g'), '#qa-index')
    .replace(new RegExp(`${rxBase}/?`, 'g'), '#contents');
}

/** 正文标题降一级；开放题 ### O-xx 变成带锚点的 #### */
function demoteHeadings(md, kind) {
  const lines = md.split('\n');
  let inFence = false;
  const out = [];
  for (const line of lines) {
    if (/^\s*```/.test(line)) inFence = !inFence;
    if (inFence) { out.push(line); continue; }
    const q = line.match(/^###\s+(O-\d+)｜(.*)$/);
    if (kind === 'qa' && q) {
      const id = q[1].toLowerCase();
      out.push(`<a id="${id}"></a>`);
      out.push(`#### ${q[1]}｜${q[2]}`);
      continue;
    }
    const h = line.match(/^(#{2,5})\s+(.*)$/);
    if (h) { out.push(`#${h[1]} ${h[2]}`); continue; }
    out.push(line);
  }
  return out.join('\n');
}

function readBody(file) {
  return stripFrontmatter(fs.readFileSync(file, 'utf8'));
}

function prepare(body, kind) {
  let md = unwrapTldr(body);
  md = rewriteLinks(md);
  md = demoteHeadings(md, kind);
  return md.trim();
}

const parts = toc.parts;
const kb = [...toc.kb].sort((a, b) => a.num.localeCompare(b.num));
const qa = [...toc.qa].sort((a, b) => a.num.localeCompare(b.num));
const kbByNum = new Map(kb.map((k) => [k.num, k]));

const lines = [];
const push = (...xs) => lines.push(...xs);

// frontmatter
push(
  '---',
  'title: "深入理解 AI Agent"',
  'subtitle: "AiAgentGuide · 知识点与面试题库"',
  'author: "AiAgentGuide 开源社区"',
  'language: "zh-CN"',
  `date: "${today}"`,
  '---',
  ''
);

// 封面文案
push(
  '# 深入理解 AI Agent',
  '',
  '> AiAgentGuide 来自一份 29 章的 AI Agent 教程笔记。',
  '',
  '原教程按章节推进，很多概念要读到后面才明白，前面的人名和术语却已经堆了一页。这本书把散在各章里的内容按知识点重新放到一起：每条先交代它要解决什么问题，再讲清楚做法和容易出错的地方。准备面试时，可以合上书把答案讲一遍；哪一步讲不顺，就翻回对应的知识点和原始记录。',
  '',
  '目录按知识点排，不按章节。同一件事只在最合适的地方讲一次，读的时候不用来回翻对照表。',
  ''
);

// 目录
push('<a id="contents"></a>', '', '## 目录', '');
for (const p of parts) {
  push(`- [${p.label} · ${p.title}](#part-${p.id})`);
  for (const k of kb.filter((x) => x.part === p.id)) {
    push(`  - [${k.num} · ${k.title}](#kb-${k.num})`);
  }
}
push(`- [面试题库 · 开放题（${toc.stats.qaTotal} 题）](#qa-index)`);
for (const q of qa) {
  push(`  - [${q.num} · ${q.title}（${q.count} 题）](#qa-${q.num})`);
}
push('');

// 四卷正文
for (const p of parts) {
  push(`<a id="part-${p.id}"></a>`, '', `# ${p.label} · ${p.title}`, '', `> ${p.desc}`, '');
  for (const k of kb.filter((x) => x.part === p.id)) {
    const file = path.join(BOOK, 'src', 'content', 'kb', `${k.num}.md`);
    push(`<a id="kb-${k.num}"></a>`, '', `## ${k.num} · ${k.title}`, '');
    push(prepare(readBody(file), 'kb'), '', '---', '');
  }
}

// 面试题库
push(
  `<a id="qa-index"></a>`,
  '',
  '# 面试题库 · 开放题',
  '',
  `> 这些题都从上面的知识点里长出来。练习时先合上答案，出声讲一遍；讲不顺就点回对应知识点看完，再回来重讲。`,
  '>',
  '> 题目按知识点分组，组内越往后越接近面试里的追问深度。',
  ''
);
for (const q of qa) {
  const file = path.join(BOOK, 'src', 'content', 'qa', `${q.num}.md`);
  const kbTitle = kbByNum.get(q.num)?.title || q.title;
  push(`<a id="qa-${q.num}"></a>`, '', `## ${q.num} · ${kbTitle}（开放题 ${q.count} 题）`, '');
  push(prepare(readBody(file), 'qa'), '', '---', '');
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const master = lines.join('\n').replace(/\n{4,}/g, '\n\n\n').trimEnd() + '\n';
fs.writeFileSync(OUT_FILE, master, 'utf8');

const chars = master.length;
console.log(`build-master: ${path.relative(ROOT, OUT_FILE)} · ${kb.length} 知识点 + ${qa.length} 组开放题 · ${(chars / 10000).toFixed(1)} 万字`);

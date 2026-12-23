#!/usr/bin/env node
/**
 * export.mjs — 从 Markdown 主稿（../book-src/AiAgentGuide.md）一次生成三种成品：
 *   1. ../book-export/AiAgentGuide.html   单文件网页书（带亮色排版 + 打印样式）
 *   2. ../book-export/AiAgentGuide.epub   EPUB 3（自带目录、按章分文件）
 *   3. ../book-export/AiAgentGuide.pdf    A4 打印版（本机 Chrome / Edge 无头打印）
 *
 * 只读主稿，不写笔记源文件。主稿由 scripts/build-master.mjs 生成（或手工维护）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { marked } from 'marked';
import JSZip from 'jszip';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BOOK = path.resolve(HERE, '..');
const ROOT = path.resolve(BOOK, '..');
const MASTER = path.join(ROOT, 'book-src', 'AiAgentGuide.md');
const OUT_DIR = path.join(ROOT, 'book-export');

const only = new Set(process.argv.slice(2).filter((a) => !a.startsWith('-')));
const want = (name) => only.size === 0 || only.has(name);

if (!fs.existsSync(MASTER)) {
  console.error(`找不到主稿：${MASTER}\n先运行 node scripts/build-master.mjs`);
  process.exit(1);
}
fs.mkdirSync(OUT_DIR, { recursive: true });

/* ---------------- 读主稿 ---------------- */
const raw = fs.readFileSync(MASTER, 'utf8').replace(/\r\n/g, '\n');
const fm = raw.match(/^---\n([\s\S]*?)\n---\n/);
const meta = {};
if (fm) {
  for (const line of fm[1].split('\n')) {
    const m = line.match(/^(\w+):\s*"?([^"]*)"?\s*$/);
    if (m) meta[m[1]] = m[2];
  }
}
const md = fm ? raw.slice(fm[0].length).trim() : raw.trim();
const TITLE = meta.title || '深入理解 AI Agent';
const SUBTITLE = meta.subtitle || '';
const AUTHOR = meta.author || 'AiAgentGuide 开源社区';
const LANG = meta.language || 'zh-CN';
const DATE = meta.date || new Date().toISOString().slice(0, 10);

/* ---------------- 解析结构 ---------------- */
const markerRe = /<a id="((?:part-\d+)|(?:kb-\d+)|(?:qa-index)|(?:qa-\d+))"><\/a>/g;
const marks = [...md.matchAll(markerRe)].map((m) => ({
  id: m[1], start: m.index, end: m.index + m[0].length,
}));
if (!marks.length) { console.error('主稿里没有找到章节锚点'); process.exit(1); }

const prelude = md.slice(0, marks[0].start).trim();
const contentsAt = prelude.search(/<a id="contents"><\/a>/);
const coverMd = contentsAt >= 0 ? prelude.slice(0, contentsAt).trim() : prelude;
const contentsMd = contentsAt >= 0 ? prelude.slice(contentsAt).trim() : '';

const parts = [];
const chapters = [];
let curPart = null;
for (let i = 0; i < marks.length; i++) {
  const m = marks[i];
  const seg = md.slice(m.end, i + 1 < marks.length ? marks[i + 1].start : md.length).trim();
  if (m.id.startsWith('part-')) {
    const h = seg.match(/^#\s+(.+)$/m);
    curPart = { id: m.id, title: h ? h[1].trim() : m.id, chapters: [] };
    parts.push(curPart);
    continue;
  }
  const h = seg.match(/^##\s+(.+)$/m);
  const chapter = {
    id: m.id,
    type: m.id.startsWith('kb-') ? 'kb' : 'qa',
    title: h ? h[1].trim() : m.id,
    part: curPart && m.id !== 'qa-index' && !m.id.startsWith('qa-') ? curPart.id : (m.id.startsWith('qa') ? 'qa' : curPart?.id),
    md: seg.replace(/\n+---\s*$/, '').trim(),
  };
  chapters.push(chapter);
  if (curPart && chapter.type === 'kb') curPart.chapters.push(chapter);
}
const qaChapters = chapters.filter((c) => c.type === 'qa');

/* ---------------- Markdown → HTML ---------------- */
const render = (s) =>
  marked
    .parse(s, { gfm: true, breaks: true })
    .replace(/<p>\s*(<a id="[^"]+"><\/a>|(?:<a id="[^"]+"><\/a>\s*)+)\s*<\/p>/g, '$1');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xhtml = (h) =>
  h
    .replace(/<br\s*\/?>/gi, '<br/>')
    .replace(/<hr\s*\/?>/gi, '<hr/>')
    .replace(/<img\b([^>]*?)\/?>/gi, (_m, a) => `<img${a.replace(/\s*\/\s*$/, '')}/>`)
    .replace(/<input\b([^>]*?)\/?>/gi, (_m, a) => `<input${a.replace(/\s*\/\s*$/, '')}/>`);

/* ---------------- 样式 ---------------- */
const EPUB_CSS = `@charset "utf-8";
html, body { margin: 0; padding: 0; }
body { font-family: "Songti SC", "Noto Serif CJK SC", "SimSun", Georgia, serif; font-size: 1em; line-height: 1.85; color: #1e211b; background: #fff; }
h1, h2, h3, h4 { font-family: "PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif; line-height: 1.35; color: #14170f; }
h1 { font-size: 1.9em; margin: 1.2em 0 0.8em; }
h2 { font-size: 1.55em; margin: 1.4em 0 0.8em; padding-bottom: 0.35em; border-bottom: 2px solid #c9e265; }
h3 { font-size: 1.22em; margin: 1.5em 0 0.5em; }
h4 { font-size: 1.08em; margin: 1.3em 0 0.4em; }
p { margin: 0.75em 0; text-align: justify; }
a { color: #5f7d1e; text-decoration: underline; }
strong { color: #111; }
blockquote { margin: 1em 0; padding: 0.5em 1em; border-left: 3px solid #a8c44a; background: #f5f8ea; border-radius: 4px; }
blockquote p { margin: 0.35em 0; }
code { font-family: "JetBrains Mono", Consolas, Menlo, monospace; font-size: 0.86em; background: #f1f1ec; padding: 1px 4px; border-radius: 3px; }
pre { font-size: 0.8em; line-height: 1.55; background: #f4f4ef; border: 1px solid #e2e2da; border-radius: 6px; padding: 0.7em 0.9em; overflow-x: auto; white-space: pre-wrap; word-break: break-word; }
pre code { background: transparent; padding: 0; font-size: 1em; }
table { width: 100%; border-collapse: collapse; margin: 1em 0; font-size: 0.86em; }
th, td { border: 1px solid #d9dad1; padding: 5px 7px; text-align: left; vertical-align: top; }
th { background: #f1f4e6; }
hr { border: 0; border-top: 1px solid #e2e2da; margin: 1.6em 0; }
img { max-width: 100%; }
ul, ol { padding-left: 1.5em; }
li { margin: 0.3em 0; }
.title-page { text-align: left; padding: 3em 1em 2em; }
.title-page h1 { font-size: 2.5em; letter-spacing: -0.02em; margin-bottom: 0.3em; }
.title-page .sub { font-size: 1.15em; color: #5f6656; margin-bottom: 2em; }
.title-page .by { font-size: 0.92em; color: #6f7664; }
.cover-quote { font-size: 0.98em; }
`;

const HTML_CSS = `
:root {
  --bg: #fbfbf9; --panel: #ffffff; --ink: #1c1f1a; --ink2: #3a4036; --muted: #6b7164;
  --line: #e4e4dd; --accent: #c9e265; --accent-strong: #8fa93c; --accent-soft: #f0f5df;
  --code-bg: #f3f3ee; --serif: Georgia, "Songti SC", "Noto Serif SC", "SimSun", serif;
  --sans: "Inter", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif;
  --mono: "JetBrains Mono", Consolas, "SFMono-Regular", Menlo, monospace;
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body { margin: 0; background: var(--bg); color: var(--ink2); font-family: var(--sans); font-size: 16px; line-height: 1.85; -webkit-font-smoothing: antialiased; }
a { color: var(--accent-strong); text-decoration: underline; text-underline-offset: 3px; text-decoration-color: rgba(143,169,60,.4); }
a:hover { text-decoration-color: var(--accent-strong); }
.cover { max-width: 980px; margin: 0 auto; padding: 12vh 36px 10vh; min-height: 92vh; display: flex; flex-direction: column; justify-content: center; border-bottom: 1px solid var(--line); }
.cover h1 { font-size: clamp(48px, 7vw, 88px); font-weight: 900; line-height: 1.06; letter-spacing: -0.035em; margin: 0 0 28px; color: var(--ink); }
.cover blockquote { border-left: 0; background: transparent; padding: 0; margin: 0 0 20px; font-size: 17px; color: var(--ink2); }
.cover blockquote p { margin: 6px 0; }
.cover blockquote strong { color: var(--ink); }
.cover > p { max-width: 620px; color: var(--muted); font-size: 15px; }
.toc-page { max-width: 780px; margin: 0 auto; padding: 56px 28px 30px; border-bottom: 1px solid var(--line); }
.toc-page a { color: var(--ink2); text-decoration: none; }
.toc-page a:hover { color: var(--accent-strong); }
.book { max-width: 780px; margin: 0 auto; padding: 30px 28px 120px; }
h1, h2, h3, h4 { color: var(--ink); font-family: var(--sans); line-height: 1.35; }
h1 { font-size: 34px; font-weight: 800; letter-spacing: -0.025em; margin: 56px 0 18px; padding-bottom: 14px; border-bottom: 2px solid var(--accent); }
h2 { font-size: 28px; font-weight: 800; letter-spacing: -0.02em; margin: 56px 0 20px; }
h3 { font-size: 21px; font-weight: 750; margin: 34px 0 12px; }
h4 { font-size: 17px; font-weight: 700; margin: 26px 0 10px; }
p { margin: 0.85em 0; }
ul, ol { padding-left: 1.4em; }
li { margin: 0.35em 0; }
strong { color: var(--ink); }
blockquote { margin: 1.2em 0; padding: 12px 18px; border-left: 3px solid var(--accent); background: var(--accent-soft); border-radius: 0 8px 8px 0; }
blockquote p { margin: 0.35em 0; }
code { font-family: var(--mono); font-size: 0.86em; background: var(--code-bg); padding: 2px 5px; border-radius: 4px; color: var(--ink); }
pre { background: #1e221b; color: #e7ecdf; padding: 16px 18px; border-radius: 10px; overflow-x: auto; font-size: 0.82em; line-height: 1.62; }
pre code { background: transparent; padding: 0; color: inherit; }
table { width: 100%; border-collapse: collapse; margin: 1.2em 0; font-size: 0.88em; line-height: 1.6; display: block; overflow-x: auto; }
th, td { border: 1px solid var(--line); padding: 7px 10px; text-align: left; vertical-align: top; }
th { background: var(--code-bg); color: var(--ink); white-space: nowrap; }
tr:nth-child(even) td { background: rgba(243,243,238,.5); }
hr { border: 0; border-top: 1px solid var(--line); margin: 2em 0; }
hr:last-child { display: none; }
img { max-width: 100%; border-radius: 8px; }
.toc-page ul { columns: 2; column-gap: 32px; list-style: none; padding-left: 0; }
.toc-page ul ul { columns: 1; padding-left: 1.1em; margin: 4px 0 10px; }
.toc-page li { break-inside: avoid; font-size: 13.5px; margin: 3px 0; }

@media print {
  @page { size: A4; margin: 17mm 15mm 18mm; }
  body { background: #fff; font-size: 10.8pt; line-height: 1.75; }
  .cover { padding: 0; min-height: 245mm; max-width: none; border: 0; break-after: page; display: flex; justify-content: center; }
  .cover h1 { font-size: 46pt; }
  .cover blockquote { font-size: 12pt; }
  /* print: avoid double page break */
  .toc-page { max-width: none; padding: 0; border: 0; }
  .toc-page h2 { break-before: avoid; margin-top: 0; }
  .toc-page ul { columns: 1; }
  .toc-page li { font-size: 9.6pt; margin: 1.5pt 0; }
  .toc-page ul ul { columns: 1; margin: 2pt 0 6pt; }
  .book { max-width: none; padding: 0; }
  .book h1 { break-before: page; font-size: 26pt; margin: 0 0 18pt; padding-bottom: 8pt; border-bottom: 2pt solid #c9e265; }
  .book h2 { break-before: page; font-size: 20pt; margin: 0 0 14pt; }
  .book h1 + a + h2, .book h1 + h2 { break-before: auto; }
  .book h3 { font-size: 14pt; margin: 16pt 0 6pt; break-after: avoid; }
  .book h4 { font-size: 11.5pt; margin: 12pt 0 4pt; break-after: avoid; }
  blockquote { background: #f5f8ea !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  pre { background: #f4f4ef; color: #1e221b; border: 1px solid #e0e0d8; white-space: pre-wrap; word-break: break-word; font-size: 8.5pt; }
  table { display: table; font-size: 8.8pt; }
  tr { break-inside: avoid; }
  .book hr { display: none; }
  h2, h3, h4 { break-after: avoid; }
  a { color: inherit; text-decoration: none; }
}
`;

/* ============================================================
   1) 单文件 HTML（同时作为 PDF 的打印源）
   ============================================================ */
if (want('html') || want('pdf')) {
  const coverHtml = render(coverMd);
  const tocHtml = render(contentsMd);
  const bodyMd = md.slice(marks[0].start).trim();
  const bodyHtml = render(bodyMd);
  const html = `<!doctype html>
<html lang="${esc(LANG)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(TITLE)}${SUBTITLE ? ' · ' + esc(SUBTITLE) : ''}</title>
<meta name="author" content="${esc(AUTHOR)}">
<meta name="description" content="${esc(SUBTITLE)}">
<style>${HTML_CSS}</style>
</head>
<body>
<header class="cover">${coverHtml}</header>
<section class="toc-page">${tocHtml}</section>
<main class="book">${bodyHtml}</main>
</body>
</html>
`;
  fs.writeFileSync(path.join(OUT_DIR, 'AiAgentGuide.html'), html, 'utf8');
  console.log(`✓ HTML  book-export/AiAgentGuide.html (${(html.length / 1024).toFixed(0)} KB)`);
}

/* ============================================================
   2) EPUB 3
   ============================================================ */
function buildEpub() {
  const zip = new JSZip();
  const files = {}; // filename -> xhtml content
  const idToFile = new Map();

  // 封面
  files['cover.xhtml'] = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${esc(LANG)}" xml:lang="${esc(LANG)}">
<head><meta charset="utf-8"/><title>${esc(TITLE)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body><section class="title-page" epub:type="frontmatter">
${xhtml(render(coverMd)).replace(/^<h1>/, '<h1 class="title-main">')}
<p class="sub">${esc(SUBTITLE)}</p>
<p class="by">${esc(AUTHOR)} · ${esc(DATE)}</p>
</section></body></html>`;

  // 目录页（toc.xhtml）
  const tocRaw = xhtml(render(contentsMd));
  idToFile.set('contents', 'toc.xhtml');

  // 正文按章分文件
  const spine = ['cover.xhtml', 'toc.xhtml'];
  const manifest = [];
  for (const ch of chapters) {
    const fname = `${ch.id}.xhtml`;
    files[fname] = '';
    idToFile.set(ch.id, fname);
  }
  // 第二遍：正文渲染 + 重写跨章链接
  for (const ch of chapters) {
    const fname = `${ch.id}.xhtml`;
    let body = xhtml(render(ch.md));
    // 收集本章内所有 id
    for (const m of body.matchAll(/\sid="([^"]+)"/g)) {
      if (!idToFile.has(m[1])) idToFile.set(m[1], fname);
    }
    files[fname] = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${esc(LANG)}" xml:lang="${esc(LANG)}">
<head><meta charset="utf-8"/><title>${esc(ch.title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body><section epub:type="chapter">
${body}
</section></body></html>`;
  }
  // 卷锚点映射到该卷第一章
  for (const p of parts) {
    if (p.chapters.length) idToFile.set(p.id, `${p.chapters[0].id}.xhtml`);
  }

  const rewriteHref = (html, currentFile) =>
    html.replace(/href="#([^"]+)"/g, (whole, target) => {
      const file = idToFile.get(target);
      if (!file) return whole;
      return `href="${file}#${target}"`;
    });

  for (const fname of Object.keys(files)) {
    if (fname === 'cover.xhtml') continue;
    files[fname] = rewriteHref(files[fname], fname);
  }
  files['toc.xhtml'] = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${esc(LANG)}" xml:lang="${esc(LANG)}">
<head><meta charset="utf-8"/><title>目录</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body><section epub:type="frontmatter">
${tocRaw}
</section></body></html>`;
  // 重写目录页里的 #kb-01 / #o-xx 等
  files['toc.xhtml'] = rewriteHref(files['toc.xhtml'], 'toc.xhtml');

  for (const ch of chapters) spine.push(`${ch.id}.xhtml`);

  // nav.xhtml
  const navList = [];
  for (const p of parts) {
    navList.push(`<li><span>${esc(p.title)}</span><ol>`);
    for (const ch of p.chapters) navList.push(`<li><a href="${ch.id}.xhtml">${esc(ch.title)}</a></li>`);
    navList.push('</ol></li>');
  }
  navList.push('<li><span>面试题库 · 开放题</span><ol>');
  for (const ch of qaChapters) navList.push(`<li><a href="${ch.id}.xhtml">${esc(ch.title)}</a></li>`);
  navList.push('</ol></li>');
  files['nav.xhtml'] = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${esc(LANG)}" xml:lang="${esc(LANG)}">
<head><meta charset="utf-8"/><title>目录</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
<nav epub:type="toc" id="toc"><h1>目录</h1><ol>
${navList.join('\n')}
</ol></nav>
</body></html>`;

  // toc.ncx（兼容旧阅读器）
  let play = 0;
  const navPoints = [];
  for (const p of parts) {
    for (const ch of p.chapters) {
      play++;
      navPoints.push(`<navPoint id="np-${play}" playOrder="${play}"><navLabel><text>${esc(ch.title)}</text></navLabel><content src="${ch.id}.xhtml"/></navPoint>`);
    }
  }
  for (const ch of qaChapters) {
    play++;
    navPoints.push(`<navPoint id="np-${play}" playOrder="${play}"><navLabel><text>${esc(ch.title)}</text></navLabel><content src="${ch.id}.xhtml"/></navPoint>`);
  }
  const ncx = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="${esc(LANG)}">
<head><meta name="dtb:uid" content="urn:uuid:8f3f2a4e-5b7d-4f1e-9c2a-1a2b3c4d5e6f"/><meta name="dtb:depth" content="1"/></head>
<docTitle><text>${esc(TITLE)}</text></docTitle>
<navMap>${navPoints.join('\n')}</navMap>
</ncx>`;

  // content.opf
  const uid = 'urn:uuid:8f3f2a4e-5b7d-4f1e-9c2a-1a2b3c4d5e6f';
  const items = [
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
    `<item id="css" href="style.css" media-type="text/css"/>`,
    ...Object.keys(files).map((f, i) => `<item id="x${i}" href="${f}" media-type="application/xhtml+xml"/>`),
  ];
  const spineItems = spine.map((f) => `<itemref idref="x${Object.keys(files).indexOf(f)}"/>`).join('\n    ');
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${esc(LANG)}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${uid}</dc:identifier>
    <dc:title>${esc(TITLE)}</dc:title>
    <dc:creator>${esc(AUTHOR)}</dc:creator>
    <dc:language>${esc(LANG)}</dc:language>
    <dc:description>${esc(SUBTITLE)}</dc:description>
    <dc:date>${esc(DATE)}</dc:date>
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    ${items.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineItems}
  </spine>
</package>`;

  const container = `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

  // 打包：mimetype 必须第一个且不压缩
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', container);
  zip.file('OEBPS/content.opf', opf);
  zip.file('OEBPS/nav.xhtml', files['nav.xhtml']);
  zip.file('OEBPS/toc.ncx', ncx);
  zip.file('OEBPS/style.css', EPUB_CSS);
  for (const f of Object.keys(files)) zip.file(`OEBPS/${f}`, files[f]);
  return zip.generateAsync({ type: 'nodebuffer', mimeType: 'application/epub+zip', compression: 'DEFLATE' });
}

if (want('epub')) {
  const buf = await buildEpub();
  const epubPath = path.join(OUT_DIR, 'AiAgentGuide.epub');
  fs.writeFileSync(epubPath, buf);
  // 自检：能用 JSZip 打开，mimetype 正确，nav 存在
  const check = await JSZip.loadAsync(buf);
  const names = Object.keys(check.files);
  const mt = await check.file('mimetype')?.async('string');
  const ok = mt === 'application/epub+zip' && names.includes('OEBPS/nav.xhtml') && names.includes('OEBPS/content.opf');
  console.log(`${ok ? '✓' : '✗'} EPUB  book-export/AiAgentGuide.epub (${(buf.length / 1024).toFixed(0)} KB · ${names.length} entries)`);
  if (!ok) process.exitCode = 1;
}

/* ============================================================
   3) PDF（本机 Chrome / Edge 无头打印）
   ============================================================ */
if (want('pdf')) {
  const htmlPath = path.join(OUT_DIR, 'AiAgentGuide.html');
  const pdfPath = path.join(OUT_DIR, 'AiAgentGuide.pdf');
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ].filter(Boolean);
  const browser = candidates.find((p) => fs.existsSync(p));
  if (!browser) {
    console.error('✗ PDF   未找到 Chrome / Edge，可用环境变量 CHROME_PATH 指定');
    process.exitCode = 1;
  } else {
    const profile = path.join(OUT_DIR, '.chrome-profile');
    fs.rmSync(profile, { recursive: true, force: true });
    fs.rmSync(pdfPath, { force: true });
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--run-all-compositor-stages-before-draw',
      '--virtual-time-budget=8000',
      '--no-pdf-header-footer',
      `--user-data-dir=${profile}`,
      `--print-to-pdf=${pdfPath}`,
      pathToFileURL(htmlPath).href,
    ];
    const r = spawnSync(browser, args, { encoding: 'utf8', timeout: 180000 });
    fs.rmSync(profile, { recursive: true, force: true });
    if (fs.existsSync(pdfPath)) {
      const st = fs.statSync(pdfPath);
      const buf = fs.readFileSync(pdfPath);
      const head = buf.subarray(0, 5).toString('latin1');
      const pages = (buf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
      const ok = head === '%PDF-' && st.size > 20000;
      console.log(`${ok ? '✓' : '✗'} PDF   book-export/AiAgentGuide.pdf (${(st.size / 1024).toFixed(0)} KB · ${pages} 页)`);
      if (!ok) process.exitCode = 1;
    } else {
      console.error('✗ PDF   生成失败：', (r.stderr || r.stdout || '').slice(0, 400));
      process.exitCode = 1;
    }
  }
}

console.log(`导出完成 · 主稿 book-src/AiAgentGuide.md（${(md.length / 10000).toFixed(1)} 万字）`);

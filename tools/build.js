/**
 * build.js — 把 3-测验/src/* 拼装成单文件 3-测验/index.html，并内联题库
 *
 * 为什么需要这一步：
 *   测验页以前是一坨 200KB 的手写 HTML（样式、脚本、题库全混在一起）。
 *   现在拆成源文件：
 *     3-测验/src/index.template.html   页面骨架（含 css / body / js 三个占位）
 *     3-测验/src/body.html             body 内容片段（书内路由 /astro/quiz/ 也用它）
 *     3-测验/src/quiz.css              书风样式（.qz 作用域）
 *     3-测验/src/quiz.js               引擎 + UI（含 BANK_INLINE / OLD_ORDER / KB_MAP 三个注入槽）
 *   本脚本负责拼装，并把 bank.json 等数据注入，产物仍是可双击的单文件 index.html。
 *
 * 为什么要内联题库：
 *   题库外置成 bank.json 后，`fetch('./bank.json')` 在 file:// 下会被浏览器拦截
 *   （file:// 是 opaque origin，CORS 只支持 http/https）。
 *   而"双击即用"是本项目承诺的核心体验，不能丢。
 *   —— 内联有数据 → 双击 file:// 直接可用；内联为空 → 部署形态下 fetch ./bank.json
 *
 * 同时写入 BANK_OLD_ORDER_IDS —— 旧版错题池存的是数组下标，
 *   需要一个「旧顺序 → id」的快照才能正确迁移。
 *   该快照从 .index.html.bak（改造前的原始文件）中提取，只在首次构建时生成。
 *
 * 用法：node tools/build.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TEST_DIR = path.join(ROOT, '3-测验');
const SRC = path.join(TEST_DIR, 'src');
const TEMPLATE = path.join(SRC, 'index.template.html');
const BODY = path.join(SRC, 'body.html');
const CSS = path.join(SRC, 'quiz.css');
const JS = path.join(SRC, 'quiz.js');
const HTML = path.join(TEST_DIR, 'index.html');
const BANK = path.join(TEST_DIR, 'bank.json');
const BAK = path.join(TEST_DIR, '.index.html.bak');

function readSrc(file, label) {
  if (!fs.existsSync(file)) throw new Error('缺少源文件 ' + label + '：' + path.relative(ROOT, file));
  return fs.readFileSync(file, 'utf8');
}

/* ---------- 1. 读 bank.json ---------- */
if (!fs.existsSync(BANK)) throw new Error('缺少 bank.json，请先运行 node tools/export-bank.js');
const bank = JSON.parse(fs.readFileSync(BANK, 'utf8'));
if (!Array.isArray(bank) || !bank.length) throw new Error('bank.json 为空');

/* ---------- 2. 提取旧顺序快照（用于错题池迁移） ---------- */
// 从改造前的备份里抽出旧 BANK 的 id 顺序。若备份不存在（如已清理），
// 则退化为「用当前 bank 顺序」——只影响一次性迁移的准确性，不影响新功能。
let oldOrder = [];
if (fs.existsSync(BAK)) {
  const bak = fs.readFileSync(BAK, 'utf8');
  const m = bak.match(/const BANK = (\[[\s\S]*?\]);\n/);
  if (m) {
    const oldBank = JSON.parse(m[1]);
    // 旧题库没有 id 字段，但顺序与新 bank 的前 N 题一致（新 bank 是旧 bank 加了字段派生的）
    oldOrder = oldBank.map((_, i) => (bank[i] && bank[i].id) || null).filter(Boolean);
  }
}
if (!oldOrder.length) oldOrder = bank.map(x => x.id);

/* ---------- 3. 从 src 拼装单文件 ---------- */
const template = readSrc(TEMPLATE, 'index.template.html');
const body = readSrc(BODY, 'body.html');
const css = readSrc(CSS, 'quiz.css');
const js = readSrc(JS, 'quiz.js');

const SLOTS = [
  ['/*__QUIZ_CSS__*/', css, 'CSS'],
  ['<!--__QUIZ_BODY__-->', body, 'BODY'],
  ['/*__QUIZ_JS__*/', js, 'JS'],
];
let html = template;
for (const [token, content, label] of SLOTS) {
  if (html.indexOf(token) < 0) throw new Error('模板缺少占位 ' + token + '（' + label + '）');
  // 用函数返回内容，避免内容里的 $& / $' 被 String.replace 当成替换模式
  html = html.replace(token, () => content);
}
for (const [token] of SLOTS) {
  if (html.indexOf(token) >= 0) throw new Error('模板占位未全部替换：' + token);
}

/* ---------- 4. 注入数据 ---------- */
const bankJson = JSON.stringify(bank);
const oldJson = JSON.stringify(oldOrder);

// BANK_INLINE
const bankSlot = /const BANK_INLINE = \/\*__BANK_INLINE__\*\/[\s\S]*?\/\*__END_BANK_INLINE__\*\/;/;
if (!bankSlot.test(html)) throw new Error('未找到 BANK_INLINE 占位标记');
html = html.replace(bankSlot,
  () => 'const BANK_INLINE = /*__BANK_INLINE__*/' + bankJson + '/*__END_BANK_INLINE__*/;');

// BANK_OLD_ORDER_IDS
const oldSlot = /const BANK_OLD_ORDER_IDS = \/\*__OLD_ORDER__\*\/[\s\S]*?\/\*__END_OLD_ORDER__\*\/;/;
if (!oldSlot.test(html)) throw new Error('未找到 BANK_OLD_ORDER_IDS 占位标记');
html = html.replace(oldSlot,
  () => 'const BANK_OLD_ORDER_IDS = /*__OLD_ORDER__*/' + oldJson + '/*__END_OLD_ORDER__*/;');

// KB_MAP_INLINE：书 ↔ 测验的章节映射（由 web-book/scripts/sync-content.mjs 生成 kb-map.json）
const KBMAP = path.join(TEST_DIR, 'kb-map.json');
let kbMap = { byCh: {}, byKb: {} };
if (fs.existsSync(KBMAP)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(KBMAP, 'utf8'));
    if (parsed && parsed.byCh && parsed.byKb) kbMap = parsed;
  } catch (e) {
    console.warn('⚠️ kb-map.json 解析失败，忽略：' + e.message);
  }
} else {
  console.warn('⚠️ 未找到 3-测验/kb-map.json，先跑 node web-book/scripts/sync-content.mjs；本次注入空映射');
}
const kbMapJson = JSON.stringify(kbMap);
const kbMapSlot = /const KB_MAP_INLINE = \/\*__KB_MAP__\*\/[\s\S]*?\/\*__END_KB_MAP__\*\/;/;
if (!kbMapSlot.test(html)) throw new Error('未找到 KB_MAP_INLINE 占位标记');
html = html.replace(kbMapSlot,
  () => 'const KB_MAP_INLINE = /*__KB_MAP__*/' + kbMapJson + '/*__END_KB_MAP__*/;');

fs.writeFileSync(HTML, html, 'utf8');

/* ---------- 5. 校验 ---------- */
const check = fs.readFileSync(HTML, 'utf8');
const inlineMatch = check.match(/const BANK_INLINE = \/\*__BANK_INLINE__\*\/(\[[\s\S]*?\])\/\*__END_BANK_INLINE__\*\//);
if (!inlineMatch) throw new Error('注入后校验失败：BANK_INLINE 不合法');
const injected = JSON.parse(inlineMatch[1]);
if (injected.length !== bank.length) {
  throw new Error('注入题量不一致: ' + injected.length + ' vs ' + bank.length);
}
const oldCheck = check.match(/const BANK_OLD_ORDER_IDS = \/\*__OLD_ORDER__\*\/([\s\S]*?)\/\*__END_OLD_ORDER__\*\//);
if (!oldCheck) throw new Error('注入后校验失败：BANK_OLD_ORDER_IDS 不合法');
const kbCheck = check.match(/const KB_MAP_INLINE = \/\*__KB_MAP__\*\/([\s\S]*?)\/\*__END_KB_MAP__\*\//);
if (!kbCheck) throw new Error('注入后校验失败：KB_MAP_INLINE 不合法');
const injectedKb = JSON.parse(kbCheck[1]);
if (!injectedKb.byCh || Object.keys(injectedKb.byCh).length !== Object.keys(kbMap.byCh || {}).length) {
  throw new Error('注入后校验失败：KB_MAP_INLINE.byCh 数量不一致');
}

console.log('build.js 完成');
console.log('  源文件: src/index.template.html + body.html + quiz.css + quiz.js');
console.log('  题库题数:', bank.length);
console.log('  内联 JSON:', (bankJson.length / 1024).toFixed(1), 'KB');
console.log('  旧顺序快照:', oldOrder.length, '条');
console.log('  章节→知识卡映射:', Object.keys(kbMap.byCh || {}).length, '章');
console.log('  index.html:', (fs.statSync(HTML).size / 1024).toFixed(1), 'KB');

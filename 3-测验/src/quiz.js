/* =========================================================
   题库  t: single | multi   lv: L1~L4   s:1 为强化专项派生题
         id 稳定唯一   concept 知识点   w 重点权重 1~5
   ========================================================= */
/* 题库来源：3-测验/bank.json（唯一编辑入口）。
   构建脚本 tools/build.js 会把 bank.json 内联进 BANK_INLINE，
   使本文件在 file:// 双击场景下也能工作（file:// 下 fetch 本地文件会被浏览器拦截）。 */
const BANK_INLINE = /*__BANK_INLINE__*/[]/*__END_BANK_INLINE__*/;

/* 运行时题库（由 loadBank() 填充） */
let BANK = [];
/* 旧版题库顺序（下标 → 题），仅用于把旧错题池的下标迁移成 id。
   由 build.js 在构建时写入快照。 */
const BANK_OLD_ORDER_IDS = /*__OLD_ORDER__*/[]/*__END_OLD_ORDER__*/;

/* 章节 ↔ 知识卡映射（3-测验/kb-map.json 由 web-book/scripts/sync-content.mjs 生成，tools/build.js 内联）
   用途：题卡解析里「回看知识卡」、章节下拉按四卷分组、页顶来源条。 */
const KB_MAP_INLINE = /*__KB_MAP__*/{"byCh":{},"byKb":{}}/*__END_KB_MAP__*/;

/* 嵌入形态（Astro 书内路由 /astro/quiz/）：页面在脚本之前挂 window.__QUIZ_SRC =
   { embed:true, astroBase, root, bank, kbMap } —— 数据和样式都来自同一份 src/*，不复制逻辑。
   独立单文件（3-测验/index.html）下它不存在，走内联 / fetch。 */
const QUIZ_SRC = (typeof window !== "undefined" && window.__QUIZ_SRC) || null;

/* 双形态加载：
   ① 内联有数据（双击 file:// 场景）→ 直接用
   ② 内联为空（外置形态，如 http:// 部署）→ fetch ./bank.json */
async function loadBank(){
  if (QUIZ_SRC && Array.isArray(QUIZ_SRC.bank) && QUIZ_SRC.bank.length) return QUIZ_SRC.bank;
  if (Array.isArray(BANK_INLINE) && BANK_INLINE.length) return BANK_INLINE;
  const res = await fetch('./bank.json', {cache:'no-cache'});
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return await res.json();
}

/* 章节 ↔ 知识卡映射：嵌入形态读 __QUIZ_SRC.kbMap，独立页读构建时内联的 KB_MAP_INLINE */
function kbMap(){
  if (QUIZ_SRC && QUIZ_SRC.kbMap && QUIZ_SRC.kbMap.byCh) return QUIZ_SRC.kbMap;
  return KB_MAP_INLINE;
}

/* 书内页面链接前缀：
   独立页在 /3-测验/index.html → ../astro/...
   书内路由在 /astro/quiz/    → astroBase（如 /AiAgentGuide/astro）+ /... */
function bookHref(rel){
  const b = QUIZ_SRC && QUIZ_SRC.astroBase ? String(QUIZ_SRC.astroBase).replace(/\/$/, "") : "";
  return b ? b + "/" + rel : "../astro/" + rel;
}

/* =========================================================
   状态
   ========================================================= */
/* 错题池 key 从「数组下标」改为「稳定 id」。
   原因：下标会随组卷顺序变化而错位——一旦随机组题，历史错题会指到别的题。
   旧键 aag_quiz_wrong_v2 会在启动时做一次性迁移（见 migrateWrongPool）。 */
const LS_WRONG = "aag_quiz_wrong_v3";
const LS_WRONG_OLD = "aag_quiz_wrong_v2";
const LS_COMPOSE = "aag_quiz_compose_v1";
const LS_BOOKMARKS = "aag_quiz_bookmarks_v1";   /* 收藏夹（题 id 数组，只存本机） */
const state = {
  mode:"all", chapter:"all", fromKb:null, pageSize:10, page:0,
  queue:[], picks:{}, results:{}, graded:false, showResult:false,
  /* 练习玩法 */
  marks:{},            /* 本次会话标了「不确定」的 pos */
  bookmarks:[],        /* 收藏的题目 id */
  t0:0, timerId:null, elapsed:0,   /* 计时（秒） */
  /* 组卷参数 */
  size:0,              /* 0 = 不限题量 */
  weight:"weighted",   /* flat | weighted | top */
  dedup:true,          /* 同一 concept 一套内不重复 */
  seed:true,           /* 种子随机（可复现） */
  seedVal:0            /* 当前种子 */
};
const $ = (id)=>document.getElementById(id);
const sheet = $("sheet");
const LETTERS = "ABCDEFGH";

/* 错题池存放题目的稳定 id（如 ch01-07），不是数组下标。
   —— 下标会随组卷顺序变化，开了随机组题就会指错题。 */
function loadWrong(){ try{ const v=JSON.parse(localStorage.getItem(LS_WRONG)||"[]"); return Array.isArray(v)?v:[]; }catch(e){ return []; } }
/* 云同步落盘期间置 true：避免「下载云端数据」本身被记成本机修改而触发回传 */
let csApplying = false;

function saveWrong(a){
  try{ localStorage.setItem(LS_WRONG, JSON.stringify(a)); }catch(e){}
  /* 错题池是用户真实操作产生的状态 → 计入本地修改并排自动上传 */
  if (!csApplying && typeof saveCS === "function"){
    try{ saveCS({}, false); }catch(e){}
    if (window.CloudSync && CloudSync.scheduleAutoPush) CloudSync.scheduleAutoPush();
  }
}
function addWrong(id){ const w=loadWrong(); if(id && w.indexOf(id)<0){ w.push(id); saveWrong(w); } }
function delWrong(id){ const w=loadWrong(); const k=w.indexOf(id); if(k>=0){ w.splice(k,1); saveWrong(w); } }

/* 一次性迁移：旧版错题池存的是数组下标，需换算成稳定 id。
   oldOrder 是「旧题库顺序的 id 数组」（构建时由 build.js 写入快照），
   所以直接把下标当索引取出 id 即可——不能再去取 .id，那是字符串。 */
function migrateWrongPool(oldOrder){
  let old=null;
  try{ old=JSON.parse(localStorage.getItem(LS_WRONG_OLD)||"null"); }catch(e){}
  if(!Array.isArray(old)||!old.length){ return 0; }
  if(!Array.isArray(oldOrder)||!oldOrder.length){ return 0; }
  const ids=[];
  old.forEach(i=>{
    const id=oldOrder[i];
    if(typeof id === "string" && id && ids.indexOf(id)<0) ids.push(id);
  });
  if(!ids.length) return 0;
  saveWrong(ids);
  try{ localStorage.removeItem(LS_WRONG_OLD); }catch(e){}
  return ids.length;
}

function sameSet(a,b){
  if(a.length!==b.length) return false;
  return a.slice().sort().join(",") === b.slice().sort().join(",");
}

/* ---------- 文本渲染（题库里允许写 **加粗** 与 `行内代码`） ----------
   以前只转 **加粗**：`\n` 原样输出成一团、反引号不渲染、尖括号会被当 HTML 吞掉。
   现在：先转义 HTML → 再解析 `code` 与 **加粗** → 换行变 <br>。 */
function esc(s){
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
const md = (s)=> esc(s)
  .replace(/`([^`]+?)`/g, "<code>$1</code>")
  .replace(/\*\*([^*]+?)\*\*/g, "<strong>$1</strong>")
  .replace(/\r\n|\r|\n/g, "<br>");
/* 多段解析：空行分段包 <p>，单段仍走 md */
function mdBlock(s){
  const parts = String(s == null ? "" : s).split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
  if (parts.length <= 1) return md(parts[0] || "");
  return parts.map(p => "<p>" + md(p) + "</p>").join("");
}

/* ---------- 收藏夹（localStorage 持久化；上云只同步错题池/组卷/历史，不含收藏） ---------- */
function loadBookmarks(){
  try{
    const v = JSON.parse(localStorage.getItem(LS_BOOKMARKS) || "[]");
    return Array.isArray(v) ? v.filter(x => typeof x === "string" && x) : [];
  }catch(e){ return []; }
}
function saveBookmarks(a){
  try{ localStorage.setItem(LS_BOOKMARKS, JSON.stringify(a)); }catch(e){}
}
function isSaved(id){ return state.bookmarks.indexOf(id) >= 0; }
function toggleBookmark(id){
  const i = state.bookmarks.indexOf(id);
  if (i >= 0) state.bookmarks.splice(i, 1); else state.bookmarks.push(id);
  saveBookmarks(state.bookmarks);
  return i < 0;
}
state.bookmarks = loadBookmarks();

/* 本次会话的「⚐ 标记」：标不确定的题，交卷后用来对照错题 */
function toggleMark(pos){
  if (state.marks[pos]) delete state.marks[pos]; else state.marks[pos] = true;
}
function markedCount(){
  return Object.keys(state.marks).filter(k => state.marks[k]).length;
}

/* 轻提示（收藏 / 标记等即时反馈） */
let toastTimer = null;
function flash(msg){
  const el = $("qzToast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  try{
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(()=>{ el.classList.remove("show"); }, 1600);
  }catch(e){}
}

/* ---------- 计时 ---------- */
function fmtTime(sec){
  sec = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(sec / 60), s = sec % 60;
  const two = (n)=> (n < 10 ? "0" : "") + n;
  if (m >= 60){ const h = Math.floor(m / 60); return h + ":" + two(m % 60) + ":" + two(s); }
  return two(m) + ":" + two(s);
}
function elapsedNow(){
  if (state.graded) return state.elapsed || 0;
  if (!state.t0) return state.elapsed || 0;
  return Math.round((Date.now() - state.t0) / 1000);
}
function stopTimer(){
  if (state.timerId){
    try{ clearInterval(state.timerId); }catch(e){}
    state.timerId = null;
  }
}
function startTimer(){
  stopTimer();
  state.t0 = Date.now(); state.elapsed = 0;
  if (typeof setInterval !== "function") return;    /* Node 沙箱里没有计时器，跳过 */
  try{
    state.timerId = setInterval(()=>{
      const el = $("qzTick");
      if (el) el.textContent = fmtTime(elapsedNow());
    }, 1000);
  }catch(e){ state.timerId = null; }
}

/* ---------- 组卷 ----------
   三个维度：
     ① 规模 size    —— 一套几题（0 = 全部）
     ② 权重 weight  —— flat 等概率 / weighted 按重点加权 / top 只取 w>=4
     ③ 去重 dedup   —— 同一 concept 一套内最多 1 题

   随机性用「种子随机」（mulberry32），保证同一套题可复现 ——
   否则每次刷新题序都变，做题记录与错题池会对不上。
*/
function mulberry32(a){
  return function(){
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* 按权重抽 n 个（不重复）。权重 w 视为相对权重，w 越大越容易抽中。
   用「加权无放回」：每次按剩余权重总和轮盘赌抽一个再移除。 */
function weightedSample(pool, n, rnd){
  const arr = pool.slice();
  const out = [];
  n = Math.min(n, arr.length);
  while(out.length < n && arr.length){
    let total = 0;
    for(let i=0;i<arr.length;i++) total += arr[i].q.w || 1;
    let r = rnd() * total;
    let pick = arr.length - 1;
    for(let i=0;i<arr.length;i++){
      r -= arr[i].q.w || 1;
      if(r <= 0){ pick = i; break; }
    }
    out.push(arr[pick]);
    arr.splice(pick, 1);
  }
  return out;
}

function shuffle(a, rnd){
  for(let i=a.length-1;i>0;i--){
    const j = Math.floor(rnd() * (i+1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function buildQueue(){
  let pool = BANK.map((q,i)=>({q,i}));

  /* 模式筛选 */
  if (state.mode==="star") pool = pool.filter(x=>x.q.s===1);
  if (state.mode==="wrong"){
    const w = loadWrong();
    pool = pool.filter(x=>w.indexOf(x.q.id)>=0);
  }
  if (state.mode==="saved"){
    pool = pool.filter(x=>state.bookmarks.indexOf(x.q.id)>=0);
  }

  /* 章节筛选 */
  if (state.chapter!=="all"){
    pool = state.chapter==="star"
      ? pool.filter(x=>x.q.c==="star")
      : pool.filter(x=>x.q.c===state.chapter && x.q.s!==1);
  }

  /* 权重筛选 */
  if (state.weight==="top") pool = pool.filter(x=>(x.q.w||1) >= 4);

  /* 错题重做 / 收藏夹模式：题本来就少，跳过去重与随机，保持稳定 */
  if (state.mode==="wrong" || state.mode==="saved") return pool;

  const rnd = state.seed ? mulberry32(state.seedVal) : Math.random;

  /* 同 concept 去重：每个知识点只保留权重最高（并列则随机）的一题进入候选。
     注意：只有当 size 有限时才必须去重；不限题量时去重会丢题，故仅在有限量时启用。 */
  let candidates = pool;
  if (state.dedup && state.size > 0){
    const byConcept = {};
    pool.forEach(x=>{
      const k = x.q.concept || x.q.tag || ('_'+x.i);
      (byConcept[k] = byConcept[k] || []).push(x);
    });
    candidates = Object.keys(byConcept).map(k=>{
      const g = byConcept[k].slice();
      const mx = Math.max.apply(null, g.map(x=>x.q.w||1));
      const top = g.filter(x=>(x.q.w||1) === mx);
      /* 同权重里随机挑一道，避免每次都是同一题 */
      return top[Math.floor(rnd() * top.length)];
    });
  }

  /* 抽题 */
  let picked;
  if (state.size > 0 && state.size < candidates.length){
    picked = state.weight==="flat"
      ? shuffle(candidates.slice(), rnd).slice(0, state.size)
      : weightedSample(candidates, state.size, rnd);
  } else {
    picked = candidates;
    if (state.seed) picked = shuffle(picked.slice(), rnd);   /* 限量内也打乱 */
  }

  /* 打乱题序 */
  return shuffle(picked.slice(), rnd);
}

function start(keepPage){
  state.queue = buildQueue();
  state.picks = {}; state.results = {}; state.graded = false; state.showResult = false;
  state.marks = {};
  if (!keepPage) state.page = 0;
  const tp = totalPages();
  if (state.page >= tp) state.page = Math.max(0, tp-1);
  startTimer();
  renderAll();
}

const totalPages = ()=> Math.max(1, Math.ceil(state.queue.length / state.pageSize));
const pageStart = ()=> state.page * state.pageSize;
function pageItems(){
  const s = pageStart();
  return state.queue.slice(s, s + state.pageSize).map((item, k)=>({item, pos:s+k}));
}
const answeredCount = ()=> Object.keys(state.picks).filter(k=>state.picks[k] && state.picks[k].length).length;
const gradedCount   = ()=> Object.keys(state.results).length;
const rightCount    = ()=> Object.values(state.results).filter(r=>r.ok).length;
const wrongPos      = ()=> Object.keys(state.results).filter(k=>!state.results[k].ok).map(Number);

/* ---------- 选答：只记录选择，不判题 ---------- */
function pick(pos, j){
  if (state.results[pos]) return;                 /* 已判分的题锁定 */
  const q = state.queue[pos].q;
  if (q.t === "multi"){
    const cur = state.picks[pos] || (state.picks[pos] = []);
    const k = cur.indexOf(j);
    if (k>=0) cur.splice(k,1); else cur.push(j);
    if (!cur.length) delete state.picks[pos];
  } else {
    state.picks[pos] = [j];
  }
  refreshCard(pos); refreshNav(); refreshStats(); refreshPager();
}

/* ---------- 交卷：统一判分，结果原地标回每题 ---------- */
function gradeAll(){
  state.results = {};
  state.queue.forEach((x,pos)=>{
    const p = state.picks[pos];
    if (!p || !p.length) return;
    const ok = sameSet(p, x.q.a);
    state.results[pos] = { picked: p.slice(), ok };
    if (ok) delWrong(x.q.id); else addWrong(x.q.id);
  });
  state.graded = true;
  /* 停表：记录本次交卷用时（秒） */
  state.elapsed = state.t0 ? Math.max(0, Math.round((Date.now() - state.t0) / 1000)) : 0;
  stopTimer();

  /* 记录一次交卷（答题历史，用于进步曲线 + 跨端同步） */
  (function recordHistory(){
    const graded = Object.keys(state.results).length;
    if (!graded) return;                       /* 一题没答不记，避免脏数据 */
    const right = Object.keys(state.results).filter(k => state.results[k].ok).length;
    pushHist({
      t: Date.now(),
      total: state.queue.length,
      graded: graded,
      right: right,
      pct: Math.round(right / graded * 100),
      mode: state.mode,
    });
    renderHist();
  })();

  renderSheet(); refreshNav(); refreshStats(); refreshPager();
  window.scrollTo({top:0, behavior:"smooth"});
}

/* ---------- 继续修改：解除判分，并撤销本轮错题登记 ---------- */
function ungrade(){
  Object.keys(state.results).forEach(pos=> delWrong(state.queue[pos].q.id));
  state.results = {}; state.graded = false;
  /* 继续计时：保留已用时间 */
  const keep = state.elapsed || 0;
  startTimer();
  state.t0 = Date.now() - keep * 1000;
  renderSheet(); refreshNav(); refreshStats(); refreshPager();
}

/* ---------- 渲染 ---------- */
function renderAll(){
  renderSrcBar(); syncURL();
  if (state.showResult){ renderResult(); return; }
  if (!state.queue.length){ renderEmpty(); return; }
  $("navwrap").classList.remove("hide");
  $("pager").classList.remove("hide");
  renderSheet(); refreshNav(); refreshStats(); refreshPager();
}

function renderEmpty(){
  $("navwrap").classList.add("hide");
  $("pager").classList.add("hide");
  $("statbar").innerHTML = "";
  $("progress").style.width = "0%";
  const msg = state.mode==="wrong"
      ? '错题池是空的——先去「全部练习」或「🔆 强化专项」做一轮。'
      : state.mode==="saved"
        ? '收藏夹是空的——在题卡右上角点「☆ 收藏」，把想回看的题收进来。'
        : '这个筛选条件下没有题目，换个条件试试。';
  sheet.innerHTML = '<div class="result"><div class="result-empty">' + msg + '</div></div>';
}

/* 回看知识卡链接（章节级映射，来自 kb-map.json；前缀适配独立页 / 书内路由） */
function kbLinksHTML(q){
  const c = q && q.c;
  if (!c || c === "star") return "";
  const list = ((kbMap().byCh || {})[c]) || [];
  if (!list.length) return "";
  if (list.length === 1){
    const k = list[0];
    return '<a class="kb-back" href="' + bookHref('book/kb/' + k.num + '/index.html') + '">回看知识卡 ' + k.num + ' · ' + md(k.title) + ' →</a>';
  }
  return '回看本章知识卡：' + list.map(k =>
    '<a class="kb-back" href="' + bookHref('book/kb/' + k.num + '/index.html') + '" title="' + esc(k.title) + '">' + k.num + '</a>'
  ).join('、') + ' →';
}

function renderSheet(){
  sheet.innerHTML = pageItems().map(x=>cardHTML(x.pos)).join("");
}

function cardHTML(pos){
  const {q} = state.queue[pos];
  const r = state.results[pos];
  const picked = state.picks[pos] || [];
  const locked = !!r;

  let opts = "";
  q.o.forEach((text, j)=>{
    let cls = "opt";
    if (r){
      if (q.a.indexOf(j)>=0) cls += " correct";
      else if (r.picked.indexOf(j)>=0) cls += " wrong";
    } else if (picked.indexOf(j)>=0){
      cls += " sel";
    }
    opts += '<button class="'+cls+'" data-pos="'+pos+'" data-j="'+j+'"'+(locked?" disabled":"")+'>'+
            '<span class="key">'+LETTERS[j]+'</span><span>'+md(text)+'</span></button>';
  });

  let foot = "";
  if (!r){
    const hint = q.t==="multi" ? "可多选，选完不用确认，交卷时统一判分" : "选中即可，交卷时统一判分";
    foot = '<span class="tip">' +
      (picked.length ? '已选 '+picked.map(j=>LETTERS[j]).join(" ") + '　·　' : '') + hint + '</span>';
  }

  /* 解析下方：回看本章知识卡（章节级映射，来自 kb-map.json） */
  const kb = kbLinksHTML(q);
  const kbExtra = kb ? '　·　' + kb : '';

  let fb = "";
  if (r){
    const right = q.a.map(j=>LETTERS[j]).join("");
    const mine = r.picked.length ? r.picked.map(j=>LETTERS[j]).join("") : "未作答";
    fb = '<div class="fb '+(r.ok?"ok":"no")+'">'+
           '<div class="verdict">'+(r.ok?"✅ 答对了":"❌ 答错了")+
             '<span class="vsub">正确答案 '+right+
             (r.ok?"":'　|　你选了 '+mine)+'</span></div>'+
           '<div class="ex">'+mdBlock(q.e)+'</div>'+
           '<div class="link">知识点：'+esc(q.tag)+'　·　难度 '+q.lv+(q.s?'　·　🔆 强化专项':'')+kbExtra+'</div>'+
         '</div>';
  }


  let st;
  if (r) st = r.ok ? '<span class="state s-right">✅ 已答对</span>'
                   : '<span class="state s-wrong">❌ 已答错</span>';
  else if (picked.length) st = '<span class="state s-done">已作答</span>';
  else st = '<span class="state s-none">未答</span>';

  const marked = !!state.marks[pos];
  const saved = isSaved(q.id);
  const markBtn = '<button type="button" class="hbtn markbtn'+(marked?' on':'')+'" data-act="mark" data-pos="'+pos+'"'+
    ' title="'+(marked?'取消标记':'标记为不确定，交卷后用来对照错题')+'" aria-pressed="'+(marked?'true':'false')+'">'+
    (marked?'⚑ 已标记':'⚐ 标记')+'</button>';
  const saveBtn = '<button type="button" class="hbtn savebtn'+(saved?' on':'')+'" data-act="save" data-pos="'+pos+'"'+
    ' title="'+(saved?'取消收藏':'收藏这道题（收藏夹存在本机，可在「☆ 收藏」集中回看）')+'" aria-pressed="'+(saved?'true':'false')+'">'+
    (saved?'★ 已收藏':'☆ 收藏')+'</button>';

  return '<article class="qcard" id="qc-'+pos+'">'+
      '<div class="chead">'+
        '<span class="qno">'+(pos+1)+' / '+state.queue.length+'</span>'+
        '<span class="pill '+(q.t==="multi"?"p-multi":"p-type")+'">'+(q.t==="multi"?"多选":"单选")+'</span>'+
        '<span class="pill p-lv">'+q.lv+'</span>'+
        ((q.w>=4)?'<span class="pill p-w" title="重点权重 '+(q.w||1)+'/5">★ 重点</span>':'')+
        '<span class="pill p-tag">'+esc(q.tag)+'</span>'+
        (q.s?'<span class="pill p-star">🔆 强化专项</span>':'')+
        '<span class="grow"></span>'+ st + markBtn + saveBtn +
      '</div>'+
      '<p class="qtext">'+md(q.q)+'</p>'+
      '<div class="opts">'+opts+'</div>'+
      '<div class="cfoot">'+foot+'</div>'+
      fb +
    '</article>';
}

function refreshCard(pos){
  const el = $("qc-"+pos);
  if (el) el.outerHTML = cardHTML(pos);
}

function refreshNav(){
  const cur = pageItems().map(x=>x.pos);
  const graded = state.graded;
  $("navgrid").innerHTML = state.queue.map((x,pos)=>{
    const r = state.results[pos];
    const picked = state.picks[pos];
    let cls = "navbtn";
    if (graded && r) cls += r.ok ? " right" : " wrong";
    else if (!graded && picked && picked.length) cls += " done";
    if (cur.indexOf(pos)>=0) cls += " cur";
    if (state.marks[pos]) cls += " marked";
    if (isSaved(x.q.id)) cls += " saved";
    return '<button class="'+cls+'" data-act="jump" data-pos="'+pos+'" title="第 '+(pos+1)+' 题'+
      (state.marks[pos]?' · 已标记':'')+(isSaved(x.q.id)?' · 已收藏':'')+'">'+(pos+1)+'</button>';
  }).join("");

  const c = $("navCount");
  if (c) c.textContent = graded
    ? (rightCount()+' / '+state.queue.length+' 对')
    : (answeredCount()+' / '+state.queue.length);

  const lg = $("navLegend");
  if (lg) lg.innerHTML = graded
    ? '<span class="dot"><i style="background:#fff;border:1px solid #e3e7ec"></i>未答</span>'+
      '<span class="dot"><i style="background:#e7f6ef;border:1px solid #b7e2ce"></i>对</span>'+
      '<span class="dot"><i style="background:#fdecea;border:1px solid #f5c6c0"></i>错</span>'
    : '<span class="dot"><i style="background:#fff;border:1px solid #e3e7ec"></i>未答</span>'+
      '<span class="dot"><i style="background:#eaf1fe;border:1px solid #bcd4fb"></i>已作答</span>';
}

/* 组卷说明：让人知道自己正在做的是什么题卷 */
function composeHint(){
  const n = state.queue.length;
  if (!n) return '';
  const key = state.queue.filter(x=>(x.q.w||1)>=4).length;
  const parts = [];
  parts.push('本套 <b>'+n+'</b> 题');
  if (key) parts.push('其中 <b>'+key+'</b> 道重点(w≥4)');
  if (state.weight==="flat") parts.push('等概率抽取');
  else if (state.weight==="top") parts.push('只取重点题');
  else parts.push('按重点加权抽取');
  if (state.dedup && state.size>0) parts.push('同知识点不重复');
  return '<div class="composehint">'+parts.join('　·　')+'</div>';
}

function refreshStats(){
  const total = state.queue.length, n = answeredCount();
  if (state.graded){
    const g = gradedCount(), ok = rightCount();
    const acc = g ? Math.round(ok/g*100)+"%" : "—";
    $("statbar").innerHTML =
      '共 <b>'+total+'</b> 题　·　已判 <b>'+g+'</b>　·　未答 <b>'+(total-g)+'</b>'+
      '　·　答对 <b>'+ok+'</b>　·　答错 <b>'+(g-ok)+'</b>　·　正确率 <b>'+acc+'</b>'+
      '　·　用时 <b>'+fmtTime(state.elapsed || 0)+'</b>'+
      '　·　错题池 <b>'+loadWrong().length+'</b>' + composeHint();
    $("progress").style.width = (total ? Math.round(g/total*100) : 0)+"%";
  } else {
    $("statbar").innerHTML =
      '共 <b>'+total+'</b> 题　·　已作答 <b>'+n+'</b>　·　未作答 <b>'+(total-n)+'</b>'+
      '　·　用时 <b class="qz-tick" id="qzTick">'+fmtTime(elapsedNow())+'</b>'+
      '　·　判分后才知道对错　·　错题池 <b>'+loadWrong().length+'</b>' + composeHint();
    $("progress").style.width = (total ? Math.round(n/total*100) : 0)+"%";
  }
}

function refreshPager(){
  const tp = totalPages(), graded = state.graded;
  let left = "";
  if (tp > 1){
    let chips = "";
    for (let p=0;p<tp;p++){
      const s = p*state.pageSize, e = Math.min(s+state.pageSize, state.queue.length);
      let miss = 0;
      for (let k=s;k<e;k++){
        const doneNow = graded ? state.results[k] : (state.picks[k] && state.picks[k].length);
        if (!doneNow) miss++;
      }
      chips += '<button class="pg'+(p===state.page?" on":"")+'" data-act="page" data-page="'+p+'">'+
               (p+1) + (miss? '<span class="badge">'+miss+'</span>' : '') + '</button>';
    }
    left = '<button class="pillbtn" data-act="page" data-page="'+(state.page-1)+'"'+
             (state.page===0?" disabled":"")+'>← 上一页</button>'+
           '<div class="pages">'+chips+'</div>'+
           '<button class="pillbtn" data-act="page" data-page="'+(state.page+1)+'"'+
             (state.page>=tp-1?" disabled":"")+'>下一页 →</button>'+
           '<span class="tip">第 '+(state.page+1)+' / '+tp+' 页</span>';
  } else {
    left = '<span class="tip">已全部显示（'+state.queue.length+' 题）</span>';
  }

  let right = "";
  if (!graded){
    const rest = state.queue.length - answeredCount();
    right = '<span class="tip">'+(rest>0 ? '还有 '+rest+' 题未答' : '已全部作答')+'</span>'+
            '<button class="btn" data-act="submit">交卷判分</button>';
  } else {
    const g = gradedCount(), ok = rightCount();
    const acc = g ? Math.round(ok/g*100)+"%" : "—";
    right = '<span class="tip">答对 '+ok+'　答错 '+(g-ok)+'　正确率 '+acc+'</span>'+
            '<button class="ghost btn" data-act="result">错题清单</button>'+
            '<button class="pillbtn" data-act="ungrade">继续修改</button>'+
            '<button class="btn" data-act="again">全部重做</button>';
  }
  $("pager").innerHTML = left + '<span class="sep"></span>' + right;
}

/* ---------- 交卷结算页（成绩环 + 错题分布 + 错题清单） ---------- */
function verdictFor(pct){
  if (pct >= 90) return {main:"稳了，这章可以过了", sub:"正确率在 90% 以上。把标记和收藏的题再过一眼，就可以往下读了。"};
  if (pct >= 75) return {main:"大部分记住了", sub:"错的几道多半是细节混淆，点开解析对照一下，再回知识卡核对。"};
  if (pct >= 60) return {main:"有印象，但还没稳住", sub:"建议回看对应知识卡，把易混点补齐后再来一轮。"};
  return {main:"这章还比较生", sub:"先回看对应知识卡，再重做一遍会顺很多。"};
}

/* 错题按章归组（保持首次出现的章节顺序） */
function wrongChapters(wrongs){
  const map = {}, order = [];
  wrongs.forEach(pos=>{
    const q = state.queue[pos].q;
    const c = q.c || "other";
    if (!map[c]){ map[c] = []; order.push(c); }
    map[c].push(pos);
  });
  return order.map(c => ({ c, list: map[c] }));
}

function renderResult(){
  $("navwrap").classList.add("hide");
  $("pager").classList.add("hide");
  const total = state.queue.length, g = gradedCount(), ok = rightCount();
  const miss = total - g;
  const pct = g ? Math.round(ok / g * 100) : 0;
  const wrongs = wrongPos();
  const markedN = markedCount();
  const verdict = verdictFor(pct);
  const ringCls = pct >= 85 ? "ring-good" : (pct >= 60 ? "ring-mid" : "ring-low");
  const CIRC = 2 * Math.PI * 52;
  const off = (CIRC * (1 - pct / 100)).toFixed(1);

  const chips = [
    '<span class="rchip">答对 <b>' + ok + '</b></span>',
    '<span class="rchip">已判 <b>' + g + '</b></span>',
    '<span class="rchip">答错 <b>' + (g - ok) + '</b></span>',
  ];
  if (miss > 0) chips.push('<span class="rchip warn">未答 <b>' + miss + '</b></span>');
  chips.push('<span class="rchip">用时 <b>' + fmtTime(state.elapsed || elapsedNow()) + '</b></span>');
  if (markedN > 0) chips.push('<span class="rchip">标记 <b>' + markedN + '</b></span>');

  const chapters = wrongChapters(wrongs);
  const chapterRows = chapters.map(grp => {
    const c = grp.c;
    const label = c === "star" ? "🔆 强化派生" : (CH_LABELS[c] || c);
    const cards = c === "star" ? [] : (((kbMap().byCh || {})[c]) || []);
    const kb = cards.length
      ? '<span class="wch-kb">回看：' + cards.map(k =>
          '<a href="' + bookHref('book/kb/' + k.num + '/index.html') + '" title="' + esc(k.title) + '">' + k.num + '</a>'
        ).join(' ') + ' →</span>'
      : '';
    return '<div class="wch"><span class="wch-name">' + esc(label) + '</span>' +
           '<span class="wch-n">错 ' + grp.list.length + ' 题</span>' + kb + '</div>';
  }).join("");

  let list = "";
  if (wrongs.length){
    list = wrongs.map(pos=>{
      const q = state.queue[pos].q, r = state.results[pos];
      const kb = kbLinksHTML(q);
      return '<div class="rcard">'+
        '<div class="q">' + (pos + 1) + '. ' + md(q.q) + '</div>'+
        '<div class="m">正确答案 <span class="okline">' + q.a.map(j=>LETTERS[j]).join("") + '</span>'+
        '　|　你选了 <span class="noline">' + (r.picked.length ? r.picked.map(j=>LETTERS[j]).join("") : "—") + '</span>'+
        '　·　' + esc(q.tag) + '　·　' + q.lv + '</div>'+
        '<div class="ex">' + mdBlock(q.e) + '</div>'+
        (kb ? '<div class="link">知识点：' + esc(q.tag) + '　·　' + kb + '</div>' : '')+
        '</div>';
    }).join("");
  } else {
    list = '<div class="rgood">已判分的题全部答对，没有错题。</div>';
  }

  sheet.innerHTML =
    '<div class="result">'+
      '<div class="rhero">'+
        '<div class="ringwrap">'+
          '<svg class="ring" viewBox="0 0 120 120" aria-hidden="true">'+
            '<circle class="ring-bg" cx="60" cy="60" r="52"></circle>'+
            '<circle class="ring-val ' + ringCls + '" cx="60" cy="60" r="52" style="--circ:' + CIRC.toFixed(1) + ';--off:' + off + '"></circle>'+
          '</svg>'+
          '<div class="ring-txt"><b>' + pct + '<small>%</small></b><span>正确率</span></div>'+
        '</div>'+
        '<div class="rverdict">'+
          '<div class="eyebrow">RESULT · 本次成绩</div>'+
          '<h2>' + verdict.main + '</h2>'+
          '<p>' + verdict.sub + (miss > 0 ? '　还有 ' + miss + ' 题未作答，未计入正确率。' : '') + '</p>'+
          '<div class="rchips">' + chips.join("") + '</div>'+
        '</div>'+
      '</div>'+
      (wrongs.length
        ? '<div class="rsec"><h3>错题分布</h3><span class="cnt">' + chapters.length + ' 章 · ' + wrongs.length + ' 题</span></div>' +
          '<div class="wchapters">' + chapterRows + '</div>'
        : '')+
      '<div class="rsec"><h3>错题清单</h3><span class="cnt">' + wrongs.length + ' 题</span></div>'+
      list+
      '<div class="ractions">'+
        '<button class="btn" data-act="back">返回试卷看解析</button>'+
        '<button class="ghost btn" data-act="wrongmode">只做错题（' + loadWrong().length + '）</button>'+
        '<button class="ghost btn" data-act="again">全部重做</button>'+
      '</div>'+
    '</div>';
}

/* ---------- 交互 ---------- */
document.addEventListener("click", (e)=>{
  const el = e.target.closest("[data-pos],[data-act]");
  if (!el) return;
  const act = el.dataset.act;

  /* 标记「不确定」 / 收藏（本机持久化） */
  if (act === "mark"){
    const pos = Number(el.dataset.pos);
    if (!state.queue[pos]) return;
    toggleMark(pos);
    refreshCard(pos); refreshNav();
    return;
  }
  if (act === "save"){
    const pos = Number(el.dataset.pos);
    if (!state.queue[pos]) return;
    const savedNow = toggleBookmark(state.queue[pos].q.id);
    refreshCard(pos); refreshNav();
    flash(savedNow ? "已收藏，可在「☆ 收藏」里回看" : "已取消收藏");
    return;
  }

  /* 选项：只记录，不判题 */
  if (el.classList.contains("opt")){
    if (state.graded) return;
    pick(Number(el.dataset.pos), Number(el.dataset.j));
    return;
  }

  if (act === "submit"){
    if (state.graded) return;
    const miss = state.queue.length - answeredCount();
    if (miss > 0 && !confirm("还有 "+miss+" 题未作答，确定交卷判分吗？")) return;
    gradeAll();
    return;
  }

  if (act === "ungrade"){
    if (!confirm("解除判分、回到答题状态修改答案？\n（本次判分写入错题池的记录会一并撤销，重新交卷会重新登记）")) return;
    ungrade();
    return;
  }

  if (act === "result"){
    state.showResult = true; renderAll();
    window.scrollTo({top:0, behavior:"smooth"});
    return;
  }
  if (act === "back"){
    state.showResult = false; renderAll();
    window.scrollTo({top:0, behavior:"smooth"});
    return;
  }
  if (act === "again"){ start(); return; }
  if (act === "wrongmode"){ state.mode = "wrong"; syncModes(); newSeed(); start(); return; }

  if (act === "jump"){
    const pos = Number(el.dataset.pos);
    const tp = Math.floor(pos / state.pageSize);
    if (tp !== state.page){ state.page = tp; renderSheet(); }
    refreshNav(); refreshPager();
    const target = $("qc-"+pos);
    if (target) target.scrollIntoView({behavior:"smooth", block:"start"});
    return;
  }

  if (act === "page"){
    const p = Number(el.dataset.page);
    if (p < 0 || p >= totalPages()) return;
    state.page = p;
    renderSheet(); refreshNav(); refreshPager();
    window.scrollTo({top:0, behavior:"smooth"});
    return;
  }
});

/* 模式 / 筛选 */
function syncModes(){
  document.querySelectorAll(".pillbtn[data-mode]").forEach(b=>{
    b.classList.toggle("on", b.dataset.mode === state.mode);
  });
}
document.querySelectorAll(".pillbtn[data-mode]").forEach(b=>{
  b.onclick = ()=>{ state.mode = b.dataset.mode; syncModes(); newSeed(); start(); };
});
$("chapterFilter").onchange = (e)=>{ state.chapter = e.target.value; newSeed(); state.page = 0; start(); };
$("pageSize").onchange = (e)=>{ state.pageSize = Number(e.target.value); state.page = 0; renderAll(); };
$("resetBtn").onclick = ()=>{
  if (state.mode === "wrong"){
    if (!confirm("清空全部错题记录？")) return;
    saveWrong([]);
  } else {
    if (!confirm("清空本次答题进度？")) return;
  }
  start();
};

/* ---------- 组卷控件 ---------- */
function loadCompose(){
  try{
    const c = JSON.parse(localStorage.getItem(LS_COMPOSE) || "null");
    if (c && typeof c === "object"){
      if (typeof c.size === "number") state.size = c.size;
      if (c.weight) state.weight = c.weight;
      if (typeof c.dedup === "boolean") state.dedup = c.dedup;
      if (typeof c.seed === "boolean") state.seed = c.seed;
    }
  }catch(e){}
}
function saveCompose(){
  try{
    localStorage.setItem(LS_COMPOSE, JSON.stringify({
      size:state.size, weight:state.weight, dedup:state.dedup, seed:state.seed
    }));
  }catch(e){}
}
function syncCompose(){
  const s = $("composeSize"), w = $("composeWeight");
  const d = $("composeDedup"), sd = $("composeSeed");
  if (s) s.value = String(state.size);
  if (w) w.value = state.weight;
  if (d) d.checked = state.dedup;
  if (sd) sd.checked = state.seed;
  const sum = $("composeSummary");
  if (sum){
    const parts = [];
    parts.push(state.size > 0 ? "每套 " + state.size + " 题" : "不限题量");
    parts.push(state.weight === "flat" ? "等概率" : (state.weight === "top" ? "只取重点题" : "按重点加权"));
    if (state.dedup && state.size > 0) parts.push("同知识点不重复");
    if (!state.seed) parts.push("随机不固定");
    sum.textContent = parts.join(" · ");
  }
}

/* =========================================================
   云同步（GitHub Gist）
   - api.github.com 官方支持任意 origin 的 CORS，浏览器可直连，无需后端
   - 只同步「状态」：错题池 / 组卷参数 / 答题历史。题库正文由 git 管。
   - token 只存本机 localStorage，绝不写进页面文件、绝不上云
   ========================================================= */
const LS_CS   = "aag_quiz_cs_v1";      /* 云同步凭证 + 对齐点（永不上云） */
const LS_HIST = "aag_quiz_hist_v1";    /* 答题历史（最近 N 次交卷） */
const GIST_FILE = "aag-quiz-data.json";
const GIST_DESC = "AiAgentGuide 测验 · 数据同步（自动生成）";
const HIST_MAX = 120;

function loadCS(){
  try{
    const c = JSON.parse(localStorage.getItem(LS_CS) || "null");
    if (c && typeof c === "object") return {
      token: c.token || "", gistId: c.gistId || "",
      autoPush: c.autoPush !== false,
      showHist: !!c.showHist,
      syncedAt: c.syncedAt || 0,
      lastLocalWrite: c.lastLocalWrite || 0,
    };
  }catch(e){}
  return { token:"", gistId:"", autoPush:true, showHist:false, syncedAt:0, lastLocalWrite:0 };
}
/* silent=true 时只写盘，不更新 lastLocalWrite、不触发自动上传
   —— 防止「写状态 → 判定有变更 → 上传 → 写状态」无限循环烧光限流 */
function saveCS(cs, silent){
  try{
    const cur = loadCS();
    const next = Object.assign({}, cur, cs || {});
    if (!silent) next.lastLocalWrite = Date.now();
    localStorage.setItem(LS_CS, JSON.stringify(next));
    return next;
  }catch(e){ return loadCS(); }
}

function loadHist(){
  try{
    const a = JSON.parse(localStorage.getItem(LS_HIST) || "[]");
    return Array.isArray(a) ? a : [];
  }catch(e){ return []; }
}
function pushHist(rec){
  const a = loadHist();
  a.push(rec);
  while (a.length > HIST_MAX) a.shift();
  try{ localStorage.setItem(LS_HIST, JSON.stringify(a)); }catch(e){}
  saveCS({}, false);   /* 用户真实操作 → 计入本地修改时间 */
  if (window.CloudSync && CloudSync.scheduleAutoPush) CloudSync.scheduleAutoPush();
  return a;
}

/* 打包上云的数据：只含状态，绝不含 token / gistId */
function collectPayload(){
  return {
    app: "aag-quiz",
    version: 1,
    exportedAt: new Date().toISOString(),
    wrong: loadWrong(),
    compose: (function(){ loadCompose(); return {
      size: state.size, weight: state.weight, dedup: state.dedup, seed: state.seed }; })(),
    hist: loadHist(),
  };
}

/* 用云端数据覆盖本机（调用方负责先确认） */
function applyRemote(data){
  if (!data || typeof data !== "object" || !Array.isArray(data.wrong))
    throw new Error("云端数据格式不正确（缺少 wrong 数组）");
  csApplying = true;
  try{
    saveWrong(data.wrong.filter(x => typeof x === "string"));
    if (data.compose && typeof data.compose === "object"){
      if (typeof data.compose.size === "number") state.size = data.compose.size;
      if (data.compose.weight) state.weight = data.compose.weight;
      if (typeof data.compose.dedup === "boolean") state.dedup = data.compose.dedup;
      if (typeof data.compose.seed === "boolean") state.seed = data.compose.seed;
      saveCompose();
    }
    if (Array.isArray(data.hist)){
      const h = data.hist.slice(-HIST_MAX);
      try{ localStorage.setItem(LS_HIST, JSON.stringify(h)); }catch(e){}
    }
  } finally { csApplying = false; }
  syncCompose();
  renderHist();
  if (window.CloudSync) CloudSync.refreshUI();
}

const CloudSync = (function(){
  let busy = false, pushTimer = null, lastErr = "";

  function cfg(){ return loadCS(); }
  function ui(){
    const c = cfg();
    return { configured: !!c.token, busy, err: lastErr,
             gistId: c.gistId, autoPush: c.autoPush, showHist: c.showHist, syncedAt: c.syncedAt };
  }

  function api(path, opts){
    const c = cfg();
    if (!c.token) return Promise.reject(new Error("尚未连接（未填 token）"));
    return fetch("https://api.github.com" + path, Object.assign({}, opts, {
      headers: Object.assign({
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + c.token,
        "Content-Type": "application/json",
      }, (opts && opts.headers) || {}),
    })).then(function(res){
      if (!res.ok){
        if (res.status === 401) throw new Error("token 无效（401）");
        if (res.status === 403) throw new Error("无权限或超出 GitHub 限流（403）");
        if (res.status === 404) throw new Error("Gist 不存在（404）");
        throw new Error("GitHub API " + res.status);
      }
      return res.json();
    });
  }

  /* 新设备只有 token、没有 gistId 时，靠描述匹配找回同一份云端数据，
     避免误建第二个 Gist 导致「A 设备传的 B 设备看不到」 */
  function findExistingGist(){
    const found = [];
    function page(n){
      if (n > 3) return Promise.resolve();
      return api("/gists?per_page=100&page=" + n).then(function(list){
        if (!Array.isArray(list) || !list.length) return;
        list.forEach(function(g){ if (g && g.description === GIST_DESC) found.push(g); });
        if (list.length < 100) return;
        return page(n + 1);
      });
    }
    return page(1).then(function(){
      if (!found.length) return { id: null, total: 0 };
      found.sort(function(a,b){ return Date.parse(b.updated_at||0) - Date.parse(a.updated_at||0); });
      return { id: found[0].id, total: found.length };
    });
  }

  function fetchRemote(){
    const c = cfg();
    if (!c.gistId) return Promise.resolve(null);
    return api("/gists/" + c.gistId).then(function(g){
      const f = g.files && g.files[GIST_FILE];
      if (!f) return null;
      if (f.truncated && f.raw_url){
        return fetch(f.raw_url).then(function(r){ return r.json(); });
      }
      return JSON.parse(f.content);
    });
  }

  function resolveRemote(){
    const c = cfg();
    if (c.gistId) return fetchRemote();
    return findExistingGist().then(function(ex){
      if (ex.id){ saveCS({ gistId: ex.id }, true); return fetchRemote(); }
      return null;
    });
  }

  function ensureGist(){
    const c = cfg();
    if (c.gistId) return Promise.resolve(c.gistId);
    return findExistingGist().then(function(ex){
      if (ex.id){ saveCS({ gistId: ex.id }, true); return ex.id; }
      return api("/gists", { method:"POST", body: JSON.stringify({
        description: GIST_DESC,
        public: false,
        files: (function(){ const o = {}; o[GIST_FILE] = { content: JSON.stringify(collectPayload()) }; return o; })(),
      })}).then(function(g){ saveCS({ gistId: g.id }, true); return g.id; });
    });
  }

  function push(){
    return ensureGist().then(function(id){
      const body = { files: (function(){ const o = {}; o[GIST_FILE] = { content: JSON.stringify(collectPayload()) }; return o; })() };
      return api("/gists/" + id, { method:"PATCH", body: JSON.stringify(body) })
        .then(function(){ saveCS({ syncedAt: Date.now() }, true); });
    });
  }

  function verifyToken(token){
    return fetch("https://api.github.com/gists?per_page=1", {
      headers: { "Accept":"application/vnd.github+json", "Authorization":"Bearer " + token },
    }).then(function(res){
      if (res.status === 401) throw new Error("token 无效，请检查是否复制完整");
      if (res.status === 403) throw new Error("token 权限不足或被限流（403）");
      if (!res.ok) throw new Error("GitHub API " + res.status);
      return true;
    });
  }

  function upload(){
    if (busy) return Promise.resolve();
    busy = true; refreshUI();
    return resolveRemote().then(function(remote){
      if (remote){
        const rt = Date.parse(remote.exportedAt) || 0;
        const sa = cfg().syncedAt || 0;
        if (rt > sa && !confirm(
          "云端数据更新于 " + new Date(rt).toLocaleString() + "（可能来自其他设备）。\n" +
          "现在上传会覆盖云端的这些改动，继续吗？"
        )) { return; }
      }
      return push().then(function(){ lastErr=""; toast("已上传到云端"); });
    }).catch(function(e){ lastErr = e.message; toast("上传失败：" + e.message); })
      .then(function(){ busy = false; refreshUI(); });
  }

  function download(){
    if (busy) return Promise.resolve();
    busy = true; refreshUI();
    return resolveRemote().then(function(data){
      if (!data){ toast("云端还没有数据，请先在另一台设备上「上传到云端」"); return; }
      const rt = Date.parse(data.exportedAt) || 0;
      const lt = cfg().lastLocalWrite || 0;
      if (!confirm(
        "云端时间：" + new Date(rt).toLocaleString() +
        "\n本机最后修改：" + (lt ? new Date(lt).toLocaleString() : "无记录") +
        "\n\n确定用云端数据覆盖本机吗？"
      )) return;
      applyRemote(data);
      saveCS({ syncedAt: Date.now() }, true);
      lastErr = "";
      toast("已从云端恢复");
    }).catch(function(e){ lastErr = e.message; toast("下载失败：" + e.message); })
      .then(function(){ busy = false; refreshUI(); });
  }

  function scheduleAutoPush(){
    clearTimeout(pushTimer);
    pushTimer = setTimeout(autoPushNow, 8000);
  }
  function autoPushNow(){
    const c = cfg();
    if (!c.token || !c.autoPush || busy) return;
    if ((c.lastLocalWrite || 0) <= (c.syncedAt || 0)) return;
    resolveRemote().then(function(remote){
      if (remote){
        const rt = Date.parse(remote.exportedAt) || 0;
        if (rt > (c.syncedAt || 0)){ toast("云端有较新数据，已暂停自动上传，请手动「从云端下载」"); return; }
      }
      return push();
    }).catch(function(){ /* 自动上传失败静默，避免打扰 */ });
  }

  function setToken(token){
    return verifyToken(token).then(function(){
      saveCS({ token: token }, true);
      lastErr = "";
    });
  }
  function setAuto(v){ saveCS({ autoPush: !!v }, true); }
  function setShowHist(v){ saveCS({ showHist: !!v }, true); renderHist(); }
  function disconnect(){
    if (!confirm("断开后本机不再同步（云端 Gist 会保留，作为备份）。继续？")) return;
    saveCS({ token:"", gistId:"", syncedAt:0 }, true);
    lastErr = "";
    refreshUI();
    toast("已断开云同步");
  }

  /* ---------- 面板 UI ---------- */
  function fmt(ts){
    if (!ts) return "从未";
    const d = new Date(ts);
    const p = function(n){ return (n < 10 ? "0" : "") + n; };
    return (d.getMonth()+1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  function refreshUI(){
    const c = cfg(), u = ui();
    const btn = $("syncBtn"), panel = $("syncPanel");
    const st = $("csStatus"), tok = $("csToken");
    const au = $("csAuto"), hl = $("csHist");
    if (btn) btn.classList.toggle("on", u.configured);
    if (tok && document.activeElement !== tok) tok.value = c.token;
    if (au) au.checked = c.autoPush;
    if (hl) hl.checked = c.showHist;
    if (st){
      st.className = "status" + (lastErr ? " err" : (u.configured ? " ok" : ""));
      if (lastErr) st.innerHTML = "⚠️ " + lastErr;
      else if (!u.configured) st.textContent = "未连接 —— 填入 token 后点「连接」";
      else st.innerHTML = "已连接 · 上次同步 <b>" + fmt(c.syncedAt) +
        "</b> · 本机修改 <b>" + fmt(c.lastLocalWrite) + "</b>" +
        (c.gistId ? " · Gist <b>" + c.gistId.slice(0, 8) + "…</b>" : "");
    }
    if (panel && u.showHist === undefined) { /* noop */ }
    renderHist();
  }

  return {
    ui: ui, refreshUI: refreshUI, scheduleAutoPush: scheduleAutoPush,
    upload: upload, download: download, setToken: setToken,
    setAuto: setAuto, setShowHist: setShowHist, disconnect: disconnect,
  };
})();

/* ---------- 答题历史趋势 ---------- */
function renderHist(){
  const wrap = $("histWrap"), bar = $("histBar"), lg = $("histLegend"), n = $("histN");
  if (!wrap) return;
  const c = loadCS();
  wrap.classList.toggle("hide", !c.showHist);
  if (!c.showHist) return;
  const h = loadHist();
  if (n) n.textContent = String(h.length);
  if (!h.length){
    if (bar) bar.innerHTML = '<div class="histempty">还没有交卷记录，做完一套并交卷后就会出现。</div>';
    if (lg) lg.innerHTML = "";
    return;
  }
  const max = Math.max.apply(null, h.map(function(x){ return x.pct || 0; }).concat([100]));
  if (bar) bar.innerHTML = h.map(function(x){
    const pct = Math.round(x.pct || 0);
    const hp = Math.max(4, Math.round((pct / (max || 100)) * 100));
    const color = pct >= 85 ? "var(--green)" : (pct >= 60 ? "var(--brand)" : "var(--red)");
    return '<i style="height:' + hp + '%;background:' + color + '" title="' +
      new Date(x.t).toLocaleString() + ' · ' + pct + '%（' + x.right + '/' + (x.graded||x.total) + '）"></i>';
  }).join("");
  if (lg){
    const first = h[0], last = h[h.length - 1];
    lg.innerHTML = "<span>最早 " + new Date(first.t).toLocaleDateString() + " · " + Math.round(first.pct||0) + "%</span>" +
                   "<span>最近 " + new Date(last.t).toLocaleDateString() + " · " + Math.round(last.pct||0) + "%</span>";
  }
}

function toast(msg){
  const st = $("csStatus");
  if (st){
    st.className = "status ok";
    st.textContent = msg;
  }
  console.info("[测验]", msg);
}

/* ---------- 同步面板事件绑定 ---------- */
(function bindSyncUI(){
  const btn = $("syncBtn"), panel = $("syncPanel");
  if (btn && panel) btn.onclick = function(){ panel.classList.toggle("hide"); CloudSync.refreshUI(); };
  const c1 = $("csConnect"), c2 = $("csDisconnect");
  if (c1) c1.onclick = function(){
    const tok = $("csToken");
    const v = tok ? String(tok.value || "").trim() : "";
    if (!v){ toast("请先填入 token"); return; }
    if (!/^(gh[pousr]_|github_pat_)/.test(v) && v.length < 20){
      if (!confirm("这看起来不像 GitHub token（通常以 ghp_ / github_pat_ 开头）。仍要继续吗？")) return;
    }
    toast("正在验证 token…");
    CloudSync.setToken(v)
      .then(function(){ toast("已连接"); return CloudSync.upload(); })
      .catch(function(e){ toast("连接失败：" + e.message); });
  };
  if (c2) c2.onclick = function(){ CloudSync.disconnect(); };
  const u = $("csUpload"), d = $("csDownload");
  if (u) u.onclick = function(){ CloudSync.upload(); };
  if (d) d.onclick = function(){ CloudSync.download(); };
  const au = $("csAuto");
  if (au) au.onchange = function(){ CloudSync.setAuto(au.checked); };
  const hl = $("csHist");
  if (hl) hl.onchange = function(){ CloudSync.setShowHist(hl.checked); };
  renderHist();
})();
/* 用户真实操作（改组卷参数等）→ 记本地修改时间并排自动上传 */
function markLocalChange(){
  if (csApplying) return;
  try{ saveCS({}, false); }catch(e){}
  if (window.CloudSync && CloudSync.scheduleAutoPush) CloudSync.scheduleAutoPush();
}

/* 换一套：只在「种子随机」下换种子；关闭种子时本身就是每次不同 */
function newSeed(){ state.seedVal = Math.floor(Math.random() * 1e9); }

loadCompose();
syncCompose();

if ($("composeSize")) $("composeSize").onchange = (e)=>{
  state.size = Number(e.target.value); saveCompose(); markLocalChange(); newSeed(); state.page = 0; start();
};
if ($("composeWeight")) $("composeWeight").onchange = (e)=>{
  state.weight = e.target.value; saveCompose(); markLocalChange(); newSeed(); state.page = 0; start();
};
if ($("composeDedup")) $("composeDedup").onchange = (e)=>{
  state.dedup = e.target.checked; saveCompose(); markLocalChange(); newSeed(); state.page = 0; start();
};
if ($("composeSeed")) $("composeSeed").onchange = (e)=>{
  state.seed = e.target.checked; saveCompose(); markLocalChange(); newSeed(); state.page = 0; start();
};
if ($("reshuffle")) $("reshuffle").onclick = ()=>{
  newSeed(); state.page = 0; start();
  window.scrollTo({top:0, behavior:"smooth"});
};

/* =========================================================
   书 ↔ 测验互通：深链、章节下拉增强、来源条
   参数：?ch=ch14 / ch=star / mode=star|wrong / n=5 / ps=20 / from=kb27
   ========================================================= */
const CH_PART_TITLES = {
  1: "第一卷 · 模型与 Agent 基础",
  2: "第二卷 · Agent 的骨架与工程基石",
  3: "第三卷 · 工程化实践",
  4: "第四卷 · 生产、评测与前沿",
};
const CH_LABELS = {};

function chapterCount(ch){
  let n = 0;
  for (let i=0;i<BANK.length;i++){ const q = BANK[i]; if (q.c === ch && q.s !== 1) n++; }
  return n;
}

/* 把静态章节下拉重建成四卷分组，标出题数，0 题项禁用 */
function enhanceChapterSelect(){
  const sel = $("chapterFilter");
  if (!sel || !sel.querySelectorAll) return;
  const orig = Array.prototype.slice.call(sel.querySelectorAll("option") || []);
  if (!orig.length) return;
  const order = [];
  orig.forEach(o => {
    const v = o.value;
    if (v === "all" || v === "star") return;
    CH_LABELS[v] = String(o.textContent || "").replace(/^仅\s*/, "").trim();
    order.push(v);
  });
  while (sel.firstChild) sel.removeChild(sel.firstChild);
  const mkOpt = (value, text, disabled) => {
    const o = document.createElement("option");
    o.value = value; o.textContent = text; if (disabled) o.disabled = true;
    return o;
  };
  const total = BANK.filter(q => q.s !== 1).length;
  sel.appendChild(mkOpt("all", "全部章节（" + total + " 题）", false));
  const groups = {};
  const gOrder = [];
  order.forEach(ch => {
    const list = ((kbMap().byCh || {})[ch]) || [];
    const part = (list.length && list[0].part) ? list[0].part : 0;
    if (!groups[part]){ groups[part] = []; gOrder.push(part); }
    groups[part].push(ch);
  });
  gOrder.forEach(part => {
    const g = document.createElement("optgroup");
    g.label = CH_PART_TITLES[part] || "章节";
    groups[part].forEach(ch => {
      const n = chapterCount(ch);
      const base = CH_LABELS[ch] || ch;
      g.appendChild(mkOpt(ch, base + "（" + (n ? n + " 题" : "暂无题") + "）", n === 0));
    });
    sel.appendChild(g);
  });
  const starN = BANK.filter(q => q.s === 1).length;
  sel.appendChild(mkOpt("star", "🔆 强化派生（" + starN + " 题）", false));
  try { sel.value = state.chapter || "all"; } catch(e){}
}

function readQuery(){
  const out = {};
  try{
    const qs = (window.location && window.location.search) || "";
    qs.replace(/^\?/, "").split("&").forEach(kv => {
      if (!kv) return;
      const i = kv.indexOf("=");
      out[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] =
        i < 0 ? "" : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, " "));
    });
  }catch(e){}
  return out;
}

function ensureSizeOption(n){
  const sel = $("composeSize");
  if (!sel || !sel.querySelectorAll) return;
  const opts = Array.prototype.slice.call(sel.querySelectorAll("option") || []);
  if (opts.some(o => String(o.value) === String(n))) return;
  const o = document.createElement("option");
  o.value = String(n); o.textContent = "每套 " + n + " 题";
  sel.appendChild(o);
}

function applyDeepLink(){
  const p = readQuery();
  const bt = $("bankTotal");
  if (bt) bt.textContent = String(BANK.length);

  if (p.mode === "star" || p.mode === "wrong" || p.mode === "saved" || p.mode === "all") state.mode = p.mode;
  if (p.ch === "star") state.chapter = "star";
  else if (p.ch === "all") state.chapter = "all";
  else if (p.ch && /^ch\d{2}$/.test(p.ch)) state.chapter = p.ch;   /* 允许空章（显示空状态） */
  if (p.n !== undefined && p.n !== "" && !isNaN(Number(p.n))){
    const n = Math.max(0, Math.min(200, Math.floor(Number(p.n))));
    if (n > 0){ state.size = n; ensureSizeOption(n); }
  }
  if (p.ps !== undefined && /^(5|10|20|9999)$/.test(String(p.ps))) state.pageSize = Number(p.ps);
  if (p.from && /^kb\d{2}$/.test(p.from)) state.fromKb = p.from.slice(2);

  try{
    const sel = $("chapterFilter"); if (sel) sel.value = state.chapter;
    const ps = $("pageSize"); if (ps) ps.value = String(state.pageSize);
    syncModes(); syncCompose();
  }catch(e){}
}

/* 当前筛选写回 URL（刷新 / 复制链接可复现） */
function syncURL(){
  try{
    if (!window.history || typeof window.history.replaceState !== "function" || !window.location) return;
    const q = [];
    if (state.mode && state.mode !== "all") q.push("mode=" + encodeURIComponent(state.mode));
    if (state.chapter && state.chapter !== "all") q.push("ch=" + encodeURIComponent(state.chapter));
    if (state.size > 0) q.push("n=" + encodeURIComponent(state.size));
    if (state.pageSize !== 10) q.push("ps=" + encodeURIComponent(state.pageSize));
    if (state.fromKb) q.push("from=kb" + encodeURIComponent(state.fromKb));
    const url = window.location.pathname + (q.length ? "?" + q.join("&") : "") + (window.location.hash || "");
    window.history.replaceState(null, "", url);
  }catch(e){}
}

/* 页顶来源条：当前范围 + 书里对应的知识卡 + 返回来源卡 */
function renderSrcBar(){
  const el = $("srcBar");
  if (!el) return;
  const parts = [];
  let show = false;
  if (state.fromKb){
    show = true;
    const k = (kbMap().byKb || {})[state.fromKb];
    parts.push('<a class="sb-strong" href="' + bookHref('book/kb/' + state.fromKb + '/index.html') + '">← 返回知识卡 ' +
      state.fromKb + (k && k.title ? ' · ' + md(k.title) : '') + '</a>');
  }
  let range = "";
  if (state.chapter === "star") range = "🔆 强化派生";
  else if (state.chapter && state.chapter !== "all") range = CH_LABELS[state.chapter] || state.chapter;
  else if (state.mode === "wrong") range = "❌ 错题重做";
  else if (state.mode === "saved") range = "☆ 收藏夹";
  else if (state.mode === "star") range = "🔆 强化专项";
  if (range){
    show = true;
    parts.push('<span>当前范围：<span class="sb-strong">' + range + '</span>（' + state.queue.length + ' 题）</span>');
  }
  if (state.chapter && state.chapter !== "all" && state.chapter !== "star"){
    const list = ((kbMap().byCh || {})[state.chapter]) || [];
    const sameAsFrom = state.fromKb && list.length === 1 && String(list[0].num) === String(state.fromKb);
    if (sameAsFrom){
      /* 返回链接已经是这张卡，不再重复 */
    } else if (list.length === 1){
      parts.push('<span>书里对应：<a href="' + bookHref('book/kb/' + list[0].num + '/index.html') + '">知识卡 ' + list[0].num + ' · ' + esc(list[0].title) + ' →</a></span>');
    } else if (list.length > 1){
      parts.push('<span>书里对应：' +
        list.map(k => '<a href="' + bookHref('book/kb/' + k.num + '/index.html') + '">' + k.num + '</a>').join('、') +
        '（本章 ' + list.length + ' 条知识卡）</span>');
    }
  }
  if (!show){ el.classList.add("hide"); el.innerHTML = ""; return; }
  el.classList.remove("hide");
  el.innerHTML = parts.join('') + '<button type="button" id="srcClear">清除筛选</button>';
  const clear = $("srcClear");
  if (clear) clear.onclick = ()=>{
    state.chapter = "all"; state.mode = "all"; state.fromKb = null;
    try { const sel = $("chapterFilter"); if (sel) sel.value = "all"; }catch(e){}
    syncModes(); newSeed(); state.page = 0; start();
  };
}

/* 书内路由（/astro/quiz/）：修正返回链接并露出「独立页打开」入口；独立单文件下这些链接本来就是对的 */
function applyInlineNav(){
  if (!QUIZ_SRC) return;
  const base = QUIZ_SRC.astroBase ? String(QUIZ_SRC.astroBase).replace(/\/$/, "") : "";
  if (!base) return;
  const home = $("tnHome"), qa = $("tnQa");
  if (home){
    home.setAttribute("href", base + "/");
    home.textContent = "← 网页书首页";
  }
  if (qa) qa.setAttribute("href", base + "/book/qa/");
  const sa = $("tnStandalone");
  if (sa){
    const root = QUIZ_SRC.root || base.replace(/\/astro$/, "");
    sa.setAttribute("href", root + "/3-%E6%B5%8B%E9%AA%8C/index.html");
    sa.classList.remove("hide");
  }
}

/* 独立页的亮/暗切换（与网页书共用 aag-book-theme key）；书内路由隐藏了按钮，由书头接管 */
function bindTheme(){
  const btn = $("qzTheme");
  if (!btn) return;
  const doc = (typeof document !== "undefined" && document.documentElement) ? document.documentElement : null;
  if (!doc) return;
  const sync = ()=>{ btn.textContent = doc.dataset.theme === "dark" ? "☀" : "◐"; };
  btn.onclick = ()=>{
    const next = doc.dataset.theme === "dark" ? "light" : "dark";
    doc.dataset.theme = next;
    try{ localStorage.setItem("aag-book-theme", next); }catch(e){}
    sync();
  };
  sync();
}

/* ---------- 启动 ---------- */
(async function boot(){
  try{
    BANK = await loadBank();
  }catch(e){
    sheet.innerHTML = '<div class="result"><div style="color:#c0392b;font-size:14px">' +
      '<b>题库加载失败</b><br>原因：' + (e && e.message ? e.message : e) +
      '<br><br>如果你是在本地直接双击打开的，说明这份 index.html 没有被构建过（内联题库为空）。' +
      '<br>请在项目里执行 <code>node tools/build.js</code> 重新生成。</div></div>';
    return;
  }

  /* 旧错题池迁移：下标 → id（用构建时写入的旧顺序快照换算） */
  const migrated = migrateWrongPool(BANK_OLD_ORDER_IDS);
  if (migrated) console.info('[测验] 错题池已迁移 ' + migrated + ' 条（下标 → id）');

  /* 云同步面板初始化（不自动上传，等用户操作或已有配置时由防抖触发） */
  try{ CloudSync.refreshUI(); }catch(e){}

  /* 嵌入书内路由时的链接修正 / 独立页的主题切换 */
  applyInlineNav();
  bindTheme();

  /* 章节下拉：标题数、按四卷分组、0 题禁用 */
  enhanceChapterSelect();
  /* 深链参数：?ch= / mode= / n= / ps= / from=kbNN */
  applyDeepLink();

  /* 持久化的组卷参数若与题库不兼容（如 top 模式下无题），回退到安全值 */
  newSeed();
  start();
})();

document.addEventListener("keydown", (e)=>{
  if (state.showResult) return;
  if (e.key === "ArrowLeft" && state.page > 0){
    state.page--; renderSheet(); refreshNav(); refreshPager();
    window.scrollTo({top:0, behavior:"smooth"});
  } else if (e.key === "ArrowRight" && state.page < totalPages()-1){
    state.page++; renderSheet(); refreshNav(); refreshPager();
    window.scrollTo({top:0, behavior:"smooth"});
  }
});

/* 答题卡：贴着正文右侧的悬浮面板，可折叠（首屏窄视口默认收起） */
const LS_NAV = "aag_quiz_nav_collapsed_v1";
let navCollapsed = (function(){
  let v = null;
  try { v = localStorage.getItem(LS_NAV); } catch(e){}
  if (v === null || v === undefined) return (window.innerWidth || 9999) < 860;
  return v === "1";
})();
function applyNavCollapsed(){
  const w = $("navwrap");
  if (w) w.classList.toggle("collapsed", navCollapsed);
}
const navHead = $("navHead");
if (navHead){
  navHead.onclick = ()=>{
    navCollapsed = !navCollapsed;
    applyNavCollapsed();
    try { localStorage.setItem(LS_NAV, navCollapsed ? "1" : "0"); } catch(e){}
  };
}
applyNavCollapsed();

/* =========================================================
   测试钩子（供 tools/test-*.js 在 Node 沙箱内驱动真实交互）
   —— 只在没有 window.__AAG_NO_HOOK__ 时挂载，对正常使用零影响
   ========================================================= */
try {
  if (!window.__AAG_NO_HOOK__) {
    globalThis.__t = {
      // 题库 / 状态
      bank: () => BANK,
      state: () => state,
      queue: () => state.queue,
      bankInlineCount: () => (Array.isArray(BANK_INLINE) ? BANK_INLINE.length : 0),
      oldOrder: () => BANK_OLD_ORDER_IDS,
      // 组卷
      start: (keepPage) => start(keepPage),
      setMode: (m) => { state.mode = m; state.page = 0; start(false); },
      setParam: (k, v) => { state[k] = v; },
      rightCount: () => rightCount(),
      gradedCount: () => gradedCount(),
      answeredCount: () => answeredCount(),
      newSeed: () => newSeed(),
      loadCompose: () => loadCompose(),
      // 答题与判分（直接驱动内部状态，绕过 DOM 事件）
      // 注意：真源码把答案存在 state.picks[pos]，不是 state.queue[pos].pick。
      // 这里必须写同一个位置，否则 gradeAll 读不到。
      pick: (pos, letter) => pick(pos, letter),
      gradeAll: () => gradeAll(),
      ungrade: () => ungrade(),
      // 错题池
      loadWrong: () => loadWrong(),
      saveWrong: (ids) => saveWrong(ids),
      migrateWrongPool: (old) => migrateWrongPool(old),
      // 渲染探针
      html: () => ({ sheet: sheet ? sheet.innerHTML : "", statbar: $("statbar") ? $("statbar").innerHTML : "" }),
      composeHint: () => composeHint(),
      // 云同步（测试用）
      cs: () => CloudSync,
      collectPayload: () => collectPayload(),
      applyRemote: (d) => applyRemote(d),
      loadCS: () => loadCS(),
      saveCS: (o, silent) => saveCS(o, silent),
      loadHist: () => loadHist(),
      pushHist: (r) => pushHist(r),
      csKeys: () => ({ LS_CS, LS_HIST, GIST_FILE, GIST_DESC }),
    };
  }
} catch (e) { /* 钩子失败不应影响页面 */ }


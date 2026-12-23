/* AiAgentGuide · Web Book 交互
   主题 / 字号 / 专注阅读 / 本条目录折叠 / 已读标记 / 阅读进度
   全局搜索 / 移动端目录抽屉 / 开放题答案折叠 */

(function () {
  const html = document.documentElement;
  const body = document.body;
  const BASE = (body.dataset.base || '').replace(/\/$/, '');

  /* ---------- 主题 ---------- */
  const themeBtn = document.querySelector('[data-theme-toggle]');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = html.dataset.theme === 'dark' ? 'light' : 'dark';
      html.dataset.theme = next;
      try { localStorage.setItem('aag-book-theme', next); } catch (e) {}
    });
  }

  /* ---------- 字号 ---------- */
  const SIZES = [14, 15, 16, 17, 18, 20];
  let fontSize = 16;
  try {
    const saved = parseInt(localStorage.getItem('aag-book-font') || '16', 10);
    if (SIZES.includes(saved)) fontSize = saved;
  } catch (e) {}
  const fontBtn = document.querySelector('[data-font-toggle]');
  const fontBadge = document.querySelector('[data-font-size]');
  function applyFont() {
    html.style.setProperty('--reading-size', fontSize + 'px');
    if (fontBadge) fontBadge.textContent = String(fontSize);
  }
  applyFont();
  if (fontBtn) {
    fontBtn.addEventListener('click', () => {
      fontSize = SIZES[(SIZES.indexOf(fontSize) + 1) % SIZES.length];
      applyFont();
      try { localStorage.setItem('aag-book-font', String(fontSize)); } catch (e) {}
    });
  }

  /* ---------- 本条目录折叠 ---------- */
  document.querySelectorAll('[data-toc-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const box = document.querySelector('.toc-box');
      if (box) box.classList.toggle('is-collapsed');
    });
  });
  document.querySelectorAll('.toc-head').forEach((head) => {
    head.addEventListener('click', () => {
      const box = head.closest('.toc-box');
      if (box) box.classList.toggle('is-collapsed');
    });
  });
  document.querySelectorAll('.toc-box a').forEach((a) => {
    a.addEventListener('click', () => {
      if (window.innerWidth <= 920 && body.classList.contains('rail-open')) body.classList.remove('rail-open');
    });
  });

  /* ---------- 专注阅读 ---------- */
  const focusBtn = document.querySelector('[data-focus-toggle]');
  const focusLabel = document.querySelector('[data-focus-label]');
  if (focusBtn) {
    focusBtn.addEventListener('click', () => {
      const on = body.classList.toggle('focus');
      if (focusLabel) focusLabel.textContent = on ? '退出专注' : '专注阅读';
      focusBtn.classList.toggle('is-done', on);
    });
  }

  /* ---------- 已读标记 ---------- */
  const READ_KEY = 'aag-book-read';
  function readMap() {
    try { return JSON.parse(localStorage.getItem(READ_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function saveRead(map) {
    try { localStorage.setItem(READ_KEY, JSON.stringify(map)); } catch (e) {}
  }
  function paintRead() {
    const map = readMap();
    document.querySelectorAll('[data-read-key]').forEach((el) => {
      const key = el.dataset.readKey;
      if (!key) return;
      el.classList.toggle('is-read', !!map[key]);
    });
    const btn = document.querySelector('[data-mark-read]');
    if (btn && READ_KEY_SHORT) {
      const done = !!map[READ_KEY_SHORT];
      btn.classList.toggle('is-done', done);
      const label = btn.querySelector('[data-read-label]');
      if (label) label.textContent = done ? '已读' : '标记已读';
    }
  }
  const READ_KEY_SHORT = body.dataset.readKey || '';
  const markBtn = document.querySelector('[data-mark-read]');
  if (markBtn && READ_KEY_SHORT) {
    markBtn.dataset.readKey = READ_KEY_SHORT;
    markBtn.addEventListener('click', () => {
      const map = readMap();
      if (map[READ_KEY_SHORT]) delete map[READ_KEY_SHORT];
      else map[READ_KEY_SHORT] = Date.now();
      saveRead(map);
      paintRead();
    });
  } else if (markBtn && markBtn.parentElement) {
    markBtn.style.display = 'none';
  }
  paintRead();

  /* ---------- 阅读进度 ---------- */
  const bar = document.getElementById('progress-bar');
  if (bar) {
    const update = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      bar.style.width = (p * 100).toFixed(2) + '%';
    };
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  /* ---------- 移动端目录抽屉 ---------- */
  const navToggle = document.querySelector('[data-nav-toggle]');
  if (navToggle) {
    navToggle.addEventListener('click', () => body.classList.toggle('nav-open'));
  }
  const railToggle = document.querySelector('[data-rail-toggle]');
  if (railToggle) {
    railToggle.addEventListener('click', () => body.classList.toggle('rail-open'));
  }
  document.querySelectorAll('[data-rail-close], .rail a').forEach((el) => {
    el.addEventListener('click', () => body.classList.remove('rail-open'));
  });

  /* ---------- 开放题答案折叠 ---------- */
  const qaProse = document.querySelector('.qa-prose');
  if (qaProse) {
    const hs = Array.from(qaProse.querySelectorAll('h3')).filter((h) => /^O-\d+/.test(h.textContent || ''));
    hs.forEach((h) => {
      const id = (h.textContent.match(/^O-\d+/) || [''])[0].toLowerCase();
      if (id) h.id = id;
      const siblings = [];
      let n = h.nextElementSibling;
      while (n && n.tagName !== 'H3') { siblings.push(n); n = n.nextElementSibling; }
      if (siblings.length < 2) return;
      const bodyWrap = document.createElement('div');
      bodyWrap.className = 'q-body';
      // 第一块是「级别/来源」元信息，保留在标题下
      siblings.slice(1).forEach((el) => bodyWrap.appendChild(el));
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'q-toggle';
      btn.textContent = '显示参考回答';
      btn.setAttribute('aria-expanded', 'false');
      bodyWrap.hidden = true;
      siblings[0].after(btn, bodyWrap);
      btn.addEventListener('click', () => {
        const open = bodyWrap.hidden;
        bodyWrap.hidden = !open;
        btn.textContent = open ? '收起参考回答' : '显示参考回答';
        btn.setAttribute('aria-expanded', String(open));
      });
      h.dataset.toggleBtn = '';
      h._openQ = () => {
        if (bodyWrap.hidden) {
          bodyWrap.hidden = false;
          btn.textContent = '收起参考回答';
          btn.setAttribute('aria-expanded', 'true');
        }
      };
      if (id && location.hash === '#' + id) h._openQ();
    });

    // 通过题目总览跳转进来（#o-59）时展开对应答案
    const openByHash = () => {
      const hash = (location.hash || '').slice(1).toLowerCase();
      if (!hash) return;
      const h = qaProse.querySelector(`h3[id="${hash}"]`);
      if (h && h._openQ) {
        h._openQ();
        h.scrollIntoView({ block: 'start' });
      }
    };
    openByHash();
    window.addEventListener('hashchange', openByHash);
  }

  /* ---------- 全局搜索 ---------- */
  const overlay = document.getElementById('search-overlay');
  const input = document.getElementById('search-input');
  const results = document.getElementById('search-results');
  const dataEl = document.getElementById('book-search-data');
  if (!overlay || !input || !results || !dataEl) return;
  let DATA = { kb: [], qa: [], base: BASE };
  try { DATA = JSON.parse(dataEl.textContent || '{}'); } catch (e) {}
  const searchBase = (DATA.base || BASE || '').replace(/\/$/, '');
  const HINT = `输入关键词，搜索 ${DATA.kb.length} 个知识点与 ${DATA.qa.length} 道开放题`;
  let activeIdx = -1;
  let hits = [];

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hl = (s, q) => {
    const raw = esc(s || '');
    if (!q) return raw;
    const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
    return raw.replace(re, '<mark>$1</mark>');
  };

  function render(q) {
    q = q.trim().toLowerCase();
    activeIdx = -1;
    hits = [];
    if (!q) {
      results.innerHTML = `<div class="search-hint">${esc(HINT)}</div>`;
      return;
    }
    const kbHits = DATA.kb.filter((k) =>
      [k.num, k.title, k.summary, ...(k.tags || [])].join(' ').toLowerCase().includes(q)
    ).slice(0, 8);
    const qaHits = DATA.qa.filter((x) =>
      [x.id, x.title, x.topic, x.level].join(' ').toLowerCase().includes(q)
    ).slice(0, 14);

    if (!kbHits.length && !qaHits.length) {
      results.innerHTML = `<div class="search-hint">没有找到「${esc(q)}」相关的内容，换个关键词试试</div>`;
      return;
    }
    let html = '';
    if (kbHits.length) {
      html += '<div class="search-group-label">知识点</div>';
      for (const k of kbHits) {
        hits.push(`${searchBase}/kb/${k.num}/`);
        html += `<a class="search-hit" href="${searchBase}/kb/${k.num}/">
          <div class="h-top"><span class="h-id">${hl(k.num, q)}</span><span class="h-title">${hl(k.title, q)}</span></div>
          <div class="h-sub">${hl(k.summary, q)}</div>
        </a>`;
      }
    }
    if (qaHits.length) {
      html += '<div class="search-group-label">开放题</div>';
      for (const x of qaHits) {
        hits.push(`${searchBase}/qa/${x.num}/#${x.id.toLowerCase()}`);
        html += `<a class="search-hit" href="${searchBase}/qa/${x.num}/#${x.id.toLowerCase()}">
          <div class="h-top"><span class="h-id">${hl(x.id, q)} · ${x.level || ''}</span><span class="h-title">${hl(x.title, q)}</span></div>
          <div class="h-sub">${hl(x.topic, q)}</div>
        </a>`;
      }
    }
    results.innerHTML = html;
  }

  function setActive(i) {
    const els = results.querySelectorAll('.search-hit');
    if (!els.length) return;
    activeIdx = (i + els.length) % els.length;
    els.forEach((el, idx) => el.classList.toggle('is-active', idx === activeIdx));
    els[activeIdx].scrollIntoView({ block: 'nearest' });
  }

  function openSearch() {
    overlay.classList.add('is-open');
    body.style.overflow = 'hidden';
    input.value = '';
    render('');
    setTimeout(() => input.focus(), 20);
  }
  function closeSearch() {
    overlay.classList.remove('is-open');
    body.style.overflow = '';
  }

  document.querySelectorAll('[data-search-open]').forEach((btn) => btn.addEventListener('click', openSearch));
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) closeSearch(); });
  input.addEventListener('input', () => render(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(activeIdx + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(activeIdx - 1); }
    else if (e.key === 'Enter') {
      const target = hits[activeIdx >= 0 ? activeIdx : 0];
      if (target) { e.preventDefault(); location.href = target; }
    } else if (e.key === 'Escape') {
      closeSearch();
    }
  });
  document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable;
    if ((e.key === '/' && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
      e.preventDefault();
      overlay.classList.contains('is-open') ? closeSearch() : openSearch();
    } else if (e.key === 'Escape' && overlay.classList.contains('is-open')) {
      closeSearch();
    }
  });

  /* ---------- 首页：循环示意 pill ---------- */
  document.querySelectorAll('.loop-pills').forEach((group) => {
    const pills = Array.from(group.querySelectorAll('button[data-pill]'));
    pills.forEach((p) => {
      p.addEventListener('click', () => {
        pills.forEach((x) => x.classList.remove('is-active'));
        p.classList.add('is-active');
      });
    });
    const pause = group.querySelector('.pause');
    if (pause) {
      pause.addEventListener('click', () => {
        const paused = pause.classList.toggle('is-paused');
        pause.textContent = paused ? '▶ 继续' : '❚❚ 暂停';
      });
    }
  });
})();

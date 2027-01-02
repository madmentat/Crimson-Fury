'use strict';
/* =========================================================================
 * Crimson Fury — онлайн-клиент.
 *   Авторизация по почте (письмо-ссылка), полноэкранное лобби, MMR, бои.
 *   Полноэкранная страница: выбор бойца, очередь (случайный/рейтинговый),
 *   авто-вход «сразу как найдётся», список игроков, вызовы.
 *   Навигация: геймпад (D-pad + OK), клавиатура (стрелки + Enter), тап.
 *   Сетевой бой — lockstep по обменянным маскам вводов с задержкой.
 *   Фоновая очередь: можно закрыть страницу и уйти в локальный бой —
 *   когда найдётся соперник, локальный бой прерывается и начинается сетевой.
 * ========================================================================= */
(function () {
  if (!window.MK) window.MK = {};
  if (MK.Online) return;

  /* ------------------------------ хранилище ------------------------------ */
  function lsGet(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* noop */ } }
  const CID_KEY = 'crimsonFury.onlineCid';
  const SESS_KEY = 'crimsonFury.onlineSession';
  const CHAR_KEY = 'crimsonFury.onlineChar';
  const LOOK_KEY = 'crimsonFury.onlineTlauikolLook';
  const AUTO_KEY = 'crimsonFury.autoJoin';

  function clientId() {
    let c = lsGet(CID_KEY, '');
    if (!c || c.length < 8) {
      const b = new Uint8Array(8);
      if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(b);
      else for (let i = 0; i < 8; i++) b[i] = (Math.random() * 256) | 0;
      c = '';
      for (let i = 0; i < 8; i++) c += (b[i] < 16 ? '0' : '') + b[i].toString(16);
      lsSet(CID_KEY, c);
    }
    return c;
  }

  /* ------------------------------ API ------------------------------ */
  const FALLBACK_BASE = 'http://192.168.88.140:18081';
  let apiBase = null;
  async function base() {
    if (apiBase) return apiBase;
    try {
      const r = await fetch(location.origin + '/api/health');
      if (r.ok) { apiBase = location.origin; return apiBase; }
    } catch (e) { /* нет nginx — идём напрямую */ }
    apiBase = FALLBACK_BASE;
    return apiBase;
  }
  async function api(path, body) {
    const b = await base();
    let r;
    try {
      r = await fetch(b + path, body
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
        : undefined);
    } catch (e) {
      return { status: 0, json: { ok: false, error: 'network' } };
    }
    let json = {};
    try { json = await r.json(); } catch (e) { /* noop */ }
    return { status: r.status, json: json };
  }

  /* ------------------------------ состояние ------------------------------ */
  let session = lsGet(SESS_KEY, '');
  let user = null;
  let ws = null;
  let wsConnected = false;
  let lobbyPlayers = [];
  let onlineCount = 0;
  let queueMode = null;
  let queueSince = 0;
  let queueTimer = null;
  let match = null;
  let net = null;
  let pendingChallenge = null;
  let lastResult = null;
  let statusPoll = null;
  let reconnectTimer = null;
  let matchPrompt = null;      // match_found ждёт подтверждения (когда авто-вход выкл)
  let promptTimer = null;
  let onlineCharId = lsGet(CHAR_KEY, '') || 'gopnik';
  let onlineLook = [null,0,1][Number(lsGet(LOOK_KEY,'0'))] ?? null;
  let autoJoin = lsGet(AUTO_KEY, '1') === '1';

  /* друзья / чат / модерация / микрофон */
  let friendsData = { friends: [], incoming: [], outgoing: [] };
  let friendsTimer = null;
  let friendsFetchAt = 0;
  let chatMessages = [];
  let chatListEl = null;
  let iAmMod = false;
  let micOn = lsGet('crimsonFury.micOn', '0') === '1';
  let micMode = lsGet('crimsonFury.micMode', 'push') === 'always' ? 'always' : 'push';
  let micThresh = parseFloat(lsGet('crimsonFury.micThresh', '')) || 0.025;
  let micHwNs = lsGet('crimsonFury.micHwNs', '1') === '1';
  let micStream = null, micCtx = null, micProc = null, micGain = null, micSrcNode = null;
  let micSpeaking = false, micVoiceUntil = 0, micLevel = 0, micMeterTimer = null;
  let voiceCtx = null, voiceNextTime = 0, peerRate = 48000;

  /* ------------------------------ DOM ------------------------------ */
  let root = null;
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function ensureDom() {
    if (root) return root;
    const st = document.createElement('style');
    st.textContent = [
      '#cfol-root{position:fixed;inset:0;z-index:9000;overflow-y:auto;',
      '-webkit-overflow-scrolling:touch;background:#0a0a1a;',
      'font-family:monospace;color:#e8e8f0;}',
      '#cfol-root[hidden]{display:none}',
      '.cfol-page{max-width:1000px;margin:0 auto;padding:16px 18px 40px;}',
      '.cfol-head{display:flex;align-items:center;gap:12px;border-bottom:1px solid #2a2a40;',
      'padding-bottom:10px;margin-bottom:14px;}',
      '.cfol-head .t{color:#ffd700;font-size:20px;font-weight:bold;letter-spacing:2px;}',
      '.cfol-head .acct{color:#8888a8;font-size:12px;flex:1;}',
      '.cfol-head .acct b{color:#7ec8ff;}',
      '.cfol-close{background:none;border:1px solid #3a3a55;border-radius:6px;color:#aaa;',
      'font-size:16px;width:34px;height:34px;cursor:pointer;font-family:monospace;}',
      '.cfol-sec{border:1px solid #2a2a40;border-radius:10px;padding:12px 14px;margin:12px 0;',
      'background:#12121c;}',
      '.cfol-sec>.h{color:#ffd700;font-size:13px;letter-spacing:1px;margin-bottom:10px;',
      'text-transform:uppercase;}',
      '.cfol-chars{display:flex;gap:8px;flex-wrap:wrap;}',
      '.cfol-char{width:96px;border:2px solid #3a3a55;border-radius:8px;padding:6px;',
      'text-align:center;cursor:pointer;background:#0c0c16;}',
      '.cfol-char img{width:100%;height:88px;object-fit:cover;border-radius:5px;display:block;',
      'background:#1a1a2a;}',
      '.cfol-char .nm{color:#e8e8f0;font-size:11px;margin-top:5px;font-weight:bold;}',
      '.cfol-char.sel{border-color:#ffd700;box-shadow:0 0 12px rgba(255,215,0,0.4);}',
      '.cfol-char.sel .nm{color:#ffd700;}',
      '.cfol-modes{display:flex;gap:10px;flex-wrap:wrap;}',
      '.cfol-mode{flex:1;min-width:150px;border:2px solid #3a3a55;border-radius:8px;',
      'padding:12px;cursor:pointer;background:#0c0c16;text-align:center;}',
      '.cfol-mode .mt{font-size:14px;font-weight:bold;color:#e8e8f0;}',
      '.cfol-mode .md{font-size:11px;color:#8888a8;margin-top:4px;}',
      '.cfol-mode.sel{border-color:#b01828;background:#1a0c10;}',
      '.cfol-mode.sel .mt{color:#ff6677;}',
      '.cfol-toggle{display:flex;align-items:center;gap:10px;margin:12px 0;cursor:pointer;',
      'font-size:13px;color:#c8c8d8;}',
      '.cfol-toggle .box{width:22px;height:22px;border:2px solid #3a3a55;border-radius:5px;',
      'display:flex;align-items:center;justify-content:center;font-size:15px;color:#7cfc00;',
      'background:#0c0c16;flex:none;}',
      '.cfol-toggle.on .box{border-color:#7cfc00;}',
      '.cfol-row{display:flex;gap:8px;margin:10px 0;flex-wrap:wrap;}',
      '.cfol-btn{background:#b01828;border:none;border-radius:6px;color:#fff;font-family:monospace;',
      'font-size:13px;font-weight:bold;padding:11px 16px;cursor:pointer;letter-spacing:1px;}',
      '.cfol-btn.alt{background:#2a2a44;}',
      '.cfol-btn[disabled]{opacity:0.4;cursor:default;}',
      '.cfol-queue{font-size:13px;color:#9fdc9f;margin:8px 0;min-height:18px;}',
      '.cfol-queue.wait{color:#ffd700;}',
      '.cfol-status{min-height:16px;font-size:12px;color:#9fdc9f;margin:8px 0;white-space:pre-wrap;}',
      '.cfol-status.err{color:#ff8888;}',
      '.cfol-version{position:fixed;right:14px;bottom:10px;z-index:9001;',
      'font-size:12px;color:#8a8aa8;pointer-events:none;}',
      '.cfol-players{margin-top:6px;}',
      '.cfol-pl{display:flex;align-items:center;gap:8px;padding:6px 2px;font-size:13px;',
      'border-bottom:1px solid #1a1a2a;}',
      '.cfol-pl .nm{color:#ffd700;font-weight:bold;min-width:110px;}',
      '.cfol-pl .mmr{color:#7ec8ff;min-width:80px;}',
      '.cfol-pl .st{color:#8888a8;flex:1;font-size:11px;}',
      '.cfol-hint{color:#70708a;font-size:11px;margin-top:10px;line-height:1.5;}',
      '.cfol-fnd{display:flex;align-items:center;gap:8px;padding:5px 2px;font-size:13px;',
      'border-bottom:1px solid #1a1a2a;}',
      '.cfol-fnd .nm{color:#ffd700;font-weight:bold;min-width:100px;}',
      '.cfol-fnd .mmr{color:#7ec8ff;min-width:70px;font-size:12px;}',
      '.cfol-fnd .dot{width:9px;height:9px;border-radius:50%;background:#555;flex:none;}',
      '.cfol-fnd .dot.on{background:#7cfc00;}',
      '.cfol-fnd .st{color:#8888a8;flex:1;font-size:11px;}',
      '.cfol-chat{max-height:200px;overflow-y:auto;border:1px solid #2a2a40;border-radius:6px;',
      'background:#0c0c16;padding:8px 10px;margin:6px 0;font-size:13px;line-height:1.5;}',
      '.cfol-chat .m{margin:2px 0;color:#d8d8e8;word-wrap:break-word;}',
      '.cfol-chat .m b{color:#7ec8ff;}',
      '.cfol-mic-meter{height:8px;background:#0c0c16;border:1px solid #3a3a55;border-radius:4px;',
      'overflow:hidden;margin:6px 0;}',
      '.cfol-mic-meter>i{display:block;height:100%;background:#7cfc00;width:0%;}',
      '.cfol-range{width:100%;margin:6px 0;accent-color:#b01828;}',
      '.cfol-input{width:100%;box-sizing:border-box;background:#0c0c16;border:1px solid #3a3a55;',
      'border-radius:6px;color:#fff;font-family:monospace;font-size:16px;padding:11px 10px;',
      'outline:none;touch-action:manipulation;-webkit-appearance:none;appearance:none;margin:6px 0;}',
      '.cfol-input:focus{border-color:#b01828;}',
      '.cfol-label{color:#8888a8;font-size:12px;margin-top:8px;}',
      '.cfol-vkb{margin-top:12px;border-top:1px solid #2a2a40;padding-top:10px;}',
      '.cfol-vkb-row{display:flex;gap:5px;margin:5px 0;justify-content:center;flex-wrap:wrap;}',
      '.cfol-vkb-key{min-width:32px;padding:12px 6px;background:#2a2a44;border:1px solid #3a3a55;',
      'border-radius:6px;color:#e8e8f0;font-family:monospace;font-size:16px;touch-action:manipulation;',
      '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;cursor:pointer;}',
      '.cfol-vkb-key.wide{min-width:72px;}',
      '.cfol-vkb-key.alt{background:#3a3a5c;}',
      '.cfol-vkb-key:active{background:#b01828;}',
      '.cfol-focus{outline:3px solid #ffd700;outline-offset:2px;}',
      '.cfol-prompt{text-align:center;}',
      '.cfol-prompt .vs{font-size:15px;margin:10px 0;line-height:1.8;}',
      '.cfol-toast{position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:9500;',
      'background:#b01828;color:#fff;font-family:monospace;font-weight:bold;font-size:15px;',
      'padding:12px 22px;border-radius:8px;box-shadow:0 4px 20px rgba(0,0,0,0.6);',
      'transition:opacity 0.5s;pointer-events:none;}'
    ].join('\n');
    document.head.appendChild(st);
    root = el('div');
    root.id = 'cfol-root';
    root.hidden = true;
    root.addEventListener('keydown', onOverlayKeydown);
    root.addEventListener('keyup', function (e) { e.stopPropagation(); });
    document.body.appendChild(root);
    return root;
  }

  /* ---------------------- навигация (геймпад + клавиатура) ----------------------
   * Все интерактивные элементы размечаются data-nav. Пространственная
   * навигация: стрелка двигает фокус к ближайшему элементу в этом направлении.
   * Когда фокус на поле ввода — влево/вправо двигают текстовый курсор.
   * Геймпад опрашивается в своём rAF-цикле (MK.Input.state), клавиатура —
   * через keydown на оверлее (MK.Input её не видит из-за stopPropagation). */
  let navIndex = 0;
  let navLoopId = null;
  const navPrev = {};
  function navNodes() {
    if (!root || root.hidden) return [];
    return [].slice.call(root.querySelectorAll('[data-nav]')).filter(function (e) {
      return !e.disabled && e.offsetParent !== null;
    });
  }
  function setNavIndex(i) {
    const nodes = navNodes();
    if (!nodes.length) return;
    navIndex = Math.max(0, Math.min(nodes.length - 1, i));
    nodes.forEach(function (e, k) { e.classList.toggle('cfol-focus', k === navIndex); });
  }
  function navFocusFirst() {
    navIndex = 0;
    setNavIndex(0);
    const nodes = navNodes();
    if (nodes[0] && nodes[0].scrollIntoView) {
      try { nodes[0].scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) { }
    }
  }
  function navActivate() {
    const nodes = navNodes();
    const e = nodes[navIndex];
    if (!e) return;
    if (e.tagName === 'INPUT') { e.focus(); }
    else if (typeof e.click === 'function') { e.click(); }
  }
  function navMove(dir) {
    const nodes = navNodes();
    if (!nodes.length) return;
    const cur = nodes[navIndex] || nodes[0];
    if (cur.tagName === 'INPUT' && (dir === 'left' || dir === 'right')) {
      vkbMoveCaret(cur, dir === 'left' ? -1 : 1);
      return;
    }
    const cr = cur.getBoundingClientRect();
    const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
    let best = -1, bestScore = Infinity;
    nodes.forEach(function (node, i) {
      if (node === cur) return;
      const r = node.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const dx = x - cx, dy = y - cy;
      let primary, cross;
      if (dir === 'left') { if (dx >= -6) return; primary = -dx; cross = Math.abs(dy); }
      else if (dir === 'right') { if (dx <= 6) return; primary = dx; cross = Math.abs(dy); }
      else if (dir === 'up') { if (dy >= -6) return; primary = -dy; cross = Math.abs(dx); }
      else { if (dy <= 6) return; primary = dy; cross = Math.abs(dx); }
      const score = primary + cross * 2.5;
      if (score < bestScore) { bestScore = score; best = i; }
    });
    if (best >= 0) {
      setNavIndex(best);
      const f = navNodes()[best];
      if (f && f.scrollIntoView) {
        try { f.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { }
      }
    }
  }
  function onOverlayKeydown(e) {
    e.stopPropagation();
    const t = e.target;
    const inInput = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
    if (inInput) {
      if (e.key === 'Enter') { e.preventDefault(); navActivate(); }
      return;
    }
    const k = e.key;
    if (k === 'ArrowDown') { e.preventDefault(); navMove('down'); }
    else if (k === 'ArrowUp') { e.preventDefault(); navMove('up'); }
    else if (k === 'ArrowLeft') { e.preventDefault(); navMove('left'); }
    else if (k === 'ArrowRight') { e.preventDefault(); navMove('right'); }
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); navActivate(); }
    else if (k === 'Escape') { e.preventDefault(); close_(); }
  }
  function startNavLoop() {
    if (navLoopId) return;
    const step = function () {
      if (!root || root.hidden) { navLoopId = null; return; }
      const s1 = (MK.Input && MK.Input.state && MK.Input.state.p1) || {};
      const s2 = (MK.Input && MK.Input.state && MK.Input.state.p2) || {};
      const s = {
        down: !!(s1.down || s2.down), up: !!(s1.up || s2.up),
        left: !!(s1.left || s2.left), right: !!(s1.right || s2.right),
        armLo: !!(s1.armLo || s2.armLo), throw: !!(s1.throw || s2.throw),
        throwForward: !!(s1.throwForward || s2.throwForward),
        super: !!(s1.super || s2.super)
      };
      const pad = (MK.Input && MK.Input.padPressed) || {};
      const pad2 = (MK.Input && MK.Input.padPressedP2) || {};
      const edge = function (key, val) {
        const e = val && !navPrev[key];
        navPrev[key] = !!val;
        return e;
      };
      /* Оба пада равноправны; за кадр — один шаг навигации (приоритет
         вниз->вверх->влево->вправо, как и раньше). */
      if (edge('down', s.down)) navMove('down');
      else if (edge('up', s.up)) navMove('up');
      else if (edge('left', s.left)) navMove('left');
      else if (edge('right', s.right)) navMove('right');
      if (edge('ok', s.armLo || s.throw || s.throwForward || s.super)) navActivate();
      if (edge('back', pad.padBack || pad2.padBack)) close_();
      navLoopId = requestAnimationFrame(step);
    };
    navLoopId = requestAnimationFrame(step);
  }
  function stopNavLoop() {
    if (navLoopId) { cancelAnimationFrame(navLoopId); navLoopId = null; }
    for (const k in navPrev) navPrev[k] = false;
  }

  /* ------------------------------ тост ------------------------------ */
  function toast(text, ms) {
    const t = el('div', 'cfol-toast', text);
    document.body.appendChild(t);
    setTimeout(function () {
      t.style.opacity = '0';
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 550);
    }, ms || 1600);
  }

  /* ------------------------------ панель ------------------------------ */
  function panel() {
    ensureDom();
    root.innerHTML = '';
    vkbBox = null;
    const page = el('div', 'cfol-page');
    root.appendChild(page);
    if (MK.VERSION) root.appendChild(el('div', 'cfol-version', 'v' + MK.VERSION));
    return page;
  }
  function header(p, titleText, acctText) {
    const h = el('div', 'cfol-head');
    h.appendChild(el('div', 't', titleText));
    if (acctText) h.appendChild(el('div', 'acct')).innerHTML = acctText;
    const close = el('button', 'cfol-close', '✕');
    close.title = 'Закрыть (Esc / на геймпаде — назад)';
    close.addEventListener('click', function () { close_(); });
    h.appendChild(close);
    p.appendChild(h);
    return h;
  }
  function close_() {
    if (root) root.hidden = true;
    if (statusPoll) { clearInterval(statusPoll); statusPoll = null; }
    if (queueTimer) { clearInterval(queueTimer); queueTimer = null; }
    if (friendsTimer) { clearInterval(friendsTimer); friendsTimer = null; }
    if (micMeterTimer) { clearInterval(micMeterTimer); micMeterTimer = null; }
    vkbBox = null;
    stopNavLoop();
  }
  function openAuth() {
    ensureDom();
    root.hidden = false;
    renderAuth();
    startNavLoop();
    navFocusFirst();
  }
  function openLobby() {
    ensureDom();
    root.hidden = false;
    startNavLoop();
    if (!session) { renderAuth(); navFocusFirst(); return; }
    connect();
    if (user) { renderOnline(); navFocusFirst(); return; }
    const p = panel();
    header(p, 'СЕТЕВАЯ ИГРА', 'загрузка…');
    api('/api/session', { token: session }).then(function (r) {
        if (r.status === 200 && r.json.ok) { user = r.json.user; renderOnline(); navFocusFirst(); }
        else { session = ''; lsSet(SESS_KEY, ''); renderAuth(); navFocusFirst(); }
      });
  }
  function isRegistered() { return !!user; }
  function setStatus(text, err) {
    const s = root && root.querySelector('.cfol-status');
    if (s) { s.textContent = text || ''; s.className = 'cfol-status' + (err ? ' err' : ''); }
  }

  /* ---------------------- экранная клавиатура (touch) ---------------------- */
  const VKB_LAYOUT = {
    en: ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
    ru: ['1234567890', 'йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю']
  };
  let vkbLang = 'en';
  let vkbTarget = null;
  let vkbBox = null;
  function isTouch() {
    return ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
  }
  /* Позиция курсора хранится на самом поле (_vc/_ve). Нативный selectionStart
     на мобильных может быть null — тогда используем своё значение (двигают ◀▶). */
  function vkbSync(inp) {
    const ss = inp.selectionStart, se = inp.selectionEnd;
    if (ss != null) { inp._vc = ss; inp._ve = (se == null ? ss : se); }
    else if (typeof inp._vc !== 'number') {
      const v = inp.value || '';
      inp._vc = v.length; inp._ve = v.length;
    }
  }
  function vkbCaret(inp) {
    if (!inp) return [0, 0];
    vkbSync(inp);
    return [inp._vc, inp._ve];
  }
  function vkbSetCaret(inp, a, b) {
    inp._vc = a; inp._ve = (b == null ? a : b);
    try { inp.setSelectionRange(inp._vc, inp._ve); } catch (err) { }
  }
  function vkbInsert(inp, ch) {
    if (!inp) return;
    const se = vkbCaret(inp);
    const v = inp.value || '';
    const pos = se[0] + ch.length;
    inp.value = v.slice(0, se[0]) + ch + v.slice(se[1]);
    inp.focus();
    vkbSetCaret(inp, pos);
  }
  function vkbBackspace(inp) {
    if (!inp) return;
    const se = vkbCaret(inp);
    const v = inp.value || '';
    let pos;
    if (se[0] !== se[1]) {
      inp.value = v.slice(0, se[0]) + v.slice(se[1]);
      pos = se[0];
    } else if (se[0] > 0) {
      inp.value = v.slice(0, se[0] - 1) + v.slice(se[0]);
      pos = se[0] - 1;
    } else return;
    inp.focus();
    vkbSetCaret(inp, pos);
  }
  function vkbMoveCaret(inp, delta) {
    if (!inp) return;
    const se = vkbCaret(inp);
    const v = inp.value || '';
    let pos;
    if (se[0] !== se[1]) pos = (delta < 0 ? se[0] : se[1]);
    else pos = Math.max(0, Math.min(v.length, se[0] + delta));
    inp.focus();
    vkbSetCaret(inp, pos);
  }
  /* Клавиша: touchstart с preventDefault — одно нажатие = один символ.
     click — запасной путь для мыши/геймпадра с дедупликацией. */
  function vkbKey(label, cls, handler, repeatable) {
    const b = el('button', 'cfol-vkb-key' + (cls ? ' ' + cls : ''), label);
    b.setAttribute('data-nav', '1');
    let lastTouch = 0, repDelay = null, repInt = null;
    const stopRep = function () {
      if (repDelay) { clearTimeout(repDelay); repDelay = null; }
      if (repInt) { clearInterval(repInt); repInt = null; }
    };
    b.addEventListener('touchstart', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      lastTouch = Date.now();
      handler();
      if (repeatable) repDelay = setTimeout(function () { repInt = setInterval(handler, 70); }, 450);
    }, { passive: false });
    b.addEventListener('touchend', stopRep);
    b.addEventListener('touchcancel', stopRep);
    b.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (Date.now() - lastTouch < 700) return;
      handler();
    });
    return b;
  }
  function buildVkb(inputs) {
    const box = el('div', 'cfol-vkb');
    vkbBox = box;
    const renderKeys = function () {
      box.innerHTML = '';
      const rows = VKB_LAYOUT[vkbLang];
      for (let r = 0; r < rows.length; r++) {
        const row = el('div', 'cfol-vkb-row');
        const chars = rows[r];
        for (let i = 0; i < chars.length; i++) {
          const ch = chars[i];
          row.appendChild(vkbKey(ch, '', function () { vkbInsert(vkbTarget, ch); }));
        }
        box.appendChild(row);
      }
      const r5 = el('div', 'cfol-vkb-row');
      r5.appendChild(vkbKey('@', '', function () { vkbInsert(vkbTarget, '@'); }));
      r5.appendChild(vkbKey('.', '', function () { vkbInsert(vkbTarget, '.'); }));
      r5.appendChild(vkbKey('_', '', function () { vkbInsert(vkbTarget, '_'); }));
      r5.appendChild(vkbKey('-', '', function () { vkbInsert(vkbTarget, '-'); }));
      r5.appendChild(vkbKey('⎵', 'wide', function () { vkbInsert(vkbTarget, ' '); }));
      r5.appendChild(vkbKey('ВСТАВИТЬ', 'alt wide', function () {
        const inp = vkbTarget;
        if (!inp) return;
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(function (txt) {
            if (txt) vkbInsert(inp, txt);
            else setStatus('буфер обмена пуст');
          }).catch(function () { setStatus('нет доступа к буферу обмена'); });
        } else setStatus('буфер обмена недоступен (нужен https)');
      }));
      box.appendChild(r5);
      const r6 = el('div', 'cfol-vkb-row');
      r6.appendChild(vkbKey('◀', 'alt', function () { vkbMoveCaret(vkbTarget, -1); }, true));
      r6.appendChild(vkbKey('⌫', 'alt wide', function () { vkbBackspace(vkbTarget); }, true));
      r6.appendChild(vkbKey('▶', 'alt', function () { vkbMoveCaret(vkbTarget, 1); }, true));
      r6.appendChild(vkbKey('ОЧ', 'alt', function () {
        const inp = vkbTarget || inputs[0];
        inp.value = '';
        vkbSetCaret(inp, 0);
      }));
      r6.appendChild(vkbKey(vkbLang === 'en' ? 'РУС' : 'ENG', 'alt', function () {
        vkbLang = vkbLang === 'en' ? 'ru' : 'en';
        renderKeys();
      }));
      box.appendChild(r6);
    };
    renderKeys();
    return box;
  }
  /* Поля ввода лобби (ник друга, чат) используют ту же экранную клавиатуру. */
  function attachVkb(inp) {
    inp.addEventListener('focus', function () {
      vkbTarget = inp;
      vkbSync(inp);
      if (vkbBox) vkbBox.hidden = false;
    });
    inp.addEventListener('select', function () { vkbSync(inp); });
    inp.addEventListener('pointerup', function () {
      setTimeout(function () { inp.focus(); vkbSync(inp); }, 0);
    });
    inp.addEventListener('touchend', function () {
      setTimeout(function () { inp.focus(); vkbSync(inp); }, 0);
    });
  }

  /* ------------------------------ авторизация ------------------------------ */
  function renderAuth() {
    const p = panel();
    header(p, 'СЕТЕВАЯ ИГРА', 'вход по почте — письмо с кнопкой подтверждения');
    p.appendChild(el('div', 'cfol-label', 'ПОЧТА'));
    const email = el('input', 'cfol-input');
    email.placeholder = 'name@madmentat.ru';
    email.type = 'text';
    email.autocomplete = 'off';
    email.autocapitalize = 'none';
    email.spellcheck = false;
    email.enterKeyHint = 'next';
    email.setAttribute('data-nav', '1');
    p.appendChild(email);
    p.appendChild(el('div', 'cfol-label', 'НИКНЕЙМ'));
    const nick = el('input', 'cfol-input');
    nick.placeholder = '3–32 символа';
    nick.maxLength = 32;
    nick.autocomplete = 'off';
    nick.spellcheck = false;
    nick.enterKeyHint = 'done';
    nick.setAttribute('data-nav', '1');
    p.appendChild(nick);
    const touch = isTouch();
    if (touch) { email.inputMode = 'none'; nick.inputMode = 'none'; }
    [email, nick].forEach(function (inp) {
      inp.addEventListener('focus', function () {
        vkbTarget = inp;
        vkbSync(inp);
        if (vkbBox) vkbBox.hidden = false;
      });
      inp.addEventListener('select', function () { vkbSync(inp); });
      inp.addEventListener('pointerup', function () {
        setTimeout(function () { inp.focus(); vkbSync(inp); }, 0);
      });
      inp.addEventListener('touchend', function () {
        setTimeout(function () { inp.focus(); vkbSync(inp); }, 0);
      });
    });
    if (touch) {
      const vkb = buildVkb([email, nick]);
      vkbTarget = email;
      vkbSync(email);
      p.appendChild(vkb);
    }
    const row = el('div', 'cfol-row');
    const btn = el('button', 'cfol-btn', 'ВОЙТИ ПО ПОЧТЕ');
    btn.setAttribute('data-nav', '1');
    row.appendChild(btn);
    p.appendChild(row);
    const st = el('div', 'cfol-status');
    p.appendChild(st);
    p.appendChild(el('div', 'cfol-hint',
      'Паролей нет: письмо с кнопкой приходит на указанную почту. После подтверждения ' +
      'откроется лобби — случайные и рейтинговые бои, MMR.'));
    btn.addEventListener('click', function () {
      const em = email.value.trim(), nk = nick.value.trim();
      if (!em || em.indexOf('@') < 0) { setStatus('укажите корректную почту', true); return; }
      if (!nk || nk.length < 3) { setStatus('никнейм — минимум 3 символа', true); return; }
      btn.disabled = true;
      setStatus('отправляю письмо…');
      api('/api/auth/request', { email: em, nickname: nk, clientId: clientId() }).then(function (r) {
        btn.disabled = false;
        if (r.status === 200 && r.json.ok) {
          setStatus('письмо отправлено на ' + em + '.\nНажмите кнопку в письме — эта вкладка подключится сама.');
          if (statusPoll) clearInterval(statusPoll);
          statusPoll = setInterval(function () {
            api('/api/auth/poll', { clientId: clientId() }).then(function (q) {
              if (q.status === 200 && q.json.status === 'confirmed') {
                session = q.json.token;
                lsSet(SESS_KEY, session);
                clearInterval(statusPoll); statusPoll = null;
                api('/api/session', { token: session }).then(function (s) {
                  if (s.status === 200 && s.json.ok) { user = s.json.user; connect(); renderOnline(); navFocusFirst(); }
                });
              }
            });
          }, 2500);
        } else if (r.json.error === 'nickname_taken') setStatus('этот никнейм уже занят', true);
        else if (r.json.error === 'cooldown') setStatus('письмо только что отправлено, подождите ' + (r.json.retryIn || 60) + ' с', true);
        else if (r.json.error === 'mail_rejected') setStatus('почтовый сервер не принял адрес: ' + (r.json.detail || ''), true);
        else setStatus('ошибка: ' + (r.json.error || r.status), true);
      });
    });
  }

  /* ------------------------------ выбор бойца ------------------------------ */
  function charList() {
    return (MK.CHARACTERS || []);
  }
  function renderCharSelect(p) {
    const sec = el('div', 'cfol-sec');
    sec.appendChild(el('div', 'h', 'ВЫБОР БОЙЦА'));
    const grid = el('div', 'cfol-chars');
    charList().forEach(function (c) {
      const card = el('div', 'cfol-char' + (c.id === onlineCharId ? ' sel' : ''));
      card.setAttribute('data-nav', '1');
      card.setAttribute('data-char', c.id);
      const img = el('img');
      img.src = MK.Sprites.portraitUrl(c.id,onlineLook ?? 0);
      img.alt = c.name;
      img.addEventListener('error', function () { img.style.display = 'none'; });
      card.appendChild(img);
      card.appendChild(el('div', 'nm', c.name));
      card.addEventListener('click', function () { selectChar(c.id); });
      grid.appendChild(card);
    });
    sec.appendChild(grid);
    const look = el('button', 'cfol-btn alt cfol-look');
    look.setAttribute('data-nav','1');
    look.addEventListener('click', () => {
      onlineLook = onlineLook===null ? 0 : onlineLook===0 ? 1 : null;
      lsSet(LOOK_KEY,onlineLook===null ? '0' : String(onlineLook+1));
      updateOnlineLook(sec);
    });
    sec.appendChild(look);
    updateOnlineLook(sec);
    p.appendChild(sec);
  }
  function updateOnlineLook(parent) {
    const look = parent.querySelector('.cfol-look');
    if (!look) return;
    const style=MK.Sprites.appearance(onlineCharId,onlineLook ?? 0);
    look.hidden=!style;
    if (!style) return;
    look.textContent='Облик · '+(onlineLook===null ? 'Авто' : style.name);
    const image=parent.querySelector('.cfol-char.sel img');
    if (image) image.src=MK.Sprites.portraitUrl(onlineCharId,onlineLook ?? 0);
  }
  function selectChar(id) {
    onlineCharId = id;
    lsSet(CHAR_KEY, id);
    const cards = root.querySelectorAll('.cfol-char');
    for (let i = 0; i < cards.length; i++) {
      cards[i].classList.toggle('sel', cards[i].getAttribute('data-char') === id);
    }
    updateOnlineLook(root);
  }

  /* ------------------------------ лобби (полноэкранная страница) ------------------------------ */
  let mode = lsGet('crimsonFury.onlineMode', 'casual') === 'ranked' ? 'ranked' : 'casual';
  function renderOnline() {
    lobbyRefreshers.length = 0;
    const p = panel();
    const acct = user
      ? (user.nickname + ' · MMR <b>' + user.mmr + '</b> · ' + user.wins + 'П/' + user.losses + 'Л' +
        (wsConnected ? '' : ' · <b style="color:#ff8888">НЕТ СВЯЗИ</b>'))
      : 'загрузка…';
    header(p, 'СЕТЕВАЯ ИГРА', acct);

    renderCharSelect(p);

    /* режим */
    const modeSec = el('div', 'cfol-sec');
    modeSec.appendChild(el('div', 'h', 'РЕЖИМ БОЯ'));
    const modes = el('div', 'cfol-modes');
    const mCasual = el('div', 'cfol-mode' + (mode === 'casual' ? ' sel' : ''));
    mCasual.setAttribute('data-nav', '1');
    mCasual.appendChild(el('div', 'mt', 'СЛУЧАЙНЫЙ БОЙ'));
    mCasual.appendChild(el('div', 'md', 'без изменения MMR'));
    const mRanked = el('div', 'cfol-mode' + (mode === 'ranked' ? ' sel' : ''));
    mRanked.setAttribute('data-nav', '1');
    mRanked.appendChild(el('div', 'mt', 'РЕЙТИНГОВЫЙ БОЙ'));
    mRanked.appendChild(el('div', 'md', 'MMR (Elo), подбор по рейтингу'));
    function setMode(m) {
      mode = m; lsSet('crimsonFury.onlineMode', m);
      mCasual.classList.toggle('sel', m === 'casual');
      mRanked.classList.toggle('sel', m === 'ranked');
      refreshQueue();
    }
    mCasual.addEventListener('click', function () { setMode('casual'); });
    mRanked.addEventListener('click', function () { setMode('ranked'); });
    modes.appendChild(mCasual); modes.appendChild(mRanked);
    modeSec.appendChild(modes);

    /* авто-вход */
    const tg = el('div', 'cfol-toggle' + (autoJoin ? ' on' : ''));
    tg.setAttribute('data-nav', '1');
    tg.appendChild(el('div', 'box', autoJoin ? '✓' : ''));
    tg.appendChild(el('span', null, 'ВСТУПАТЬ СРАЗУ, КАК НАЙДЁТ СОПЕРНИК'));
    tg.addEventListener('click', function () {
      autoJoin = !autoJoin;
      lsSet(AUTO_KEY, autoJoin ? '1' : '0');
      tg.classList.toggle('on', autoJoin);
      tg.querySelector('.box').textContent = autoJoin ? '✓' : '';
    });
    modeSec.appendChild(tg);

    /* очередь */
    const qRow = el('div', 'cfol-row');
    const bQueue = el('button', 'cfol-btn', 'ВСТАТЬ В ОЧЕРЕДЬ');
    bQueue.setAttribute('data-nav', '1');
    const bCancel = el('button', 'cfol-btn alt', 'ОТМИНА');
    bCancel.setAttribute('data-nav', '1');
    bCancel.hidden = true;
    qRow.appendChild(bQueue); qRow.appendChild(bCancel);
    modeSec.appendChild(qRow);
    const qStatus = el('div', 'cfol-queue');
    modeSec.appendChild(qStatus);
    modeSec.appendChild(el('div', 'cfol-hint',
      'С состоянием «в очереди» можно закрыть эту страницу и уйти в локальный бой — ' +
      'когда найдётся соперник, бой прервётся и начнётся сетевой (при включённом авто-входе).'));
    p.appendChild(modeSec);

    renderFriends(p);

    /* список игроков */
    const plSec = el('div', 'cfol-sec');
    plSec.appendChild(el('div', 'h', 'ИГРОКИ ОНЛАЙН'));
    const plList = el('div', 'cfol-players');
    plSec.appendChild(plList);
    p.appendChild(plSec);

    renderChat(p);
    renderMic(p);

    if (isTouch()) {
      const vkbInputs = [].slice.call(p.querySelectorAll('input.cfol-input'));
      if (vkbInputs.length) {
        const vkb = buildVkb(vkbInputs);
        vkb.hidden = true;
        p.appendChild(vkb);
      }
    }

    function fmtWait(sec) {
      const m = Math.floor(sec / 60), s = sec % 60;
      return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    }
    function refreshQueue() {
      const queued = !!queueMode;
      bCancel.hidden = !queued;
      bQueue.disabled = queued || !wsConnected;
      bQueue.textContent = queued ? 'ПОИСК СОПЕРНИКА…' : 'ВСТАТЬ В ОЧЕРЕДЬ (' + (mode === 'ranked' ? 'рейтинг' : 'случайный') + ')';
      if (queued) {
        qStatus.className = 'cfol-queue wait';
        const waited = Math.floor((Date.now() - queueSince) / 1000);
        qStatus.textContent = 'поиск ' + fmtWait(waited) + ' · в очереди: ' +
          lobbyPlayers.filter(function (pl) { return pl.status === 'queued'; }).length;
      } else {
        qStatus.className = 'cfol-queue';
        qStatus.textContent = wsConnected ? '' : 'соединение с сервером…';
      }
    }
    function refreshMe() {
      if (!user) return;
      const h = p.querySelector('.cfol-head .acct');
      if (h) h.innerHTML = user.nickname + ' · MMR <b>' + user.mmr + '</b> · ' + user.wins + 'П/' + user.losses + 'Л' +
        (wsConnected ? '' : ' · <b style="color:#ff8888">НЕТ СВЯЗИ</b>');
    }
    function refreshList() {
      plList.innerHTML = '';
      if (!lobbyPlayers.length) {
        plList.appendChild(el('div', 'cfol-pl', 'пока никого нет — подождите или позовите друга'));
        return;
      }
      lobbyPlayers.forEach(function (pl) {
        const rowEl = el('div', 'cfol-pl');
        rowEl.appendChild(el('span', 'nm', pl.nickname));
        rowEl.appendChild(el('span', 'mmr', 'MMR ' + pl.mmr));
        rowEl.appendChild(el('span', 'st',
          pl.clientId === (user && user.cid) ? 'это вы' :
          pl.banned ? 'забанен' :
          pl.status === 'ingame' ? 'в бою' : pl.status === 'queued' ? 'в поиске' : 'в лобби'));
        if (user && pl.clientId !== user.cid && pl.status === 'idle' && !queueMode) {
          const b = el('button', 'cfol-btn alt', 'вызов');
          b.setAttribute('data-nav', '1');
          b.addEventListener('click', function () {
            if (ws) ws.send(JSON.stringify({ t: 'challenge', to: pl.clientId, ...charChoice() }));
          });
          rowEl.appendChild(b);
        }
        if (iAmMod && user && pl.clientId !== user.cid) {
          const bBan = el('button', 'cfol-btn alt', pl.banned ? 'разбан' : 'бан');
          bBan.setAttribute('data-nav', '1');
          let armed = false, armTimer = null;
          bBan.addEventListener('click', function () {
            if (!armed) {
              armed = true;
              bBan.textContent = pl.banned ? 'точно?' : 'бан?';
              if (armTimer) clearTimeout(armTimer);
              armTimer = setTimeout(function () {
                armed = false;
                bBan.textContent = pl.banned ? 'разбан' : 'бан';
              }, 3000);
              return;
            }
            armed = false;
            if (armTimer) clearTimeout(armTimer);
            api('/api/bans', { token: session, action: pl.banned ? 'unban' : 'ban', id: pl.userId })
              .then(function (r) {
                if (r.status === 200 && r.json.ok) {
                  toast((pl.banned ? 'разбанен: ' : 'забанен: ') + pl.nickname, 2000);
                  refreshLobbySafe();
                } else toast('ошибка: ' + (r.json.error || r.status), 2000);
              });
          });
          rowEl.appendChild(bBan);
        }
        plList.appendChild(rowEl);
      });
    }
    function refreshAll() {
      refreshQueue(); refreshMe(); refreshList();
      if (Date.now() - friendsFetchAt > 3000) refreshFriends();
      if (pendingChallenge) renderChallenge(p);
      if (matchPrompt) renderMatchPrompt(p);
    }
    bQueue.addEventListener('click', function () {
      if (!ws || ws.readyState !== 1) { setStatus('нет соединения'); return; }
      queueMode = mode;
      queueSince = Date.now();
      ws.send(JSON.stringify({ t: 'queue', mode: mode, ...charChoice() }));
      if (queueTimer) clearInterval(queueTimer);
      queueTimer = setInterval(refreshQueue, 1000);
      refreshAll();
    });
    bCancel.addEventListener('click', function () {
      queueMode = null;
      if (queueTimer) { clearInterval(queueTimer); queueTimer = null; }
      if (ws) ws.send(JSON.stringify({ t: 'queue_cancel' }));
      refreshAll();
    });
    lobbyRefreshers.push(refreshAll);
    if (queueMode && !queueTimer) queueTimer = setInterval(refreshQueue, 1000);
    if (!friendsTimer) friendsTimer = setInterval(function () { refreshFriends(); }, 15000);
    refreshAll();
  }
  const lobbyRefreshers = [];

  /* ------------------------------ друзья ------------------------------ */
  function renderFriends(p) {
    const sec = el('div', 'cfol-sec');
    sec.appendChild(el('div', 'h', 'ДРУЗЬЯ'));
    const addRow = el('div', 'cfol-row');
    const nickInp = el('input', 'cfol-input');
    nickInp.placeholder = 'никнейм друга';
    nickInp.style.flex = '1';
    nickInp.setAttribute('data-nav', '1');
    attachVkb(nickInp);
    const bAdd = el('button', 'cfol-btn', 'ДОБАВИТЬ');
    bAdd.setAttribute('data-nav', '1');
    addRow.appendChild(nickInp);
    addRow.appendChild(bAdd);
    sec.appendChild(addRow);
    const list = el('div', 'cfol-players');
    list.id = 'cfol-friends-list';
    sec.appendChild(list);
    sec.appendChild(el('div', 'cfol-hint',
      'Добавьте друга по никнейму — он появится в списке, и его можно будет вызвать в бой. ' +
      'Заявки в обе стороны скрещиваются автоматически.'));
    p.appendChild(sec);
    bAdd.addEventListener('click', function () {
      const nk = nickInp.value.trim();
      if (!nk) return;
      bAdd.disabled = true;
      api('/api/friends', { token: session, action: 'add', nick: nk }).then(function (r) {
        bAdd.disabled = false;
        if (r.status === 200 && r.json.ok) {
          nickInp.value = '';
          toast(r.json.result === 'accepted' ? 'дружба подтверждена'
            : r.json.result === 'sent' ? 'заявка отправлена'
            : r.json.result === 'already' ? 'уже в друзьях'
            : 'заявка уже отправлена', 2000);
        } else if (r.json.error === 'not_found') toast('игрок с таким ником не найден', 2200);
        else if (r.json.error === 'self') toast('это вы', 1500);
        else toast('ошибка: ' + (r.json.error || r.status), 2200);
        refreshFriends();
      });
    });
    refreshFriends();
  }
  function refreshFriends() {
    if (!session) return;
    friendsFetchAt = Date.now();
    api('/api/friends?token=' + encodeURIComponent(session)).then(function (r) {
      if (r.status !== 200 || !r.json.ok) return;
      friendsData = r.json;
      const list = root && root.querySelector('#cfol-friends-list');
      if (!list) return;
      list.innerHTML = '';
      (friendsData.incoming || []).forEach(function (f) {
        const rowEl = el('div', 'cfol-fnd');
        rowEl.appendChild(el('span', 'nm', f.nickname));
        rowEl.appendChild(el('span', 'st', 'ждёт вашего ответа'));
        const yes = el('button', 'cfol-btn', 'принять');
        yes.setAttribute('data-nav', '1');
        yes.addEventListener('click', function () { friendsAction('accept', f.id); });
        const no = el('button', 'cfol-btn alt', '×');
        no.setAttribute('data-nav', '1');
        no.title = 'отклонить';
        no.addEventListener('click', function () { friendsAction('decline', f.id); });
        rowEl.appendChild(yes);
        rowEl.appendChild(no);
        list.appendChild(rowEl);
      });
      (friendsData.friends || []).forEach(function (f) {
        const pl = lobbyPlayers.filter(function (x) { return f.clientId && x.clientId === f.clientId; })[0];
        const online = !!pl || !!f.online;
        const rowEl = el('div', 'cfol-fnd');
        rowEl.appendChild(el('span', 'dot' + (online ? ' on' : '')));
        rowEl.appendChild(el('span', 'nm', f.nickname));
        rowEl.appendChild(el('span', 'mmr', 'MMR ' + f.mmr));
        rowEl.appendChild(el('span', 'st',
          f.banned ? 'забанен' : online ? (pl && pl.status === 'ingame' ? 'в бою' : 'онлайн') : 'офлайн'));
        if (online && !f.banned && f.clientId) {
          const b = el('button', 'cfol-btn alt', 'вызов');
          b.setAttribute('data-nav', '1');
          b.addEventListener('click', function () {
            if (!ws || ws.readyState !== 1) { toast('нет соединения', 1500); return; }
            ws.send(JSON.stringify({ t: 'challenge', to: f.clientId, ...charChoice() }));
            toast('вызов отправлен: ' + f.nickname, 1500);
          });
          rowEl.appendChild(b);
        }
        const rm = el('button', 'cfol-btn alt', 'убрать');
        rm.setAttribute('data-nav', '1');
        rm.addEventListener('click', function () { friendsAction('remove', f.id); });
        rowEl.appendChild(rm);
        list.appendChild(rowEl);
      });
      (friendsData.outgoing || []).forEach(function (f) {
        const rowEl = el('div', 'cfol-fnd');
        rowEl.appendChild(el('span', 'nm', f.nickname));
        rowEl.appendChild(el('span', 'st', 'заявка отправлена — ждёт ответа'));
        list.appendChild(rowEl);
      });
      const total = (friendsData.incoming || []).length + (friendsData.friends || []).length +
        (friendsData.outgoing || []).length;
      if (!total) list.appendChild(el('div', 'cfol-pl', 'список пуст — добавьте друга по никнейму'));
    });
  }
  function friendsAction(action, id) {
    api('/api/friends', { token: session, action: action, id: id }).then(function () {
      refreshFriends();
    });
  }

  /* ------------------------------ чат лобби ------------------------------ */
  function renderChat(p) {
    const sec = el('div', 'cfol-sec');
    sec.appendChild(el('div', 'h', 'ЧАТ'));
    const list = el('div', 'cfol-chat');
    list.id = 'cfol-chat-list';
    sec.appendChild(list);
    const row = el('div', 'cfol-row');
    const inp = el('input', 'cfol-input');
    inp.placeholder = 'сообщение…';
    inp.maxLength = 200;
    inp.style.flex = '1';
    inp.setAttribute('data-nav', '1');
    attachVkb(inp);
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); sendChat(inp); }
    });
    const b = el('button', 'cfol-btn', 'ОТПРАВИТЬ');
    b.setAttribute('data-nav', '1');
    b.addEventListener('click', function () { sendChat(inp); });
    row.appendChild(inp);
    row.appendChild(b);
    sec.appendChild(row);
    p.appendChild(sec);
    chatListEl = list;
    drawChat();
  }
  function chatMsgEl(m) {
    const d = el('div', 'm');
    d.appendChild(el('b', null, m.nick + ': '));
    d.appendChild(document.createTextNode(m.text));
    return d;
  }
  function drawChat() {
    if (!chatListEl) return;
    chatListEl.innerHTML = '';
    chatMessages.forEach(function (m) { chatListEl.appendChild(chatMsgEl(m)); });
    chatListEl.scrollTop = chatListEl.scrollHeight;
  }
  function pushChat(m) {
    chatMessages.push(m);
    if (chatMessages.length > 120) chatMessages = chatMessages.slice(-100);
    if (!chatListEl) return;
    const nearBottom = chatListEl.scrollTop + chatListEl.clientHeight >= chatListEl.scrollHeight - 40;
    chatListEl.appendChild(chatMsgEl(m));
    if (nearBottom) chatListEl.scrollTop = chatListEl.scrollHeight;
  }
  function sendChat(inp) {
    const text = (inp.value || '').trim();
    if (!text) return;
    if (!ws || ws.readyState !== 1) { toast('нет соединения', 1500); return; }
    ws.send(JSON.stringify({ t: 'chat', text: text }));
    inp.value = '';
  }

  /* ------------------------------ микрофон (голос в бою) ------------------------------ */
  function toggleRow(label, on, onClick) {
    const tg = el('div', 'cfol-toggle' + (on ? ' on' : ''));
    tg.setAttribute('data-nav', '1');
    tg.appendChild(el('div', 'box', on ? '✓' : ''));
    tg.appendChild(el('span', null, label));
    tg.addEventListener('click', function () {
      const v = !tg.classList.contains('on');
      tg.classList.toggle('on', v);
      tg.querySelector('.box').textContent = v ? '✓' : '';
      onClick(v);
    });
    return tg;
  }
  function renderMic(p) {
    const sec = el('div', 'cfol-sec');
    sec.appendChild(el('div', 'h', 'МИКРОФОН (ГОЛОС В СЕТЕВОМ БОЮ)'));
    sec.appendChild(toggleRow('МИКРОФОН ВКЛЮЧЁН', micOn, function (v) {
      micOn = v;
      lsSet('crimsonFury.micOn', v ? '1' : '0');
      if (!v) micTeardown();
      else if (net) micSetup();
      updateMicUi();
    }));
    const modes = el('div', 'cfol-modes');
    const mAlways = el('div', 'cfol-mode' + (micMode === 'always' ? ' sel' : ''));
    mAlways.setAttribute('data-nav', '1');
    mAlways.appendChild(el('div', 'mt', 'СПЛОШЬ'));
    mAlways.appendChild(el('div', 'md', 'передаётся всё время боя'));
    const mPush = el('div', 'cfol-mode' + (micMode === 'push' ? ' sel' : ''));
    mPush.setAttribute('data-nav', '1');
    mPush.appendChild(el('div', 'mt', 'ПО ГОЛОСУ'));
    mPush.appendChild(el('div', 'md', 'передаётся только речь (VOX)'));
    function setMicMode(m) {
      micMode = m;
      lsSet('crimsonFury.micMode', m);
      mAlways.classList.toggle('sel', m === 'always');
      mPush.classList.toggle('sel', m === 'push');
      updateMicUi();
    }
    mAlways.addEventListener('click', function () { setMicMode('always'); });
    mPush.addEventListener('click', function () { setMicMode('push'); });
    modes.appendChild(mAlways);
    modes.appendChild(mPush);
    sec.appendChild(modes);
    const thLabel = el('div', 'cfol-label', 'ЧУВСТВИТЕЛЬНОСТЬ ПО ГОЛОСУ');
    thLabel.id = 'cfol-mic-thresh-label';
    sec.appendChild(thLabel);
    const range = el('input', 'cfol-range');
    range.type = 'range';
    range.min = '0.005'; range.max = '0.1'; range.step = '0.005';
    range.value = String(micThresh);
    range.id = 'cfol-mic-thresh';
    range.setAttribute('data-nav', '1');
    range.addEventListener('input', function () {
      micThresh = parseFloat(range.value) || 0.025;
      lsSet('crimsonFury.micThresh', String(micThresh));
    });
    sec.appendChild(range);
    sec.appendChild(toggleRow('АППАРАТНОЕ ШУМОПОДАВЛЕНИЕ (ЕСЛИ ПОДДЕРЖИВАЕТ УСТРОЙСТВО)', micHwNs, function (v) {
      micHwNs = v;
      lsSet('crimsonFury.micHwNs', v ? '1' : '0');
      if (micStream) {
        micTeardown();
        if (micOn && net) micSetup();
      }
    }));
    const meter = el('div', 'cfol-mic-meter');
    meter.id = 'cfol-mic-meter';
    meter.appendChild(el('i'));
    sec.appendChild(meter);
    const st = el('div', 'cfol-queue');
    st.id = 'cfol-mic-status';
    sec.appendChild(st);
    sec.appendChild(el('div', 'cfol-hint',
      'Голос работает во время сетевого боя — соперник слышит вас прямо в игре. ' +
      '«По голосу» отправляет только речь; порог настраивается ползунком. ' +
      'Шумоподавление/эхоподавление берутся из устройства, если оно их поддерживает.'));
    p.appendChild(sec);
    updateMicUi();
    if (!micMeterTimer) micMeterTimer = setInterval(updateMicUi, 250);
  }
  function updateMicUi() {
    const meter = root && root.querySelector('#cfol-mic-meter');
    if (meter && meter.firstChild) meter.firstChild.style.width = Math.min(100, Math.round(micLevel * 400)) + '%';
    const st = root && root.querySelector('#cfol-mic-status');
    if (st) {
      st.textContent = !micOn ? 'микрофон выключен'
        : !net ? 'включён — заработает в сетевом бою'
        : !micStream ? 'запрос доступа к микрофону…'
        : micMode === 'always' ? 'передаётся сплошняком'
        : micSpeaking ? 'идёт передача (речь)' : 'ожидание речи…';
    }
    const hide = micMode === 'push' ? '' : 'none';
    const th = root && root.querySelector('#cfol-mic-thresh-label');
    if (th) th.style.display = hide;
    const rg = root && root.querySelector('#cfol-mic-thresh');
    if (rg) rg.style.display = hide;
  }

  function micSetup() {
    if (micStream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast('микрофон недоступен в этом браузере', 2500);
      return;
    }
    navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: micHwNs,
        autoGainControl: true,
        channelCount: 1
      }
    }).then(function (stream) {
      micStream = stream;
      const AC = window.AudioContext || window.webkitAudioContext;
      micCtx = new AC();
      micSrcNode = micCtx.createMediaStreamSource(stream);
      micProc = micCtx.createScriptProcessor(2048, 1, 1);
      micGain = micCtx.createGain();
      micGain.gain.value = 0;
      micProc.onaudioprocess = function (e) {
        const input = e.inputBuffer.getChannelData(0);
        let sum = 0;
        for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
        const rms = Math.sqrt(sum / input.length);
        micLevel = micLevel * 0.7 + rms * 0.3;
        const now = performance.now();
        if (micMode === 'push') {
          if (rms > micThresh) { micSpeaking = true; micVoiceUntil = now + 700; }
          else if (now > micVoiceUntil) micSpeaking = false;
        }
        if (micOn && (micMode === 'always' || micSpeaking) && ws && ws.readyState === 1) {
          const buf = new Int16Array(input.length);
          for (let i = 0; i < input.length; i++) {
            let s = input[i];
            if (s > 1) s = 1; else if (s < -1) s = -1;
            buf[i] = (s * 32767) | 0;
          }
          try { ws.send(buf.buffer); } catch (e2) { /* noop */ }
        }
        e.outputBuffer.getChannelData(0).fill(0);
      };
      micSrcNode.connect(micProc);
      micProc.connect(micGain);
      micGain.connect(micCtx.destination);
      if (net) voiceStateSend(true);
      updateMicUi();
    }).catch(function (err) {
      toast('микрофон: ' + ((err && err.name) || 'нет доступа'), 2500);
      updateMicUi();
    });
  }
  function voiceStateSend(on) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({ t: on ? 'voice_on' : 'voice_off', rate: micCtx ? micCtx.sampleRate : 48000 }));
    }
  }
  function micTeardown() {
    voiceStateSend(false);
    if (micProc) { try { micProc.disconnect(); } catch (e) { /* noop */ } micProc.onaudioprocess = null; }
    if (micSrcNode) { try { micSrcNode.disconnect(); } catch (e) { /* noop */ } }
    if (micGain) { try { micGain.disconnect(); } catch (e) { /* noop */ } }
    if (micCtx) { try { micCtx.close(); } catch (e) { /* noop */ } }
    if (micStream) micStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { /* noop */ } });
    micStream = null; micCtx = null; micProc = null; micSrcNode = null; micGain = null;
    micSpeaking = false; micLevel = 0;
    updateMicUi();
  }
  /* Приём голосового чанка соперника: Int16 PCM → очередь с малым джиттер-буфером. */
  function voiceFeed(buf) {
    try {
      const i16 = new Int16Array(buf);
      if (!i16.length) return;
      if (!voiceCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        voiceCtx = new AC();
        voiceNextTime = 0;
      }
      if (voiceCtx.state === 'suspended') voiceCtx.resume();
      const f32 = new Float32Array(i16.length);
      for (let i = 0; i < i16.length; i++) f32[i] = i16[i] / 32768;
      const rate = peerRate || 48000;
      const b = voiceCtx.createBuffer(1, i16.length, rate);
      b.copyToChannel(f32, 0);
      const src = voiceCtx.createBufferSource();
      src.buffer = b;
      src.connect(voiceCtx.destination);
      const t = Math.max(voiceCtx.currentTime + 0.08, voiceNextTime);
      src.start(t);
      voiceNextTime = t + b.duration;
      if (voiceNextTime - voiceCtx.currentTime > 1.5) voiceNextTime = voiceCtx.currentTime + 0.3;
    } catch (e) { /* noop */ }
  }

  function renderChallenge(parent) {
    const c = pendingChallenge;
    let box = parent.querySelector('.cfol-ch');
    if (!box) {
      box = el('div', 'cfol-ch cfol-row cfol-sec');
      const target = parent.querySelector('.cfol-queue');
      parent.insertBefore(box, target ? target.parentNode.nextSibling : parent.firstChild);
    }
    box.innerHTML = '';
    box.appendChild(el('span', null, 'ВЫЗОВ от ' + c.nickname + ' (MMR ' + c.mmr + '): '));
    const yes = el('button', 'cfol-btn', 'принять');
    yes.setAttribute('data-nav', '1');
    yes.addEventListener('click', function () {
      if (ws) ws.send(JSON.stringify({ t: 'challenge_reply', to: c.from, accept: true, ...charChoice() }));
      pendingChallenge = null;
      const b = parent.querySelector('.cfol-ch'); if (b) b.remove();
    });
    const no = el('button', 'cfol-btn alt', 'отклонить');
    no.setAttribute('data-nav', '1');
    no.addEventListener('click', function () {
      if (ws) ws.send(JSON.stringify({ t: 'challenge_reply', to: c.from, accept: false }));
      pendingChallenge = null;
      const b = parent.querySelector('.cfol-ch'); if (b) b.remove();
    });
    box.appendChild(yes); box.appendChild(no);
  }

  /* приглашение в бой (когда авто-вход выключен) */
  function renderMatchPrompt(parent) {
    let box = parent.querySelector('.cfol-promptbox');
    if (!box) {
      box = el('div', 'cfol-promptbox cfol-sec cfol-prompt');
      parent.insertBefore(box, parent.querySelector('.cfol-players') ?
        parent.querySelector('.cfol-players').parentNode : parent.firstChild);
    }
    box.innerHTML = '';
    const m = matchPrompt;
    box.appendChild(el('div', 'h', 'СОПЕРНИК НАЙДЕН'));
    const vs = el('div', 'vs');
    vs.innerHTML = '<b style="color:#ffd700">' + (m.opponent ? m.opponent.nickname : '?') + '</b> (MMR ' +
      (m.opponent ? m.opponent.mmr : '?') + ')<br>режим: ' + (m.mode === 'ranked' ? 'рейтинговый' : 'случайный') +
      '<br>ваш боец: ' + charName(m.myChar) + ' · его боец: ' + charName(m.theirChar);
    box.appendChild(vs);
    const row = el('div', 'cfol-row');
    row.style.justifyContent = 'center';
    const acc = el('button', 'cfol-btn', 'В БОЙ');
    acc.setAttribute('data-nav', '1');
    acc.addEventListener('click', function () {
      sendMatchReady();
      matchPrompt = null;
      if (promptTimer) { clearTimeout(promptTimer); promptTimer = null; }
      const b = parent.querySelector('.cfol-promptbox'); if (b) b.remove();
    });
    const dec = el('button', 'cfol-btn alt', 'ОТКАЗ');
    dec.setAttribute('data-nav', '1');
    dec.addEventListener('click', function () { declineMatch(); });
    row.appendChild(acc); row.appendChild(dec);
    box.appendChild(row);
    box.appendChild(el('div', 'cfol-hint',
      'авто-вход выключен — подтвердите бой. Отказ в рейтинговом бою = поражение (−MMR). ' +
      'Через 20 с бой начнётся автоматически.'));
  }
  function charName(id) {
    const c = (MK.CHAR_BY_ID || {})[id];
    return c ? c.name : (id || '?');
  }
  async function sendMatchReady() {
    const queued=match;
    if (!queued || queued.loading) return;
    queued.loading=true;
    try {
      const {ids,looks}=matchChoices(queued);
      await MK.Game.prepareFight?.(ids,undefined,undefined,undefined,MK.Game.matchVariants(ids,looks,'net'));
      if (match===queued && ws?.readyState===1)
        ws.send(JSON.stringify({t:'ready',matchKey:queued.key}));
    } catch (error) {
      if (match!==queued) return;
      queued.loading=false;
      matchPrompt=queued;
      if (root && !root.hidden) renderOnline();
      toast('Не удалось загрузить бойцов и арену',5000);
    }
  }
  function declineMatch() {
    if (ws && match) ws.send(JSON.stringify({ t: 'match_end', matchKey: match.key, winner: match.role === 'p1' ? 'p2' : 'p1' }));
    matchPrompt = null;
    if (promptTimer) { clearTimeout(promptTimer); promptTimer = null; }
    if (root) { const b = root.querySelector('.cfol-promptbox'); if (b) b.remove(); }
  }

  function charChoice() {
    return {charId:onlineCharId,look:MK.Sprites.appearance(onlineCharId,0) ? onlineLook : null};
  }

  function matchChoices(m) {
    const ids=[m.myChar,m.theirChar], looks=[m.myLook,m.theirLook];
    if (m.role==='p2') { ids.reverse(); looks.reverse(); }
    return {ids,looks};
  }

  /* ------------------------------ WS ------------------------------ */
  function connect() {
    if (!session) return;
    /* пред-прогрев соединения при загрузке страницы + повторные вызовы
       из openLobby не должны плодить дубли сокета */
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    base().then(function (b) {
      const host = (b.indexOf('http') === 0) ? b.replace(/^http:/, 'ws:') : location.host;
      const full = host + '/ws?token=' + encodeURIComponent(session);
      let sock;
      try { sock = new WebSocket(full); } catch (e) { scheduleReconnect(); return; }
      ws = sock;
      ws.binaryType = 'arraybuffer';
      ws.onopen = function () { wsConnected = true; refreshLobbySafe(); };
      ws.onclose = function (ev) {
        wsConnected = false;
        if (ev && ev.code === 4403) return;   // бан — переподключаться бессмысленно
        scheduleReconnect();
        refreshLobbySafe();
      };
      ws.onerror = function () { /* onclose последует */ };
      ws.onmessage = function (ev) {
        if (typeof ev.data !== 'string') { voiceFeed(ev.data); return; }
        let m;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        try { handleWs(m); } catch (e) {
          window.__cfolErr = String(e && e.stack || e).slice(0, 300);
        }
      };
    });
  }
  function scheduleReconnect() {
    if (reconnectTimer || !session) return;
    reconnectTimer = setTimeout(function () { reconnectTimer = null; connect(); }, 3000);
  }
  function refreshLobbySafe() {
    lobbyRefreshers.forEach(function (f) { try { f(); } catch (e) { /* noop */ } });
  }

  function handleWs(m) {
    switch (m.t) {
      case 'welcome':
        user = m.user;
        /* cid из сервера — тот же ключ, что в списке игроков и вызовах;
           localStorage-only cid расходился с сессией после переноса вкладки. */
        user.cid = m.cid || clientId();
        onlineCount = m.onlineCount || 0;
        wsConnected = true;
        iAmMod = !!m.moderator;
        if (m.chatHistory && m.chatHistory.length) {
          chatMessages = m.chatHistory.map(function (x) { return { nick: x.nick, text: x.text, ts: x.ts }; });
          drawChat();
        }
        if (root && !root.hidden) renderOnline();
        break;
      case 'lobby':
        lobbyPlayers = m.players || [];
        refreshLobbySafe();
        break;
      case 'friends_update':
        refreshFriends();
        break;
      case 'chat':
        pushChat({ nick: m.nick, text: m.text, ts: m.ts });
        break;
      case 'voice_state':
        if (m.rate) peerRate = m.rate | 0;
        if (!m.on && voiceCtx) voiceNextTime = 0;
        break;
      case 'banned':
        toast('вы забанены' + (m.reason ? ': ' + m.reason : ''), 5000);
        break;
      case 'queue_joined':
        queueMode = m.mode;
        queueSince = Date.now();
        if (!queueTimer) queueTimer = setInterval(function () { refreshLobbySafe(); }, 1000);
        refreshLobbySafe();
        break;
      case 'queue_left':
        queueMode = null;
        if (queueTimer) { clearInterval(queueTimer); queueTimer = null; }
        refreshLobbySafe();
        break;
      case 'match_found':
        match = {
          key: m.matchKey, mode: m.mode, role: m.role,
          myChar: m.myChar, theirChar: m.theirChar,
          myLook: m.myLook, theirLook: m.theirLook,
          opponent: m.opponent, inputDelay: m.inputDelay || 8
        };
        queueMode = null;
        if (queueTimer) { clearInterval(queueTimer); queueTimer = null; }
        if (autoJoin) {
          sendMatchReady();
        } else {
          matchPrompt = match;
          if (!root || root.hidden) { root.hidden = false; startNavLoop(); }
          if (root && !root.hidden) {
            if (!root.querySelector('.cfol-page')) renderOnline();
            renderMatchPrompt(root.querySelector('.cfol-page'));
            navFocusFirst();
          }
          if (promptTimer) clearTimeout(promptTimer);
          promptTimer = setTimeout(function () {
            if (matchPrompt) { matchPrompt = null; sendMatchReady(); }
          }, 20000);
        }
        break;
      case 'match_start':
        startNetFight();
        break;
      case 'input':
        if (net) net.remote[m.frame | 0] = m.mask >>> 0;
        break;
      case 'state_hash':
        break;
      case 'match_result':
        lastResult = m;
        finishNetFight();
        break;
      case 'challenge_received':
        pendingChallenge = m;
        refreshLobbySafe();
        break;
      case 'challenge_declined':
        toast(m.by + ' отклонил вызов');
        break;
      case 'pong':
        break;
      default:
        break;
    }
  }

  /* ------------------------------ сетевой бой (lockstep) ------------------------------ */
  function startNetFight() {
    const spawnFn = (MK.Game && (MK.Game.spawn || (MK.Game.debugApi && MK.Game.debugApi.spawn))) || null;
    if (!match || !spawnFn) return;
    const st = MK.Game.getState ? MK.Game.getState() : 'menu';
    const interrupting = (st === 'fight' || st === 'finish' || st === 'roundEnd' || st === 'gameOver');
    const roleP1 = match.role === 'p1';
    const {ids:[char1,char2],looks}=matchChoices(match);
    const myNick = user ? user.nickname : 'P1';
    const opNick = match.opponent ? match.opponent.nickname : 'P2';
    const ok = spawnFn(char1,char2,{vs:'net',dist:80,looks,nicks:roleP1?[myNick,opNick]:[opNick,myNick]});
    if (!ok) return;
    /* В онлайне на каждом клиенте один локальный игрок. Его первый
       геймпад/клавиатура P1 должны управлять им независимо от того,
       назначена ему роль P1 или P2 на сервере. Раньше P2-клиент читал
       state.p2, поэтому единственный геймпад (он же P1) не работал. */
    const fighters = MK.Game.getFighters ? MK.Game.getFighters() : null;
    if (fighters) {
      const localFighter = roleP1 ? fighters.p1 : fighters.p2;
      const remoteFighter = roleP1 ? fighters.p2 : fighters.p1;
      if (localFighter) localFighter.inputKey = 'p1';
      if (remoteFighter) remoteFighter.inputKey = 'p2';
    }
    net = { frame: 0, delay: match.inputDelay || 8, own: {}, remote: {}, roleP1: roleP1 };
    queueMode = null;
    matchPrompt = null;
    if (promptTimer) { clearTimeout(promptTimer); promptTimer = null; }
    if (root) root.hidden = true;
    stopNavLoop();
    if (micOn) micSetup();
    if (interrupting) toast('НАЙДЕН СОПЕРНИК — местный бой прерван', 2000);
  }

  function stepFrame() {
    if (!net) return null;
    const F = net.frame;
    /* Локальный ввод всегда берём у P1: на клиенте один игрок, и его
       первый геймпад/клавиатура — это P1. Роль P2 влияет только на то,
       в какую сторону маски уйдут по сети. */
    const local = MK.Input.state.p1;
    const mask = maskOf(local);
    net.own[F + net.delay] = mask;
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'input', frame: F + net.delay, mask: mask }));
    const ownIn = inputsOf(net.own[F] || 0);
    const remIn = inputsOf(net.remote[F] || 0);
    net.frame = F + 1;
    if (F % 60 === 0) {
      for (const k in net.own) if (k < F - 4) delete net.own[k];
      for (const k in net.remote) if (k < F - 4) delete net.remote[k];
    }
    return net.roleP1
      ? { inputs1: ownIn, inputs2: remIn }
      : { inputs1: remIn, inputs2: ownIn };
  }
  function active() { return !!net; }

  const ACTIONS = ['left', 'right', 'up', 'down', 'armHi', 'armLo', 'legHi', 'legLo',
    'lshift1', 'lshift2', 'rshift1', 'weapon', 'breaker', 'throw',
    'throwForward', 'throwOver', 'super'];
  function maskOf(inp) {
    let m = 0;
    for (let i = 0; i < ACTIONS.length; i++) if (inp && inp[ACTIONS[i]]) m |= (1 << i);
    return m >>> 0;
  }
  function inputsOf(m) {
    const o = {};
    for (let i = 0; i < ACTIONS.length; i++) o[ACTIONS[i]] = !!(m & (1 << i));
    return o;
  }

  /* ------------------------------ завершение боя ------------------------------ */
  function reportResult(winner) {
    if (!match || !ws || ws.readyState !== 1) return;
    ws.send(JSON.stringify({ t: 'match_end', matchKey: match.key, winner: winner }));
  }
  function finishNetFight() {
    net = null;
    micTeardown();
    const m = lastResult;
    const wasP1 = match ? match.role === 'p1' : true;
    lastResult = null;
    match = null;
    if (!m) { if (root && !root.hidden) renderOnline(); return; }
    if (root && root.hidden) root.hidden = false;
    startNavLoop();
    const p = panel();
    header(p, m.winner === 'draw' ? 'НИЧЬЯ' : 'БОЙ ОКОНЧЕН', '');
    const r = el('div', 'cfol-sec');
    const res = el('div', 'cfol-queue');
    if (m.ranked) {
      const my = wasP1 ? m.mmr.p1 : m.mmr.p2;
      const d = my.after - my.before;
      res.innerHTML = m.winner === 'draw'
        ? 'ничья — MMR без изменений'
        : (d >= 0 ? '<span style="color:#7cfc00">+' + d + '</span> MMR' : '<span style="color:#ff6666">' + d + '</span> MMR') +
          '<br>ваш MMR: ' + my.after;
    } else {
      res.textContent = 'товарищеский бой — MMR не меняется';
    }
    r.appendChild(res);
    p.appendChild(r);
    const row = el('div', 'cfol-row');
    const b = el('button', 'cfol-btn', 'В ЛОББИ');
    b.setAttribute('data-nav', '1');
    b.addEventListener('click', function () { renderOnline(); navFocusFirst(); });
    row.appendChild(b);
    p.appendChild(row);
    navFocusFirst();
    if (user) api('/api/session', { token: session }).then(function (q) {
      if (q.status === 200 && q.json.ok) user = q.json.user;
    });
  }

  /* Восстановление сессии при загрузке страницы */
  if (session) {
    api('/api/session', { token: session }).then(function (r) {
      if (r.status === 200 && r.json.ok) {
        user = r.json.user;
        /* пред-прогрев WS: к моменту клика «СЕТЕВАЯ ИГРА» соединение уже
           установлено и лобби открывается без ожидания связи */
        connect();
      }
      else { session = ''; lsSet(SESS_KEY, ''); }
    });
  }

  /* ------------------------------ публичный API ------------------------------ */
  MK.Online = {
    open: openLobby,
    openAuth: openAuth,
    openLobby: openLobby,
    close: close_,
    isOpen: function () { return !!(root && !root.hidden); },
    isRegistered: isRegistered,
    active: active,
    stepFrame: stepFrame,
    reportResult: function (winner) { reportResult(winner); },
    getUser: function () { return user; },
    getAutoJoin: function () { return autoJoin; },
    setAutoJoin: function (v) { autoJoin = !!v; lsSet(AUTO_KEY, autoJoin ? '1' : '0'); },
    getCharId: function () { return onlineCharId; },
    /* отладка/тест: показать лобби с фиктивным пользователем без почтового цикла */
    _debugLogin: function (u) {
      user = u || { nickname: 'тест', mmr: 1000, wins: 0, losses: 0 };
      user.cid = clientId();
      wsConnected = false;
      ensureDom();
      root.hidden = false;
      renderOnline();
      startNavLoop();
      navFocusFirst();
    },
    /* отладка/тест: смодетировать finding→start прямо сейчас (прервать локальный бой) */
    _debugNetStart: function (c1, c2, role) {
      match = {
        key: 'test', mode: 'casual', role: role === 'p2' ? 'p2' : 'p1',
        myChar: c1 || 'robot', theirChar: c2 || 'yumi',
        opponent: { nickname: 'тест2', mmr: 1000 }, inputDelay: 8
      };
      startNetFight();
    }
  };
})();

'use strict';
/* =========================================================================
 * Crimson Fury online — сервер.
 *   HTTP: авторизация по почте (письмо-ссылка), сессии, рейтинг.
 *   WS  : лобби (presence), queues (casual/ranked), lockstep-релей вводов,
 *         результаты боёв и MMR (Elo).
 * Порт 18081; за nginx на .202 проксируется /api/ и /ws.
 * ========================================================================= */
const http = require('http');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const cfg = require('./config.json');
const db = require('./db');
const mail = require('./mail');

/* Зеркало MK.Input.ACTIONS из js/core.js — порядок битов маски ввода. */
const ACTIONS = ['left', 'right', 'up', 'down', 'armHi', 'armLo', 'legHi', 'legLo',
  'lshift1', 'lshift2', 'rshift1', 'weapon', 'breaker', 'throw',
  'throwForward', 'throwOver', 'super'];

/* ---------------- баны, чат, модерация ---------------- */
let bannedIds = new Set();          // user_id активных банов (кэш; обновляется периодически)
const chatLog = [];                 // последние сообщения лобби-чата (ring buffer)

function refreshBanCache() {
  return db.q('SELECT banned_id FROM bans WHERE expires_at IS NULL OR expires_at > NOW()')
    .then((rows) => { bannedIds = new Set(rows.map((r) => r.banned_id)); })
    .catch(() => { /* сервер живёт без БД-кэша банов */ });
}
refreshBanCache();

function isMod(u) {
  if (!u) return false;
  const ids = Array.isArray(cfg.moderatorIds) ? cfg.moderatorIds : [];
  return ids.indexOf(u.id) >= 0 || !!(cfg.moderatorMmr && u.mmr >= cfg.moderatorMmr);
}

async function cidOfUser(uid) {
  const s = await db.one('SELECT client_id FROM sessions WHERE user_id = ? AND client_id IS NOT NULL ORDER BY id DESC LIMIT 1', [uid]);
  return s && s.client_id ? s.client_id : null;
}

async function sessionUser(token) {
  if (!token) return null;
  const sess = await db.one('SELECT * FROM sessions WHERE token = ? AND expires_at > NOW()', [token]);
  if (!sess) return null;
  return db.one('SELECT * FROM users WHERE id = ?', [sess.user_id]);
}

const hex = (n) => crypto.randomBytes(n).toString('hex');
const pub = (u) => ({
  id: u.id, email: u.email, nickname: u.nickname,
  mmr: u.mmr, wins: u.wins, losses: u.losses, verified: !!u.verified,
  banned: bannedIds.has(u.id)
});

/* ------------------------------ HTTP ------------------------------ */
function sendJson(res, code, obj) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 64 * 1024) { req.destroy(); reject(new Error('too big')); }
    });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(new Error('bad json')); }
    });
    req.on('error', reject);
  });
}

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const NICK_RE = /^[\p{L}\p{N} _.\-]{3,32}$/u;

function confirmPage(color, title, msg) {
  return '<!doctype html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Crimson Fury</title><style>' +
    'body{background:#101018;color:#e8e8f0;font-family:Arial,Helvetica,sans-serif;' +
    'display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}' +
    '.box{background:#181824;border:1px solid #33334a;border-radius:10px;padding:34px 40px;' +
    'max-width:460px;text-align:center}' +
    'h1{color:' + color + ';font-size:24px;letter-spacing:1px;margin:0 0 14px 0}' +
    'p{color:#a8a8c0;font-size:14px;line-height:1.6;margin:0}' +
    '</style></head><body><div class="box"><h1>' + title + '</h1><p>' + msg + '</p></div></body></html>';
}

async function handleApi(req, res, url) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store'
    });
    res.end();
    return;
  }
  const p = url.pathname;

  if (p === '/api/health' && req.method === 'GET') {
    const dbOk = await db.ping().catch(() => false);
    return sendJson(res, 200, { ok: true, db: dbOk, time: new Date().toISOString() });
  }

  /* --- запрос письма подтверждения (регистрация или вход) --- */
  if (p === '/api/auth/request' && req.method === 'POST') {
    const body = await readBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const nick = String(body.nickname || '').trim();
    const cid = String(body.clientId || '').slice(0, 64);
    if (!EMAIL_RE.test(email)) return sendJson(res, 400, { ok: false, error: 'bad_email' });
    if (!NICK_RE.test(nick)) return sendJson(res, 400, { ok: false, error: 'bad_nickname' });
    if (!cid) return sendJson(res, 400, { ok: false, error: 'bad_client_id' });

    let user = await db.one('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) {
      try {
        const r = await db.exec('INSERT INTO users (email, nickname, verified) VALUES (?,?,0)', [email, nick]);
        user = await db.one('SELECT * FROM users WHERE id = ?', [r.insertId]);
      } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') return sendJson(res, 409, { ok: false, error: 'nickname_taken' });
        throw e;
      }
    } else if (nick !== user.nickname) {
      const taken = await db.one('SELECT id FROM users WHERE nickname = ? AND id <> ?', [nick, user.id]);
      if (!taken) await db.exec('UPDATE users SET nickname = ? WHERE id = ?', [nick, user.id]);
    }

    const last = await db.one('SELECT created_at FROM email_tokens WHERE user_id = ? ORDER BY id DESC LIMIT 1', [user.id]);
    if (last) {
      const age = (Date.now() - new Date(last.created_at).getTime()) / 1000;
      if (age < cfg.requestCooldownSec) {
        return sendJson(res, 429, { ok: false, error: 'cooldown', retryIn: Math.ceil(cfg.requestCooldownSec - age) });
      }
    }

    const token = hex(24);
    const link = cfg.publicBase + '/api/auth/confirm?token=' + token + '&cid=' + encodeURIComponent(cid);
    try {
      await mail.sendConfirm(email, nick, link);
    } catch (e) {
      const msg = String((e && e.message) || '');
      const rejected = /rejected|550/i.test(msg);
      return sendJson(res, rejected ? 422 : 502, {
        ok: false,
        error: rejected ? 'mail_rejected' : 'mail_failed',
        detail: msg.slice(0, 200)
      });
    }
    /* токен пишем только после успешной отправки — неудачная попытка
       не должна съедать cooldown для повтора */
    await db.exec('INSERT INTO email_tokens (user_id, token, expires_at) VALUES (?,?, DATE_ADD(NOW(), INTERVAL ? HOUR))',
      [user.id, token, cfg.confirmHours]);
    return sendJson(res, 200, { ok: true, email, nickname: nick, verified: !!user.verified });
  }

  /* --- переход по кнопке из письма --- */
  if (p === '/api/auth/confirm' && req.method === 'GET') {
    const token = url.searchParams.get('token') || '';
    const cid = (url.searchParams.get('cid') || '').slice(0, 64);
    const row = await db.one('SELECT * FROM email_tokens WHERE token = ? AND used_at IS NULL AND expires_at > NOW()', [token]);
    if (!row) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(confirmPage('#ff6666', 'ССЫЛКА УСТАРЕЛА',
        'Срок действия ссылки вышел или она уже использована. Запросите новое письмо в игре.'));
    }
    await db.exec('UPDATE email_tokens SET used_at = NOW() WHERE id = ?', [row.id]);
    const user = await db.one('SELECT * FROM users WHERE id = ?', [row.user_id]);
    await db.exec('UPDATE users SET verified = 1, last_login_at = NOW() WHERE id = ?', [user.id]);
    if (cid) {
      await db.exec('INSERT INTO sessions (user_id, token, expires_at, client_id) VALUES (?,?, DATE_ADD(NOW(), INTERVAL ? HOUR), ?)',
        [user.id, hex(24), cfg.sessionHours, cid]);
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(confirmPage('#7cfc00', 'АДРЕС ПОДТВЕРЖДЁН!',
      'Профиль «' + user.nickname.replace(/[&<>"']/g, '') + '» готов к сетевым боям.<br>Вернитесь во вкладку с игрой — она подключится сама.'));
  }

  /* --- опрос вкладки игры: подтвердил ли пользователь адрес --- */
  if (p === '/api/auth/poll' && req.method === 'POST') {
    const body = await readBody(req);
    const cid = String(body.clientId || '').slice(0, 64);
    if (!cid) return sendJson(res, 400, { ok: false, error: 'bad_client_id' });
    const sess = await db.one('SELECT * FROM sessions WHERE client_id = ? AND expires_at > NOW() ORDER BY id DESC LIMIT 1', [cid]);
    if (!sess) return sendJson(res, 200, { status: 'pending' });
    const user = await db.one('SELECT * FROM users WHERE id = ?', [sess.user_id]);
    return sendJson(res, 200, { status: 'confirmed', session: sess.token, user: pub(user) });
  }

  /* --- проверка сессии --- */
  if (p === '/api/session' && req.method === 'POST') {
    const body = await readBody(req);
    const token = String(body.token || '');
    const sess = token ? await db.one('SELECT * FROM sessions WHERE token = ? AND expires_at > NOW()', [token]) : null;
    if (!sess) return sendJson(res, 401, { ok: false, error: 'bad_session' });
    const user = await db.one('SELECT * FROM users WHERE id = ?', [sess.user_id]);
    return sendJson(res, 200, { ok: true, user: pub(user) });
  }

  /* --- таблица рейтинга --- */
  if (p === '/api/rating' && req.method === 'GET') {
    const rows = await db.q('SELECT nickname, mmr, wins, losses FROM users WHERE verified = 1 ORDER BY mmr DESC, wins DESC LIMIT 20');
    return sendJson(res, 200, { ok: true, top: rows });
  }

  /* --- друзья: список --- */
  if (p === '/api/friends' && req.method === 'GET') {
    const me = await sessionUser(url.searchParams.get('token') || '');
    if (!me) return sendJson(res, 401, { ok: false, error: 'bad_session' });
    const onlineIds = new Set();
    for (const o of online.values()) onlineIds.add(o.user.id);
    const cidSql = "(SELECT s.client_id FROM sessions s WHERE s.user_id = u.id AND s.client_id IS NOT NULL ORDER BY s.id DESC LIMIT 1)";
    const fr = await db.q(
      'SELECT u.id, u.nickname, u.mmr, u.wins, u.losses, ' + cidSql + ' AS clientId ' +
      "FROM friends f JOIN users u ON u.id = f.friend_id WHERE f.user_id = ? AND f.status = 'accepted' ORDER BY u.nickname",
      [me.id]);
    const inc = await db.q(
      'SELECT u.id, u.nickname, u.mmr, ' + cidSql + ' AS clientId, f.created_at AS at ' +
      "FROM friends f JOIN users u ON u.id = f.user_id WHERE f.friend_id = ? AND f.status = 'pending' ORDER BY f.id DESC",
      [me.id]);
    const out = await db.q(
      'SELECT u.id, u.nickname, u.mmr, ' + cidSql + ' AS clientId ' +
      "FROM friends f JOIN users u ON u.id = f.friend_id WHERE f.user_id = ? AND f.status = 'pending' ORDER BY f.id DESC",
      [me.id]);
    const mark = (rows) => rows.map((r) => Object.assign(r, { online: onlineIds.has(r.id), banned: bannedIds.has(r.id) }));
    return sendJson(res, 200, { ok: true, friends: mark(fr), incoming: mark(inc), outgoing: mark(out) });
  }

  /* --- друзья: действия --- */
  if (p === '/api/friends' && req.method === 'POST') {
    const body = await readBody(req);
    const me = await sessionUser(String(body.token || ''));
    if (!me) return sendJson(res, 401, { ok: false, error: 'bad_session' });
    const action = String(body.action || '');
    const otherId = parseInt(body.id, 10) || 0;
    async function notify(uid) {
      const cid = await cidOfUser(uid);
      if (cid && online.has(cid)) send(cid, { t: 'friends_update' });
    }
    if (action === 'add') {
      const q = String(body.nick || '').trim();
      if (!q) return sendJson(res, 400, { ok: false, error: 'bad_nick' });
      const target = await db.one('SELECT * FROM users WHERE nickname = ? OR LOWER(email) = LOWER(?)', [q, q]);
      if (!target) return sendJson(res, 404, { ok: false, error: 'not_found' });
      if (target.id === me.id) return sendJson(res, 400, { ok: false, error: 'self' });
      const mine = await db.one('SELECT * FROM friends WHERE user_id = ? AND friend_id = ?', [me.id, target.id]);
      const theirs = await db.one('SELECT * FROM friends WHERE user_id = ? AND friend_id = ?', [target.id, me.id]);
      if ((mine && mine.status === 'accepted') || (theirs && theirs.status === 'accepted')) {
        return sendJson(res, 200, { ok: true, result: 'already' });
      }
      if (mine && theirs) {
        await db.exec("UPDATE friends SET status = 'accepted' WHERE id IN (?,?)", [mine.id, theirs.id]);
        await notify(target.id);
        return sendJson(res, 200, { ok: true, result: 'accepted' });
      }
      if (mine) return sendJson(res, 200, { ok: true, result: 'pending' });
      if (theirs) {
        await db.exec("UPDATE friends SET status = 'accepted' WHERE id = ?", [theirs.id]);
        await notify(target.id);
        return sendJson(res, 200, { ok: true, result: 'accepted' });
      }
      await db.exec("INSERT INTO friends (user_id, friend_id, status) VALUES (?,?,'pending')", [me.id, target.id]);
      await notify(target.id);
      return sendJson(res, 200, { ok: true, result: 'sent' });
    }
    if (action === 'accept') {
      /* входящая заявка хранится как (user_id=отправитель, friend_id=я) */
      const row = await db.one("SELECT * FROM friends WHERE user_id = ? AND friend_id = ? AND status = 'pending'", [otherId, me.id]);
      if (!row) return sendJson(res, 404, { ok: false, error: 'not_found' });
      await db.exec("UPDATE friends SET status = 'accepted' WHERE id = ?", [row.id]);
      await db.exec("UPDATE friends SET status = 'accepted' WHERE user_id = ? AND friend_id = ?", [me.id, otherId]);
      await notify(otherId);
      return sendJson(res, 200, { ok: true, result: 'accepted' });
    }
    if (action === 'decline') {
      await db.exec("DELETE FROM friends WHERE status = 'pending' AND ((user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?))",
        [me.id, otherId, otherId, me.id]);
      return sendJson(res, 200, { ok: true });
    }
    if (action === 'remove') {
      await db.exec('DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
        [me.id, otherId, otherId, me.id]);
      await notify(otherId);
      return sendJson(res, 200, { ok: true });
    }
    return sendJson(res, 400, { ok: false, error: 'bad_action' });
  }

  /* --- баны: список (для модераторов) --- */
  if (p === '/api/bans' && req.method === 'GET') {
    const me = await sessionUser(url.searchParams.get('token') || '');
    if (!me) return sendJson(res, 401, { ok: false, error: 'bad_session' });
    if (!isMod(me)) return sendJson(res, 403, { ok: false, error: 'not_moderator' });
    const rows = await db.q(
      'SELECT b.id, b.reason, b.expires_at, b.created_at, u.nickname, u2.nickname AS byNick ' +
      'FROM bans b JOIN users u ON u.id = b.banned_id LEFT JOIN users u2 ON u2.id = b.by_id ' +
      'WHERE b.expires_at IS NULL OR b.expires_at > NOW() ORDER BY b.id DESC');
    return sendJson(res, 200, { ok: true, bans: rows });
  }

  /* --- баны: действия --- */
  if (p === '/api/bans' && req.method === 'POST') {
    const body = await readBody(req);
    const me = await sessionUser(String(body.token || ''));
    if (!me) return sendJson(res, 401, { ok: false, error: 'bad_session' });
    if (!isMod(me)) return sendJson(res, 403, { ok: false, error: 'not_moderator' });
    const action = String(body.action || '');
    const targetId = parseInt(body.id, 10) || 0;
    if (action === 'ban') {
      const target = await db.one('SELECT * FROM users WHERE id = ?', [targetId]);
      if (!target) return sendJson(res, 404, { ok: false, error: 'not_found' });
      if (target.id === me.id) return sendJson(res, 400, { ok: false, error: 'self' });
      const hours = Math.max(0, parseInt(body.hours, 10) || 0);
      const reason = String(body.reason || '').slice(0, 200) || null;
      const expSql = hours ? 'DATE_ADD(NOW(), INTERVAL ? HOUR)' : 'NULL';
      await db.exec(
        'INSERT INTO bans (banned_id, by_id, reason, expires_at) VALUES (?,?,?,' + expSql + ') ' +
        'ON DUPLICATE KEY UPDATE by_id = VALUES(by_id), reason = VALUES(reason), expires_at = ' + expSql,
        hours ? [targetId, me.id, reason, hours, hours] : [targetId, me.id, reason]);
      bannedIds.add(targetId);
      /* банит во всех сессиях пользователя, а не только в последней */
      for (const o of online.values()) {
        if (o.user.id !== targetId) continue;
        try { o.ws.send(JSON.stringify({ t: 'banned', reason: reason })); } catch (e) { /* noop */ }
        try { o.ws.close(4403, 'banned'); } catch (e) { /* noop */ }
      }
      return sendJson(res, 200, { ok: true });
    }
    if (action === 'unban') {
      await db.exec('DELETE FROM bans WHERE banned_id = ?', [targetId]);
      bannedIds.delete(targetId);
      return sendJson(res, 200, { ok: true });
    }
    return sendJson(res, 400, { ok: false, error: 'bad_action' });
  }

  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify({ ok: false, error: 'not_found' }));
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.indexOf('/api/') === 0) await handleApi(req, res, url);
    else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Crimson Fury online: API только под /api/');
    }
  } catch (e) {
    console.error('[api]', e && e.message);
    try { sendJson(res, 500, { ok: false, error: 'internal' }); } catch (e2) { /* уже отправлено */ }
  }
});

/* ------------------------------ WS: лобби и бои ------------------------------ */
const wss = new WebSocketServer({ server, path: '/ws' });

const online = new Map();          // clientId -> presence
const queues = { casual: [], ranked: [] };
const matches = new Map();         // matchKey -> match

function send(cid, obj) {
  const p = online.get(cid);
  if (p && p.ws.readyState === 1) p.ws.send(JSON.stringify(obj));
}
function broadcast(obj) {
  const s = JSON.stringify(obj);
  for (const p of online.values()) if (p.ws.readyState === 1) p.ws.send(s);
}
function broadcastLobby() {
  const players = [];
  for (const p of online.values()) {
    players.push({
      clientId: p.cid, userId: p.user.id, nickname: p.user.nickname, mmr: p.user.mmr,
      wins: p.user.wins, losses: p.user.losses,
      status: p.status, queueMode: p.queueMode, charId: p.charId,
      banned: bannedIds.has(p.user.id)
    });
  }
  broadcast({ t: 'lobby', players, onlineCount: players.length });
}
function dequeue(cid) {
  queues.casual = queues.casual.filter((e) => e.cid !== cid);
  queues.ranked = queues.ranked.filter((e) => e.cid !== cid);
}

async function createMatch(mode, pa, pb) {
  const key = 'm' + Date.now().toString(36) + hex(3);
  const r = await db.exec('INSERT INTO matches (mode, p1_id, p2_id, started_at) VALUES (?,?,?,NOW())',
    [mode, pa.user.id, pb.user.id]);
  const mt = {
    key, dbId: r.insertId, mode, p1: pa, p2: pb,
    ready: new Set(), started: false, ended: false,
    seed: (Math.random() * 0x7fffffff) | 0
  };
  matches.set(key, mt);
  pa.status = 'ingame'; pb.status = 'ingame';
  pa.matchId = key; pb.matchId = key;
  pa.queueMode = null; pb.queueMode = null;
  const base = { matchKey: key, dbId: r.insertId, mode, seed: mt.seed, inputDelay: cfg.inputDelayFrames };
  send(pa.cid, Object.assign({ t: 'match_found', role: 'p1', myChar: pa.charId, theirChar: pb.charId, myLook: pa.look, theirLook: pb.look, opponent: pub(pb.user) }, base));
  send(pb.cid, Object.assign({ t: 'match_found', role: 'p2', myChar: pb.charId, theirChar: pa.charId, myLook: pb.look, theirLook: pa.look, opponent: pub(pa.user) }, base));
  broadcastLobby();
}

function tryMatch(mode) {
  if (mode === 'ranked') {
    const sorted = queues.ranked.slice().sort((a, b) => {
      const pa = online.get(a.cid), pb = online.get(b.cid);
      return (pa && pb) ? pa.user.mmr - pb.user.mmr : 0;
    });
    for (const w of [50, 100, 200, 1e9]) {
      const taken = new Set();
      for (let i = 0; i < sorted.length; i++) {
        if (taken.has(sorted[i].cid)) continue;
        for (let j = i + 1; j < sorted.length; j++) {
          if (taken.has(sorted[j].cid)) continue;
          const pa = online.get(sorted[i].cid), pb = online.get(sorted[j].cid);
          if (!pa || !pb) continue;
          if (Math.abs(pa.user.mmr - pb.user.mmr) <= w) {
            taken.add(pa.cid); taken.add(pb.cid);
            dequeue(pa.cid); dequeue(pb.cid);
            createMatch('ranked', pa, pb);
            break;
          }
        }
      }
      if (taken.size) break;
    }
  } else {
    while (queues.casual.length >= 2) {
      const a = queues.casual.shift(), b = queues.casual.shift();
      const pa = online.get(a.cid), pb = online.get(b.cid);
      if (pa && pb && pa.status === 'queued' && pb.status === 'queued') createMatch('casual', pa, pb);
    }
  }
}

async function finalizeMatch(key, winner) {
  const mt = matches.get(key);
  if (!mt || mt.ended) return;
  mt.ended = true;
  const draw = winner === 'draw';
  const winnerCid = draw ? null : (winner === 'p1' ? mt.p1.cid : mt.p2.cid);
  const before = { p1: mt.p1.user.mmr, p2: mt.p2.user.mmr };
  const after = { p1: before.p1, p2: before.p2 };
  if (!draw && mt.mode === 'ranked') {
    const wCid = winnerCid, lCid = winnerCid === mt.p1.cid ? mt.p2.cid : mt.p1.cid;
    const w = wCid === mt.p1.cid ? mt.p1.user : mt.p2.user;
    const l = lCid === mt.p1.cid ? mt.p1.user : mt.p2.user;
    const ew = 1 / (1 + Math.pow(10, (l.mmr - w.mmr) / 400));
    const dw = Math.round(cfg.mmr.kFactor * (1 - ew));
    after[wCid === mt.p1.cid ? 'p1' : 'p2'] = Math.max(cfg.mmr.min, before[wCid === mt.p1.cid ? 'p1' : 'p2'] + dw);
    after[lCid === mt.p1.cid ? 'p1' : 'p2'] = Math.max(cfg.mmr.min, before[lCid === mt.p1.cid ? 'p1' : 'p2'] - dw);
  }
  for (const p of [mt.p1, mt.p2]) {
    const col = p.cid === mt.p1.cid ? 'p1' : 'p2';
    const win = !draw && winnerCid === p.cid;
    await db.exec('UPDATE users SET mmr = ?, wins = wins + ?, losses = losses + ? WHERE id = ?',
      [after[col], win ? 1 : 0, draw ? 0 : (win ? 0 : 1), p.user.id]);
    p.user.mmr = after[col];
    if (win) p.user.wins += 1; else if (!draw) p.user.losses += 1;
  }
  const winnerUid = draw ? null : (winnerCid === mt.p1.cid ? mt.p1.user.id : mt.p2.user.id);
  await db.exec('UPDATE matches SET winner_id = ?, p1_mmr_before = ?, p2_mmr_before = ?, p1_mmr_after = ?, p2_mmr_after = ?, ended_at = NOW() WHERE id = ?',
    [winnerUid, before.p1, before.p2, after.p1, after.p2, mt.dbId]);
  const result = {
    t: 'match_result', matchKey: key, mode: mt.mode,
    winner: draw ? 'draw' : (winnerCid === mt.p1.cid ? 'p1' : 'p2'),
    ranked: mt.mode === 'ranked',
    mmr: { p1: { before: before.p1, after: after.p1 }, p2: { before: before.p2, after: after.p2 } }
  };
  send(mt.p1.cid, result);
  send(mt.p2.cid, result);
  for (const p of [mt.p1, mt.p2]) { p.status = 'idle'; p.matchId = null; }
  matches.delete(key);
  broadcastLobby();
}

function onDisconnect(cid) {
  const p = online.get(cid);
  if (!p) return;
  online.delete(cid);
  dequeue(cid);
  if (p.matchId) {
    const mt = matches.get(p.matchId);
    if (mt && !mt.ended) {
      const other = mt.p1.cid === cid ? mt.p2 : mt.p1;
      finalizeMatch(p.matchId, other.cid === mt.p1.cid ? 'p1' : 'p2');
    }
  }
  broadcastLobby();
}

function applyCharChoice(p, message) {
  if (typeof message.charId === 'string' && message.charId)
    p.charId = message.charId.slice(0, 32);
  p.look = p.charId === 'tlauikol' && (message.look === 0 || message.look === 1) ? message.look : null;
}

async function onMessage(cid, data) {
  let m;
  try { m = JSON.parse(data.toString()); } catch (e) { return; }
  const p = online.get(cid);
  if (!p) return;
  switch (m.t) {
    case 'ping':
      send(cid, { t: 'pong', ts: m.ts, serverTime: Date.now() });
      break;
    case 'queue': {
      if (p.status === 'ingame') break;
      const mode = m.mode === 'ranked' ? 'ranked' : 'casual';
      applyCharChoice(p, m);
      p.queueMode = mode;
      p.status = 'queued';
      dequeue(cid);
      queues[mode].push({ cid, at: Date.now() });
      send(cid, { t: 'queue_joined', mode, charId: p.charId });
      broadcastLobby();
      tryMatch(mode);
      break;
    }
    case 'queue_cancel':
      dequeue(cid);
      p.queueMode = null;
      if (p.status === 'queued') p.status = 'idle';
      send(cid, { t: 'queue_left' });
      broadcastLobby();
      break;
    case 'ready': {
      const mt = matches.get(String(m.matchKey));
      if (!mt || mt.ended) break;
      mt.ready.add(cid);
      if (mt.ready.size >= 2 && !mt.started) {
        mt.started = true;
        for (const c of [mt.p1, mt.p2]) {
          send(c.cid, { t: 'match_start', matchKey: mt.key, seed: mt.seed, inputDelay: cfg.inputDelayFrames });
        }
      }
      break;
    }
    case 'input': {
      const mt = p.matchId ? matches.get(p.matchId) : null;
      if (!mt || mt.ended) break;
      const opp = mt.p1.cid === cid ? mt.p2 : mt.p1;
      send(opp.cid, { t: 'input', frame: m.frame | 0, mask: m.mask >>> 0 });
      break;
    }
    case 'state_hash': {
      const mt = p.matchId ? matches.get(p.matchId) : null;
      if (!mt || mt.ended) break;
      const opp = mt.p1.cid === cid ? mt.p2 : mt.p1;
      send(opp.cid, { t: 'state_hash', frame: m.frame | 0, hash: m.hash | 0 });
      break;
    }
    case 'match_end': {
      if (!p.matchId) break;
      const w = m.winner === 'p1' || m.winner === 'p2' || m.winner === 'draw' ? m.winner : null;
      await finalizeMatch(p.matchId, w);
      break;
    }
    case 'challenge': {
      const target = online.get(String(m.to));
      if (!target || target.status !== 'idle' || p.status !== 'idle') break;
      applyCharChoice(p, m);
      p.challenging = String(m.to);
      send(target.cid, {
        t: 'challenge_received', from: cid,
        nickname: p.user.nickname, mmr: p.user.mmr, charId: p.charId
      });
      break;
    }
    case 'challenge_reply': {
      const from = online.get(String(m.to));
      if (!from || !from.challenging) break;
      from.challenging = null;
      if (!m.accept) { send(from.cid, { t: 'challenge_declined', by: p.user.nickname }); break; }
      if (p.status !== 'idle' || from.status !== 'idle') { send(from.cid, { t: 'challenge_declined', by: p.user.nickname }); break; }
      applyCharChoice(p, m);
      createMatch('casual', from, p);
      break;
    }
    /* --- лобби-чат --- */
    case 'chat': {
      const now = Date.now();
      if (p.lastChatAt && now - p.lastChatAt < (cfg.chatCooldownMs || 1500)) break;
      const text = String(m.text || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, cfg.chatMaxLen || 200);
      if (!text) break;
      p.lastChatAt = now;
      const msg = { t: 'chat', cid: cid, nick: p.user.nickname, text: text, ts: now };
      chatLog.push(msg);
      const cap = cfg.chatHistorySize || 30;
      while (chatLog.length > cap) chatLog.shift();
      broadcast(msg);
      break;
    }
    /* --- голос: флаг «говорит» + relay бинарных чанков в бою --- */
    case 'voice_on': {
      p.voice = true;
      const mt = p.matchId ? matches.get(p.matchId) : null;
      if (mt && !mt.ended) {
        const opp = mt.p1.cid === cid ? mt.p2 : mt.p1;
        send(opp.cid, { t: 'voice_state', on: true, rate: m.rate | 0 || 48000 });
      }
      break;
    }
    case 'voice_off': {
      p.voice = false;
      const mt = p.matchId ? matches.get(p.matchId) : null;
      if (mt && !mt.ended) {
        const opp = mt.p1.cid === cid ? mt.p2 : mt.p1;
        send(opp.cid, { t: 'voice_state', on: false });
      }
      break;
    }
    default:
      break;
    }
}

/* Бинарный голосовой чанк: ретранслируем сопернику как есть. */
function onVoice(cid, buf) {
  const p = online.get(cid);
  if (!p || !p.voice) return;
  const mt = p.matchId ? matches.get(p.matchId) : null;
  if (!mt || mt.ended) return;
  const opp = mt.p1.cid === cid ? mt.p2 : mt.p1;
  if (opp.ws.readyState === 1) {
    try { opp.ws.send(buf); } catch (e) { /* noop */ }
  }
}

wss.on('connection', async (ws, req) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const token = url.searchParams.get('token') || '';
    const sess = token ? await db.one('SELECT * FROM sessions WHERE token = ? AND expires_at > NOW()', [token]) : null;
    if (!sess) { ws.close(4401, 'no session'); return; }
    const user = await db.one('SELECT * FROM users WHERE id = ?', [sess.user_id]);
    if (!user || !user.verified) { ws.close(4401, 'unverified'); return; }
    if (bannedIds.has(user.id)) {
      const bRow = await db.one('SELECT reason FROM bans WHERE banned_id = ? AND (expires_at IS NULL OR expires_at > NOW())', [user.id]);
      try { ws.send(JSON.stringify({ t: 'banned', reason: bRow ? bRow.reason : null })); } catch (e) { /* noop */ }
      ws.close(4403, 'banned');
      return;
    }
    const cid = sess.client_id || ('u' + user.id);
    if (online.has(cid)) {
      const old = online.get(cid);
      try { old.ws.close(4409, 'replaced'); } catch (e) { /* noop */ }
      online.delete(cid);
    }
    const p = { cid, ws, user, status: 'idle', queueMode: null, matchId: null, charId: null, look: null, challenging: null, alive: true, voice: false, lastChatAt: 0 };
    online.set(cid, p);
    ws.on('pong', () => { p.alive = true; });
    ws.on('message', (data, isBinary) => {
      if (isBinary) { try { onVoice(cid, data); } catch (e) { /* noop */ } return; }
      onMessage(cid, data).catch((e) => console.error('[ws]', e && e.message));
    });
    ws.on('close', () => onDisconnect(cid));
    ws.send(JSON.stringify({
      t: 'welcome', cid: cid, user: pub(user), inputDelay: cfg.inputDelayFrames,
      actions: ACTIONS, onlineCount: online.size,
      moderator: isMod(user),
      chatHistory: chatLog.slice(-15).map((x) => ({ nick: x.nick, text: x.text, ts: x.ts }))
    }));
    broadcastLobby();
  } catch (e) {
    console.error('[ws conn]', e && e.message);
    try { ws.close(1011, 'internal'); } catch (e2) { /* noop */ }
  }
});

/* heartbeat: отстреливаем мёртвые соединения + обновляем кэш банов */
let hbTick = 0;
setInterval(() => {
  for (const p of online.values()) {
    if (!p.alive) { try { p.ws.terminate(); } catch (e) { /* noop */ } continue; }
    p.alive = false;
    try { p.ws.ping(); } catch (e) { /* noop */ }
  }
  if (++hbTick >= 10) { hbTick = 0; refreshBanCache(); }
}, 30000);

server.listen(cfg.port, () => {
  console.log('[crimson-fury-online] HTTP+WS на порту ' + cfg.port + ', publicBase=' + cfg.publicBase);
});

module.exports = { server, online, matches, finalizeMatch };
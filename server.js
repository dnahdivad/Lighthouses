/* ============================================================================
   LIGHTHOUSES: game server
   Designed and built by Claude (Anthropic) with Dave.
   (Same bones as Orrin and The Long Campaign: plain Node, no framework,
   one JSON file per match in DATA_DIR.)

   Keeps each match, hides each player's orders until both are in, then plays
   the night out. Each player has a private link; the front page (where matches
   are started) lives at /<ORGANISER_KEY> when that is set.
   ============================================================================ */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const E = require('./public/engine.js');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
const ORGANISER_KEY = (process.env.ORGANISER_KEY || '').trim();
const PUB = path.join(__dirname, 'public');

/* ---------------- storage ---------------- */
fs.mkdirSync(DATA_DIR, { recursive: true });
const file = id => path.join(DATA_DIR, id.replace(/[^a-zA-Z0-9]/g, '') + '.json');
const Store = {
  get(id) { try { return upgrade(JSON.parse(fs.readFileSync(file(id), 'utf8'))); } catch (e) { return null; } },
  put(doc) { const f = file(doc.id), tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(doc)); fs.renameSync(tmp, f); }
};
// A match started under older rules restarts once on the current rules (same links, same tally).
function upgrade(doc) {
  if (doc && doc.state && doc.state.rules !== E.RULES) { doc.state = E.newGame({ names: doc.state.names, nights: doc.state.nights }); doc.orders = [null, null]; doc.match = (doc.match || 1) + 1; }
  return doc;
}
const locks = new Map();
function withLock(id, fn) { const prev = locks.get(id) || Promise.resolve(); const next = prev.then(fn, fn); locks.set(id, next.catch(() => { })); return next; }

/* ---------------- email (optional, same settings as Orrin) ---------------- */
let mailer = null;
if (process.env.SMTP_HOST) {
  try {
    mailer = require('nodemailer').createTransport({ host: process.env.SMTP_HOST, port: +(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true', auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
  } catch (e) { console.warn('nodemailer not available; email is off'); }
}
function mail(to, subject, text) { if (!mailer || !to) return; mailer.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text }).catch(e => console.warn('mail failed', e.message)); }
const link = (doc, p) => `${PUBLIC_URL}/play/${doc.tokens[p]}`;

/* ---------------- matches ---------------- */
const rnd = n => crypto.randomBytes(n).toString('base64url');
const clean = (s, d) => String(s || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 20) || d;

function createMatch(body) {
  const id = crypto.randomBytes(5).toString('hex');
  const names = [clean(body.names && body.names[0], 'Player 1'), clean(body.names && body.names[1], 'Player 2')];
  const emails = [0, 1].map(i => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(body.emails && body.emails[i] || '').trim()) ? body.emails[i].trim() : '');
  const doc = { id, created: Date.now(), tokens: [id + rnd(12), id + rnd(12)], emails, orders: [null, null], wins: [0, 0], played: 0, match: 1, state: E.newGame({ names, nights: body.nights }) };
  Store.put(doc);
  return doc;
}
function find(tok) {
  if (!/^[a-f0-9]{10}[A-Za-z0-9_-]{16}$/.test(tok)) return null;
  const doc = Store.get(tok.slice(0, 10));
  if (!doc) return null;
  const p = doc.tokens.indexOf(tok);
  return p < 0 ? null : { doc, p };
}
// What player p may see: never the other player's orders for the night in progress.
function view(doc, p) {
  const s = doc.state;
  return { me: p, names: s.names, nights: s.nights, night: s.night, port: s.port, total: [E.total(s, 0), E.total(s, 1)], owner: s.owner, garrison: s.garrison,
    score: s.score, vals: s.vals, next: s.next, over: s.over, winner: s.over ? s.winner : null,
    history: s.history, myOrders: doc.orders[p], locked: doc.orders.map(o => !!o), wins: doc.wins, played: doc.played, match: doc.match || 1 };
}

function submit(doc, p, body) {
  const s = doc.state;
  if (+body.night !== s.night) return 'That night has already been played. Refresh to see the result.';
  const err = E.check(s, p, body.orders);
  if (err) return err;
  doc.orders[p] = body.orders.slice();
  const q = 1 - p;
  if (doc.orders[q]) {
    const entry = E.resolve(s, doc.orders);
    doc.orders = [null, null];
    if (s.over) { doc.played++; if (s.winner >= 0) doc.wins[s.winner]++; }
    for (const r of [0, 1]) {
      const head = s.over ? (s.winner < 0 ? 'The match is a dead heat.' : `${s.names[s.winner]} wins the match.`) : `Night ${s.night} is ready for your orders.`;
      mail(doc.emails[r], `Lighthouses: night ${entry.night} played`, `${s.names[0]} +${entry.gain[0]}, ${s.names[1]} +${entry.gain[1]}.\nScore: ${s.score[0]} to ${s.score[1]}.\n${head}\n\n${link(doc, r)}`);
    }
  } else {
    mail(doc.emails[q], `Lighthouses: ${s.names[p]} has locked in night ${s.night}`, `Your move.\n\n${link(doc, q)}`);
  }
  return null;
}
function rematch(doc) {
  if (!doc.state.over) return 'The match is still going.';
  doc.state = E.newGame({ names: doc.state.names, nights: doc.state.nights });
  doc.orders = [null, null];
  doc.match = (doc.match || 1) + 1;
  return null;
}

/* ---------------- http ---------------- */
function send(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }
function page(res, name) {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
  fs.readFile(path.join(PUB, name), (e, buf) => {
    if (e) { res.writeHead(404); return res.end('Not Found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(name)] || 'text/plain', 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex' });
    res.end(buf);
  });
}
function body(req) {
  return new Promise((ok, no) => { let b = ''; req.on('data', c => { b += c; if (b.length > 1e4) { no(new Error('too big')); req.destroy(); } }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { no(e); } }); });
}
const keyOk = k => !ORGANISER_KEY || k === ORGANISER_KEY;

const server = http.createServer(async (req, res) => {
  try {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (req.method === 'GET' && p === '/health') return send(res, 200, { ok: true });
    if (req.method === 'GET' && p === '/robots.txt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('User-agent: *\nDisallow: /\n'); }
    if (req.method === 'GET' && p === '/engine.js') return page(res, 'engine.js');
    if (req.method === 'GET' && (ORGANISER_KEY ? p.replace(/\/$/, '') === '/' + ORGANISER_KEY : p === '/')) return page(res, 'index.html');
    if (req.method === 'POST' && p === '/api/new') {
      const b = await body(req);
      if (!keyOk(String(b.key || '').trim())) return send(res, 403, { error: 'That organiser word is wrong.' });
      const doc = createMatch(b);
      return send(res, 200, { links: [0, 1].map(i => ({ name: doc.state.names[i], url: link(doc, i) })) });
    }
    let m;
    if (req.method === 'GET' && (m = p.match(/^\/play\/([^/]+)$/))) return find(m[1]) ? page(res, 'play.html') : (res.writeHead(404, { 'Content-Type': 'text/plain' }), res.end('Not Found'));
    if ((m = p.match(/^\/api\/play\/([^/]+)(?:\/(orders|unlock|rematch))?$/))) {
      const f = find(m[1]);
      if (!f) return send(res, 404, { error: 'No such match.' });
      const id = f.doc.id, who = f.p, act = m[2];
      if (req.method === 'GET' && !act) return send(res, 200, view(f.doc, who));
      if (req.method !== 'POST' || !act) return send(res, 405, { error: 'Method not allowed' });
      const b = await body(req);
      return withLock(id, () => {
        const doc = Store.get(id);
        let err = null;
        if (act === 'orders') err = submit(doc, who, b);
        else if (act === 'unlock') { if (+b.night === doc.state.night && doc.orders[who] && !doc.state.over) doc.orders[who] = null; }
        else if (act === 'rematch') err = rematch(doc);
        if (err) return send(res, 400, { error: err });
        Store.put(doc);
        send(res, 200, view(doc, who));
      });
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not Found');
  } catch (e) { console.error(e); if (!res.headersSent) send(res, 400, { error: 'Bad request' }); }
});
if (require.main === module) server.listen(PORT, () => console.log(`Lighthouses on :${PORT}${ORGANISER_KEY ? ' (front page at /' + '<organiser word>)' : ''}`));
module.exports = { server, createMatch, find, submit, view, Store };

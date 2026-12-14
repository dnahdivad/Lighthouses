// Rules and server tests: npm test
'use strict';
const assert = require('assert'), os = require('os'), fs = require('fs'), path = require('path');
const E = require('../public/engine.js');

// --- rules ---
const s = E.newGame({ names: ['Dave', 'Mandy'], nights: 5 });
assert.ok(Array.isArray(s.next), 'forecast shown');
s.vals = [2, 5, 1, 4, 3];
const forecast = s.next.slice();
let e = E.resolve(s, [[0, 8, 0, 6, 1], [1, 2, 1, 0, 5]]);
assert.deepStrictEqual(e.gain, [9, 6]);
assert.deepStrictEqual(e.lost, [3, 3]);
assert.deepStrictEqual(s.owner, [1, 0, 1, 0, 1]);
assert.deepStrictEqual(s.garrison, [1, 6, 1, 6, 4]);
assert.deepStrictEqual(s.port, [5 + 3, 11 + 3]);          // 20-15, 20-9, then +3
assert.deepStrictEqual(e.total, [5 + 12, 11 + 6]);
assert.deepStrictEqual(s.vals, forecast, 'forecast becomes the night');
// night 2: lighthouses keep scoring; garrisons defend; recall works
s.vals = [1, 2, 3, 4, 5];
assert.ok(E.check(s, 1, [0, -1, 0, 0, 0]), 'cannot recall from a light you do not hold');
assert.ok(E.check(s, 0, [0, -7, 0, 0, 0]), 'cannot recall more than the guard');
assert.ok(E.check(s, 0, [9, 0, 0, 0, 0]), 'cannot send more than port');
assert.strictEqual(E.check(s, 0, [0, -2, 0, 2, 0]), null);
// Dave: recall 2 from light 1 (guard 6->4), +2 to light 3 (6->8), attack light 4 (Mandy 4) with 5.
// Mandy: attack light 1 with 5 (Dave 4 -> Mandy wins 5v4), +0 elsewhere.
e = E.resolve(s, [[0, -2, 0, 2, 5], [0, 5, 0, 0, 0]]);
assert.deepStrictEqual(s.owner, [1, 1, 1, 0, 0]);
assert.deepStrictEqual(s.garrison, [1, 1, 1, 8, 1]);
assert.deepStrictEqual(e.gain, [4 + 5, 1 + 2 + 3]);
assert.deepStrictEqual(s.port, [8 - 7 + 2 + 3, 14 - 5 + 3]);
assert.ok(E.describe(e.rows[1], s.names).includes('Mandy wins 5 v 4'));
assert.ok(E.describe(e.rows[0], s.names).includes('holds with 1'));
// abandoning goes dark; tie sinks all and goes dark
s.vals = [1, 2, 3, 4, 5];
e = E.resolve(s, [[0, 1, 0, -8, 0], [0, 0, 0, 0, 1]]);
assert.strictEqual(s.owner[3], -1); assert.ok(E.describe(e.rows[3], s.names).includes('pulled out'));
assert.strictEqual(s.owner[1], -1); assert.strictEqual(e.rows[1].f.join(), '1,1');
assert.strictEqual(s.owner[4], -1);
// last night has no forecast, and the game ends
const t = E.newGame({ names: ['A', 'B'], nights: 3 });
E.resolve(t, [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]]); E.resolve(t, [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]]);
assert.strictEqual(t.next, null); assert.ok(!t.over);
E.resolve(t, [[1, 0, 0, 0, 0], [0, 0, 0, 0, 0]]);
assert.ok(t.over); assert.strictEqual(t.winner, 0);
console.log('rules ok');

// --- server: a whole match over HTTP ---
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-'));
process.env.ORGANISER_KEY = 'tide';
process.env.PUBLIC_URL = '';
// an old-rules match on disk restarts on the new rules, same links
fs.writeFileSync(path.join(process.env.DATA_DIR, 'aaaaaaaaaa.json'), JSON.stringify({ id: 'aaaaaaaaaa', tokens: ['aaaaaaaaaa' + 'x'.repeat(16), 'aaaaaaaaaa' + 'y'.repeat(16)], emails: ['', ''], orders: [[1, 0, 0, 0, 0], null], wins: [0, 0], played: 0, match: 1, state: { names: ['Dave', 'Mandy'], nights: 5, night: 1, fleet: [20, 20], score: [0, 0], vals: [1, 2, 3, 4, 5], history: [], over: false } }));
const { server } = require('../server.js');
server.listen(0, async () => {
  const base = 'http://127.0.0.1:' + server.address().port;
  const j = async (p, b) => { const r = await fetch(base + p, b ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) } : undefined); return { code: r.status, d: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text() }; };
  try {
    const old = (await j('/api/play/aaaaaaaaaa' + 'x'.repeat(16))).d;
    assert.strictEqual(old.port[0], 20); assert.strictEqual(old.myOrders, null); assert.strictEqual(old.match, 2);
    assert.strictEqual((await j('/')).code, 404, 'front page hidden');
    assert.strictEqual((await j('/tide')).code, 200);
    assert.strictEqual((await j('/api/new', { key: 'nope', names: ['D', 'M'] })).code, 403);
    const n = await j('/api/new', { key: 'tide', names: ['Dave', 'Mandy'], nights: 3 });
    const [d, m] = n.d.links.map(l => l.url.split('/play/')[1]);
    assert.strictEqual((await j('/play/' + d)).code, 200);
    let r = await j(`/api/play/${d}/orders`, { night: 1, orders: [5, 5, 0, 0, 0] });
    assert.strictEqual(r.code, 200);
    let mv = (await j(`/api/play/${m}`)).d;
    assert.deepStrictEqual(mv.locked, [true, false]); assert.strictEqual(mv.myOrders, null);
    assert.ok(!JSON.stringify(mv).includes('[5,5,0,0,0]'), 'orders hidden');
    assert.ok(Array.isArray(mv.next));
    assert.strictEqual((await j(`/api/play/${m}/orders`, { night: 1, orders: [21, 0, 0, 0, 0] })).code, 400);
    await j(`/api/play/${d}/unlock`, { night: 1 });
    assert.deepStrictEqual((await j(`/api/play/${m}`)).d.locked, [false, false]);
    await j(`/api/play/${d}/orders`, { night: 1, orders: [5, 5, 0, 0, 0] });
    r = await j(`/api/play/${m}/orders`, { night: 1, orders: [0, 0, 1, 1, 1] });
    assert.strictEqual(r.d.night, 2); assert.strictEqual(r.d.history.length, 1);
    assert.deepStrictEqual(r.d.owner, [0, 0, 1, 1, 1]); assert.deepStrictEqual(r.d.garrison, [5, 5, 1, 1, 1]);
    assert.strictEqual((await j(`/api/play/${d}/orders`, { night: 1, orders: [0, 0, 0, 0, 0] })).code, 400);
    // night 2: Dave recalls from his first light (garrisons are visible, so this is legal)
    r = await j(`/api/play/${d}/orders`, { night: 2, orders: [-5, 0, 0, 0, 0] });
    assert.strictEqual(r.code, 200);
    r = await j(`/api/play/${m}/orders`, { night: 2, orders: [0, 0, 0, 0, 0] });
    assert.strictEqual(r.d.owner[0], -1); assert.strictEqual(r.d.port[0], 13 + 5 + 3);
    await j(`/api/play/${d}/orders`, { night: 3, orders: [1, 1, 1, 1, 1] }); r = await j(`/api/play/${m}/orders`, { night: 3, orders: [0, 0, 0, 0, 0] });
    assert.ok(r.d.over); assert.strictEqual(r.d.played, 1);
    r = await j(`/api/play/${m}/rematch`, {});
    assert.ok(!r.d.over); assert.strictEqual(r.d.match, 2); assert.strictEqual(r.d.night, 1);
    assert.strictEqual((await j('/api/play/xyz')).code, 404);
    console.log('server ok');
  } catch (err) { console.error(err); process.exitCode = 1; }
  server.close();
});

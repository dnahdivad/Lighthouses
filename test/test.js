// Rules and server tests: npm test
'use strict';
const assert = require('assert'), os = require('os'), fs = require('fs'), path = require('path');
const E = require('../public/engine.js');

// --- rules: the worked example ---
const s = E.newGame({ names: ['Dave', 'Mandy'], nights: 5 });
s.vals = [2, 5, 1, 4, 3];
const e = E.resolve(s, [[0, 8, 0, 6, 1], [1, 2, 1, 0, 5]]);
assert.deepStrictEqual(e.gain, [9, 6]);
assert.deepStrictEqual(e.lost, [3, 3]);
assert.deepStrictEqual(s.fleet, [17 + 3, 17 + 3]);
assert.strictEqual(s.night, 2);
// tie sinks everything there
const t = E.newGame({ names: ['A', 'B'], nights: 3 }); t.vals = [1, 2, 3, 4, 5];
const te = E.resolve(t, [[0, 0, 0, 0, 4], [0, 0, 0, 0, 4]]);
assert.deepStrictEqual(te.gain, [0, 0]); assert.deepStrictEqual(te.lost, [4, 4]);
assert.ok(E.check(t, 0, [30, 0, 0, 0, 0]));
assert.ok(E.check(t, 0, [1.5, 0, 0, 0, 0]));
assert.strictEqual(E.check(t, 0, [1, 1, 1, 1, 1]), null);
console.log('rules ok');

// --- server: a whole match over HTTP ---
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-'));
process.env.ORGANISER_KEY = 'tide';
process.env.PUBLIC_URL = '';
const { server } = require('../server.js');
server.listen(0, async () => {
  const base = 'http://127.0.0.1:' + server.address().port;
  const j = async (p, b) => { const r = await fetch(base + p, b ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) } : undefined); return { code: r.status, d: (r.headers.get('content-type')||'').includes('json') ? await r.json() : await r.text() }; };
  try {
    assert.strictEqual((await j('/')).code, 404, 'front page hidden');
    assert.strictEqual((await j('/tide')).code, 200);
    assert.strictEqual((await j('/api/new', { key: 'nope', names: ['D', 'M'] })).code, 403);
    const n = await j('/api/new', { key: 'tide', names: ['Dave', 'Mandy'], nights: 3 });
    const [d, m] = n.d.links.map(l => l.url.split('/play/')[1]);
    assert.strictEqual((await j('/play/' + d)).code, 200);
    // Dave locks; Mandy must not see his numbers
    let r = await j(`/api/play/${d}/orders`, { night: 1, orders: [5, 5, 0, 0, 0] });
    assert.strictEqual(r.code, 200);
    let mv = (await j(`/api/play/${m}`)).d;
    assert.deepStrictEqual(mv.locked, [true, false]); assert.strictEqual(mv.myOrders, null);
    assert.ok(!JSON.stringify(mv).includes('[5,5,0,0,0]'), 'orders hidden');
    // too many ships refused
    assert.strictEqual((await j(`/api/play/${m}/orders`, { night: 1, orders: [21, 0, 0, 0, 0] })).code, 400);
    // unlock and relock works
    await j(`/api/play/${d}/unlock`, { night: 1 });
    assert.deepStrictEqual((await j(`/api/play/${m}`)).d.locked, [false, false]);
    await j(`/api/play/${d}/orders`, { night: 1, orders: [5, 5, 0, 0, 0] });
    r = await j(`/api/play/${m}/orders`, { night: 1, orders: [0, 0, 1, 1, 1] });
    assert.strictEqual(r.d.night, 2); assert.strictEqual(r.d.history.length, 1);
    assert.strictEqual(r.d.score[1], E.sum(r.d.history[0].rows.slice(2).map(x => x.v)));
    // stale night refused
    assert.strictEqual((await j(`/api/play/${d}/orders`, { night: 1, orders: [0, 0, 0, 0, 0] })).code, 400);
    for (const night of [2, 3]) { await j(`/api/play/${d}/orders`, { night, orders: [1, 1, 1, 1, 1] }); r = await j(`/api/play/${m}/orders`, { night, orders: [0, 0, 0, 0, 0] }); }
    assert.ok(r.d.over); assert.strictEqual(r.d.played, 1);
    r = await j(`/api/play/${m}/rematch`, {});
    assert.ok(!r.d.over); assert.strictEqual(r.d.match, 2); assert.strictEqual(r.d.night, 1);
    assert.strictEqual((await j('/api/play/xyz')).code, 404);
    console.log('server ok');
  } catch (err) { console.error(err); process.exitCode = 1; }
  server.close();
});

/* Lighthouses: the rules. Shared by the server and the browser.
   Designed and built by Claude (Anthropic) with Dave.

   Five lighthouses in a row. Each night they are worth 1 to 5 points (shuffled),
   and the next night's values are shown in advance.
   Garrisons: a lighthouse you win stays yours, with your surviving ships on guard
   there. Garrisons are public; the ships each player sends (or recalls) are secret
   until both have locked in. Every lighthouse you hold at the end of a night
   scores its value for you. */
(function (root) {
  'use strict';
  const START = 20, REINFORCE = 3, VALUES = [1, 2, 3, 4, 5], RULES = 2;
  const sum = a => a.reduce((x, y) => x + y, 0);
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  function newGame({ names, nights }) {
    nights = [3, 5, 7].includes(+nights) ? +nights : 5;
    return { rules: RULES, names: names.slice(0, 2), nights, night: 1, port: [START, START], score: [0, 0],
      owner: [-1, -1, -1, -1, -1], garrison: [0, 0, 0, 0, 0], vals: shuffle(VALUES), next: nights > 1 ? shuffle(VALUES) : null,
      history: [], over: false };
  }
  const guard = (s, p) => sum(s.garrison.filter((g, i) => s.owner[i] === p));
  const total = (s, p) => s.port[p] + guard(s, p);
  const sent = o => sum(o.map(n => Math.max(0, n)));

  // orders[i] > 0: ships sent from port. orders[i] < 0 (only where you hold the
  // lighthouse): ships recalled from its garrison, back in port after the night.
  function check(s, p, orders) {
    if (s.over) return 'The match is over.';
    if (!Array.isArray(orders) || orders.length !== 5) return 'Orders must list five lighthouses.';
    if (!orders.every(n => Number.isInteger(n))) return 'Ship counts must be whole numbers.';
    for (let i = 0; i < 5; i++) {
      const min = s.owner[i] === p ? -s.garrison[i] : 0;
      if (orders[i] < min) return 'You can only recall ships you have on guard.';
    }
    if (sent(orders) > s.port[p]) return 'You sent more ships than you have in port.';
    return null;
  }

  function resolve(s, orders) {
    const recall = [0, 0], lost = [0, 0], gain = [0, 0];
    for (const p of [0, 1]) s.port[p] -= sent(orders[p]);
    const rows = s.vals.map((v, i) => {
      const prev = s.owner[i], g = s.garrison[i];
      for (const p of [0, 1]) if (orders[p][i] < 0) recall[p] -= orders[p][i];
      const f = [0, 1].map(p => (prev === p ? g : 0) + orders[p][i]);
      let own = -1, gar = 0;
      if (f[0] === f[1]) { lost[0] += f[0]; lost[1] += f[1]; }
      else {
        const w = f[0] > f[1] ? 0 : 1, l = 1 - w;
        lost[w] += f[l]; lost[l] += f[l]; own = w; gar = f[w] - f[l];
      }
      s.owner[i] = own; s.garrison[i] = gar;
      if (own >= 0) gain[own] += v;
      return { v, prev, g, sent: [orders[0][i], orders[1][i]], f, owner: own, gar };
    });
    for (const p of [0, 1]) { s.port[p] += recall[p]; s.score[p] += gain[p]; }
    const entry = { night: s.night, rows, gain, lost, total: [total(s, 0), total(s, 1)], score: s.score.slice() };
    s.history.push(entry);
    if (s.night >= s.nights) { s.over = true; s.winner = winner(s); }
    else {
      s.night++;
      s.port = s.port.map(n => n + REINFORCE);
      s.vals = s.next; s.next = s.night < s.nights ? shuffle(VALUES) : null;
    }
    return entry;
  }

  function winner(s) {
    const [a, b] = s.score, ta = total(s, 0), tb = total(s, 1);
    return a > b ? 0 : b > a ? 1 : ta > tb ? 0 : tb > ta ? 1 : -1;
  }

  function describe(r, names) {
    const { v, prev, f, owner: o, gar } = r;
    if (!f[0] && !f[1]) return prev >= 0 ? `${names[prev]} pulled out. Dark.` : 'Dark. Nobody came.';
    if (o < 0) return `Tie at ${f[0]}: all sunk. Dark.`;
    const l = 1 - o;
    if (!f[l]) return prev === o ? `${names[o]} holds with ${gar}. +${v}` : `${names[o]} takes it free, ${gar} on guard. +${v}`;
    return `${names[o]} wins ${f[o]} v ${f[l]}, ${gar} on guard. +${v}`;
  }

  const E = { START, REINFORCE, RULES, newGame, check, resolve, winner, describe, sum, sent, guard, total };
  if (typeof module !== 'undefined' && module.exports) module.exports = E; else root.LH = E;
})(this);

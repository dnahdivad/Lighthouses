/* Lighthouses: the rules. Shared by the server and the browser.
   Designed and built by Claude (Anthropic) with Dave. */
(function (root) {
  'use strict';
  const START = 20, REINFORCE = 3, VALUES = [1, 2, 3, 4, 5];
  const sum = a => a.reduce((x, y) => x + y, 0);
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  function newGame({ names, nights }) {
    nights = [3, 5, 7].includes(+nights) ? +nights : 5;
    return { names: names.slice(0, 2), nights, night: 1, fleet: [START, START], score: [0, 0], vals: shuffle(VALUES), history: [], over: false };
  }

  // Returns an error string, or null if the orders are legal for player p.
  function check(state, p, orders) {
    if (state.over) return 'The match is over.';
    if (!Array.isArray(orders) || orders.length !== 5) return 'Orders must list five lighthouses.';
    if (!orders.every(n => Number.isInteger(n) && n >= 0)) return 'Ship counts must be whole numbers.';
    if (sum(orders) > state.fleet[p]) return 'You sent more ships than you have.';
    return null;
  }

  // Both orders in: play the night out. Mutates state, returns the history entry.
  function resolve(state, orders) {
    const ret = [0, 0], gain = [0, 0];
    const rows = state.vals.map((v, i) => {
      const a = [orders[0][i], orders[1][i]];
      let w = -1;
      if (a[0] !== a[1]) { w = a[0] > a[1] ? 0 : 1; ret[w] += a[w] - a[1 - w]; gain[w] += v; }
      return { v, a, w };
    });
    const lost = [0, 1].map(p => sum(orders[p]) - ret[p]);
    for (const p of [0, 1]) { state.fleet[p] -= lost[p]; state.score[p] += gain[p]; }
    const entry = { night: state.night, rows, gain, lost, fleet: state.fleet.slice(), score: state.score.slice() };
    state.history.push(entry);
    if (state.night >= state.nights) { state.over = true; state.winner = winner(state); }
    else { state.night++; state.fleet = state.fleet.map(f => f + REINFORCE); state.vals = shuffle(VALUES); }
    return entry;
  }

  function winner(state) {
    const [a, b] = state.score, [fa, fb] = state.fleet;
    return a > b ? 0 : b > a ? 1 : fa > fb ? 0 : fb > fa ? 1 : -1;
  }

  // Plain words for one lighthouse's outcome.
  function describe(row, names) {
    const { a, w, v } = row;
    if (!a[0] && !a[1]) return 'Dark. Nobody came.';
    if (w < 0) return `Tie: all ${a[0] * 2} ships sunk.`;
    const l = a[1 - w];
    return `${names[w]} +${v}. ` + (l ? `Both lose ${l}.` : 'Taken free.');
  }

  const E = { START, REINFORCE, newGame, check, resolve, winner, describe, sum };
  if (typeof module !== 'undefined' && module.exports) module.exports = E; else root.LH = E;
})(this);

import test from 'node:test';
import assert from 'node:assert/strict';
import * as e from '../engine.js';
import { buildPrompt, readJson } from '../prompts.js';
import handler from '../api/claude.js';
const near = (a, b, t) => assert.ok(Math.abs(a - b) <= t, `${a} is not within ${t} of ${b}`);
const mkt = { spot: 25800, days: 7, vol: 0.13, view: 0 };
const T = legs => e.clean({ symbol: 'NIFTY', ...mkt, legs });

test('Black-Scholes matches the textbook case (Hull: S=42, K=40, r=10%, vol=20%, 6 months)', () => {
  const m = { spot: 42, days: 182.5, vol: 0.2, r: 0.1 };
  near(e.fairPremium({ type: 'call', strike: 40 }, m), 4.76, 0.005);
  near(e.fairPremium({ type: 'put', strike: 40 }, m), 0.81, 0.005);
});
test('put-call parity holds', () => {
  const c = e.fairPremium({ type: 'call', strike: 26000 }, mkt), p = e.fairPremium({ type: 'put', strike: 26000 }, mkt);
  near(c - p, 25800 - 26000 * Math.exp(-e.INTEREST * 7 / 365), 1e-6);
});
test('charges on one bought lot, worked by hand', () => {
  // 65 x 100 = 6500 premium. Exchange 2.30945, SEBI 0.0065, brokerage 20, GST 4.0168710, stamp 0.195
  const legs = [{ side: 'buy', type: 'call', strike: 26000, lots: 1, premium: 100 }];
  near(e.charges(legs, 65, 25000), 26.527821, 1e-6);
  near(e.charges(legs, 65, 26200), 26.527821 + 200 * 65 * 0.0015, 1e-6);
});
test('charges on one sold lot include STT on the premium', () => {
  near(e.charges([{ side: 'sell', type: 'put', strike: 25000, lots: 1, premium: 100 }], 65, 26000), 26.527821 - 0.195 + 9.75, 1e-6);
});
test('a fairly priced trade loses its charges on average', () => {
  for (const legs of [[{ side: 'buy', type: 'call', strike: 26000 }], [{ side: 'sell', type: 'put', strike: 25500 }, { side: 'buy', type: 'put', strike: 25300 }]]) {
    const h = e.hall(T(legs)); near(h.average, -h.cost, 12);
  }
});
test('winners match the exact probability of finishing past breakeven', () => {
  const t = T([{ side: 'buy', type: 'call', strike: 26000 }]), [b] = e.breakevens(t.legs, t.lot);
  const s = 0.13 * Math.sqrt(7 / 365), z = (Math.log(b / 25800) - (e.INTEREST - 0.13 ** 2 / 2) * 7 / 365) / s;
  near(e.hall(t).winners, 100 * (1 - e.cdf(z)), 1);
});
test('breakevens give a zero result, and a straddle has two', () => {
  const t = T([{ side: 'buy', type: 'call', strike: 25800 }, { side: 'buy', type: 'put', strike: 25800 }]), b = e.breakevens(t.legs, t.lot);
  assert.equal(b.length, 2); b.forEach(S => near(e.result(t.legs, t.lot, S), 0, 0.01));
});
test('limits: long call loses premium plus charges; naked short call is unlimited', () => {
  const a = e.limits([{ side: 'buy', type: 'call', strike: 26000, lots: 1, premium: 100 }], 65);
  near(a.maxLoss, -6526.527821, 1e-6); assert.equal(a.maxProfit, Infinity);
  assert.equal(e.limits([{ side: 'sell', type: 'call', strike: 26000, lots: 1, premium: 100 }], 65).maxLoss, -Infinity);
});
test('repeats are reproducible and the average scales', () => {
  const t = T([{ side: 'buy', type: 'call', strike: 26000 }]);
  assert.deepEqual(e.hall(t, 20).seats, e.hall(t, 20).seats);
  near(e.hall(t, 20).average, 20 * e.hall(t).average, 1e-6);
});
test('clean survives bad input and marks estimated premiums', () => {
  assert.throws(() => e.clean({ legs: [] }));
  const t = e.clean({ symbol: '<b>', legs: [{ strike: '26,000', lots: -4, side: 'x' }] });
  assert.equal(t.symbol, 'OTHER'); assert.equal(t.legs[0].strike, 26000); assert.equal(t.legs[0].lots, 1); assert.ok(t.legs[0].estimated);
});
test('prompts and JSON reading', () => {
  assert.match(buildPrompt('read', { text: 'bought 26000 CE' }), /26000 CE/);
  assert.throws(() => buildPrompt('anything', {}));
  assert.deepEqual(readJson('Sure:\n```json\n{"a":1}\n```'), { a: 1 });
});
test('API: refuses without a key, sends the right request with one', async () => {
  const call = async (body, method = 'POST') => { const out = {}; await handler({ method, headers: {}, body }, { status(c) { out.code = c; return this; }, json(j) { out.body = j; return this; } }); return out; };
  delete process.env.ANTHROPIC_API_KEY; assert.equal((await call({})).code, 503);
  process.env.ANTHROPIC_API_KEY = 'test'; assert.equal((await call({ task: 'poem' })).code, 400); assert.equal((await call({}, 'GET')).code, 405);
  const real = globalThis.fetch; let sent;
  globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ content: [{ type: 'text', text: 'hi' }] }) }; };
  const r = await call({ task: 'read', data: { text: 'x' } }); globalThis.fetch = real;
  assert.equal(r.body.text, 'hi'); assert.equal(sent.messages[0].role, 'user');
});
test('implied volatility recovers the volatility a premium was priced at', () => {
  const leg = { type: 'call', strike: 26000 }; leg.premium = e.fairPremium(leg, { ...mkt, vol: 0.21 });
  near(e.impliedVol(leg, mkt), 0.21, 1e-4);
  assert.equal(e.impliedVol({ type: 'call', strike: 25000, premium: 1 }, mkt), null);
});

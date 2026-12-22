// All the money maths. No Claude, no page code: every number a student sees comes from here.

export const LOT = { NIFTY: 65, BANKNIFTY: 30 };

// NSE options, rates in force from 1 April 2026. Brokerage is a typical flat fee and varies by broker.
export const RATES = {
  brokerage: 20,        // rupees per opening order (one per leg)
  exchange: 0.0003553,  // of premium, both sides
  sebi: 0.000001,       // of premium, both sides
  stamp: 0.00003,       // of premium, buys only
  sttSell: 0.0015,      // of premium, sells only
  sttExercise: 0.0015,  // of intrinsic value, long options that finish in the money
  gst: 0.18             // on brokerage + exchange + SEBI fees
};
export const INTEREST = 0.065;

export function cdf(x) {
  // Numerical Recipes erfc approximation, error below 1.2e-7
  const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + 0.5 * z);
  const e = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? 1 - e / 2 : e / 2;
}

export function normInv(p) {
  let lo = -8, hi = 8;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (cdf(m) < p) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

export function fairPremium({ type, strike }, { spot, days, vol, r = INTEREST }) {
  const T = days / 365, s = vol * Math.sqrt(T), k = strike * Math.exp(-r * T);
  if (!(s > 0)) return Math.max(0, type === 'call' ? spot - k : k - spot);
  const d1 = Math.log(spot / k) / s + s / 2, d2 = d1 - s;
  return type === 'call' ? spot * cdf(d1) - k * cdf(d2) : k * cdf(-d2) - spot * cdf(-d1);
}

// The volatility at which the model's fair premium equals the premium paid. null if none does.
export function impliedVol(leg, mkt) {
  const f = vol => fairPremium(leg, { ...mkt, vol }) - leg.premium;
  let lo = 0.01, hi = 3;
  if (f(lo) > 0 || f(hi) < 0) return null;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

export const intrinsic = (leg, S) => Math.max(0, leg.type === 'call' ? S - leg.strike : leg.strike - S);

export function charges(legs, lot, S) {
  let total = 0;
  for (const l of legs) {
    const q = l.lots * lot, value = l.premium * q, fees = value * (RATES.exchange + RATES.sebi);
    total += RATES.brokerage + fees + RATES.gst * (RATES.brokerage + fees);
    total += l.side === 'buy' ? value * RATES.stamp + intrinsic(l, S) * q * RATES.sttExercise : value * RATES.sttSell;
  }
  return total;
}

export function result(legs, lot, S) {
  let gross = 0;
  for (const l of legs) gross += (l.side === 'buy' ? 1 : -1) * (intrinsic(l, S) - l.premium) * l.lots * lot;
  return gross - charges(legs, lot, S);
}

// Price at expiry for a given standard normal draw. `view` is the student's own extra move, e.g. 0.01.
export function finalPrice(z, { spot, days, vol, view = 0, r = INTEREST }) {
  const T = days / 365;
  return spot * (1 + view) * Math.exp((r - vol * vol / 2) * T + vol * Math.sqrt(T) * z);
}

function rng(seed) {
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

let grid; // evenly spaced outcomes, so a single trade needs no random numbers
const zGrid = () => grid ||= Float64Array.from({ length: 2000 }, (_, i) => normInv((i + 0.5) / 2000));

export function hall(trade, repeats = 1) {
  const { legs, lot } = trade, z = zGrid(), n = z.length;
  const once = Float64Array.from(z, v => result(legs, lot, finalPrice(v, trade)));
  let all = once;
  if (repeats > 1) {
    const rand = rng(20261222);
    all = Float64Array.from({ length: n }, () => { let s = 0; for (let i = 0; i < repeats; i++) s += once[(rand() * n) | 0]; return s; });
  }
  const sorted = Float64Array.from(all).sort();
  const seats = Array.from({ length: 100 }, (_, i) => (sorted[i * 20 + 9] + sorted[i * 20 + 10]) / 2);
  const average = once.reduce((a, b) => a + b, 0) / n * repeats;
  const cost = Array.from(z).reduce((a, v) => a + charges(legs, lot, finalPrice(v, trade)), 0) / n * repeats;
  return { seats, winners: seats.filter(x => x > 0).length, average, median: (seats[49] + seats[50]) / 2, cost, worst: seats[0], best: seats[99] };
}

export function breakevens(legs, lot) {
  const ks = [...new Set(legs.map(l => l.strike))].sort((a, b) => a - b);
  const pts = [0, ...ks, ks[ks.length - 1] * 3], out = [];
  const f = S => result(legs, lot, S);
  for (let i = 0; i < pts.length - 1; i++) {
    let a = pts[i], b = pts[i + 1], fa = f(a), fb = f(b);
    if (fa === 0) { out.push(a); continue; }
    if (fa * fb >= 0) continue;
    for (let j = 0; j < 70; j++) { const m = (a + b) / 2, fm = f(m); if (fm * fa > 0) { a = m; fa = fm; } else b = m; }
    out.push((a + b) / 2);
  }
  return out;
}

export function limits(legs, lot) {
  const slope = legs.reduce((s, l) => s + (l.type === 'call' ? (l.side === 'buy' ? 1 : -1) * l.lots : 0), 0);
  const at = [0, ...legs.map(l => l.strike)].map(S => result(legs, lot, S));
  return { maxLoss: slope < 0 ? -Infinity : Math.min(...at), maxProfit: slope > 0 ? Infinity : Math.max(...at) };
}

export function clean(t) {
  const num = (v, lo, hi, d) => { const x = typeof v === 'string' ? parseFloat(v.replace(/,/g, '')) : v; return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  const symbol = ['NIFTY', 'BANKNIFTY'].includes(t.symbol) ? t.symbol : 'OTHER';
  const out = { symbol, lot: symbol === 'OTHER' ? Math.round(num(t.lot, 1, 100000, 100)) : LOT[symbol],
    spot: num(t.spot, 1, 1e6, symbol === 'BANKNIFTY' ? 59000 : 25800), days: num(t.days, 1, 365, 7),
    vol: num(t.vol, 0.03, 2, 0.13), view: num(t.view, -0.1, 0.1, 0) };
  out.legs = (Array.isArray(t.legs) ? t.legs : []).slice(0, 4).map(l => {
    const leg = { side: l.side === 'sell' ? 'sell' : 'buy', type: l.type === 'put' ? 'put' : 'call',
      strike: num(l.strike, 1, 1e6, out.spot), lots: Math.round(num(l.lots, 1, 500, 1)) };
    leg.premium = num(l.premium, 0.05, 1e6, null);
    if (leg.premium === null) { leg.premium = Math.max(0.05, Math.round(fairPremium(leg, out) * 20) / 20); leg.estimated = true; }
    return leg;
  });
  if (!out.legs.length) throw new Error('No option legs found');
  return out;
}

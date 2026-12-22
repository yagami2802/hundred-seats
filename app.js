import { hall, breakevens, limits, result, fairPremium, impliedVol, clean } from './engine.js';
import { buildPrompt, readJson } from './prompts.js';

const $ = id => document.getElementById(id);
const KEY = 'hundred-seats-v1';
const rs = x => !Number.isFinite(x) ? 'No limit' : (x < 0 ? '−₹' : '₹') + Math.abs(Math.round(x)).toLocaleString('en-IN');
const num = x => (+x).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const seg = (side, type, off) => ({ side, type, off });
const PRESETS = [
  ['Buy a call', [seg('buy', 'call', 1)]], ['Buy a put', [seg('buy', 'put', -1)]],
  ['Straddle', [seg('buy', 'call', 0), seg('buy', 'put', 0)]],
  ['Bull call spread', [seg('buy', 'call', 0), seg('sell', 'call', 2)]],
  ['Sell a put', [seg('sell', 'put', -2)]],
  ['Iron condor', [seg('sell', 'put', -2), seg('buy', 'put', -4), seg('sell', 'call', 2), seg('buy', 'call', 4)]]
];

let state = { trade: null, repeats: 1, turns: [], guesses: [], name: '', draft: '' };
let hidden = false, now = null, history = [], busy = false;

function preset(i, base = state.trade) {
  const b = base || { symbol: 'NIFTY', spot: 25800, days: 7, vol: 0.13 };
  const step = b.symbol === 'BANKNIFTY' ? 400 : b.symbol === 'NIFTY' ? 200 : Math.max(1, Math.round(b.spot * 0.01));
  const mid = Math.round(b.spot / step) * step;
  return clean({ ...b, view: 0, legs: PRESETS[i][1].map(l => ({ side: l.side, type: l.type, strike: mid + l.off * step, lots: 1 })) });
}
const legText = l => `${l.side === 'buy' ? 'Buy' : 'Sell'} ${l.lots} lot${l.lots > 1 ? 's' : ''} ${num(l.strike)} ${l.type} at ₹${num(l.premium)}`;
const market = () => ({ NIFTY: 'Nifty', BANKNIFTY: 'Bank Nifty', OTHER: 'The price' }[state.trade.symbol]);

// ---- the hall ----
const SEATS = (() => {
  const out = [], rows = [10, 13, 15, 18, 21, 23];
  rows.forEach((n, r) => { const R = 235 + 62 * r; for (let i = 0; i < n; i++) { const a = (-65 + 130 * (i + 0.5) / n) * Math.PI / 180;
    out.push({ x: 500 + R * Math.sin(a), y: 610 - R * Math.cos(a), a, r }); } });
  return out;
})();
const ORDER = SEATS.map((s, i) => i).sort((p, q) => SEATS[p].a - SEATS[q].a);
$('seats').innerHTML = SEATS.map((s, i) => { const k = 0.86 + s.r * 0.03;
  return `<g data-i="${i}" transform="translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) scale(${k})"><rect x="-26" y="-30" width="52" height="58" fill="transparent"/><path class="seat" d="M0-24a11 11 0 0 1 0 22a11 11 0 0 1 0-22zM-20 22c0-15 8-21 20-21s20 6 20 21z"/></g>`; }).join('') +
  `<rect x="352" y="482" width="296" height="94" fill="#04140d"/><rect x="352" y="570" width="296" height="8" fill="#fff" opacity=".85"/><text id="board1" x="500" y="532" font-size="54" fill="#fff"></text><text id="board2" x="500" y="558" font-size="21" fill="#fff"></text>`;
const people = [...$('seats').querySelectorAll('g')];
const colour = v => v > 0 ? '#ffffff' : v < now.worst / 2 ? '#04140d' : '#ffb3c6';

function drawHall() {
  ORDER.forEach((seat, rank) => { people[seat].dataset.rank = rank; people[seat].querySelector('.seat').setAttribute('fill', hidden ? 'rgba(255,255,255,.35)' : colour(now.seats[rank])); });
  $('board1').textContent = hidden ? '?' : now.winners;
  $('board2').textContent = hidden ? 'make money' : 'of 100 make money';
  $('guessbox').hidden = !hidden; $('hallbtns').hidden = hidden;
  if (hidden) { $('hallsay').textContent = 'Guess before you look'; $('seatsay').textContent = 'Most people are far too hopeful about bought options.'; return; }
  const big = now.seats.filter(v => v <= 0 && v < now.worst / 2).length, some = 100 - now.winners - big;
  const w = now.winners;
  $('hallsay').textContent = `${w} make money, ${100 - w} ${100 - w === 1 ? "doesn't" : "don't"}`;
  $('seatsay').textContent = `White seats profit. ${some ? `${some} pink lose a smaller amount. ` : ''}${big} black lose more than half of what the worst seat loses (${rs(-now.worst)}).`;
}
$('seats').addEventListener('pointerover', e => { const g = e.target.closest('g'); if (!g || hidden) return; const r = +g.dataset.rank, v = now.seats[r];
  $('seatsay').textContent = `This seat ${v > 0 ? 'makes' : 'loses'} ${rs(Math.abs(v))} and does better than ${r} of the other 99.`; });
$('seats').addEventListener('pointerleave', drawHall);

// ---- payoff graph ----
function drawPayoff() {
  const t = state.trade, svg = $('payoff'), W = svg.clientWidth || 600, H = 300, sd = t.vol * Math.sqrt(t.days / 365);
  const ks = t.legs.map(l => l.strike), lo = Math.max(0, Math.min(t.spot * (1 - 3 * sd), ...ks.map(k => k * 0.99))), hi = Math.max(t.spot * (1 + 3 * sd), ...ks.map(k => k * 1.01));
  const xs = [...Array.from({ length: 161 }, (_, i) => lo + (hi - lo) * i / 160), ...ks].sort((a, b) => a - b), ys = xs.map(S => result(t.legs, t.lot, S));
  const top = Math.max(...ys, 1), bot = Math.min(...ys, -1), X = S => 8 + (S - lo) / (hi - lo) * (W - 16), Y = v => 40 + (top - v) / (top - bot) * (H - 96);
  const line = xs.map((S, i) => `${i ? 'L' : 'M'}${X(S).toFixed(1)} ${Y(ys[i]).toFixed(1)}`).join(''), z = Y(0), area = `${line}L${X(hi)} ${z}L${X(lo)} ${z}Z`;
  const be = now.be.filter(b => b > lo && b < hi), at = x => Math.min(W - 44, Math.max(44, x));
  svg.innerHTML = `<defs><clipPath id="up"><rect width="${W}" height="${z}"/></clipPath><clipPath id="dn"><rect y="${z}" width="${W}" height="${H}"/></clipPath></defs>
  <path d="${area}" clip-path="url(#up)" fill="var(--hall)" opacity=".75"/><path d="${area}" clip-path="url(#dn)" fill="var(--pink)"/>
  <path d="M0 ${z}H${W}" stroke="var(--ink)"/><path d="M${X(t.spot)} 24V${H - 40}" stroke="var(--ink)" stroke-dasharray="3 5"/>
  <path d="${line}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>
  <text x="${at(X(t.spot))}" y="16" text-anchor="middle">Now ${num(t.spot)}</text>` +
  be.map((b, i) => `<circle cx="${X(b)}" cy="${z}" r="6" fill="var(--bg)" stroke="var(--ink)" stroke-width="3"/><path d="M${X(b)} ${z + 8}V${H - 34}" stroke="var(--ink)" opacity=".4"/><text x="${at(X(b))}" y="${H - 18 + (i % 2 && X(be[i]) - X(be[i - 1]) < 130 ? 15 : 0)}" text-anchor="middle">Even at ${num(Math.round(b))}</text>`).join('');
}

function drawFigures() {
  const t = state.trade, L = now.lim, n = state.repeats;
  const move = now.be.map(b => `${num(Math.round(b))} (${b >= t.spot ? '+' : '−'}${Math.abs((b / t.spot - 1) * 100).toFixed(1)}%)`);
  const rows = [
    ['Middle seat', rs(now.median), n > 1 ? `after ${n} trades` : 'half do better, half worse', now.median],
    ['Average of everyone', rs(now.average), 'a few big results pull this around', now.average],
    ['Charges', rs(now.cost), `average, over ${n === 1 ? 'one trade' : n + ' trades'}`],
    ['Breaks even at', move.join(' and ') || 'Never', move.length ? 'price at expiry, against now' : ''],
    ['Most you can lose', rs(-L.maxLoss), 'on one trade'], ['Most you can make', rs(L.maxProfit), 'on one trade']
  ];
  $('figs').innerHTML = rows.map(([a, b, c, s]) => `<div><dt>${a}</dt><dd class="${s === undefined ? '' : s > 0 ? 'win' : 'lose'}">${b}<small>${c}</small></dd></div>`).join('');
}

function compute() {
  const t = state.trade;
  now = { ...hall(t, state.repeats), be: breakevens(t.legs, t.lot), lim: limits(t.legs, t.lot) };
  $('tradename').textContent = `${state.name ? state.name + '. ' : ''}${market()}: ${t.legs.map(legText).join(', ')}.`;
  $('repeatsout').textContent = state.repeats === 1 ? 'once' : `${state.repeats} times`;
  $('viewout').textContent = t.view ? `${Math.abs(t.view * 100).toFixed(1)}% ${t.view > 0 ? 'up' : 'down'}` : 'nowhere';
  const far = t.legs.some(l => { const f = fairPremium(l, t); return Math.abs(l.premium - f) > Math.max(5, f * 0.25); });
  $('odd').hidden = !far;
  $('odd').textContent = far ? 'Your premium and volatility disagree, so these results are unreliable. Check the price now and days to expiry, then press "Match volatility to premium".' : '';
  drawHall(); drawFigures(); drawPayoff(); save();
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage is optional */ } }

// ---- the form ----
function fillForm() {
  const t = state.trade;
  $('symbol').value = t.symbol; $('lot').value = t.lot; $('lot').disabled = t.symbol !== 'OTHER';
  $('spot').value = t.spot; $('days').value = t.days; $('vol').value = +(t.vol * 100).toFixed(2); $('view').value = t.view * 100; $('repeats').value = state.repeats;
  const pick = (id, v, opts, lab) => `<label>${lab}<select id="${id}">${opts.map(o => `<option value="${o}"${o === v ? ' selected' : ''}>${o[0].toUpperCase() + o.slice(1)}</option>`).join('')}</select></label>`;
  $('legs').innerHTML = t.legs.map((l, i) => `<div class="leg">${pick(`side-${i}`, l.side, ['buy', 'sell'], 'Side')}${pick(`type-${i}`, l.type, ['call', 'put'], 'Type')}
    <label>Strike<input id="strike-${i}" inputmode="decimal" value="${l.strike}"></label><label>Lots<input id="lots-${i}" inputmode="numeric" value="${l.lots}"></label>
    <label>Premium, ₹<input id="premium-${i}" inputmode="decimal" value="${l.premium}"></label>
    <button type="button" class="quiet" data-drop="${i}" aria-label="Remove leg ${i + 1}"${t.legs.length < 2 ? ' disabled' : ''}>×</button></div>`).join('');
  $('addleg').disabled = t.legs.length > 3; $('undo').disabled = !history.length;
}
function change(trade, name = '') {
  history.push(JSON.stringify([state.trade, state.name])); if (history.length > 40) history.shift();
  if (state.turns.length) { state.turns = []; drawTurns(); }
  state.trade = trade; state.name = name; fillForm(); compute();
}
$('form').addEventListener('submit', e => e.preventDefault());
$('form').addEventListener('change', e => {
  if (e.target.id === 'view') return save();
  const t = state.trade, sym = $('symbol').value, moved = sym !== t.symbol, n = id => $(id).value;
  if (moved && sym !== 'OTHER') return change(preset(0, { symbol: sym, spot: sym === 'NIFTY' ? 25800 : 59000, days: t.days, vol: t.vol }), PRESETS[0][0]);
  const or = (v, old) => Number.isFinite(parseFloat(v)) ? v : old;
  change(clean({ symbol: sym, lot: or(n('lot'), t.lot), spot: or(n('spot'), t.spot), days: or(n('days'), t.days), vol: Number.isFinite(parseFloat(n('vol'))) ? parseFloat(n('vol')) / 100 : t.vol, view: t.view,
    legs: t.legs.map((l, i) => ({ side: n(`side-${i}`), type: n(`type-${i}`), strike: or(n(`strike-${i}`), l.strike), lots: or(n(`lots-${i}`), l.lots), premium: or(n(`premium-${i}`), l.premium) })) }));
});
$('legs').addEventListener('click', e => { const b = e.target.closest('[data-drop]'); if (b) change({ ...state.trade, legs: state.trade.legs.filter((_, i) => i !== +b.dataset.drop) }); });
$('addleg').onclick = () => { const t = state.trade, l = t.legs[t.legs.length - 1]; change(clean({ ...t, legs: [...t.legs, { side: l.side === 'buy' ? 'sell' : 'buy', type: l.type, strike: l.strike + (l.type === 'call' ? 1 : -1) * (t.symbol === 'BANKNIFTY' ? 400 : t.symbol === 'NIFTY' ? 200 : Math.max(1, Math.round(t.spot * 0.01))), lots: l.lots }] })); };
$('reprice').onclick = () => { const t = state.trade; change({ ...t, legs: t.legs.map(l => ({ ...l, premium: Math.max(0.05, Math.round(fairPremium(l, t) * 20) / 20) })) }, state.name); };
$('matchvol').onclick = () => { const t = state.trade, v = impliedVol(t.legs[0], t);
  if (v === null || v < 0.03 || v > 2) { $('odd').hidden = false; $('odd').textContent = 'No sensible volatility explains that premium. Check the price now, strike and days to expiry.'; return; }
  change({ ...t, vol: v }, state.name); };
$('undo').onclick = () => { if (!history.length) return; [state.trade, state.name] = JSON.parse(history.pop()); fillForm(); compute(); };
$('view').addEventListener('input', e => { state.trade.view = e.target.value / 100; compute(); });
$('repeats').addEventListener('input', e => { state.repeats = +e.target.value; compute(); });
$('presets').innerHTML = PRESETS.map((p, i) => `<button type="button" class="quiet" data-p="${i}">${p[0]}</button>`).join('');
$('presets').onclick = e => { const b = e.target.closest('[data-p]'); if (b) change(preset(+b.dataset.p), PRESETS[b.dataset.p][0]); };
$('guess').oninput = e => { $('guessout').textContent = e.target.value; };
$('guessfirst').onclick = () => { hidden = true; drawHall(); $('guess').focus(); };
$('reveal').onclick = () => {
  const g = +$('guess').value; hidden = false; state.guesses.push([g, now.winners]); drawHall(); save();
  const gap = g - now.winners, avg = state.guesses.reduce((s, [a, b]) => s + Math.abs(a - b), 0) / state.guesses.length;
  $('seatsay').textContent = `You guessed ${g}. ${gap ? `That was ${Math.abs(gap)} too ${gap > 0 ? 'hopeful' : 'gloomy'}.` : 'Exactly right.'}${state.guesses.length > 1 ? ` Over ${state.guesses.length} guesses you miss by ${Math.round(avg)} on average.` : ''}`;
};

// ---- Claude: built in when opened on claude.ai, through api/claude.js when hosted elsewhere ----
let sample = null;
const connect = (async () => { if (!window.claude?.use) return; try { sample = await window.claude.use('sample'); } catch { sample = null; } })();
async function askClaude(task, data, onText) {
  await connect;
  if (sample) return (await sample(buildPrompt(task, data), { modelTier: 'default', cache: false, onText: onText && (({ text }) => onText(text)) })).text;
  const r = await fetch('api/claude', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task, data }) });
  if (!r.ok) throw Object.assign(new Error(), { code: r.status === 429 ? 'rate_limited' : 'off' });
  return (await r.json()).text;
}
const why = e => e?.code === 'rate_limited' ? 'Claude is busy. Wait a minute and try again.' : e?.code === 'not_granted' ? 'Claude was not allowed on this page. The hall and graph still work.' : 'Claude could not answer here. The hall and graph still work, and you can fill in the trade by hand.';
async function run(btn, label, msg, job) {
  if (busy) return; busy = true; const old = btn.textContent; btn.textContent = label; btn.disabled = true; msg.textContent = '';
  try { await job(); } catch (e) { msg.textContent = e.plain || why(e); } finally { busy = false; btn.textContent = old; btn.disabled = false; }
}
$('read').onclick = () => { const text = $('say').value.trim(); if (!text) { $('readmsg').textContent = 'Type the trade first.'; return; }
  run($('read'), 'Reading…', $('readmsg'), async () => {
    const raw = await askClaude('read', { text, today: new Date().toDateString() });
    let j; try { j = readJson(raw); } catch { throw { plain: 'Claude could not read that. Try adding the strike and whether it is a call or a put.' }; }
    if (!j.legs?.length) throw { plain: j.problem ? String(j.problem).slice(0, 240) : 'Add the strike and whether it is a call or a put.' };
    const b = state.trade, same = j.symbol === b.symbol, gaps = [];
    if (j.spot == null) gaps.push('price now'); if (j.days == null) gaps.push('days to expiry'); if (j.legs.some(l => l.premium == null)) gaps.push('premium'); gaps.push('volatility');
    if (j.symbol === 'OTHER') { if (j.spot == null) throw { plain: 'For a stock, add its price now and the lot size.' }; if (j.lot == null) gaps.push('lot size'); }
    change(clean({ symbol: j.symbol, lot: j.lot, spot: j.spot ?? (same ? b.spot : null), days: j.days ?? b.days, vol: b.vol, view: 0, legs: j.legs }), 'Your trade');
    if (j.reason) $('why').value = String(j.reason).slice(0, 900);
    $('readmsg').textContent = `Done. Check these, because you didn't give them: ${gaps.join(', ')}.`;
  }); };

function facts() {
  const t = state.trade, one = hall({ ...t, view: 0 }, 1), many = hall({ ...t, view: 0 }, 20);
  return [`Trade: ${market()} at ${num(t.spot)}, ${num(t.days)} days to expiry, volatility ${num(t.vol * 100)}%. ${t.legs.map(legText).join('; ')}. Lot size ${t.lot}.`,
    `Of 100 people placing it once, ${one.winners} make money. Median result ${rs(one.median)}, average ${rs(one.average)}, average charges ${rs(one.cost)}.`,
    `Of 100 people placing it 20 times, ${many.winners} are ahead. Median ${rs(many.median)}.`,
    `Breakeven at expiry: ${now.be.map(b => `${num(Math.round(b))} (${((b / t.spot - 1) * 100).toFixed(1)}% from now)`).join(', ') || 'none'}.`,
    `Maximum loss ${rs(-now.lim.maxLoss)}. Maximum profit ${rs(now.lim.maxProfit)}.`,
    `Premium paid against the model's fair premium at that volatility: ${t.legs.map(l => `${num(l.premium)} vs ${num(Math.round(fairPremium(l, t) * 20) / 20)}`).join('; ')}.`].join('\n');
}
function drawTurns(live) {
  const box = $('turns'); box.replaceChildren(...[...state.turns, ...(live ? [{ who: 'claude', text: live }] : [])].map(t => { const d = document.createElement('div'); d.className = `turn ${t.who}`; d.textContent = t.text; return d; }));
  $('whylab').textContent = state.turns.length ? 'Your answer' : 'Why this trade, and why now?'; $('restart').hidden = !state.turns.length;
}
$('ask').onclick = () => { const text = $('why').value.trim(); if (!text) { $('askmsg').textContent = 'Write your reason first, even one line.'; return; }
  run($('ask'), 'Thinking…', $('askmsg'), async () => {
    const turns = [...state.turns, { who: 'you', text }], trade = state.trade;
    try { const a = await askClaude('challenge', { facts: facts(), turns }, live => { if (trade === state.trade) { state.turns = turns; drawTurns(live); state.turns = turns.slice(0, -1); } });
      if (trade !== state.trade) return;
      state.turns = [...turns, { who: 'claude', text: a.trim() }]; $('why').value = ''; save();
    } finally { drawTurns(); }
  }); };
$('restart').onclick = () => { state.turns = []; drawTurns(); save(); };

// ---- start ----
function start(saved) {
  try { if (!saved?.trade) saved = JSON.parse(localStorage.getItem(KEY)); } catch { saved = null; }
  try { if (saved?.trade) state = { ...state, ...saved, trade: clean(saved.trade), repeats: Math.min(50, Math.max(1, saved.repeats | 0)), turns: Array.isArray(saved.turns) ? saved.turns : [], guesses: Array.isArray(saved.guesses) ? saved.guesses : [] }; } catch { /* start fresh */ }
  if (!state.trade) { state.trade = preset(0); state.name = PRESETS[0][0]; }
  if (saved?.say) $('say').value = saved.say; if (saved?.why) $('why').value = saved.why;
  fillForm(); drawTurns(); compute();
  const ro = new ResizeObserver(() => drawPayoff()); ro.observe($('payoff'));
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ ...state, say: $('say').value, why: $('why').value }));
if (hot?.ready) hot.ready(start); else start(hot?.data);

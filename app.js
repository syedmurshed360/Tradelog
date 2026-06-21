/* ─── TradeLog Pro — app.js ─────────────────────────── */
const SK = 'tlpro_v4'; // kept as offline cache key only now
const DEF_BROKERS = [
  {id:'b1',name:'Exness',type:'Forex'},
  {id:'b2',name:'XM Global',type:'Forex'},
  {id:'b3',name:'Pocket Option',type:'Binary'},
  {id:'b4',name:'IQ Option',type:'Binary'},
  {id:'b5',name:'Quotex',type:'Binary'}
];
const state = { brokers:[], forex:[], binary:[], theme:'dark' };
let equityChart = null, compoundChart = null, cpPeriodType = 'daily';

/* ── Storage — now backed by Firebase Firestore (cloud sync) ── */
let firestoreDocRef = null; // set after sign-in, points to this user's document

/* Sync version: just ensures sane defaults exist before cloud data arrives */
function load() {
  if (!state.brokers.length) state.brokers = DEF_BROKERS;
}

/* Pull this user's saved data from Firestore into the in-memory state */
async function loadFromFirestore() {
  if (!firestoreDocRef) return;
  try {
    const snap = await firestoreDocRef.get();
    if (snap.exists) {
      const data = snap.data();
      state.brokers = data.brokers || DEF_BROKERS;
      state.forex   = data.forex   || [];
      state.binary  = data.binary  || [];
      state.theme   = data.theme   || 'dark';
    } else {
      // First time this account is used — seed with default brokers
      state.brokers = DEF_BROKERS;
      state.forex   = [];
      state.binary  = [];
      await save();
    }
    // Keep a local cache too, so a brief connection drop doesn't lose the last view
    try { localStorage.setItem(SK, JSON.stringify(state)); } catch(e){}
  } catch (e) {
    // Offline or first load before connection — fall back to last local cache if any
    try {
      const cached = localStorage.getItem(SK);
      if (cached) Object.assign(state, JSON.parse(cached));
    } catch(e2) {}
    if (!state.brokers.length) state.brokers = DEF_BROKERS;
    toast('⚠️ Cloud-এর সাথে connect করা যাচ্ছে না, local data দেখানো হচ্ছে');
  }
}

/* Push current state to Firestore (fire-and-forget from most call sites —
   Firestore's own offline persistence queues writes if connection drops). */
async function save() {
  try { localStorage.setItem(SK, JSON.stringify(state)); } catch(e){} // local cache, instant
  if (!firestoreDocRef) return;
  try {
    await firestoreDocRef.set({
      brokers: state.brokers,
      forex:   state.forex,
      binary:  state.binary,
      theme:   state.theme,
      updatedAt: new Date().toISOString()
    });
  } catch (e) {
    // Firestore offline persistence will retry automatically once back online
  }
}

/* ── Toast ───────────────────────────────────────────── */
function toast(msg) {
  const el = document.getElementById('toast'), m = document.getElementById('toastMsg');
  m.textContent = msg; el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2800);
}

/* ── Theme ───────────────────────────────────────────── */
function initTheme() {
  const isLight = state.theme === 'light';
  document.body.classList.toggle('light', isLight);
  document.getElementById('themeToggle').textContent = isLight ? '🌙 Dark Mode' : '☀️ Light Mode';
}

/* ── Navigation ──────────────────────────────────────── */
const pageInfo = {
  dashboard:   ['Dashboard',           'Overview of your trading activity'],
  forex:       ['Forex Journal',        'Record and review your forex trades'],
  binary:      ['Binary Journal',       'Record and review binary options trades'],
  calculators: ['Calculators',          'Position size, pip value, risk, compounding and more'],
  brokers:     ['Broker Management',    'Add and manage your connected brokers'],
  report:      ['Weekly Report',        'Performance summary for the last 7 days']
};
function navigate(target) {
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.target === target));
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active-page', p.id === target));
  const [t, s] = pageInfo[target] || ['TradeLog Pro', ''];
  document.getElementById('topbarTitle').textContent = t;
  document.getElementById('topbarSub').textContent = s;
  if (target === 'admin') {
    updateAdminStats();
    renderAdminFxTable();
  }
}

/* ── Banner date ─────────────────────────────────────── */
function setBannerDate() {
  const d = new Date();
  const opts = { weekday:'long', year:'numeric', month:'long', day:'numeric' };
  document.getElementById('bannerDate').textContent = d.toLocaleDateString('en-US', opts);
}

/* ── Brokers ─────────────────────────────────────────── */
function bname(id) { const b = state.brokers.find(b => b.id === id); return b ? b.name : '—'; }

function buildSelect(el, types) {
  const prev = el.value; el.innerHTML = '';
  const ph = document.createElement('option');
  ph.value = ''; ph.textContent = 'Select broker'; ph.disabled = true; ph.selected = true;
  el.appendChild(ph);
  state.brokers.filter(b => types.includes(b.type)).forEach(b => {
    const o = document.createElement('option'); o.value = b.id;
    o.textContent = `${b.name} (${b.type})`; el.appendChild(o);
  });
  if (prev) el.value = prev;
}

function refreshSelects() {
  buildSelect(document.getElementById('forexBroker'), ['Forex','Both']);
  buildSelect(document.getElementById('binaryBroker'), ['Binary','Both']);
}

function renderBrokerTable() {
  const tb = document.querySelector('#brokerTable tbody'); tb.innerHTML = '';
  if (!state.brokers.length) { tb.innerHTML = '<tr class="empty-row"><td colspan="3">No brokers yet</td></tr>'; return; }
  state.brokers.forEach(b => {
    const bc = b.type==='Forex' ? 'badge-forex' : b.type==='Binary' ? 'badge-binary' : 'badge-both';
    const r = document.createElement('tr');
    r.innerHTML = `<td><strong>${b.name}</strong></td><td><span class="badge ${bc}">${b.type}</span></td><td><button class="act-btn" data-id="${b.id}">Remove</button></td>`;
    tb.appendChild(r);
  });
}

function renderBinaryBrokerTable() {
  const tb = document.querySelector('#binaryBrokerTable tbody'); tb.innerHTML = '';
  const bins = state.brokers.filter(b => b.type==='Binary'||b.type==='Both');
  if (!bins.length) { tb.innerHTML = '<tr class="empty-row"><td colspan="3">No binary brokers</td></tr>'; return; }
  bins.forEach(b => {
    const r = document.createElement('tr');
    r.innerHTML = `<td>${b.name}</td><td><span class="badge badge-binary">${b.type}</span></td><td><button class="act-btn" data-action="edit-bb" data-id="${b.id}" style="color:var(--primary)">Edit</button> <button class="act-btn" data-action="del-bb" data-id="${b.id}">Remove</button></td>`;
    tb.appendChild(r);
  });
}

/* ── Trade launcher ──────────────────────────────────── */
function launcher(section) {
  const bkEl = document.getElementById(section === 'forex' ? 'forexBroker' : 'binaryBroker');
  const btn  = document.getElementById(section === 'forex' ? 'showForexEntry' : 'showBinaryEntry');
  const form = document.getElementById(section === 'forex' ? 'forexForm' : 'binaryForm');
  if (bkEl.value) { btn.classList.remove('hidden'); btn.disabled = false; }
  else            { btn.classList.add('hidden');    btn.disabled = true; form.classList.add('hidden'); }
}

/* ── Forex pairs ─────────────────────────────────────── */
function populatePairs() {
  const dl = document.getElementById('majorPairs'); dl.innerHTML = '';
  ['EUR/USD','GBP/USD','USD/JPY','USD/CHF','AUD/USD','USD/CAD','NZD/USD','EUR/GBP',
   'EUR/JPY','GBP/JPY','AUD/JPY','EUR/AUD','GBP/AUD','USD/SGD'].forEach(p => {
    const o = document.createElement('option'); o.value = p; dl.appendChild(o);
  });
}

/* ── P/L helpers ─────────────────────────────────────── */
function plClass(v) { return v >= 0 ? 'positive' : 'negative'; }
function sign(v)    { return v >= 0 ? '+' : '-'; }
function fmtUSD(v)  { return `${sign(v)}$${Math.abs(v).toFixed(2)}`; }
function fmtPips(v) { return `${sign(v)}${Math.abs(v).toFixed(1)}`; }

function resultBadge(r) {
  const c = {Win:'badge-win',Lose:'badge-lose',Draw:'badge-draw'};
  const i = {Win:'✓',Lose:'✗',Draw:'–'};
  return `<span class="badge ${c[r]||'badge-draw'}">${i[r]||''} ${r}</span>`;
}

/* ── Pip & P/L calculation ───────────────────────────── */
function isJPY(pair) { return pair && pair.toUpperCase().includes('JPY'); }
function pipSize(pair) { return isJPY(pair) ? 0.01 : 0.0001; }

function calcPips(pair, entry, exit, dir) {
  const ps = pipSize(pair);
  const raw = (exit - entry) * (dir === 'Long' ? 1 : -1);
  return raw / ps;
}

function calcForexPL(pair, entry, exit, dir, lots) {
  const pips = calcPips(pair, entry, exit, dir);
  // Pip value: $10 per lot for XXX/USD; for USD/XXX ≈ $10/price per lot
  let pipValuePerLot;
  if (isJPY(pair)) {
    // USD/JPY or XXX/JPY: pip value ≈ (0.01 / price) * 100000
    pipValuePerLot = (0.01 / exit) * 100000;
  } else {
    // For most pairs where quote is USD: pip value = $10
    pipValuePerLot = 10;
  }
  const pl = pips * pipValuePerLot * lots;
  return { pips: parseFloat(pips.toFixed(1)), pl: parseFloat(pl.toFixed(2)) };
}

function calcBinaryPL(stake, ret, result) {
  if (result === 'Win')  return parseFloat((stake * ret / 100).toFixed(2));
  if (result === 'Lose') return -parseFloat(stake.toFixed(2));
  return 0;
}

/* ── Max Drawdown ────────────────────────────────────── */
function calcMaxDD(trades) {
  const sorted = [...trades].sort((a,b) => new Date(a.date) - new Date(b.date));
  let peak = 0, trough = 0, run = 0;
  sorted.forEach(t => {
    run += t.profitLoss;
    if (run > peak) { peak = run; trough = run; }
    if (run < trough) trough = run;
  });
  return peak - trough;
}

/* ── Render trades ───────────────────────────────────── */
function renderTrades() {
  const fxBody  = document.querySelector('#forexTable tbody');
  const binBody = document.querySelector('#binaryTable tbody');
  const fxSum   = document.querySelector('#forexSummaryTable tbody');
  const binSum  = document.querySelector('#binarySummaryTable tbody');
  fxBody.innerHTML = binBody.innerHTML = fxSum.innerHTML = binSum.innerHTML = '';

  if (!state.forex.length) {
    fxBody.innerHTML = '<tr class="empty-row"><td colspan="10">No forex trades yet. Select a broker above to start.</td></tr>';
    fxSum.innerHTML  = '<tr class="empty-row"><td colspan="5">No trades</td></tr>';
  } else {
    state.forex.forEach((t, i) => {
      const pc = plClass(t.profitLoss), dc = t.type==='Long'?'badge-win':'badge-lose';
      const row = document.createElement('tr');
      row.innerHTML = `
        <td class="mono">${t.date}</td>
        <td><strong>${t.pair}</strong></td>
        <td>${bname(t.brokerId)}</td>
        <td><span class="badge ${dc}">${t.type}</span></td>
        <td class="mono">${t.entry}</td>
        <td class="mono">${t.exit}</td>
        <td class="mono">${t.lots}</td>
        <td class="${pc}">${fmtPips(t.pips)}</td>
        <td class="${pc}">${fmtUSD(t.profitLoss)}</td>
        <td><button class="act-btn" data-action="del-fx" data-i="${i}">✕</button></td>`;
      fxBody.appendChild(row);

      const sr = document.createElement('tr');
      sr.innerHTML = `<td class="mono">${t.date}</td><td><strong>${t.pair}</strong></td><td>${bname(t.brokerId)}</td><td class="${pc}">${fmtPips(t.pips)}</td><td class="${pc}">${fmtUSD(t.profitLoss)}</td>`;
      fxSum.appendChild(sr);
    });
  }

  if (!state.binary.length) {
    binBody.innerHTML = '<tr class="empty-row"><td colspan="7">No binary trades yet. Select a broker above to start.</td></tr>';
    binSum.innerHTML  = '<tr class="empty-row"><td colspan="4">No trades</td></tr>';
  } else {
    state.binary.forEach((t, i) => {
      const pc = plClass(t.profitLoss);
      const row = document.createElement('tr');
      row.innerHTML = `
        <td class="mono">${fmtBinaryDateTime(t.date)}</td>
        <td>${bname(t.brokerId)}</td>
        <td class="mono">$${t.stake.toFixed(2)}</td>
        <td class="mono">${t.returnPercent.toFixed(1)}%</td>
        <td>${resultBadge(t.result)}</td>
        <td class="${pc}">${fmtUSD(t.profitLoss)}</td>
        <td><button class="act-btn" data-action="del-bin" data-i="${i}">✕</button></td>`;
      binBody.appendChild(row);

      const sr = document.createElement('tr');
      sr.innerHTML = `<td class="mono">${fmtBinaryDateTime(t.date)}</td><td>${bname(t.brokerId)}</td><td>${resultBadge(t.result)}</td><td class="${pc}">${fmtUSD(t.profitLoss)}</td>`;
      binSum.appendChild(sr);
    });
  }

  updateDashboard(); updateEquityChart(); updateDonutChart();
}

/* ── Dashboard stats ─────────────────────────────────── */
function updateDashboard() {
  const all  = [...state.forex, ...state.binary];
  const fxPL = state.forex.reduce((s,t) => s+t.profitLoss, 0);
  const bPL  = state.binary.reduce((s,t) => s+t.profitLoss, 0);
  const total = all.length;
  const wins  = state.forex.filter(t => t.profitLoss > 0).length + state.binary.filter(t => t.result==='Win').length;
  const ratio = total ? Math.round(wins / total * 100) : 0;
  const dd    = calcMaxDD(all);

  document.getElementById('totalTrades').textContent = total;

  const fxEl = document.getElementById('forexPL');
  fxEl.textContent = fmtUSD(fxPL); fxEl.className = `stat-value ${plClass(fxPL)}`;
  document.getElementById('forexPLBadge').textContent = `${state.forex.length} trade(s)`;

  const binEl = document.getElementById('binaryPL');
  binEl.textContent = fmtUSD(bPL); binEl.className = `stat-value ${plClass(bPL)}`;
  document.getElementById('binaryPLBadge').textContent = `${state.binary.length} trade(s)`;

  document.getElementById('maxDrawdown').textContent = `-$${Math.abs(dd).toFixed(2)}`;

  const wrEl = document.getElementById('winRatio');
  wrEl.textContent = `${ratio}%`;
  wrEl.className = `stat-value ${ratio >= 50 ? 'positive' : ''}`;
  document.getElementById('winRatioBadge').textContent = total ? `${wins} wins / ${total} total` : 'No trades yet';
}

/* ── Equity chart ────────────────────────────────────── */
function updateEquityChart() {
  const all = [
    ...state.forex.map(t => ({date:t.date, pl:t.profitLoss})),
    ...state.binary.map(t => ({date:t.date, pl:t.profitLoss}))
  ].sort((a,b) => new Date(a.date) - new Date(b.date));

  let run = 0;
  const labels = [], data = [];
  all.forEach(t => { run += t.pl; labels.push(t.date); data.push(parseFloat(run.toFixed(2))); });
  if (!labels.length) { labels.push('Start'); data.push(0); }

  // Update equity meta label
  const totalPL = data[data.length-1] || 0;
  const metaEl  = document.getElementById('equityMeta');
  if (metaEl) {
    metaEl.textContent = (totalPL >= 0 ? '+' : '') + '$' + totalPL.toFixed(2) + ' total';
    metaEl.style.color = totalPL >= 0 ? 'var(--green)' : 'var(--red)';
  }
  const last = totalPL;
  const lc = last >= 0 ? '#22c55e' : '#f43f5e';
  const bg = last >= 0 ? 'rgba(34,197,94,0.08)' : 'rgba(244,63,94,0.08)';
  const gridColor = state.theme === 'light' ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
  const tickColor = state.theme === 'light' ? '#8faab8' : '#4a6a88';

  const ctx = document.getElementById('equityChart').getContext('2d');
  if (equityChart) {
    equityChart.data.labels = labels;
    equityChart.data.datasets[0].data = data;
    equityChart.data.datasets[0].borderColor = lc;
    equityChart.data.datasets[0].backgroundColor = bg;
    equityChart.options.scales.x.ticks.color = tickColor;
    equityChart.options.scales.y.ticks.color = tickColor;
    equityChart.options.scales.x.grid.color = gridColor;
    equityChart.options.scales.y.grid.color = gridColor;
    equityChart.update(); return;
  }

  equityChart = new Chart(ctx, {
    type: 'line',
    data: { labels, datasets: [{ label:'P/L', data, borderColor:lc, backgroundColor:bg, borderWidth:2, pointRadius:data.length>20?0:4, pointHoverRadius:6, fill:true, tension:0.35 }] },
    options: {
      responsive:true, maintainAspectRatio:false,
      interaction:{ mode:'index', intersect:false },
      plugins:{ legend:{display:false}, tooltip:{ backgroundColor:state.theme==='light'?'#fff':'#0d1525', borderColor:state.theme==='light'?'rgba(0,0,0,.08)':'rgba(255,255,255,.07)', borderWidth:1, callbacks:{ label: c => ` P/L: ${fmtUSD(c.raw)}` } } },
      scales:{
        x:{ grid:{color:gridColor}, ticks:{color:tickColor, font:{size:11,family:'JetBrains Mono'}, maxTicksLimit:7} },
        y:{ grid:{color:gridColor}, ticks:{color:tickColor, font:{size:11,family:'JetBrains Mono'}, callback: v => fmtUSD(v)} }
      }
    }
  });
}

/* ── CSV export ──────────────────────────────────────── */
function filterRange(trades, range) {
  const now = new Date(), cut = new Date(now);
  ({daily:[()=>cut.setDate(cut.getDate()-1)], weekly:[()=>cut.setDate(cut.getDate()-7)],
    monthly:[()=>cut.setMonth(cut.getMonth()-1)], 'half-yearly':[()=>cut.setMonth(cut.getMonth()-6)],
    yearly:[()=>cut.setFullYear(cut.getFullYear()-1)] }[range]||[()=>cut.setFullYear(2000)])[0]();
  return trades.filter(t => new Date(t.date) >= cut);
}

function downloadCSV() {
  const range  = document.getElementById('historyRange').value;
  const rows   = [
    ...filterRange(state.forex, range).map(t => ({type:'Forex',date:t.date,broker:bname(t.brokerId),pair:t.pair,direction:t.type,entry:t.entry,exit:t.exit,lots:t.lots,pips:t.pips,pnl_usd:t.profitLoss.toFixed(2),notes:t.comment||''})),
    ...filterRange(state.binary, range).map(t => ({type:'Binary',date:t.date,broker:bname(t.brokerId),stake:t.stake,payout_pct:t.returnPercent,result:t.result,pnl_usd:t.profitLoss.toFixed(2),notes:t.comment||''}))
  ];
  if (!rows.length) { toast('No trades in selected range'); return; }
  const csv = [Object.keys(rows[0]).join(','), ...rows.map(r => Object.values(r).map(v=>`"${v}"`).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
  a.download = `tradelog-${range}.csv`; a.click();
  toast(`Exported ${rows.length} trades`);
}

/* ── Weekly report ───────────────────────────────────── */
/* ── Report page: range state & date bound calculation ── */
let reportRangeType = 'today';
let lastReport = { from: null, to: null, rfx: [], rbin: [] }; // for download buttons

function getReportDateBounds() {
  const now = new Date();
  let from, to;

  if (reportRangeType === 'today') {
    from = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    to   = now;
  } else if (reportRangeType === 'week') {
    from = new Date(now); from.setDate(from.getDate() - 7);
    to   = now;
  } else if (reportRangeType === 'month') {
    from = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
    to   = now;
  } else if (reportRangeType === 'year') {
    from = new Date(now.getFullYear(), 0, 1, 0, 0, 0);
    to   = now;
  } else if (reportRangeType === 'all') {
    from = new Date(2000, 0, 1);
    to   = now;
  } else { // custom
    const fromVal = document.getElementById('reportFrom').value;
    const toVal   = document.getElementById('reportTo').value;
    if (!fromVal || !toVal) { toast('❌ From এবং To তারিখ দুটোই দাও'); return null; }
    from = new Date(fromVal + 'T00:00:00');
    to   = new Date(toVal + 'T23:59:59');
    if (from > to) { toast('❌ From তারিখ To তারিখের পরে হতে পারবে না'); return null; }
  }
  return { from, to };
}

const reportRangeLabels = {
  today: 'Today', week: 'Last 7 Days', month: 'This Month',
  year: 'This Year', all: 'All Time', custom: 'Custom Range'
};

function generateReport() {
  const bounds = getReportDateBounds();
  if (!bounds) return;
  const { from, to } = bounds;

  const rfx  = state.forex.filter(t  => { const d = new Date(t.date); return d >= from && d <= to; });
  const rbin = state.binary.filter(t => { const d = new Date(t.date); return d >= from && d <= to; });

  lastReport = { from, to, rfx, rbin };

  const all = [...rfx, ...rbin];
  const fmtD = d => d.toISOString().split('T')[0];

  /* ── Core combined metrics ───────────────────────── */
  const totalTrades = all.length;
  const grossProfit  = all.filter(t => t.profitLoss > 0).reduce((s,t) => s + t.profitLoss, 0);
  const grossLoss    = all.filter(t => t.profitLoss < 0).reduce((s,t) => s + t.profitLoss, 0); // negative
  const netProfit    = grossProfit + grossLoss;
  const maxTrade     = all.length ? Math.max(...all.map(t => t.profitLoss)) : 0;
  const minTrade     = all.length ? Math.min(...all.map(t => t.profitLoss)) : 0;
  const winCount     = all.filter(t => t.profitLoss > 0).length;
  const winRate      = totalTrades ? (winCount / totalTrades * 100) : 0;
  const profitFactor = grossLoss !== 0 ? (grossProfit / Math.abs(grossLoss)) : (grossProfit > 0 ? Infinity : 0);

  const turnover =
    rfx.reduce((s,t) => s + (t.lots * 100000 * t.entry), 0) +
    rbin.reduce((s,t) => s + t.stake, 0);

  /* ── Period label ─────────────────────────────────── */
  document.getElementById('reportPeriodLabel').textContent =
    `${reportRangeLabels[reportRangeType]}  ·  ${fmtD(from)} → ${fmtD(to)}`;

  /* ── Summary cards ────────────────────────────────── */
  const summaryCards = [
    { label: 'Total Trades',  val: totalTrades,                sub: `${winCount} wins`, accent: '' },
    { label: 'Win Rate',      val: winRate.toFixed(1) + '%',    sub: '', accent: winRate >= 50 ? 'green' : 'yellow' },
    { label: 'Max Trade',     val: fmtUSD(maxTrade),            sub: 'Best single trade', accent: 'green' },
    { label: 'Min Trade',     val: fmtUSD(minTrade),            sub: 'Worst single trade', accent: 'red' },
    { label: 'Total Turnover',val: '$' + turnover.toFixed(2),   sub: 'Volume traded', accent: 'purple' },
    { label: 'Gross Profit',  val: fmtUSD(grossProfit),         sub: 'Sum of all wins', accent: 'green' },
    { label: 'Gross Loss',    val: fmtUSD(grossLoss),           sub: 'Sum of all losses', accent: 'red' },
    { label: 'Net Profit',    val: fmtUSD(netProfit),           sub: `Profit factor: ${profitFactor===Infinity?'∞':profitFactor.toFixed(2)}`, accent: netProfit>=0?'green':'red' },
  ];

  document.getElementById('reportSummaryGrid').innerHTML = summaryCards.map(c => `
    <div class="rs-card ${c.accent ? 'accent-'+c.accent : ''}">
      <div class="rs-label">${c.label}</div>
      <div class="rs-val ${c.val.toString().includes('-') ? 'neg' : (c.label==='Net Profit'||c.label==='Max Trade'?'pos':'')}">${c.val}</div>
      ${c.sub ? `<div class="rs-sub">${c.sub}</div>` : ''}
    </div>
  `).join('');

  /* ── Forex card ───────────────────────────────────── */
  const fxPL   = rfx.reduce((s,t) => s+t.profitLoss, 0);
  const fxPips = rfx.reduce((s,t) => s+t.pips, 0);
  const fxWins = rfx.filter(t=>t.profitLoss>0).length;

  document.getElementById('reportForexBody').innerHTML = rfx.length ? `
    <div class="rtc-row"><span class="rtc-row-label">Trades</span><span class="rtc-row-val">${rfx.length}</span></div>
    <div class="rtc-row"><span class="rtc-row-label">Net P/L</span><span class="rtc-row-val ${plClass(fxPL)}">${fmtUSD(fxPL)}</span></div>
    <div class="rtc-row"><span class="rtc-row-label">Total Pips</span><span class="rtc-row-val ${plClass(fxPips)}">${fmtPips(fxPips)}</span></div>
    <div class="rtc-row"><span class="rtc-row-label">Win Trades</span><span class="rtc-row-val">${fxWins} / ${rfx.length}</span></div>
  ` : `<div class="rtc-empty">এই সময়সীমায় কোনো forex trade নেই</div>`;

  /* ── Binary card ──────────────────────────────────── */
  const binPL    = rbin.reduce((s,t) => s+t.profitLoss, 0);
  const binWins  = rbin.filter(t=>t.result==='Win').length;
  const binStake = rbin.reduce((s,t) => s+t.stake, 0);

  document.getElementById('reportBinaryBody').innerHTML = rbin.length ? `
    <div class="rtc-row"><span class="rtc-row-label">Trades</span><span class="rtc-row-val">${rbin.length}</span></div>
    <div class="rtc-row"><span class="rtc-row-label">Net P/L</span><span class="rtc-row-val ${plClass(binPL)}">${fmtUSD(binPL)}</span></div>
    <div class="rtc-row"><span class="rtc-row-label">Total Staked</span><span class="rtc-row-val">$${binStake.toFixed(2)}</span></div>
    <div class="rtc-row"><span class="rtc-row-label">Wins</span><span class="rtc-row-val">${binWins} / ${rbin.length}</span></div>
  ` : `<div class="rtc-empty">এই সময়সীমায় কোনো binary trade নেই</div>`;

  /* ── Broker breakdown table ───────────────────────── */
  const ids = [...new Set([...rfx.map(t=>t.brokerId),...rbin.map(t=>t.brokerId)])];
  const brokerTbody = document.querySelector('#reportBrokerTable tbody');
  if (!ids.length) {
    brokerTbody.innerHTML = '<tr class="empty-row"><td colspan="4">এই সময়সীমায় কোনো trade নেই</td></tr>';
  } else {
    brokerTbody.innerHTML = ids.map(id => {
      const bf = rfx.filter(t=>t.brokerId===id), bb = rbin.filter(t=>t.brokerId===id);
      const pl = [...bf,...bb].reduce((s,t)=>s+t.profitLoss, 0);
      return `<tr>
        <td><strong>${bname(id)}</strong></td>
        <td class="mono">${bf.length}</td>
        <td class="mono">${bb.length}</td>
        <td class="${plClass(pl)}">${fmtUSD(pl)}</td>
      </tr>`;
    }).join('');
  }

  document.getElementById('reportResult').classList.remove('hidden');
  document.getElementById('downloadReportTxt').classList.remove('hidden');
  document.getElementById('downloadReportExcel').classList.remove('hidden');
  document.getElementById('downloadReportPdf').classList.remove('hidden');

  toast('Report generated!');
}

/* ── Build a plain-text version (used only for .txt download) ── */
function buildReportText() {
  const { from, to, rfx, rbin } = lastReport;
  const fmtD = d => d.toISOString().split('T')[0];
  const all = [...rfx, ...rbin];

  const fxPL   = rfx.reduce((s,t) => s+t.profitLoss, 0);
  const binPL  = rbin.reduce((s,t) => s+t.profitLoss, 0);
  const fxPips = rfx.reduce((s,t) => s+t.pips, 0);
  const grossProfit = all.filter(t=>t.profitLoss>0).reduce((s,t)=>s+t.profitLoss,0);
  const grossLoss   = all.filter(t=>t.profitLoss<0).reduce((s,t)=>s+t.profitLoss,0);
  const maxTrade = all.length ? Math.max(...all.map(t=>t.profitLoss)) : 0;
  const minTrade = all.length ? Math.min(...all.map(t=>t.profitLoss)) : 0;
  const turnover = rfx.reduce((s,t)=>s+(t.lots*100000*t.entry),0) + rbin.reduce((s,t)=>s+t.stake,0);

  const lines = [
    '═══════════════════════════════════════════════════',
    `   TRADELOG PRO  ·  ${reportRangeLabels[reportRangeType]} Report`,
    '═══════════════════════════════════════════════════',
    `  Period : ${fmtD(from)}  →  ${fmtD(to)}`,
    '',
    '  SUMMARY',
    `  ├─ Total Trades   : ${all.length}`,
    `  ├─ Max Trade      : ${fmtUSD(maxTrade)}`,
    `  ├─ Min Trade      : ${fmtUSD(minTrade)}`,
    `  ├─ Total Turnover : $${turnover.toFixed(2)}`,
    `  ├─ Gross Profit   : ${fmtUSD(grossProfit)}`,
    `  ├─ Gross Loss     : ${fmtUSD(grossLoss)}`,
    `  └─ Net Profit     : ${fmtUSD(grossProfit+grossLoss)}`,
    '',
    '  FOREX',
    `  ├─ Trades      : ${rfx.length}`,
    `  ├─ Net P/L     : ${fmtUSD(fxPL)}`,
    `  ├─ Total Pips  : ${fmtPips(fxPips)}`,
    `  └─ Win Trades  : ${rfx.filter(t=>t.profitLoss>0).length}`,
    '',
    '  BINARY OPTIONS',
    `  ├─ Trades      : ${rbin.length}`,
    `  ├─ Net P/L     : ${fmtUSD(binPL)}`,
    `  └─ Wins        : ${rbin.filter(t=>t.result==='Win').length}`,
    '',
    '  BROKER BREAKDOWN',
  ];

  const ids = [...new Set([...rfx.map(t=>t.brokerId),...rbin.map(t=>t.brokerId)])];
  if (!ids.length) lines.push('  └─ No trades in this period');
  ids.forEach(id => {
    const n  = bname(id);
    const bf = rfx.filter(t=>t.brokerId===id), bb = rbin.filter(t=>t.brokerId===id);
    const pl = [...bf,...bb].reduce((s,t)=>s+t.profitLoss, 0);
    lines.push(`  ├─ ${n.padEnd(16)}: ${bf.length}fx, ${bb.length}bin → ${fmtUSD(pl)}`);
  });
  lines.push('','═══════════════════════════════════════════════════');
  return lines.join('\n');
}

/* ── Download the generated report as a .txt file ────── */
function downloadReportTxt() {
  if (!lastReport.from) { toast('আগে Generate Report করো'); return; }
  const fmtD = d => d.toISOString().split('T')[0];
  downloadFile(buildReportText(), `tradelog-report-${fmtD(lastReport.from)}_to_${fmtD(lastReport.to)}.txt`, 'text/plain;charset=utf-8');
  toast('📄 Report downloaded');

}

/* ── Download a COLORED Excel (.xlsx) report — uses ExcelJS ── */
async function downloadReportExcel() {
  if (!lastReport.from) { toast('আগে Generate Report করো'); return; }
  const { from, to, rfx, rbin } = lastReport;
  const all = [...rfx, ...rbin];
  if (!all.length) { toast('এই সময়সীমায় কোনো trade নেই'); return; }

  const wb = new ExcelJS.Workbook();
  wb.creator = 'TradeLog Pro';
  wb.created = new Date();

  const HEADER_BG = 'FF1E3A5F', HEADER_FONT = 'FFFFFFFF';
  const GREEN_BG  = 'FFD1FAE5', GREEN_FONT  = 'FF15803D';
  const RED_BG    = 'FFFEE2E2', RED_FONT    = 'FFB91C1C';

  function styleHeaderRow(row) {
    row.eachCell(cell => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_BG } };
      cell.font = { bold: true, color: { argb: HEADER_FONT } };
      cell.alignment = { vertical: 'middle' };
    });
  }
  function colorPLCell(cell, val) {
    cell.numFmt = '$#,##0.00';
    if (val > 0) { cell.fill = { type:'pattern', pattern:'solid', fgColor:{argb:GREEN_BG} }; cell.font = { color:{argb:GREEN_FONT}, bold:true }; }
    else if (val < 0) { cell.fill = { type:'pattern', pattern:'solid', fgColor:{argb:RED_BG} }; cell.font = { color:{argb:RED_FONT}, bold:true }; }
  }

  /* ── Summary sheet ── */
  const grossProfit = all.filter(t=>t.profitLoss>0).reduce((s,t)=>s+t.profitLoss,0);
  const grossLoss   = all.filter(t=>t.profitLoss<0).reduce((s,t)=>s+t.profitLoss,0);
  const maxTrade = Math.max(...all.map(t=>t.profitLoss));
  const minTrade = Math.min(...all.map(t=>t.profitLoss));
  const turnover = rfx.reduce((s,t)=>s+(t.lots*100000*t.entry),0) + rbin.reduce((s,t)=>s+t.stake,0);
  const winCount = all.filter(t=>t.profitLoss>0).length;
  const winRate  = (winCount/all.length*100);

  const sumSheet = wb.addWorksheet('Summary');
  sumSheet.columns = [{ width: 22 }, { width: 18 }];
  sumSheet.mergeCells('A1:B1');
  sumSheet.getCell('A1').value = 'TradeLog Pro — Performance Report';
  sumSheet.getCell('A1').font = { bold: true, size: 14, color: { argb: HEADER_BG } };
  sumSheet.mergeCells('A2:B2');
  sumSheet.getCell('A2').value = `${reportRangeLabels[reportRangeType]}  ·  ${from.toISOString().split('T')[0]} → ${to.toISOString().split('T')[0]}`;
  sumSheet.getCell('A2').font = { italic: true, color: { argb: 'FF666666' } };
  sumSheet.addRow([]);

  const headerRow = sumSheet.addRow(['Metric', 'Value']);
  styleHeaderRow(headerRow);

  const metricRows = [
    ['Total Trades', all.length, false],
    ['Win Rate', winRate.toFixed(1) + '%', false],
    ['Max Trade', maxTrade, true],
    ['Min Trade', minTrade, true],
    ['Total Turnover', turnover, false],
    ['Gross Profit', grossProfit, true],
    ['Gross Loss', grossLoss, true],
    ['Net Profit', grossProfit + grossLoss, true],
  ];
  metricRows.forEach(([label, val, colorIt]) => {
    const row = sumSheet.addRow([label, val]);
    if (colorIt) colorPLCell(row.getCell(2), val);
    else if (typeof val === 'number') row.getCell(2).numFmt = '$#,##0.00';
  });

  /* ── Forex sheet ── */
  const fxSheet = wb.addWorksheet('Forex Trades');
  fxSheet.columns = [
    { header:'Date', key:'date', width:14 }, { header:'Pair', key:'pair', width:10 },
    { header:'Broker', key:'broker', width:16 }, { header:'Direction', key:'dir', width:10 },
    { header:'Entry', key:'entry', width:10 }, { header:'Exit', key:'exit', width:10 },
    { header:'Lots', key:'lots', width:8 }, { header:'Pips', key:'pips', width:10 },
    { header:'P/L (USD)', key:'pl', width:13 }, { header:'Notes', key:'notes', width:28 },
  ];
  styleHeaderRow(fxSheet.getRow(1));
  if (rfx.length) {
    rfx.forEach(t => {
      const row = fxSheet.addRow({ date:t.date, pair:t.pair, broker:bname(t.brokerId), dir:t.type, entry:t.entry, exit:t.exit, lots:t.lots, pips:t.pips, pl:t.profitLoss, notes:t.comment||'' });
      colorPLCell(row.getCell('pl'), t.profitLoss);
    });
  } else {
    fxSheet.addRow(['No forex trades in this period']);
  }

  /* ── Binary sheet ── */
  const binSheet = wb.addWorksheet('Binary Trades');
  binSheet.columns = [
    { header:'Date', key:'date', width:20 }, { header:'Broker', key:'broker', width:16 },
    { header:'Stake', key:'stake', width:10 }, { header:'Payout %', key:'payout', width:10 },
    { header:'Result', key:'result', width:10 }, { header:'P/L (USD)', key:'pl', width:13 },
    { header:'Notes', key:'notes', width:28 },
  ];
  styleHeaderRow(binSheet.getRow(1));
  if (rbin.length) {
    rbin.forEach(t => {
      const row = binSheet.addRow({ date:t.date, broker:bname(t.brokerId), stake:t.stake, payout:t.returnPercent, result:t.result, pl:t.profitLoss, notes:t.comment||'' });
      colorPLCell(row.getCell('pl'), t.profitLoss);
    });
  } else {
    binSheet.addRow(['No binary trades in this period']);
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob   = new Blob([buffer], { type: 'application/octet-stream' });
  const url    = URL.createObjectURL(blob);
  const a      = document.createElement('a');
  const fmtD   = d => d.toISOString().split('T')[0];
  a.href = url; a.download = `tradelog-report-${fmtD(from)}_to_${fmtD(to)}.xlsx`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast('📗 Excel file downloaded');
}

/* ── Download a fully organized PDF — header summary + all data ── */
function downloadReportPDF() {
  if (!lastReport.from) { toast('আগে Generate Report করো'); return; }
  const { from, to, rfx, rbin } = lastReport;
  const all = [...rfx, ...rbin];
  if (!all.length) { toast('এই সময়সীমায় কোনো trade নেই'); return; }

  const fmtD = d => d.toISOString().split('T')[0];
  const grossProfit = all.filter(t=>t.profitLoss>0).reduce((s,t)=>s+t.profitLoss,0);
  const grossLoss   = all.filter(t=>t.profitLoss<0).reduce((s,t)=>s+t.profitLoss,0);
  const maxTrade = Math.max(...all.map(t=>t.profitLoss));
  const minTrade = Math.min(...all.map(t=>t.profitLoss));
  const turnover = rfx.reduce((s,t)=>s+(t.lots*100000*t.entry),0) + rbin.reduce((s,t)=>s+t.stake,0);
  const winCount = all.filter(t=>t.profitLoss>0).length;
  const winRate  = (winCount/all.length*100);
  const netProfit = grossProfit + grossLoss;

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const GREEN = [16,128,68], RED = [185,28,28], DARK = [30,58,95];

  // Header band
  doc.setFillColor(...DARK);
  doc.rect(0, 0, pageWidth, 68, 'F');
  doc.setTextColor(255,255,255);
  doc.setFontSize(17); doc.setFont(undefined, 'bold');
  doc.text('TradeLog Pro — Performance Report', 30, 30);
  doc.setFontSize(10); doc.setFont(undefined, 'normal');
  doc.text(`${reportRangeLabels[reportRangeType]}  ·  ${fmtD(from)}  to  ${fmtD(to)}`, 30, 48);

  let y = 92;
  doc.setTextColor(20,20,20);
  doc.setFontSize(13); doc.setFont(undefined, 'bold');
  doc.text('Summary', 30, y);
  y += 8;

  const summaryRows = [
    ['Total Trades', String(all.length)],
    ['Win Rate', winRate.toFixed(1) + '%'],
    ['Max Trade', fmtUSD(maxTrade)],
    ['Min Trade', fmtUSD(minTrade)],
    ['Total Turnover', '$' + turnover.toFixed(2)],
    ['Gross Profit', fmtUSD(grossProfit)],
    ['Gross Loss', fmtUSD(grossLoss)],
    ['Net Profit', fmtUSD(netProfit)],
  ];

  doc.autoTable({
    startY: y, theme: 'grid',
    head: [['Metric','Value']],
    body: summaryRows,
    styles: { fontSize: 10, cellPadding: 6 },
    headStyles: { fillColor: DARK, textColor: 255, fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 1) {
        const text = String(data.cell.raw);
        if (text.includes('-$')) data.cell.styles.textColor = RED;
        else if (text.includes('+$') || text.includes('%')) data.cell.styles.textColor = GREEN;
      }
    }
  });
  y = doc.lastAutoTable.finalY + 24;

  // Forex section
  doc.setFontSize(13); doc.setFont(undefined, 'bold'); doc.setTextColor(20,20,20);
  doc.text('Forex Trades', 30, y);
  y += 8;
  if (rfx.length) {
    doc.autoTable({
      startY: y, theme: 'striped',
      head: [['Date','Pair','Broker','Dir','Entry','Exit','Lots','Pips','P/L']],
      body: rfx.map(t => [t.date, t.pair, bname(t.brokerId), t.type, t.entry, t.exit, t.lots, fmtPips(t.pips), fmtUSD(t.profitLoss)]),
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [59,130,246], textColor: 255 },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 8) {
          data.cell.styles.textColor = String(data.cell.raw).includes('-') ? RED : GREEN;
          data.cell.styles.fontStyle = 'bold';
        }
      }
    });
    y = doc.lastAutoTable.finalY + 20;
  } else {
    doc.setFontSize(9); doc.setFont(undefined, 'italic'); doc.setTextColor(120,120,120);
    doc.text('No forex trades in this period', 30, y + 4);
    y += 24;
  }

  // Page-break safety before Binary section
  if (y > doc.internal.pageSize.getHeight() - 100) { doc.addPage(); y = 40; }

  // Binary section
  doc.setFontSize(13); doc.setFont(undefined, 'bold'); doc.setTextColor(20,20,20);
  doc.text('Binary Trades', 30, y);
  y += 8;
  if (rbin.length) {
    doc.autoTable({
      startY: y, theme: 'striped',
      head: [['Date','Broker','Stake','Payout %','Result','P/L']],
      body: rbin.map(t => [t.date, bname(t.brokerId), '$'+t.stake.toFixed(2), t.returnPercent+'%', t.result, fmtUSD(t.profitLoss)]),
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [245,158,11], textColor: 255 },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 5) {
          data.cell.styles.textColor = String(data.cell.raw).includes('-') ? RED : GREEN;
          data.cell.styles.fontStyle = 'bold';
        }
      }
    });
    y = doc.lastAutoTable.finalY + 20;
  } else {
    doc.setFontSize(9); doc.setFont(undefined, 'italic'); doc.setTextColor(120,120,120);
    doc.text('No binary trades in this period', 30, y + 4);
    y += 24;
  }

  if (y > doc.internal.pageSize.getHeight() - 100) { doc.addPage(); y = 40; }

  // Broker breakdown
  const ids = [...new Set([...rfx.map(t=>t.brokerId), ...rbin.map(t=>t.brokerId)])];
  if (ids.length) {
    doc.setFontSize(13); doc.setFont(undefined, 'bold'); doc.setTextColor(20,20,20);
    doc.text('Broker Breakdown', 30, y);
    y += 8;
    const brokerRows = ids.map(id => {
      const bf = rfx.filter(t=>t.brokerId===id), bb = rbin.filter(t=>t.brokerId===id);
      const pl = [...bf,...bb].reduce((s,t)=>s+t.profitLoss,0);
      return [bname(id), String(bf.length), String(bb.length), fmtUSD(pl)];
    });
    doc.autoTable({
      startY: y, theme: 'grid',
      head: [['Broker','Forex','Binary','P/L']],
      body: brokerRows,
      styles: { fontSize: 9, cellPadding: 5 },
      headStyles: { fillColor: DARK, textColor: 255 },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 3) {
          data.cell.styles.textColor = String(data.cell.raw).includes('-') ? RED : GREEN;
          data.cell.styles.fontStyle = 'bold';
        }
      }
    });
  }

  doc.save(`tradelog-report-${fmtD(from)}_to_${fmtD(to)}.pdf`);
  toast('📕 PDF downloaded');
}

/* ── Wire up the report page ─────────────────────────── */
function initReportPage() {
  document.querySelectorAll('.rr-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.rr-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      reportRangeType = tab.dataset.range;
      document.getElementById('customRangeRow').classList.toggle('hidden', reportRangeType !== 'custom');

      if (reportRangeType === 'custom') {
        const todayStr = new Date().toISOString().split('T')[0];
        if (!document.getElementById('reportFrom').value) document.getElementById('reportFrom').value = todayStr;
        if (!document.getElementById('reportTo').value)   document.getElementById('reportTo').value   = todayStr;
      }
    });
  });

  document.getElementById('downloadReportTxt').addEventListener('click', downloadReportTxt);
  document.getElementById('downloadReportExcel').addEventListener('click', downloadReportExcel);
  document.getElementById('downloadReportPdf').addEventListener('click', downloadReportPDF);
}


/* ═══════════════════════════════════════════════════════
   CALCULATORS
═══════════════════════════════════════════════════════ */

/* Position Size */
function calcPositionSize() {
  const balance = parseFloat(document.getElementById('ps-balance').value);
  const riskPct = parseFloat(document.getElementById('ps-risk').value);
  const slPips  = parseFloat(document.getElementById('ps-sl').value);
  const pType   = document.getElementById('ps-pair').value;
  if ([balance,riskPct,slPips].some(isNaN)) { toast('Fill all fields'); return; }

  const riskAmt    = balance * riskPct / 100;
  const pipVal1Lot = pType === 'jpy' ? 9.1 : 10; // approximate
  const pipValLot  = slPips * pipVal1Lot;
  const lots       = riskAmt / pipValLot;
  const micro      = Math.round(lots / 0.01) * 0.01;

  document.getElementById('ps-lots').textContent = micro.toFixed(2) + ' lots';
  document.getElementById('ps-riskamt').textContent = '$' + riskAmt.toFixed(2);
  document.getElementById('ps-pipval').textContent = '$' + (micro * pipVal1Lot).toFixed(2);
  showR('ps-result');
}

/* Pip Value */
function calcPipValue() {
  const lots  = parseFloat(document.getElementById('pv-lots').value);
  const pType = document.getElementById('pv-pair').value;
  const price = parseFloat(document.getElementById('pv-price').value);
  if (isNaN(lots)) { toast('Enter lot size'); return; }

  let pv;
  if (pType === 'jpy') {
    pv = (0.01 / (isNaN(price)||price===0 ? 150 : price)) * lots * 100000;
  } else {
    pv = 0.0001 * lots * 100000; // = lots * 10
  }

  document.getElementById('pv-val').textContent = '$' + pv.toFixed(3) + ' per pip';
  document.getElementById('pv-10').textContent  = '$' + (pv * 10).toFixed(2);
  document.getElementById('pv-50').textContent  = '$' + (pv * 50).toFixed(2);
  showR('pv-result');
}

/* Risk % */
function calcRiskPct() {
  const balance = parseFloat(document.getElementById('rp-balance').value);
  const lots    = parseFloat(document.getElementById('rp-lots').value);
  const sl      = parseFloat(document.getElementById('rp-sl').value);
  const pType   = document.getElementById('rp-pair').value;
  if ([balance,lots,sl].some(isNaN)) { toast('Fill all fields'); return; }

  const pipVal1Lot = pType === 'jpy' ? 9.1 : 10;
  const riskAmt  = sl * pipVal1Lot * lots;
  const riskPct  = (riskAmt / balance) * 100;
  const safe     = riskPct <= 2;

  document.getElementById('rp-val').textContent = '$' + riskAmt.toFixed(2);
  document.getElementById('rp-pct').textContent = riskPct.toFixed(2) + '%';
  document.getElementById('rp-safe').textContent = safe ? '✅ Safe' : '⚠️ High Risk';
  document.getElementById('rp-safe').style.color = safe ? 'var(--green)' : 'var(--red)';
  document.getElementById('rp-val').style.color = safe ? 'var(--green)' : 'var(--red)';
  showR('rp-result');
}

/* Risk:Reward */
function calcRRRatio() {
  const entry = parseFloat(document.getElementById('rr-entry').value);
  const sl    = parseFloat(document.getElementById('rr-sl').value);
  const tp    = parseFloat(document.getElementById('rr-tp').value);
  const pType = document.getElementById('rr-pair').value;
  if ([entry,sl,tp].some(isNaN)) { toast('Fill all fields'); return; }

  const ps     = pType === 'jpy' ? 0.01 : 0.0001;
  const rPips  = Math.abs(entry - sl) / ps;
  const rwPips = Math.abs(tp - entry) / ps;
  const rr     = rwPips / rPips;
  const good   = rr >= 2;

  document.getElementById('rr-val').textContent = `1 : ${rr.toFixed(2)}`;
  document.getElementById('rr-val').style.color = good ? 'var(--green)' : 'var(--yellow)';
  document.getElementById('rr-risk').textContent   = rPips.toFixed(1) + ' pips';
  document.getElementById('rr-reward').textContent = rwPips.toFixed(1) + ' pips';
  showR('rr-result');
}

/* Swap / Carry */
function calcSwap() {
  const lots  = parseFloat(document.getElementById('sw-lots').value);
  const rate  = parseFloat(document.getElementById('sw-rate').value);
  const days  = parseFloat(document.getElementById('sw-days').value);
  const pType = document.getElementById('sw-pair').value;
  if ([lots,rate,days].some(isNaN)) { toast('Fill all fields'); return; }

  const pipVal = (pType === 'jpy' ? 9.1 : 10) * lots;
  const perDay = rate * pipVal;
  const total  = perDay * days;

  document.getElementById('sw-val').textContent = (total >= 0 ? '+$' : '-$') + Math.abs(total).toFixed(2);
  document.getElementById('sw-val').style.color = total >= 0 ? 'var(--green)' : 'var(--red)';
  document.getElementById('sw-day').textContent  = (perDay >= 0 ? '+$' : '-$') + Math.abs(perDay).toFixed(2);
  document.getElementById('sw-week').textContent = (perDay*7 >= 0 ? '+$' : '-$') + Math.abs(perDay * 7).toFixed(2);
  showR('sw-result');
}

/* Compounding */
function calcCompound() {
  const balance  = parseFloat(document.getElementById('cp-balance').value);
  const rate     = parseFloat(document.getElementById('cp-rate').value) / 100;
  let   periods  = parseInt(document.getElementById('cp-periods').value);
  if ([balance,rate].some(isNaN) || isNaN(periods) || periods < 1) { toast('Fill all fields'); return; }

  const MAX_PERIODS = 10000; // ~27 years daily / 192 years weekly / 833 years monthly
  if (periods > MAX_PERIODS) {
    toast(`⚠️ সর্বোচ্চ ${MAX_PERIODS} periods সাপোর্ট করে — সেই অনুযায়ী হিসাব হচ্ছে`);
    periods = MAX_PERIODS;
  }

  const rows = []; let cur = balance;
  for (let i = 1; i <= periods; i++) {
    const profit = cur * rate;
    cur += profit;
    rows.push({ period: i, balance: cur, profit, growth: ((cur - balance) / balance) * 100 });
  }

  const final   = rows[rows.length - 1].balance;
  const totalPr = final - balance;
  const totalRt = (totalPr / balance) * 100;

  document.getElementById('cp-final').textContent = '$' + final.toFixed(2);
  document.getElementById('cp-profit').textContent = '$' + totalPr.toFixed(2);
  document.getElementById('cp-ret').textContent    = totalRt.toFixed(1) + '%';
  document.getElementById('cp-profit').style.color = 'var(--green)';
  showR('cp-result');

  // Table — build as one HTML string for speed (matters when periods is in the thousands)
  const tbody = document.getElementById('cp-tbody');
  let rowsHtml = '';
  rows.forEach(r => {
    rowsHtml += `<tr><td>${r.period}</td><td>$${r.balance.toFixed(2)}</td><td class="pos">+$${r.profit.toFixed(2)}</td><td class="pos">+${r.growth.toFixed(1)}%</td></tr>`;
  });
  tbody.innerHTML = rowsHtml;

  // Chart
  const labels = rows.map(r => r.period);
  const data   = rows.map(r => parseFloat(r.balance.toFixed(2)));
  const ctx    = document.getElementById('compoundChart').getContext('2d');

  if (compoundChart) { compoundChart.destroy(); compoundChart = null; }
  const gc = state.theme === 'light' ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
  const tc = state.theme === 'light' ? '#8faab8' : '#4a6a88';
  compoundChart = new Chart(ctx, {
    type: 'line',
    data: { labels, datasets: [{ label:'Balance', data, borderColor:'#22c55e', backgroundColor:'rgba(34,197,94,0.1)', borderWidth:2, pointRadius:0, fill:true, tension:0.4 }] },
    options: { responsive:true, maintainAspectRatio:false, plugins:{ legend:{display:false} }, scales:{ x:{ grid:{color:gc}, ticks:{color:tc,maxTicksLimit:8,font:{size:11}} }, y:{ grid:{color:gc}, ticks:{color:tc,font:{size:11},callback:v=>'$'+v.toFixed(0)} } } }
  });
}

/* ── Events ──────────────────────────────────────────── */
function attachEvents() {

  // Nav
  document.querySelectorAll('.nav-btn').forEach(b => b.addEventListener('click', () => navigate(b.dataset.target)));
  document.getElementById('homeButton').addEventListener('click', () => navigate('dashboard'));

  // Theme
  document.getElementById('themeToggle').addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    initTheme(); save();
    if (equityChart) { equityChart.destroy(); equityChart = null; }
    if (donutChart)  { donutChart.destroy();  donutChart  = null; }
    if (compoundChart) { compoundChart.destroy(); compoundChart = null; }
    updateEquityChart();
  });

  // Broker selects
  document.getElementById('forexBroker').addEventListener('change', () => { launcher('forex'); populatePairs(); });
  document.getElementById('binaryBroker').addEventListener('change', () => launcher('binary'));

  // Show forms
  document.getElementById('showForexEntry').addEventListener('click', () => document.getElementById('forexForm').classList.toggle('hidden'));
  document.getElementById('showBinaryEntry').addEventListener('click', () => {
    const form = document.getElementById('binaryForm');
    form.classList.toggle('hidden');
    if (!form.classList.contains('hidden')) {
      setEntryTimeNow('binaryDate');
      updateExpiryHint('binaryDate', 'binaryExpiryHint');
    }
  });

  // Forex trade submit
  document.getElementById('forexForm').addEventListener('submit', e => {
    e.preventDefault();
    const pair   = document.getElementById('forexPair').value;
    const entry  = parseFloat(document.getElementById('forexEntry').value);
    const exit   = parseFloat(document.getElementById('forexExit').value);
    const lots   = parseFloat(document.getElementById('forexLots').value);
    const dir    = document.getElementById('forexType').value;
    const {pips, pl} = calcForexPL(pair, entry, exit, dir, lots);
    const trade = {
      date:       document.getElementById('forexDate').value,
      pair, brokerId: document.getElementById('forexBroker').value,
      type: dir, entry, exit, lots, pips, profitLoss: pl,
      comment: document.getElementById('forexComment').value
    };
    state.forex.unshift(trade); save(); renderTrades();
    e.target.reset(); document.getElementById('forexDate').value = new Date().toISOString().split('T')[0];
    document.getElementById('forexForm').classList.add('hidden');
    toast(`Forex saved — ${fmtPips(pips)} pips · ${fmtUSD(pl)}`);
  });

  // Binary trade submit
  document.getElementById('binaryForm').addEventListener('submit', e => {
    e.preventDefault();
    const stake  = parseFloat(document.getElementById('binaryStake').value);
    const ret    = parseFloat(document.getElementById('binaryReturn').value);
    const result = document.getElementById('binaryResult').value;
    const pl     = calcBinaryPL(stake, ret, result);
    const trade = {
      date:         document.getElementById('binaryDate').value,
      brokerId:     document.getElementById('binaryBroker').value,
      stake, returnPercent: ret, result, profitLoss: pl,
      comment: document.getElementById('binaryComment').value
    };
    state.binary.unshift(trade); save(); renderTrades();
    e.target.reset(); document.getElementById('binaryDate').value = new Date().toISOString().split('T')[0];
    document.getElementById('binaryForm').classList.add('hidden');
    toast(`Binary ${result} — ${fmtUSD(pl)}`);
  });

  // Add broker
  document.getElementById('brokerForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = document.getElementById('brokerName').value.trim();
    const type = document.getElementById('brokerType').value;
    if (!name) return;
    state.brokers.push({id:'b'+Date.now(), name, type});
    save(); refreshSelects(); renderBrokerTable(); renderBinaryBrokerTable(); launcher('forex'); launcher('binary');
    e.target.reset(); toast(`${name} added`);
  });

  // Binary broker form
  document.getElementById('binaryBrokerForm').addEventListener('submit', e => {
    e.preventDefault();
    const nameEl = document.getElementById('binaryBrokerName');
    const typeEl = document.getElementById('binaryBrokerType');
    const editId = e.target.dataset.editing;
    const name   = nameEl.value.trim(), type = typeEl.value;
    if (!name) return;
    if (editId) {
      const b = state.brokers.find(b=>b.id===editId);
      if (b) { b.name = name; b.type = type; }
      delete e.target.dataset.editing;
      e.target.querySelector('button').textContent = 'Save Binary Broker';
    } else {
      state.brokers.push({id:'b'+Date.now(), name, type});
    }
    save(); refreshSelects(); renderBrokerTable(); renderBinaryBrokerTable();
    e.target.reset(); toast('Binary broker saved');
  });

  // Broker table remove
  document.querySelector('#brokerTable tbody').addEventListener('click', e => {
    if (!e.target.matches('button')) return;
    state.brokers = state.brokers.filter(b => b.id !== e.target.dataset.id);
    save(); refreshSelects(); renderBrokerTable(); renderBinaryBrokerTable(); renderTrades(); toast('Broker removed');
  });

  // Binary broker table actions
  document.querySelector('#binaryBrokerTable tbody').addEventListener('click', e => {
    if (!e.target.matches('button')) return;
    const {action, id} = e.target.dataset;
    if (action === 'del-bb') {
      state.brokers = state.brokers.filter(b => b.id !== id);
      save(); refreshSelects(); renderBrokerTable(); renderBinaryBrokerTable(); renderTrades(); toast('Broker removed');
    }
    if (action === 'edit-bb') {
      const b = state.brokers.find(b=>b.id===id); if (!b) return;
      document.getElementById('binaryBrokerName').value = b.name;
      document.getElementById('binaryBrokerType').value = b.type;
      const f = document.getElementById('binaryBrokerForm');
      f.dataset.editing = b.id;
      f.querySelector('button').textContent = 'Update Broker';
    }
  });

  // Trade table delete buttons
  document.querySelector('#forexTable tbody').addEventListener('click', e => {
    if (!e.target.matches('button')) return;
    state.forex.splice(parseInt(e.target.dataset.i), 1);
    save(); renderTrades(); toast('Trade deleted');
  });
  document.querySelector('#binaryTable tbody').addEventListener('click', e => {
    if (!e.target.matches('button')) return;
    state.binary.splice(parseInt(e.target.dataset.i), 1);
    save(); renderTrades(); toast('Trade deleted');
  });

  // Export & report
  document.getElementById('downloadHistory').addEventListener('click', downloadCSV);
  document.getElementById('generateReport').addEventListener('click', generateReport);

  // NOTE: Calculator buttons now use onclick="" attributes directly (16-calc card redesign).
  // Compound period tabs are bound separately below (outside attachEvents) to avoid
  // depending on calculator-page-specific elements existing at this point.
}

/* ── Init ────────────────────────────────────────────── */

function initAdminTabs() {
  document.querySelectorAll('.adm-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.adm-tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.adm-panel').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById('adm-' + tab.dataset.adm).classList.add('active');
      if (tab.dataset.adm === 'forex')   renderAdminFxTable();
      if (tab.dataset.adm === 'binary')  renderAdminBinTable();
      if (tab.dataset.adm === 'brokers') renderAdminBkTable();
    });
  });
}

/* ── Update Admin Header Stats ───────────────────────── */
function updateAdminStats() {
  document.getElementById('adm-fx-num').textContent  = state.forex.length;
  document.getElementById('adm-bin-num').textContent = state.binary.length;
  document.getElementById('adm-bk-num').textContent  = state.brokers.length;
}

/* ── Forex Admin Table ───────────────────────────────── */
function renderAdminFxTable(filter = {}) {
  const tbody = document.getElementById('admFxBody');
  tbody.innerHTML = '';
  updateAdminStats();

  let trades = [...state.forex];

  // Search filter
  if (filter.search) {
    const q = filter.search.toLowerCase();
    trades = trades.filter(t =>
      t.pair?.toLowerCase().includes(q) ||
      bname(t.brokerId).toLowerCase().includes(q) ||
      t.date?.includes(q) ||
      t.comment?.toLowerCase().includes(q)
    );
  }
  // Direction filter
  if (filter.dir) trades = trades.filter(t => t.type === filter.dir);
  // Result filter
  if (filter.result === 'profit') trades = trades.filter(t => t.profitLoss > 0);
  if (filter.result === 'loss')   trades = trades.filter(t => t.profitLoss < 0);

  document.getElementById('adm-fx-badge').textContent = trades.length + ' records';

  if (!trades.length) {
    tbody.innerHTML = '<tr class="empty-row"><td colspan="12">No forex trades found</td></tr>';
    return;
  }

  trades.forEach((t, i) => {
    const realIdx = state.forex.indexOf(t);
    const pc  = plClass(t.profitLoss);
    const dc  = t.type === 'Long' ? 'badge-win' : 'badge-lose';
    const row = document.createElement('tr');
    row.innerHTML = `
      <td class="mono" style="color:var(--muted)">${realIdx + 1}</td>
      <td class="mono">${t.date}</td>
      <td><strong>${t.pair}</strong></td>
      <td>${bname(t.brokerId)}</td>
      <td><span class="badge ${dc}">${t.type}</span></td>
      <td class="mono">${t.entry}</td>
      <td class="mono">${t.exit}</td>
      <td class="mono">${t.lots}</td>
      <td class="${pc}">${fmtPips(t.pips ?? 0)}</td>
      <td class="${pc}">${fmtUSD(t.profitLoss)}</td>
      <td class="adm-notes" title="${t.comment || ''}">${t.comment || '—'}</td>
      <td>
        <div class="adm-actions-cell">
          <button class="adm-edit-btn" data-type="fx" data-i="${realIdx}">✏ Edit</button>
          <button class="adm-del-btn"  data-type="fx" data-i="${realIdx}">✕</button>
        </div>
      </td>`;
    tbody.appendChild(row);
  });
}

/* ── Binary Admin Table ──────────────────────────────── */
function renderAdminBinTable(filter = {}) {
  const tbody = document.getElementById('admBinBody');
  tbody.innerHTML = '';
  updateAdminStats();

  let trades = [...state.binary];

  if (filter.search) {
    const q = filter.search.toLowerCase();
    trades = trades.filter(t =>
      bname(t.brokerId).toLowerCase().includes(q) ||
      t.date?.includes(q) ||
      t.comment?.toLowerCase().includes(q)
    );
  }
  if (filter.result) trades = trades.filter(t => t.result === filter.result);

  document.getElementById('adm-bin-badge').textContent = trades.length + ' records';

  if (!trades.length) {
    tbody.innerHTML = '<tr class="empty-row"><td colspan="9">No binary trades found</td></tr>';
    return;
  }

  trades.forEach((t, i) => {
    const realIdx = state.binary.indexOf(t);
    const pc  = plClass(t.profitLoss);
    const row = document.createElement('tr');
    row.innerHTML = `
      <td class="mono" style="color:var(--muted)">${realIdx + 1}</td>
      <td class="mono">${fmtBinaryDateTime(t.date)}</td>
      <td>${bname(t.brokerId)}</td>
      <td class="mono">$${t.stake?.toFixed(2)}</td>
      <td class="mono">${t.returnPercent?.toFixed(1)}%</td>
      <td>${resultBadge(t.result)}</td>
      <td class="${pc}">${fmtUSD(t.profitLoss)}</td>
      <td class="adm-notes" title="${t.comment || ''}">${t.comment || '—'}</td>
      <td>
        <div class="adm-actions-cell">
          <button class="adm-edit-btn" data-type="bin" data-i="${realIdx}">✏ Edit</button>
          <button class="adm-del-btn"  data-type="bin" data-i="${realIdx}">✕</button>
        </div>
      </td>`;
    tbody.appendChild(row);
  });
}

/* ── Broker Admin Table ──────────────────────────────── */
function renderAdminBkTable() {
  const tbody = document.getElementById('admBkBody');
  tbody.innerHTML = '';
  updateAdminStats();

  document.getElementById('adm-bk-badge').textContent = state.brokers.length + ' brokers';

  if (!state.brokers.length) {
    tbody.innerHTML = '<tr class="empty-row"><td colspan="7">No brokers added yet</td></tr>';
    return;
  }

  state.brokers.forEach((b, i) => {
    const fxTrades  = state.forex.filter(t => t.brokerId === b.id);
    const binTrades = state.binary.filter(t => t.brokerId === b.id);
    const totalPL   = [...fxTrades, ...binTrades].reduce((s, t) => s + t.profitLoss, 0);
    const tc = b.type === 'Forex' ? 'badge-forex' : b.type === 'Binary' ? 'badge-binary' : 'badge-both';
    const row = document.createElement('tr');
    row.innerHTML = `
      <td class="mono" style="color:var(--muted)">${i + 1}</td>
      <td><strong>${b.name}</strong></td>
      <td><span class="badge ${tc}">${b.type}</span></td>
      <td class="mono">${fxTrades.length}</td>
      <td class="mono">${binTrades.length}</td>
      <td class="${plClass(totalPL)}">${fmtUSD(totalPL)}</td>
      <td>
        <div class="adm-actions-cell">
          <button class="adm-edit-btn" data-type="bk" data-i="${i}">✏ Edit</button>
          <button class="adm-del-btn"  data-type="bk" data-i="${i}">✕</button>
        </div>
      </td>`;
    tbody.appendChild(row);
  });
}

/* ── Search & Filter listeners ───────────────────────── */
function initAdminFilters() {
  function getFxFilter() {
    return {
      search: document.getElementById('fxSearchInput').value.trim(),
      dir:    document.getElementById('fxFilterDir').value,
      result: document.getElementById('fxFilterResult').value
    };
  }
  function getBinFilter() {
    return {
      search: document.getElementById('binSearchInput').value.trim(),
      result: document.getElementById('binFilterResult').value
    };
  }
  document.getElementById('fxSearchInput').addEventListener('input',  () => renderAdminFxTable(getFxFilter()));
  document.getElementById('fxFilterDir').addEventListener('change',   () => renderAdminFxTable(getFxFilter()));
  document.getElementById('fxFilterResult').addEventListener('change',() => renderAdminFxTable(getFxFilter()));
  document.getElementById('binSearchInput').addEventListener('input', () => renderAdminBinTable(getBinFilter()));
  document.getElementById('binFilterResult').addEventListener('change',() => renderAdminBinTable(getBinFilter()));
}

/* ── Admin auto-render handled in navigate() ─────────── */


/* ═══════════════════════════════════════════════════
   ADMIN PANEL — DELETE CONFIRMATION DIALOG
═══════════════════════════════════════════════════ */

let confirmCallback = null;

/* ── Open Confirm Dialog ─────────────────────────────── */
function openConfirm({ icon = '⚠️', title = 'নিশ্চিত?', sub = 'এই কাজ undo করা যাবে না।', btnText = 'হ্যাঁ, Delete করো', onConfirm }) {
  document.getElementById('confirmIconWrap').textContent = icon;
  document.getElementById('confirmTitle').textContent    = title;
  document.getElementById('confirmSub').textContent      = sub;
  document.getElementById('confirmYes').textContent      = btnText;
  confirmCallback = onConfirm;
  openModal('confirmModal');
}

/* ── Modal open/close helpers ────────────────────────── */
function openModal(id)  { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

function initModalEvents() {
  // Close on overlay click
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', e => {
      if (e.target === overlay) closeModal(overlay.id);
    });
  });

  // Close on [data-close] buttons
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });

  // Confirm Yes/No
  document.getElementById('confirmYes').addEventListener('click', () => {
    if (confirmCallback) { confirmCallback(); confirmCallback = null; }
    closeModal('confirmModal');
  });
  document.getElementById('confirmNo').addEventListener('click', () => {
    confirmCallback = null;
    closeModal('confirmModal');
  });

  // Close modals on ESC key
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-overlay.open').forEach(m => {
        if (m.id !== 'confirmModal') closeModal(m.id);
      });
    }
  });
}

/* ── Delete Handlers from Admin Tables ───────────────── */
function initAdminDeleteHandlers() {
  // Forex table delete
  document.getElementById('admFxBody').addEventListener('click', e => {
    const btn = e.target.closest('.adm-del-btn');
    if (!btn || btn.dataset.type !== 'fx') return;
    const i = parseInt(btn.dataset.i);
    const t = state.forex[i];
    if (!t) return;
    openConfirm({
      icon: '🗑️',
      title: 'Forex Trade Delete?',
      sub: `${t.date} · ${t.pair} · ${fmtUSD(t.profitLoss)} — এই trade মুছে যাবে।`,
      btnText: 'হ্যাঁ, Delete করো',
      onConfirm: () => {
        state.forex.splice(i, 1);
        save(); renderTrades(); renderAdminFxTable();
        updateAdminStats();
        toast('Forex trade deleted');
      }
    });
  });

  // Binary table delete
  document.getElementById('admBinBody').addEventListener('click', e => {
    const btn = e.target.closest('.adm-del-btn');
    if (!btn || btn.dataset.type !== 'bin') return;
    const i = parseInt(btn.dataset.i);
    const t = state.binary[i];
    if (!t) return;
    openConfirm({
      icon: '🗑️',
      title: 'Binary Trade Delete?',
      sub: `${t.date} · ${bname(t.brokerId)} · ${t.result} · ${fmtUSD(t.profitLoss)} — এই trade মুছে যাবে।`,
      btnText: 'হ্যাঁ, Delete করো',
      onConfirm: () => {
        state.binary.splice(i, 1);
        save(); renderTrades(); renderAdminBinTable();
        updateAdminStats();
        toast('Binary trade deleted');
      }
    });
  });

  // Broker table delete
  document.getElementById('admBkBody').addEventListener('click', e => {
    const btn = e.target.closest('.adm-del-btn');
    if (!btn || btn.dataset.type !== 'bk') return;
    const i = parseInt(btn.dataset.i);
    const b = state.brokers[i];
    if (!b) return;
    const fxCount  = state.forex.filter(t => t.brokerId === b.id).length;
    const binCount = state.binary.filter(t => t.brokerId === b.id).length;
    const hasTrades = fxCount + binCount > 0;
    openConfirm({
      icon: hasTrades ? '⚠️' : '🗑️',
      title: `"${b.name}" Delete?`,
      sub: hasTrades
        ? `এই broker-এর ${fxCount} forex ও ${binCount} binary trade আছে। Broker delete হলে ওই trades-এ broker "—" দেখাবে।`
        : 'এই broker মুছে যাবে।',
      btnText: 'হ্যাঁ, Delete করো',
      onConfirm: () => {
        state.brokers.splice(i, 1);
        save(); refreshSelects(); renderBrokerTable();
        renderBinaryBrokerTable(); renderAdminBkTable();
        updateAdminStats();
        toast(`${b.name} removed`);
      }
    });
  });
}


/* ═══════════════════════════════════════════════════
   ADMIN PANEL — DATA MANAGEMENT
═══════════════════════════════════════════════════ */

/* ── Export All CSV ──────────────────────────────────── */


/* ── JSON Backup ─────────────────────────────────────── */


/* ── Restore from JSON ───────────────────────────────── */


/* ── Clear Forex Trades ──────────────────────────────── */


/* ── Clear Binary Trades ─────────────────────────────── */


/* ── Reset Everything ────────────────────────────────── */


/* ── Init Data Management Buttons ────────────────────── */



/* ═══════════════════════════════════════════════════
   ADMIN PANEL — DATA MANAGEMENT
═══════════════════════════════════════════════════ */

/* ── Export All CSV ──────────────────────────────────── */
function exportAllCSV() {
  const fxRows = state.forex.map((t, i) => ({
    no: i + 1,
    type: 'Forex',
    date: t.date,
    broker: bname(t.brokerId),
    pair: t.pair,
    direction: t.type,
    entry: t.entry,
    exit: t.exit,
    lots: t.lots,
    pips: t.pips ?? 0,
    pnl_usd: t.profitLoss.toFixed(2),
    notes: t.comment || ''
  }));

  const binRows = state.binary.map((t, i) => ({
    no: i + 1,
    type: 'Binary',
    date: t.date,
    broker: bname(t.brokerId),
    pair: '—',
    direction: '—',
    entry: '—',
    exit: '—',
    lots: '—',
    pips: '—',
    pnl_usd: t.profitLoss.toFixed(2),
    notes: t.comment || ''
  }));

  const allRows = [...fxRows, ...binRows];
  if (!allRows.length) { toast('কোনো trade নেই export করার জন্য'); return; }

  const headers = Object.keys(allRows[0]).join(',');
  const csv = [
    '# TradeLog Pro — Full Export',
    `# Generated: ${new Date().toLocaleString()}`,
    `# Forex Trades: ${state.forex.length} | Binary Trades: ${state.binary.length}`,
    '',
    headers,
    ...allRows.map(r => Object.values(r).map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
  ].join('\n');

  downloadFile(csv, `tradelog-full-export-${today()}.csv`, 'text/csv;charset=utf-8');
  toast(`✅ ${allRows.length} trades exported`);
}

/* ── JSON Backup ─────────────────────────────────────── */
function backupJSON() {
  const backup = {
    version: '1.0',
    exported: new Date().toISOString(),
    summary: {
      brokers: state.brokers.length,
      forexTrades: state.forex.length,
      binaryTrades: state.binary.length
    },
    data: {
      brokers: state.brokers,
      forex: state.forex,
      binary: state.binary,
      theme: state.theme
    }
  };

  const json = JSON.stringify(backup, null, 2);
  downloadFile(json, `tradelog-backup-${today()}.json`, 'application/json');
  toast('💾 Backup downloaded');
}

/* ── Restore from JSON ───────────────────────────────── */
function initRestoreHandler() {
  document.getElementById('restoreFile').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const parsed = JSON.parse(ev.target.result);

        // Support both raw state and wrapped backup format
        const data = parsed.data || parsed;

        if (!data.forex && !data.binary && !data.brokers) {
          toast('❌ Invalid backup file'); return;
        }

        openConfirm({
          icon: '📥',
          title: 'Restore from Backup?',
          sub: `এই backup-এ আছে: ${(data.brokers||[]).length} brokers, ${(data.forex||[]).length} forex trades, ${(data.binary||[]).length} binary trades। বর্তমান সব data replace হবে।`,
          btnText: 'হ্যাঁ, Restore করো',
          onConfirm: () => {
            if (data.brokers) state.brokers = data.brokers;
            if (data.forex)   state.forex   = data.forex;
            if (data.binary)  state.binary  = data.binary;
            if (data.theme)   state.theme   = data.theme;
            save(); initTheme(); refreshSelects();
            renderBrokerTable(); renderBinaryBrokerTable();
            renderTrades(); updateAdminStats();
            renderAdminFxTable(); renderAdminBkTable();
            toast(`✅ Restore সম্পন্ন — ${state.forex.length + state.binary.length} trades loaded`);
          }
        });
      } catch (err) {
        toast('❌ File পড়তে সমস্যা হয়েছে');
      }
    };
    reader.readAsText(file);
    e.target.value = ''; // reset so same file can be selected again
  });
}

/* ── Clear Forex Trades ──────────────────────────────── */
function clearForexTrades() {
  if (!state.forex.length) { toast('Forex trade নেই'); return; }
  openConfirm({
    icon: '🗑️',
    title: 'সব Forex Trade Delete?',
    sub: `${state.forex.length}টি forex trade মুছে যাবে। Broker গুলো অক্ষুণ্ণ থাকবে।`,
    btnText: 'হ্যাঁ, সব Clear করো',
    onConfirm: () => {
      const count = state.forex.length;
      state.forex = [];
      save(); renderTrades(); renderAdminFxTable(); updateAdminStats();
      toast(`🗑️ ${count}টি forex trade deleted`);
    }
  });
}

/* ── Clear Binary Trades ─────────────────────────────── */
function clearBinaryTrades() {
  if (!state.binary.length) { toast('Binary trade নেই'); return; }
  openConfirm({
    icon: '🗑️',
    title: 'সব Binary Trade Delete?',
    sub: `${state.binary.length}টি binary trade মুছে যাবে। Broker গুলো অক্ষুণ্ণ থাকবে।`,
    btnText: 'হ্যাঁ, সব Clear করো',
    onConfirm: () => {
      const count = state.binary.length;
      state.binary = [];
      save(); renderTrades(); renderAdminBinTable(); updateAdminStats();
      toast(`🗑️ ${count}টি binary trade deleted`);
    }
  });
}

/* ── Reset Everything ────────────────────────────────── */
function resetAll() {
  openConfirm({
    icon: '⚠️',
    title: 'সব Data Reset?',
    sub: `সব trades (${state.forex.length} forex + ${state.binary.length} binary) এবং সব ${state.brokers.length}টি broker মুছে যাবে। এটি undo করা যাবে না!`,
    btnText: '⚠ হ্যাঁ, সব মুছে দাও',
    onConfirm: () => {
      state.forex   = [];
      state.binary  = [];
      state.brokers = [];
      save();
      refreshSelects(); renderBrokerTable(); renderBinaryBrokerTable();
      renderTrades(); updateAdminStats();
      renderAdminFxTable(); renderAdminBinTable(); renderAdminBkTable();
      toast('🔄 সব data reset হয়েছে');
    }
  });
}

/* ── Helper: download file ───────────────────────────── */
function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function today() {
  return new Date().toISOString().split('T')[0];
}

/* ── Attach Data Management Button Events ────────────── */
function initDataManagement() {
  document.getElementById('exportAllCSV').addEventListener('click', exportAllCSV);
  document.getElementById('backupJSON').addEventListener('click', backupJSON);
  document.getElementById('clearFxBtn').addEventListener('click', clearForexTrades);
  document.getElementById('clearBinBtn').addEventListener('click', clearBinaryTrades);
  document.getElementById('resetAllBtn').addEventListener('click', resetAll);
  initRestoreHandler();
}


/* ═══════════════════════════════════════════════════
   ADMIN PANEL — EDIT / SAVE LOGIC
═══════════════════════════════════════════════════ */

/* ── Open Forex Edit Modal ───────────────────────────── */


/* ── Live Preview inside Forex Modal ─────────────────── */


/* ── Save Forex Edit ─────────────────────────────────── */


/* ── Open Binary Edit Modal ──────────────────────────── */


/* ── Live Preview inside Binary Modal ────────────────── */


/* ── Save Binary Edit ────────────────────────────────── */


/* ── Open Broker Edit Modal ──────────────────────────── */


/* ── Save Broker Edit ────────────────────────────────── */


/* ── Edit button click handlers ──────────────────────── */



/* ═══════════════════════════════════════════════════
   ADMIN PANEL — EDIT / SAVE LOGIC
═══════════════════════════════════════════════════ */

/* ── Populate broker dropdowns in modals ─────────────── */
function populateModalBrokers() {
  const fxSel  = document.getElementById('mfx-broker');
  const binSel = document.getElementById('eb-broker');
  buildSelect(fxSel,  ['Forex','Both']);
  buildSelect(binSel, ['Binary','Both']);
}

/* ═══════════════════════════════════════════════════
   FOREX EDIT
═══════════════════════════════════════════════════ */

/* Open forex edit modal & fill fields */
function openFxEdit(index) {
  const t = state.forex[index];
  if (!t) return;

  populateModalBrokers();

  // Track which trade we're editing via the modal's own dataset (no hidden input needed)
  const modal = document.getElementById('fxEditModal');
  modal.dataset.editIndex = index;

  document.getElementById('fxModalSub').textContent = `Trade #${index + 1} · ${bname(t.brokerId)}`;
  document.getElementById('fxOriginalPreview').textContent =
    `${t.pair} · ${t.type} · ${t.entry} → ${t.exit} · ${t.lots} lots · ${fmtUSD(t.profitLoss)}`;

  document.getElementById('mfx-date').value   = t.date;
  document.getElementById('mfx-pair').value   = t.pair;
  document.getElementById('mfx-broker').value = t.brokerId;
  document.getElementById('mfx-dir').value    = t.type;
  document.getElementById('mfx-entry').value  = t.entry;
  document.getElementById('mfx-exit').value   = t.exit;
  document.getElementById('mfx-lots').value   = t.lots;
  document.getElementById('mfx-note').value   = t.comment || '';

  updateFxModalPreview();
  openModal('fxEditModal');
}

/* Live preview — recalculate when fields change */
function updateFxModalPreview() {
  const pair  = document.getElementById('mfx-pair').value;
  const entry = parseFloat(document.getElementById('mfx-entry').value);
  const exit  = parseFloat(document.getElementById('mfx-exit').value);
  const lots  = parseFloat(document.getElementById('mfx-lots').value);
  const dir   = document.getElementById('mfx-dir').value;

  const pipsEl = document.getElementById('fxPreviewPips');
  const plEl   = document.getElementById('fxPreviewPL');

  if ([entry, exit, lots].some(isNaN) || !pair) {
    pipsEl.textContent = '—'; pipsEl.style.color = '';
    plEl.textContent   = '—'; plEl.style.color   = '';
    return;
  }

  const { pips, pl } = calcForexPL(pair, entry, exit, dir, lots);

  pipsEl.textContent = fmtPips(pips);
  pipsEl.style.color = pips >= 0 ? 'var(--green)' : 'var(--red)';

  plEl.textContent = fmtUSD(pl);
  plEl.style.color = pl >= 0 ? 'var(--green)' : 'var(--red)';
}

/* Save forex edit */
function saveFxEdit() {
  const index  = parseInt(document.getElementById('fxEditModal').dataset.editIndex);
  const pair   = document.getElementById('mfx-pair').value.trim();
  const broker = document.getElementById('mfx-broker').value;
  const dir    = document.getElementById('mfx-dir').value;
  const entry  = parseFloat(document.getElementById('mfx-entry').value);
  const exit   = parseFloat(document.getElementById('mfx-exit').value);
  const lots   = parseFloat(document.getElementById('mfx-lots').value);
  const date   = document.getElementById('mfx-date').value;
  const note   = document.getElementById('mfx-note').value.trim();

  if (!date || !pair || !broker || [entry, exit, lots].some(isNaN)) {
    toast('❌ সব required field পূরণ করো'); return;
  }

  const { pips, pl } = calcForexPL(pair, entry, exit, dir, lots);

  state.forex[index] = {
    ...state.forex[index],
    date, pair, brokerId: broker,
    type: dir, entry, exit, lots,
    pips, profitLoss: pl,
    comment: note
  };

  save(); renderTrades(); renderAdminFxTable(); updateAdminStats();
  closeModal('fxEditModal');
  toast(`✅ Forex trade updated — ${fmtPips(pips)} pips · ${fmtUSD(pl)}`);
}

/* ═══════════════════════════════════════════════════
   BINARY EDIT
═══════════════════════════════════════════════════ */

/* Open binary edit modal & fill fields */
function openBinEdit(index) {
  const t = state.binary[index];
  if (!t) return;

  populateModalBrokers();

  document.getElementById('eb-index').value    = index;
  // Backward-compat: older trades may have stored a plain "YYYY-MM-DD" date
  // (before datetime entry existed). datetime-local needs a "T" time part.
  document.getElementById('eb-date').value     = t.date && t.date.includes('T') ? t.date : (t.date ? t.date + 'T00:00' : '');
  document.getElementById('eb-broker').value   = t.brokerId;
  document.getElementById('eb-stake').value    = t.stake;
  document.getElementById('eb-return').value   = t.returnPercent;
  document.getElementById('eb-result').value   = t.result;
  document.getElementById('eb-note').value     = t.comment || '';

  // Sync chip highlight to existing values (if they match a preset)
  document.querySelectorAll('#ebStakeChips .chip').forEach(c => c.classList.toggle('active', c.dataset.val === String(t.stake)));
  document.querySelectorAll('#ebPayoutChips .chip').forEach(c => c.classList.toggle('active', c.dataset.val === String(t.returnPercent)));

  updateExpiryHint('eb-date', 'ebExpiryHint');
  updateBinModalPreview();
  openModal('binEditModal');
}

/* Live preview for binary */
function updateBinModalPreview() {
  const stake  = parseFloat(document.getElementById('eb-stake').value);
  const ret    = parseFloat(document.getElementById('eb-return').value);
  const result = document.getElementById('eb-result').value;

  const stakeEl  = document.getElementById('binPrevStake');
  const plEl     = document.getElementById('binPrevPL');
  const resultEl = document.getElementById('binPrevResult');

  stakeEl.textContent = isNaN(stake) ? '—' : '$' + stake.toFixed(2);

  if (!isNaN(stake) && !isNaN(ret)) {
    const pl = calcBinaryPL(stake, ret, result);
    plEl.textContent = fmtUSD(pl);
    plEl.className   = 'mprev-val ' + plClass(pl);
  } else {
    plEl.textContent = '—';
    plEl.className   = 'mprev-val';
  }

  const rMap = { Win: 'pos', Lose: 'neg', Draw: '' };
  resultEl.textContent = result;
  resultEl.className   = 'mprev-val ' + (rMap[result] || '');
}

/* Save binary edit */
function saveBinEdit() {
  const index  = parseInt(document.getElementById('eb-index').value);
  const date   = document.getElementById('eb-date').value;
  const broker = document.getElementById('eb-broker').value;
  const stake  = parseFloat(document.getElementById('eb-stake').value);
  const ret    = parseFloat(document.getElementById('eb-return').value);
  const result = document.getElementById('eb-result').value;
  const note   = document.getElementById('eb-note').value.trim();

  if (!date || !broker || isNaN(stake) || isNaN(ret)) {
    toast('❌ সব required field পূরণ করো'); return;
  }

  const pl = calcBinaryPL(stake, ret, result);

  state.binary[index] = {
    ...state.binary[index],
    date, brokerId: broker,
    stake, returnPercent: ret,
    result, profitLoss: pl,
    comment: note
  };

  save(); renderTrades(); renderAdminBinTable(); updateAdminStats();
  closeModal('binEditModal');
  toast(`✅ Binary trade updated — ${result} · ${fmtUSD(pl)}`);
}

/* ═══════════════════════════════════════════════════
   BROKER EDIT
═══════════════════════════════════════════════════ */

/* Open broker edit modal & fill fields */
function openBkEdit(index) {
  const b = state.brokers[index];
  if (!b) return;

  document.getElementById('ebk-index').value = index;
  document.getElementById('ebk-name').value  = b.name;
  document.getElementById('ebk-type').value  = b.type;

  // Stats
  const fxT   = state.forex.filter(t => t.brokerId === b.id);
  const binT  = state.binary.filter(t => t.brokerId === b.id);
  const total = [...fxT, ...binT];
  const pl    = total.reduce((s, t) => s + t.profitLoss, 0);
  const wins  = fxT.filter(t => t.profitLoss > 0).length + binT.filter(t => t.result === 'Win').length;
  const wr    = total.length ? Math.round(wins / total.length * 100) : 0;

  document.getElementById('ebk-fx-count').textContent  = fxT.length;
  document.getElementById('ebk-bin-count').textContent = binT.length;
  document.getElementById('ebk-pl').textContent        = fmtUSD(pl);
  document.getElementById('ebk-pl').className          = 'bk-stat-val ' + plClass(pl);
  document.getElementById('ebk-wr').textContent        = wr + '%';

  // Show warning if trades exist
  const warn = document.getElementById('ebk-warning');
  total.length > 0 ? warn.classList.remove('hidden') : warn.classList.add('hidden');

  openModal('bkEditModal');
}

/* Save broker edit */
function saveBkEdit() {
  const index = parseInt(document.getElementById('ebk-index').value);
  const name  = document.getElementById('ebk-name').value.trim();
  const type  = document.getElementById('ebk-type').value;

  if (!name) { toast('❌ Broker name দাও'); return; }

  const old = state.brokers[index];
  state.brokers[index] = { ...old, name, type };

  save();
  refreshSelects(); renderBrokerTable(); renderBinaryBrokerTable();
  renderAdminBkTable(); updateAdminStats();
  closeModal('bkEditModal');
  toast(`✅ "${name}" updated`);
}

/* ═══════════════════════════════════════════════════
   WIRE ALL EDIT BUTTONS + SAVE BUTTONS
═══════════════════════════════════════════════════ */
function initAdminEditHandlers() {

  /* Edit button clicks — Forex table */
  document.getElementById('admFxBody').addEventListener('click', e => {
    const btn = e.target.closest('.adm-edit-btn');
    if (!btn || btn.dataset.type !== 'fx') return;
    openFxEdit(parseInt(btn.dataset.i));
  });

  /* Edit button clicks — Binary table */
  document.getElementById('admBinBody').addEventListener('click', e => {
    const btn = e.target.closest('.adm-edit-btn');
    if (!btn || btn.dataset.type !== 'bin') return;
    openBinEdit(parseInt(btn.dataset.i));
  });

  /* Edit button clicks — Broker table */
  document.getElementById('admBkBody').addEventListener('click', e => {
    const btn = e.target.closest('.adm-edit-btn');
    if (!btn || btn.dataset.type !== 'bk') return;
    openBkEdit(parseInt(btn.dataset.i));
  });

  /* Save buttons */
  document.getElementById('saveFxEdit').addEventListener('click',  saveFxEdit);
  document.getElementById('saveBinEdit').addEventListener('click', saveBinEdit);
  document.getElementById('saveBkEdit').addEventListener('click',  saveBkEdit);

  /* Live preview listeners — Forex modal */
  ['mfx-pair','mfx-entry','mfx-exit','mfx-lots','mfx-dir'].forEach(id => {
    document.getElementById(id).addEventListener('input',  updateFxModalPreview);
    document.getElementById(id).addEventListener('change', updateFxModalPreview);
  });

  /* Live preview listeners — Binary modal */
  ['eb-stake','eb-return','eb-result'].forEach(id => {
    document.getElementById(id).addEventListener('input',  updateBinModalPreview);
    document.getElementById(id).addEventListener('change', updateBinModalPreview);
  });
}



/* ═══════════════════════════════════════════════════
   DONUT CHART — Win/Loss/Draw
═══════════════════════════════════════════════════ */
let donutChart = null;

function updateDonutChart() {
  const fxWins   = state.forex.filter(t => t.profitLoss > 0).length;
  const fxLosses = state.forex.filter(t => t.profitLoss < 0).length;
  const fxDraws  = state.forex.filter(t => t.profitLoss === 0).length;
  const binWins  = state.binary.filter(t => t.result === 'Win').length;
  const binLoss  = state.binary.filter(t => t.result === 'Lose').length;
  const binDraw  = state.binary.filter(t => t.result === 'Draw').length;

  const wins   = fxWins  + binWins;
  const losses = fxLosses + binLoss;
  const draws  = fxDraws + binDraw;
  const total  = wins + losses + draws;
  const wr     = total ? Math.round(wins / total * 100) : 0;

  // Update legend
  document.getElementById('dlWin').textContent  = wins;
  document.getElementById('dlLoss').textContent = losses;
  document.getElementById('dlDraw').textContent = draws;

  // Update center
  const centerEl = document.getElementById('donutWinRate');
  centerEl.textContent = wr + '%';
  centerEl.style.color = wr >= 50 ? 'var(--green)' : wr > 0 ? 'var(--yellow)' : 'var(--muted)';

  // Update meta
  document.getElementById('donutMeta').textContent = total ? `${total} total trades` : 'No trades yet';

  const ctx = document.getElementById('donutChart');
  if (!ctx) return;

  const isEmpty = total === 0;
  const data    = isEmpty ? [1] : [wins, losses, draws];
  const colors  = isEmpty
    ? ['rgba(255,255,255,0.06)']
    : ['#20d472','#ff4d6a','#fbbf24'];
  const glows   = isEmpty
    ? ['rgba(255,255,255,0.02)']
    : ['rgba(32,212,114,0.35)','rgba(255,77,106,0.35)','rgba(251,191,36,0.35)'];
  const labels  = isEmpty ? ['No trades'] : ['Win','Loss','Draw'];

  if (donutChart) {
    donutChart.data.datasets[0].data            = data;
    donutChart.data.datasets[0].backgroundColor = colors;
    donutChart.data.datasets[0].hoverBackgroundColor = colors;
    donutChart.data.labels = labels;
    donutChart.update('active');
    return;
  }

  donutChart = new Chart(ctx.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: colors,
        hoverBackgroundColor: colors,
        borderColor: 'transparent',
        borderWidth: 0,
        hoverOffset: 8,
        spacing: isEmpty ? 0 : 3,
        borderRadius: isEmpty ? 0 : 6,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '72%',
      animation: {
        animateRotate: true,
        duration: 800,
        easing: 'easeInOutQuart'
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: !isEmpty,
          backgroundColor: 'var(--surface)',
          borderColor: 'rgba(255,255,255,0.07)',
          borderWidth: 1,
          titleColor: '#d8eaf8',
          bodyColor: '#4a6a88',
          padding: 10,
          callbacks: {
            label: ctx => {
              const val = ctx.raw;
              const pct = total ? Math.round(val / total * 100) : 0;
              return ` ${val} trades (${pct}%)`;
            }
          }
        }
      }
    }
  });
}

/* ═══════════════════════════════════════════════════
   MAIN APP UI INIT — runs once, after sign-in + data load
═══════════════════════════════════════════════════ */
function initAppUI() {
  initTheme(); setBannerDate();
  refreshSelects(); renderBrokerTable(); renderBinaryBrokerTable();
  renderTrades(); populatePairs(); attachEvents();
  initAdminTabs();
  initAdminFilters();
  initModalEvents();
  initAdminDeleteHandlers();
  initDataManagement();
  initAdminEditHandlers();
  initCalculatorTabs();
  initQuickTrade();
  initBinaryEntryHelpers();
  initReportPage();
  const today = new Date().toISOString().split('T')[0];
  document.getElementById('forexDate').value  = today;
  setEntryTimeNow('binaryDate');
  updateExpiryHint('binaryDate', 'binaryExpiryHint');
}

/* ═══════════════════════════════════════════════════
   FIREBASE — config, auth, and login screen wiring
═══════════════════════════════════════════════════ */

/* ⚠️ REPLACE THESE WITH YOUR OWN FIREBASE PROJECT'S CONFIG
   (Firebase Console → Project Settings → Your apps → Web app → Config) */
const firebaseConfig = {
  apiKey:            "YOUR_API_KEY",
  authDomain:         "YOUR_PROJECT_ID.firebaseapp.com",
  projectId:          "YOUR_PROJECT_ID",
  storageBucket:      "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId:  "YOUR_SENDER_ID",
  appId:              "YOUR_APP_ID"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db   = firebase.firestore();

// Offline persistence: keeps working (and queues writes) when connection drops
db.enablePersistence({ synchronizeTabs: true }).catch(() => {
  // Fails silently in browsers/tabs that don't support it (e.g. multiple tabs
  // without synchronizeTabs support in older browsers) — app still works online.
});

let appUIInitialized = false;
let loginMode = 'signin'; // 'signin' | 'signup'

function showLoginScreen() {
  document.getElementById('loginScreen').classList.remove('hidden');
}
function hideLoginScreen() {
  document.getElementById('loginScreen').classList.add('hidden');
}
function showLoginError(msg) {
  const el = document.getElementById('loginError');
  el.textContent = msg;
  el.classList.remove('hidden');
}
function clearLoginError() {
  document.getElementById('loginError').classList.add('hidden');
}
function setLoginLoading(isLoading) {
  document.getElementById('loginLoading').classList.toggle('hidden', !isLoading);
  document.getElementById('loginSubmitBtn').disabled = isLoading;
}

/* Friendlier Bengali messages for common Firebase Auth error codes */
function friendlyAuthError(err) {
  const map = {
    'auth/invalid-email':        'Email-টা ঠিক না, আবার চেক করো',
    'auth/user-not-found':       'এই email-এ কোনো account নেই — Sign Up করো',
    'auth/wrong-password':       'Password ভুল হয়েছে',
    'auth/invalid-credential':   'Email বা Password ভুল হয়েছে',
    'auth/email-already-in-use': 'এই email দিয়ে আগেই একটা account আছে — Sign In করো',
    'auth/weak-password':        'Password কমপক্ষে ৬ অক্ষরের হতে হবে',
    'auth/network-request-failed': 'Internet connection চেক করো',
    'auth/too-many-requests':    'অনেকবার চেষ্টা হয়েছে, কিছুক্ষণ পর আবার চেষ্টা করো',
  };
  return map[err.code] || ('সমস্যা হয়েছে: ' + err.message);
}

function initLoginScreen() {
  const tabSignIn = document.getElementById('tabSignIn');
  const tabSignUp = document.getElementById('tabSignUp');
  const submitBtn = document.getElementById('loginSubmitBtn');

  function setMode(mode) {
    loginMode = mode;
    clearLoginError();
    tabSignIn.classList.toggle('active', mode === 'signin');
    tabSignUp.classList.toggle('active', mode === 'signup');
    submitBtn.textContent = mode === 'signin' ? 'Sign In' : 'Sign Up';
    document.getElementById('loginSub').textContent = mode === 'signin'
      ? 'যেকোনো device থেকে নিজের trade journal-এ লগইন করো'
      : 'নতুন account বানিয়ে cloud sync শুরু করো';
  }

  tabSignIn.addEventListener('click', () => setMode('signin'));
  tabSignUp.addEventListener('click', () => setMode('signup'));

  submitBtn.addEventListener('click', async () => {
    const email = document.getElementById('loginEmail').value.trim();
    const pass  = document.getElementById('loginPassword').value;
    clearLoginError();

    if (!email || !pass) { showLoginError('Email এবং Password দুটোই দাও'); return; }

    setLoginLoading(true);
    try {
      if (loginMode === 'signin') {
        await auth.signInWithEmailAndPassword(email, pass);
      } else {
        await auth.createUserWithEmailAndPassword(email, pass);
      }
      // onAuthStateChanged below takes over from here
    } catch (err) {
      showLoginError(friendlyAuthError(err));
    } finally {
      setLoginLoading(false);
    }
  });

  // Allow pressing Enter in either field to submit
  ['loginEmail', 'loginPassword'].forEach(id => {
    document.getElementById(id).addEventListener('keydown', e => {
      if (e.key === 'Enter') submitBtn.click();
    });
  });
}

function initSignOut() {
  document.getElementById('signOutBtn').addEventListener('click', () => {
    openConfirm({
      icon: '🚪',
      title: 'Sign Out করবে?',
      sub: 'তোমার data cloud-এ safe থাকবে, পরে আবার login করলে সব ফিরে পাবে।',
      btnText: 'হ্যাঁ, Sign Out করো',
      onConfirm: () => auth.signOut()
    });
  });
}

/* ── The actual entry point ──────────────────────────── */
auth.onAuthStateChanged(async (user) => {
  if (user) {
    hideLoginScreen();
    document.getElementById('userEmailBadge').textContent = user.email;
    firestoreDocRef = db.collection('users').doc(user.uid);

    await loadFromFirestore();

    if (!appUIInitialized) {
      initAppUI();
      initLoginScreen();
      initSignOut();
      appUIInitialized = true;
    } else {
      // Switched accounts without a full page reload — refresh visible data
      refreshSelects(); renderBrokerTable(); renderBinaryBrokerTable(); renderTrades();
    }
  } else {
    firestoreDocRef = null;
    showLoginScreen();
    if (!appUIInitialized) {
      initLoginScreen();
    }
  }
});

/* ── Fibonacci Retracement ─────────────────────────── */
function calcFibonacci(){
  const high=+document.getElementById('fib-high').value, low=+document.getElementById('fib-low').value, dir=document.getElementById('fib-dir').value;
  if(isNaN(high)||isNaN(low)){toast('Enter High and Low');return;}
  const diff=high-low;
  const levels=[{pct:0,name:'0%',cls:'lv-r'},{pct:23.6,name:'23.6%',cls:''},{pct:38.2,name:'38.2%',cls:'lv-key'},{pct:50,name:'50%',cls:'lv-key'},{pct:61.8,name:'61.8% ★',cls:'lv-key'},{pct:78.6,name:'78.6%',cls:''},{pct:100,name:'100%',cls:'lv-s'}];
  let rows='<table class="levels-table"><thead><tr><th>Level</th><th>Price</th><th>Type</th></tr></thead><tbody>';
  levels.forEach(l=>{
    const price=dir==='down'?high-(diff*l.pct/100):low+(diff*l.pct/100);
    rows+=`<tr><td class="${l.cls||'lv-name'}">${l.name}</td><td class="lv-key">${price.toFixed(5)}</td><td class="${dir==='down'?'lv-s':'lv-r'}">${dir==='down'?'Support':'Resistance'}</td></tr>`;
  });
  rows+='</tbody></table>';
  document.getElementById('fib-table').innerHTML=rows;
  showR('fib-result');
}

/* ── Pivot Points ──────────────────────────────────── */
function calcPivots(){
  const H=+document.getElementById('pp-high').value, L=+document.getElementById('pp-low').value, C=+document.getElementById('pp-close').value;
  if([H,L,C].some(isNaN)){toast('Enter H, L, C');return;}
  const P=(H+L+C)/3,S1=2*P-H,S2=P-(H-L),S3=L-2*(H-P),R1=2*P-L,R2=P+(H-L),R3=H+2*(P-L);
  const lvs=[['R3',R3,'lv-r'],['R2',R2,'lv-r'],['R1',R1,'lv-r'],['PP (Pivot)',P,'lv-key'],['S1',S1,'lv-s'],['S2',S2,'lv-s'],['S3',S3,'lv-s']];
  let rows='<table class="levels-table"><thead><tr><th>Level</th><th>Price</th></tr></thead><tbody>';
  lvs.forEach(([n,v,c])=>{rows+=`<tr><td class="${c}">${n}</td><td class="lv-key">${v.toFixed(5)}</td></tr>`;});
  rows+='</tbody></table>';
  document.getElementById('pp-table').innerHTML=rows;
  showR('pp-result');
}

/* ── Martingale Calculator ─────────────────────────── */
function calcMartingale(){
  const init=+document.getElementById('mt-stake').value,
        multi=+document.getElementById('mt-multi').value,
        steps=Math.min(+document.getElementById('mt-steps').value,12),
        payout=+document.getElementById('mt-payout').value;
  if([init,multi,steps,payout].some(isNaN)){toast('Fill all fields');return;}
  let rows='<table class="levels-table"><thead><tr><th>Step</th><th>Stake ($)</th><th>Total In ($)</th><th>Win Profit ($)</th></tr></thead><tbody>';
  let cum=0,stake=init;
  for(let i=1;i<=steps;i++){
    cum+=stake;
    const win=stake*(payout/100)-(cum-stake);
    rows+=`<tr><td>${i}</td><td class="lv-key">$${stake.toFixed(2)}</td><td>$${cum.toFixed(2)}</td><td class="${win>=0?'lv-s':'lv-r'}">${win>=0?'+$':'-$'}${Math.abs(win).toFixed(2)}</td></tr>`;
    stake*=multi;
  }
  rows+='</tbody></table>';
  document.getElementById('mt-val').textContent='Total at step '+steps+': $'+cum.toFixed(2);
  document.getElementById('mt-table-wrap').innerHTML=rows;
  showR('mt-result');
}

/* ═══════════════════════════════════════════════════
   CALCULATOR PAGE — TAB SWITCHING (re-fixed)
═══════════════════════════════════════════════════ */
function initCalculatorTabs() {
  // Category tabs: Forex / Binary / Analysis / Money Mgmt
  document.querySelectorAll('.calc-cat-tab').forEach(t => {
    t.addEventListener('click', () => {
      document.querySelectorAll('.calc-cat-tab').forEach(x => x.classList.remove('active'));
      document.querySelectorAll('.calc-cat-panel').forEach(p => p.classList.remove('active'));
      t.classList.add('active');
      const panel = document.getElementById('cat-' + t.dataset.cat);
      if (panel) panel.classList.add('active');
    });
  });

  // Compounding sub-tabs: Daily / Weekly / Monthly
  document.querySelectorAll('.compound-tab').forEach(t => {
    t.addEventListener('click', () => {
      document.querySelectorAll('.compound-tab').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      cpPeriodType = t.dataset.period;
    });
  });
}

/* ═══════════════════════════════════════════════════
   RESTORED — Missing helpers + 10 deleted calculator functions
   (lost during an earlier cleanup pass; rebuilt to match
   the exact IDs present in the current HTML cards)
═══════════════════════════════════════════════════ */

/* Reveal a result box (removes the .hidden class set in HTML) */
function showR(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('hidden');
}

/* Approximate pip value per lot: $10/pip for normal pairs, ~9.1 for JPY pairs at ~price */
function pipV(pairType, price) {
  return pairType === 'jpy' ? (0.01 / (price || 150)) * 100000 : 10;
}

/* ── Margin Required ─────────────────────────────────── */
function calcMargin() {
  const lots  = parseFloat(document.getElementById('mg-lots').value);
  const lev   = parseFloat(document.getElementById('mg-lev').value);
  const price = parseFloat(document.getElementById('mg-price').value);
  if ([lots, lev, price].some(isNaN)) { toast('Fill all fields'); return; }

  const tradeValue = lots * 100000 * price;
  const margin = tradeValue / lev;

  document.getElementById('mg-val').textContent  = '$' + margin.toFixed(2);
  document.getElementById('mg-lev2').textContent = '1:' + lev;
  document.getElementById('mg-tv').textContent   = '$' + tradeValue.toFixed(2);
  showR('mg-result');
}

/* ── Break-even Price ─────────────────────────────────── */
function calcBreakEven() {
  const entry  = parseFloat(document.getElementById('be-entry').value);
  const dir    = document.getElementById('be-dir').value;
  const spread = parseFloat(document.getElementById('be-spread').value);
  const comm   = parseFloat(document.getElementById('be-comm').value);
  const lots   = parseFloat(document.getElementById('be-lots').value);
  const pType  = document.getElementById('be-pair').value;
  if ([entry, spread, comm, lots].some(isNaN)) { toast('Fill all fields'); return; }

  const ps = pType === 'jpy' ? 0.01 : 0.0001;
  const pv = lots * pipV(pType, entry);
  const commPips   = pv > 0 ? comm / pv : 0;
  const totalPips  = spread + commPips;
  const bePrice    = dir === 'Long' ? entry + (totalPips * ps) : entry - (totalPips * ps);

  document.getElementById('be-val').textContent  = bePrice.toFixed(5);
  document.getElementById('be-cost').textContent = '$' + (totalPips * pv).toFixed(2);
  document.getElementById('be-pips').textContent = totalPips.toFixed(1) + ' pips';
  showR('be-result');
}

/* ── P&L Calculator ───────────────────────────────────── */
function calcPnL() {
  const entry = parseFloat(document.getElementById('pl-entry').value);
  const exit  = parseFloat(document.getElementById('pl-exit').value);
  const lots  = parseFloat(document.getElementById('pl-lots').value);
  const dir   = document.getElementById('pl-dir').value;
  const pType = document.getElementById('pl-pair').value;
  if ([entry, exit, lots].some(isNaN)) { toast('Fill all fields'); return; }

  const ps   = pType === 'jpy' ? 0.01 : 0.0001;
  const pips = (exit - entry) * (dir === 'Long' ? 1 : -1) / ps;
  const pv   = lots * pipV(pType, exit);
  const pl   = pips * pv;

  const valEl = document.getElementById('pl-val');
  valEl.textContent = (pl >= 0 ? '+$' : '-$') + Math.abs(pl).toFixed(2);
  valEl.style.color = pl >= 0 ? 'var(--green)' : 'var(--red)';
  document.getElementById('pl-pips').textContent = (pips >= 0 ? '+' : '') + pips.toFixed(1);
  document.getElementById('pl-ppip').textContent = '$' + pv.toFixed(2);
  showR('pl-result');
}

/* ── Spread Cost ──────────────────────────────────────── */
function calcSpreadCost() {
  const spread = parseFloat(document.getElementById('sc-spread').value);
  const lots   = parseFloat(document.getElementById('sc-lots').value);
  const pType  = document.getElementById('sc-pair').value;
  const tpd    = parseFloat(document.getElementById('sc-trades').value);
  if ([spread, lots, tpd].some(isNaN)) { toast('Fill all fields'); return; }

  const pv       = lots * pipV(pType, 150);
  const perTrade = spread * pv;
  const perDay   = perTrade * tpd;

  document.getElementById('sc-val').textContent   = '$' + perTrade.toFixed(3) + ' / trade';
  document.getElementById('sc-day').textContent   = '$' + perDay.toFixed(2);
  document.getElementById('sc-month').textContent = '$' + (perDay * 22).toFixed(2);
  showR('sc-result');
}

/* ── Expected Value (Binary) ──────────────────────────── */
function calcEV() {
  const wr     = parseFloat(document.getElementById('ev-wr').value) / 100;
  const payout = parseFloat(document.getElementById('ev-payout').value) / 100;
  const stake  = parseFloat(document.getElementById('ev-stake').value);
  if ([wr, payout, stake].some(isNaN)) { toast('Fill all fields'); return; }

  const ev = (wr * stake * payout) - ((1 - wr) * stake);

  const valEl = document.getElementById('ev-val');
  valEl.textContent = (ev >= 0 ? '+$' : '-$') + Math.abs(ev).toFixed(3) + ' per trade';
  valEl.style.color = ev >= 0 ? 'var(--green)' : 'var(--red)';

  const per100 = ev / stake * 100;
  document.getElementById('ev-100').textContent = (per100 >= 0 ? '+$' : '-$') + Math.abs(per100).toFixed(2);

  const profEl = document.getElementById('ev-prof');
  profEl.textContent = ev > 0 ? '✅ Positive EV' : '❌ Negative EV';
  profEl.style.color = ev > 0 ? 'var(--green)' : 'var(--red)';
  showR('ev-result');
}

/* ── Required Win Rate (Binary break-even) ────────────── */
function calcRequiredWR() {
  const payout = parseFloat(document.getElementById('rw-payout').value) / 100;
  if (isNaN(payout)) { toast('Fill all fields'); return; }

  const be    = (1 / (1 + payout)) * 100;
  const for10 = ((1 + 0.1) / (1 + payout)) * 100;

  document.getElementById('rw-val').textContent = be.toFixed(1) + '% to break even';
  document.getElementById('rw-be').textContent  = be.toFixed(2) + '%';
  document.getElementById('rw-10').textContent  = for10.toFixed(2) + '%';
  showR('rw-result');
}

/* ── Kelly Criterion ───────────────────────────────────── */
function calcKelly() {
  const wr   = parseFloat(document.getElementById('kc-wr').value) / 100;
  const win  = parseFloat(document.getElementById('kc-win').value);
  const loss = parseFloat(document.getElementById('kc-loss').value);
  const bal  = parseFloat(document.getElementById('kc-bal').value);
  if ([wr, win, loss, bal].some(isNaN)) { toast('Fill all fields'); return; }

  const b     = win / loss;
  const kelly = ((b * wr - (1 - wr)) / b) * 100;
  const half  = Math.max(kelly / 2, 0);

  const valEl = document.getElementById('kc-val');
  valEl.textContent = '$' + (kelly > 0 ? (bal * kelly / 100).toFixed(2) : '0.00') + ' stake';
  valEl.style.color = kelly > 0 ? 'var(--green)' : 'var(--red)';
  document.getElementById('kc-pct').textContent  = kelly.toFixed(2) + '%';
  document.getElementById('kc-half').textContent = half.toFixed(2) + '% · $' + (bal * half / 100).toFixed(2);
  showR('kc-result');
}

/* ── Win Rate vs Risk:Reward ───────────────────────────── */
function calcWRvsRR() {
  const rr     = parseFloat(document.getElementById('wr-rr').value);
  const actual = parseFloat(document.getElementById('wr-actual').value);
  if ([rr, actual].some(isNaN)) { toast('Fill all fields'); return; }

  const minWR = (1 / (1 + rr)) * 100;
  const profitable = actual > minWR;

  const valEl = document.getElementById('wr-val');
  valEl.textContent = profitable ? '✅ Profitable' : '❌ Not Profitable';
  valEl.style.color = profitable ? 'var(--green)' : 'var(--red)';
  document.getElementById('wr-min').textContent = minWR.toFixed(1) + '%';

  const gap = actual - minWR;
  const statusEl = document.getElementById('wr-status');
  statusEl.textContent = (gap >= 0 ? '+' : '') + gap.toFixed(1) + '% margin';
  statusEl.style.color = gap >= 0 ? 'var(--green)' : 'var(--red)';
  showR('wr-result');
}

/* ── Drawdown Recovery ─────────────────────────────────── */
function calcDrawdownRecovery() {
  const pct = parseFloat(document.getElementById('dd-pct').value);
  const bal = parseFloat(document.getElementById('dd-bal').value);
  if ([pct, bal].some(isNaN)) { toast('Fill all fields'); return; }

  const loss      = bal * pct / 100;
  const remaining = bal - loss;
  const needed    = remaining > 0 ? (loss / remaining) * 100 : 0;

  const valEl = document.getElementById('dd-val');
  valEl.textContent = needed.toFixed(2) + '% needed to recover';
  valEl.style.color = 'var(--yellow)';
  document.getElementById('dd-loss').textContent   = '-$' + loss.toFixed(2);
  document.getElementById('dd-recbal').textContent = '$' + remaining.toFixed(2);
  showR('dd-result');
}

/* ── Target Profit Planner ─────────────────────────────── */
function calcTargetProfit() {
  const bal    = parseFloat(document.getElementById('tp-bal').value);
  const target = parseFloat(document.getElementById('tp-target').value);
  const avg    = parseFloat(document.getElementById('tp-avg').value);
  const wr     = parseFloat(document.getElementById('tp-wr').value) / 100;
  if ([bal, target, avg, wr].some(isNaN) || avg === 0 || wr === 0) { toast('Fill all fields'); return; }

  const needed      = target - bal;
  const winsNeeded   = Math.ceil(needed / avg);
  const totalTrades  = Math.ceil(winsNeeded / wr);

  document.getElementById('tp-val').textContent   = totalTrades + ' total trades needed';
  document.getElementById('tp-wins').textContent  = winsNeeded + ' wins';
  document.getElementById('tp-total').textContent = totalTrades + ' trades';
  showR('tp-result');
}

/* ═══════════════════════════════════════════════════
   QUICK ADD TRADE — Dashboard "+ New Trade" button
═══════════════════════════════════════════════════ */
let qtCurrentType = 'forex';

function openQuickTrade() {
  qtCurrentType = 'forex';
  document.querySelectorAll('.qt-type-tab').forEach(t => t.classList.toggle('active', t.dataset.qtType === 'forex'));
  document.getElementById('qt-forex-fields').classList.remove('hidden');
  document.getElementById('qt-binary-fields').classList.add('hidden');

  const today = new Date().toISOString().split('T')[0];
  document.getElementById('qt-fx-date').value  = today;
  setEntryTimeNow('qt-bin-date');
  updateExpiryHint('qt-bin-date', 'qtBinExpiryHint');

  // Clear previous values
  ['qt-fx-pair','qt-fx-entry','qt-fx-exit','qt-fx-lots','qt-fx-note',
   'qt-bin-stake','qt-bin-return','qt-bin-note'].forEach(id => document.getElementById(id).value = '');

  refreshQuickTradeBroker();
  updateQuickTradePreview();
  openModal('quickTradeModal');
}

function refreshQuickTradeBroker() {
  const sel = document.getElementById('qt-broker');
  const types = qtCurrentType === 'forex' ? ['Forex','Both'] : ['Binary','Both'];
  buildSelect(sel, types);
}

function switchQuickTradeType(type) {
  qtCurrentType = type;
  document.querySelectorAll('.qt-type-tab').forEach(t => t.classList.toggle('active', t.dataset.qtType === type));
  document.getElementById('qt-forex-fields').classList.toggle('hidden', type !== 'forex');
  document.getElementById('qt-binary-fields').classList.toggle('hidden', type !== 'binary');

  document.getElementById('qtPrevLabel1').textContent = type === 'forex' ? 'Pips' : 'Stake';

  if (type === 'binary') {
    setEntryTimeNow('qt-bin-date');
    updateExpiryHint('qt-bin-date', 'qtBinExpiryHint');
  }

  refreshQuickTradeBroker();
  updateQuickTradePreview();
}

function updateQuickTradePreview() {
  const val1El = document.getElementById('qtPrevVal1');
  const plEl   = document.getElementById('qtPrevPL');

  if (qtCurrentType === 'forex') {
    const pair  = document.getElementById('qt-fx-pair').value;
    const entry = parseFloat(document.getElementById('qt-fx-entry').value);
    const exit  = parseFloat(document.getElementById('qt-fx-exit').value);
    const lots  = parseFloat(document.getElementById('qt-fx-lots').value);
    const dir   = document.getElementById('qt-fx-dir').value;

    if ([entry, exit, lots].some(isNaN) || !pair) {
      val1El.textContent = '—'; val1El.style.color = '';
      plEl.textContent   = '—'; plEl.style.color   = '';
      return;
    }
    const { pips, pl } = calcForexPL(pair, entry, exit, dir, lots);
    val1El.textContent = fmtPips(pips); val1El.style.color = pips >= 0 ? 'var(--green)' : 'var(--red)';
    plEl.textContent   = fmtUSD(pl);    plEl.style.color   = pl >= 0   ? 'var(--green)' : 'var(--red)';
  } else {
    const stake  = parseFloat(document.getElementById('qt-bin-stake').value);
    const ret    = parseFloat(document.getElementById('qt-bin-return').value);
    const result = document.getElementById('qt-bin-result').value;

    val1El.textContent = isNaN(stake) ? '—' : '$' + stake.toFixed(2);
    val1El.style.color = '';

    if (isNaN(stake) || isNaN(ret)) {
      plEl.textContent = '—'; plEl.style.color = '';
      return;
    }
    const pl = calcBinaryPL(stake, ret, result);
    plEl.textContent = fmtUSD(pl); plEl.style.color = pl >= 0 ? 'var(--green)' : 'var(--red)';
  }
}

function saveQuickTrade() {
  const brokerId = document.getElementById('qt-broker').value;
  if (!brokerId) { toast('❌ একটি broker সিলেক্ট করো'); return; }

  if (qtCurrentType === 'forex') {
    const date  = document.getElementById('qt-fx-date').value;
    const pair  = document.getElementById('qt-fx-pair').value.trim();
    const dir   = document.getElementById('qt-fx-dir').value;
    const entry = parseFloat(document.getElementById('qt-fx-entry').value);
    const exit  = parseFloat(document.getElementById('qt-fx-exit').value);
    const lots  = parseFloat(document.getElementById('qt-fx-lots').value);
    const note  = document.getElementById('qt-fx-note').value.trim();

    if (!date || !pair || [entry, exit, lots].some(isNaN)) {
      toast('❌ সব required field পূরণ করো'); return;
    }

    const { pips, pl } = calcForexPL(pair, entry, exit, dir, lots);
    state.forex.unshift({ date, pair, brokerId, type: dir, entry, exit, lots, pips, profitLoss: pl, comment: note });
    save(); renderTrades();
    closeModal('quickTradeModal');
    toast(`✅ Forex trade saved — ${fmtPips(pips)} pips · ${fmtUSD(pl)}`);

  } else {
    const date   = document.getElementById('qt-bin-date').value;
    const stake  = parseFloat(document.getElementById('qt-bin-stake').value);
    const ret    = parseFloat(document.getElementById('qt-bin-return').value);
    const result = document.getElementById('qt-bin-result').value;
    const note   = document.getElementById('qt-bin-note').value.trim();

    if (!date || isNaN(stake) || isNaN(ret)) {
      toast('❌ সব required field পূরণ করো'); return;
    }

    const pl = calcBinaryPL(stake, ret, result);
    state.binary.unshift({ date, brokerId, stake, returnPercent: ret, result, profitLoss: pl, comment: note });
    save(); renderTrades();
    closeModal('quickTradeModal');
    toast(`✅ Binary trade saved — ${result} · ${fmtUSD(pl)}`);
  }
}

function initQuickTrade() {
  document.getElementById('openQuickTrade').addEventListener('click', openQuickTrade);
  document.getElementById('openQuickTradeSidebar').addEventListener('click', openQuickTrade);
  document.getElementById('saveQuickTrade').addEventListener('click', saveQuickTrade);

  document.querySelectorAll('.qt-type-tab').forEach(t => {
    t.addEventListener('click', () => switchQuickTradeType(t.dataset.qtType));
  });

  document.getElementById('qt-broker').addEventListener('change', updateQuickTradePreview);

  ['qt-fx-pair','qt-fx-entry','qt-fx-exit','qt-fx-lots','qt-fx-dir'].forEach(id => {
    document.getElementById(id).addEventListener('input',  updateQuickTradePreview);
    document.getElementById(id).addEventListener('change', updateQuickTradePreview);
  });
  ['qt-bin-stake','qt-bin-return','qt-bin-result'].forEach(id => {
    document.getElementById(id).addEventListener('input',  updateQuickTradePreview);
    document.getElementById(id).addEventListener('change', updateQuickTradePreview);
  });
}

/* ═══════════════════════════════════════════════════
   BINARY TRADE — Entry time, Expiry hint, Stake/Payout chips
═══════════════════════════════════════════════════ */

/* Format a Date object as datetime-local input value: YYYY-MM-DDTHH:MM */
function toDatetimeLocalValue(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* Set a datetime-local input to right now */
function setEntryTimeNow(inputId) {
  document.getElementById(inputId).value = toDatetimeLocalValue(new Date());
}

/* Read a datetime-local input's value + 1 minute, show as expiry hint */
function updateExpiryHint(inputId, hintId) {
  const val = document.getElementById(inputId).value;
  const hintEl = document.getElementById(hintId);
  if (!val) { hintEl.textContent = '⏱ Expiry: —'; return; }
  const entry = new Date(val);
  if (isNaN(entry.getTime())) { hintEl.textContent = '⏱ Expiry: —'; return; }
  const expiry = new Date(entry.getTime() + 60000); // +1 minute
  const p = n => String(n).padStart(2, '0');
  hintEl.textContent = `⏱ Expiry: ${p(expiry.getHours())}:${p(expiry.getMinutes())}:${p(expiry.getSeconds())} (entry +1 min)`;
}

/* Wire a chip-row group: clicking a chip fills the input + highlights it;
   typing manually in the input clears the highlight if it no longer matches any chip. */
function initChipGroup(rowId, inputId, onAfterChange) {
  const row   = document.getElementById(rowId);
  const input = document.getElementById(inputId);
  if (!row || !input) return;

  row.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => {
      input.value = chip.dataset.val;
      row.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (onAfterChange) onAfterChange();
    });
  });

  input.addEventListener('input', () => {
    const match = [...row.querySelectorAll('.chip')].find(c => c.dataset.val === input.value);
    row.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c === match));
  });
}

/* Format a stored binary trade datetime for table display: "19/06 14:35" */
function fmtBinaryDateTime(dtStr) {
  if (!dtStr) return '—';
  const d = new Date(dtStr);
  if (isNaN(d.getTime())) return dtStr;
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth()+1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* ── Wire everything up ──────────────────────────────── */
function initBinaryEntryHelpers() {
  // Main binary form
  initChipGroup('binaryStakeChips',  'binaryStake',  updateQuickTradePreviewSafe);
  initChipGroup('binaryPayoutChips', 'binaryReturn', updateQuickTradePreviewSafe);
  document.getElementById('binaryDate').addEventListener('input', () => updateExpiryHint('binaryDate', 'binaryExpiryHint'));

  // Quick Trade modal
  initChipGroup('qtBinStakeChips',  'qt-bin-stake',  updateQuickTradePreview);
  initChipGroup('qtBinPayoutChips', 'qt-bin-return', updateQuickTradePreview);
  document.getElementById('qt-bin-date').addEventListener('input', () => updateExpiryHint('qt-bin-date', 'qtBinExpiryHint'));

  // Admin Edit Binary modal
  initChipGroup('ebStakeChips',  'eb-stake',  updateBinModalPreview);
  initChipGroup('ebPayoutChips', 'eb-return', updateBinModalPreview);
  document.getElementById('eb-date').addEventListener('input', () => updateExpiryHint('eb-date', 'ebExpiryHint'));
}

/* Safe no-op wrapper in case updateQuickTradePreview isn't relevant to the main page form */
function updateQuickTradePreviewSafe() { /* main-page binary form has no live preview box; reserved for future use */ }


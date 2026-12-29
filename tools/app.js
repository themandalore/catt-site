(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const SEC_YR = 365 * 86400;

  // ---------- formatting
  const fmtUSD = v => {
    if (!isFinite(v)) return '–';
    const a = Math.abs(v), s = v < 0 ? '−' : '';
    if (a >= 1e9) return s + '$' + (a / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M';
    if (a >= 1e3) return s + '$' + (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K';
    return s + '$' + a.toFixed(0);
  };
  const fmtN = v => isFinite(v) ? Math.round(v).toLocaleString('en-US') : '–';
  const fmtPct = (v, d = 1) => isFinite(v) ? (v * 100).toFixed(d) + '%' : '–';
  const fmtDur = s => {
    if (!isFinite(s)) return '–';
    if (s < 90) return Math.round(s) + ' s';
    if (s < 5400) return (s / 60).toFixed(s < 600 ? 1 : 0) + ' min';
    return (s / 3600).toFixed(1) + ' h';
  };
  const fmtDays = d => d >= 1e6 ? (d / 1e6).toFixed(2) + 'M' : d >= 1e3 ? (d / 1e3).toFixed(1) + 'K' : d.toFixed(0);

  // ---------- segmented controls
  function seg(id, onChange) {
    const el = $(id);
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      el.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
      onChange && onChange();
    });
    return () => el.querySelector('button[aria-pressed="true"]').dataset.v;
  }
  function setSeg(id, v) { $(id).querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === String(v) ? 'true' : 'false')); }

  // ---------- tabs
  $('tabHist').onclick = () => showTab('hist');
  $('tabSand').onclick = () => showTab('sand');
  function showTab(t) {
    $('tabHist').setAttribute('aria-selected', t === 'hist'); $('tabSand').setAttribute('aria-selected', t === 'sand');
    $('viewHist').hidden = t !== 'hist'; $('viewSand').hidden = t !== 'sand';
    if (t === 'sand') sandbox.run();
  }

  // ================= HISTORICAL =================
  let D = null, META = null;
  const ANCHOR = seg('anchor', () => load(ANCHOR()).catch(loadErr)), RULE = seg('rule', update), Q = seg('q', update);
  const CACHE = {}; let yearsDone = false, loadedAnchor = null;
  async function load(anchor) {
    if (CACHE[anchor]) { META = CACHE[anchor].meta; D = CACHE[anchor].d; loadedAnchor = anchor; update(); return; }
    $('anchorNote').textContent = 'Loading…';
    const [meta, raw] = await Promise.all([
      fetch('tools/meta.json').then(r => r.json()),
      fetch(anchor === 'cross' ? 'tools/data_cross.b64.txt' : 'tools/data_hist.b64.txt').then(r => r.text())]);
    const bin = atob(raw.trim()); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    let buf = bytes.buffer;
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      const ds = new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')));
      buf = await ds.arrayBuffer();
    }
    const C = { float32: Float32Array, uint8: Uint8Array, uint16: Uint16Array };
    const d = {};
    meta.layout.forEach(l => { const n = l.shape.reduce((a, b) => a * b, 1); d[l.name] = new C[l.dtype](buf, l.offset, n); });
    META = meta; D = d; CACHE[anchor] = { meta, d }; loadedAnchor = anchor;
    // years
    const yrs = new Set(); const t0 = Date.parse(meta.day0 + 'T00:00:00Z');
    d.year = new Uint16Array(meta.N);
    for (let i = 0; i < meta.N; i++) { const y = new Date(t0 + d.day[i] * 864e5).getUTCFullYear(); d.year[i] = y; yrs.add(y); }
    if (!yearsDone) {
      const ys = [...yrs].sort();
      ys.forEach(y => { $('y0').add(new Option(y, y)); $('y1').add(new Option(y, y)); });
      $('y0').value = ys[0]; $('y1').value = ys[ys.length - 1];
      buildResults(); yearsDone = true;
    }
    $('anchorNote').textContent = '';
    update();
  }

  function params() {
    const ti = +$('T').value;
    return {
      ti, T: META.TG[ti],
      rule: RULE(), m: +$('m').value, slideOn: $('slideOn').checked, s: +$('s').value, trig: $('trig').checked,
      penOn: $('penOn').checked, pen: +$('pen').value,
      exit: $('exit').checked, liqCap: $('liqCap').checked, r: +$('r').value,
      dl: +$('dl').value, df: +$('df').value, ltA: +$('ltA').value, matM: +$('matM').value,
      q: +Q(), measured: $('measured').checked, bD: +$('bD').value * 1e9, bH: +$('bH').value, bLT: +$('bLT').value, bI: +$('bI').value,
      pA: $('pA').checked, pM: $('pM').checked, cE: $('cE').checked, cB: $('cB').checked, y0: +$('y0').value, y1: +$('y1').value,
    };
  }

  function included(i, P) {
    const pr = D.proto[i], cc = D.cc[i], y = D.year[i];
    if (pr === 0 && !P.pA) return false; if (pr === 1 && !P.pM) return false;
    if (cc === 0 && !P.cE) return false; if (cc === 1 && !P.cB) return false;
    return y >= P.y0 && y <= P.y1;
  }

  // Evaluate one event at T index ti. Returns an outcome record (reused object for speed).
  // kind: kept (restored or never lost), band (closed without penalty), F (stands), after (S retained, liquidated once the fork closes),
  // nofork (both prices past the line), nopres (no volume for P_res), nocross (excluded)
  const nT = () => META.TG.length;
  function evalEvent(i, P, ti, o) {
    const k = i * nT() + ti;
    const pen = P.penOn ? D.debt[i] * P.pen : D.pen[i];
    o.kind = 'F'; o.lock = 0; o.save = 0; o.slide = 0; o.paid = pen; o.wrong = false; o.reliq = false; o.bad = 0; o.pen = pen;
    if (D.nocross && D.nocross[i]) { o.kind = 'nocross'; return o; }
    const m0 = D.m0[k], mres = D.mres[k], x = D.x[k];
    const due = hf => P.slideOn ? Math.min(pen, P.s * Math.max(0, -hf) * D.coll[i]) : pen;
    if (P.trig && isFinite(m0) && m0 < 0) { o.kind = 'nofork'; o.paid = due(m0); o.slide = pen - o.paid; return o; }
    o.lock = META.TG[ti];
    if (D.nopres[k] === 1 || !isFinite(mres)) { o.kind = 'nopres'; return o; }
    const fast = !(isFinite(x) && x < 0.5), past = mres < 0;
    let kind;
    if (P.rule === 'B') kind = past ? 'F' : mres < P.m ? 'band' : 'kept';
    else if (P.rule === 'A') kind = fast ? 'F' : 'kept';
    else kind = past ? (fast ? 'F' : 'after') : fast && mres < P.m ? 'band' : 'kept';
    o.kind = kind;
    if (kind === 'F' || kind === 'after') { o.paid = due(mres); o.slide = pen - o.paid; }
    else { const sv = D.save[k]; o.save = (isFinite(sv) ? sv : D.pen[i]) - D.pen[i] + pen; o.paid = 0; o.wrong = past; }
    if (kind === 'kept' || kind === 'after') {
      // bad-debt exposure while the position is open: worst price up to the close of the fork
      const W = META.WG; let wi = W.length - 1;
      for (let j = 0; j < W.length; j++) if (W[j] >= o.lock) { wi = j; break; }
      const pw = D.worst[i * W.length + wi], ma = D.ma[i], mb = D.mb[i];
      if (isFinite(pw) && isFinite(ma) && isFinite(mb)) {
        const mw = Math.min(ma + mb * pw, past ? mres : Infinity);
        o.reliq = mw < 0;
        const cd = D.proto[i] === 0 ? (1 + mw) / P.ltA : (1 + mw) * P.matM;
        if (cd < 1) o.bad = D.debt[i] * (1 - cd);
      }
    }
    return o;
  }

  function aggregate(P, ti, withDetail) {
    const N = META.N, o = {};
    const A = { n: 0, pen: 0, coll: 0, c: { kept: 0, band: 0, F: 0, after: 0, nofork: 0, nopres: 0, nocross: 0 }, nocrossPen: 0, forks: 0, save: 0, slide: 0, paid: 0, stands: 0,
      wrong: 0, wrongVal: 0, reliq: 0, bad: 0, nBad: 0, capSecAll: 0, capSecF: 0 };
    const byYear = {}, rates = withDetail ? [] : null;
    for (let i = 0; i < N; i++) {
      if (!included(i, P)) continue;
      evalEvent(i, P, ti, o);
      A.n++; A.pen += o.pen; A.coll += D.coll[i]; A.c[o.kind]++;
      const Y = withDetail ? (byYear[D.year[i]] = byYear[D.year[i]] || { n: 0, pen: 0, save: 0, slide: 0, kept: 0, band: 0, capF: 0, bad: 0 }) : null;
      if (Y) { Y.n++; Y.pen += o.pen; }
      if (o.kind === 'nocross') { A.nocrossPen += o.pen; continue; }
      A.save += o.save; A.slide += o.slide; A.bad += o.bad;
      if (o.bad > 0) A.nBad++; if (o.reliq) A.reliq++; if (o.wrong) { A.wrong++; A.wrongVal += o.save; }
      const stands = o.kind !== 'kept' && o.kind !== 'band';
      if (stands) { A.stands++; A.paid += o.paid; if (rates && D.coll[i] > 0) rates.push(o.paid / D.coll[i]); }
      let cs = 0;
      if (o.kind !== 'nofork') {
        A.forks++;
        cs = (P.exit ? D.coll[i] + (P.liqCap ? D.debt[i] : 0) : 0) * o.lock;
        A.capSecAll += cs; if (stands) A.capSecF += cs;
      }
      if (Y) { Y.save += o.save; Y.slide += o.slide; Y.bad += o.bad; if (o.kind === 'kept') Y.kept++; if (o.kind === 'band') Y.band++; if (stands) Y.capF += cs; }
    }
    A.total = A.save + A.slide;
    A.costF = A.capSecF / SEC_YR * P.r; A.costAll = A.capSecAll / SEC_YR * P.r;
    if (withDetail) { A.byYear = byYear; A.rates = rates; }
    return A;
  }

  function delayLoss(P, di) {
    let drop = 0, bad = 0, n = 0;
    const nd = META.DG.length;
    for (let i = 0; i < META.N; i++) {
      if (!included(i, P)) continue;
      const r = D.delay[i * nd + di]; if (!isFinite(r)) continue;
      n++;
      const c = D.coll[i];
      drop += c * Math.max(0, 1 - r);
      bad += Math.max(0, D.debt[i] - c * r);
    }
    return { drop, bad, n };
  }

  function quantile(arr, q) {
    if (!arr.length) return NaN;
    const a = Float64Array.from(arr).sort(); const p = (a.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p);
    return a[lo] + (a[hi] - a[lo]) * (p - lo);
  }
  function gapQ(P, which, q) {
    const v = [], nd = META.DG.length, W = META.WG;
    for (let i = 0; i < META.N; i++) {
      if (!included(i, P) || D.proto[i] !== 0) continue;
      let g;
      if (which === 'measured') g = Math.abs(D.ogap[i]);
      else g = Math.abs(D.delay[i * nd + which] - 1);
      if (isFinite(g)) v.push(g);
    }
    return quantile(v, q);
  }

  // ---------- charts (inline SVG)
  function lineChart({ xs, series, xLabels, yFmt, mark, w = 560, h = 210, logX = false }) {
    const pad = { l: 58, r: 12, t: 10, b: 30 };
    const all = series.flatMap(s => s.ys).filter(isFinite);
    let y0 = Math.min(0, ...all), y1 = Math.max(...all, 1e-9); if (y1 === y0) y1 = y0 + 1;
    const xi = i => pad.l + (w - pad.l - pad.r) * (i / (xs.length - 1));
    const yv = v => pad.t + (h - pad.t - pad.b) * (1 - (v - y0) / (y1 - y0));
    let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img">`;
    for (let g = 0; g <= 4; g++) { const v = y0 + (y1 - y0) * g / 4, y = yv(v); s += `<line class="gridl" x1="${pad.l}" x2="${w - pad.r}" y1="${y}" y2="${y}"/><text x="${pad.l - 6}" y="${y + 4}" text-anchor="end">${yFmt(v)}</text>`; }
    xs.forEach((x, i) => { s += `<text x="${xi(i)}" y="${h - 10}" text-anchor="middle">${xLabels[i]}</text>`; });
    if (mark != null) s += `<line x1="${xi(mark)}" x2="${xi(mark)}" y1="${pad.t}" y2="${h - pad.b}" stroke="var(--ink)" stroke-dasharray="3 3" stroke-width="1"/>`;
    series.forEach(se => {
      const pts = se.ys.map((v, i) => isFinite(v) ? `${xi(i)},${yv(v)}` : null).filter(Boolean).join(' ');
      s += `<polyline fill="none" stroke="${se.color}" stroke-width="2.2" points="${pts}"/>`;
      se.ys.forEach((v, i) => { if (isFinite(v)) s += `<circle cx="${xi(i)}" cy="${yv(v)}" r="${i === mark ? 4.5 : 2.6}" fill="${se.color}"><title>${se.name}: ${yFmt(v)} at ${xLabels[i]}</title></circle>`; });
    });
    return s + '</svg>';
  }
  function histChart(vals, edges, labels, color, w = 560, h = 190) {
    const cnt = new Array(edges.length - 1).fill(0);
    vals.forEach(v => { for (let j = 0; j < edges.length - 1; j++) if (v >= edges[j] && v < edges[j + 1]) { cnt[j]++; break; } });
    const mx = Math.max(...cnt, 1), pad = { l: 46, r: 8, t: 10, b: 34 };
    const bw = (w - pad.l - pad.r) / cnt.length;
    let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img">`;
    for (let g = 0; g <= 3; g++) { const v = mx * g / 3, y = pad.t + (h - pad.t - pad.b) * (1 - g / 3); s += `<line class="gridl" x1="${pad.l}" x2="${w - pad.r}" y1="${y}" y2="${y}"/><text x="${pad.l - 6}" y="${y + 4}" text-anchor="end">${fmtN(v)}</text>`; }
    cnt.forEach((c, j) => {
      const bh = (h - pad.t - pad.b) * c / mx, x = pad.l + j * bw;
      s += `<rect x="${x + 2}" y="${h - pad.b - bh}" width="${bw - 4}" height="${bh}" fill="${color}" rx="2"><title>${labels[j]}: ${fmtN(c)} liquidations</title></rect>`;
      s += `<text x="${x + bw / 2}" y="${h - 14}" text-anchor="middle">${labels[j]}</text>`;
    });
    return s + '</svg>';
  }

  // ---------- results skeleton
  function buildResults() {
    $('results').innerHTML = `
      <div class="tiles">
        <div class="tile good"><span class="k">Liquidation costs returned</span><span class="v" id="tSave"></span><span class="s" id="tSaveS"></span></div>
        <div class="tile"><span class="k">Cost of capital held in forks that upheld the liquidation</span><span class="v" id="tCap"></span><span class="s" id="tCapS"></span></div>
        <div class="tile bad"><span class="k">Exposure to bad debt from reversed liquidations</span><span class="v" id="tBad"></span><span class="s" id="tBadS"></span></div>
        <div class="tile"><span class="k">Collateral value lost to oracle delay</span><span class="v" id="tDel"></span><span class="s" id="tDelS"></span></div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Outcomes</h2><p class="muted" id="vSub"></p></div>
        <div class="bar" id="vBar"></div>
        <div class="legend" id="vLeg"></div>
      </div>
      <div class="two">
        <div class="panel"><div class="panel-head"><h2>Savings by Window</h2><p class="muted">Value returned to borrowers for each window, with the other controls as set. The dashed line marks the present value of T.</p></div><div id="cT"></div>
          <div class="legend"><span><i style="background:var(--good)"></i>All savings</span><span><i style="background:var(--slow)"></i>From the fork alone</span></div></div>
        <div class="panel"><div class="panel-head"><h2>Capital Held by Window</h2><p class="muted">The cost of capital held during forks, over the years in scope.</p></div><div id="cCap"></div>
          <div class="legend"><span><i style="background:var(--slow)"></i>All forks</span><span><i style="background:var(--fast)"></i>Forks that upheld the liquidation</span></div></div>
      </div>
      <div class="two">
        <div class="panel"><div class="panel-head"><h2>Penalties on Standing Liquidations</h2><p class="muted" id="hSub"></p></div><div id="cHist"></div></div>
        <div class="panel"><div class="panel-head"><h2>Cost of Oracle Delay</h2><p class="muted">The value of collateral lost, and of debt left uncovered, had each liquidation executed after the delay shown.</p></div><div id="cDel"></div>
          <div class="legend"><span><i style="background:var(--fast)"></i>Collateral value lost</span><span><i style="background:var(--bad)"></i>Debt left uncovered</span></div></div>
      </div>
      <div class="panel"><div class="panel-head"><h2>Collateral Buffers</h2><p class="muted" id="bufSub"></p></div><div class="kv" id="bufKV"></div><p class="muted" id="bufNote" style="font-size:12.5px"></p></div>
      <div class="panel"><div class="panel-head"><h2>By Year</h2></div><div class="tbl" id="yTbl"></div></div>
      <div class="panel notes">
        <h2>Method and Limitations</h2>
        <ul>
          <li><b>Opening of the fork.</b> By default t0 is the first second at which the exchange price crossed the position's liquidation threshold, sought over the twelve hours before the historical liquidation. The threshold is taken from the position's state immediately before that liquidation, so a position altered in the interim is placed less accurately. Where the fast price never crossed the threshold, the liquidation is reported separately, since under CATT it would not then have occurred.</li>
          <li><b>Prices.</b> P0 is the volume-weighted price over the T seconds before t0, P1 the one-second price at t0, and P_res the volume-weighted price over (t0, t0 + T]. The final rules take a volume-weighted median across three exchanges. The records held here contain averages from one exchange, a difference that alters few verdicts. Without volume, the window is doubled up to four hours, after which Timeline F is retained.</li>
          <li><b>The CATT rules.</b> The timeline whose price lies closer to P_res is retained. On the fast side, a liquidation stands if the position is below its threshold at P_res, is closed there without penalty if it is above by less than m, and is reversed otherwise. If Timeline S is retained, a position still past its threshold when the fork closes is liquidated in the next block. That liquidation is priced here at P_res.</li>
          <li><b>Closing time.</b> A fork closes at t0 + T. The final rules extend the window, to at most fifteen minutes on ETH and BTC, where trading volume is less than twice the collateral in the fork. The records do not contain volume, so the extension is not modelled. It would apply to about 1% of forks on these assets.</li>
          <li><b>Savings.</b> A reversed liquidation returns the penalty, together with the difference between the collateral at P_res and the debt. A position closed within the margin recovers the same amount. Where a liquidation stands, the saving is the difference between the historical penalty and the sliding one, s × (1 − HF) of the collateral, capped at the historical rate. Where no fork opens, HF is taken at P_slow.</li>
          <li><b>Capital held.</b> The seized collateral, and optionally the liquidator's repayment, multiplied by the time for which the fork was open.</li>
          <li><b>Exposure to bad debt.</b> For each position restored or left open, any shortfall of collateral against debt at the lowest price while the fork was open. This is an upper bound, since a later liquidation on P_slow would ordinarily intervene. Under the comparison rule that considers closeness alone, a liquidation is described as wrongly reversed where the position was still past its threshold at P_res.</li>
          <li><b>Oracle delay.</b> The decline in the value of seized collateral over the delay, and any debt left uncovered as a result.</li>
          <li><b>Buffers.</b> ΔLT = (L_q present − L_q fast) / (1 + bonus) and Δh = W_q(T), as derived in Oracle Latency and Buffers.</li>
          <li><b>Limitations.</b> The replay covers Aave v3 and Maker, ETH and BTC, and a single exchange. Each liquidation is treated alone, without nesting or cascades, and behaviour is held fixed.</li>
        </ul>
      </div>`;
  }

  // ---------- update
  function update() {
    if (!D) return;
    const P = params();
    P.T = META.TG[P.ti];
    // control readouts
    $('T_o').textContent = fmtDur(P.T); $('m_o').textContent = fmtPct(P.m, 2); $('s_o').textContent = P.s.toFixed(1);
    $('pen_o').textContent = fmtPct(P.pen, 1); $('r_o').textContent = fmtPct(P.r, 1);
    $('dl_o').textContent = fmtDur(META.DG[P.dl]); $('df_o').textContent = fmtDur(META.DG[P.df]);
    $('ctl_m').classList.toggle('off', P.rule === 'A'); $('s').disabled = !P.slideOn; $('s').closest('.ctl').classList.toggle('off', !P.slideOn);
    $('pen').disabled = !P.penOn; $('pen').closest('.ctl').classList.toggle('off', !P.penOn);
    $('liqCap').disabled = !P.exit;
    save();

    const A = aggregate(P, P.ti, true);
    // tiles
    $('tSave').textContent = fmtUSD(A.total);
    $('tSaveS').textContent = `${fmtPct(A.total / A.pen)} of ${fmtUSD(A.pen)} in penalties. The fork returns ${fmtUSD(A.save)}: ${fmtN(A.c.kept)} positions retained` + (A.c.band ? ` and ${fmtN(A.c.band)} closed without penalty` : '') + '.' + (P.slideOn ? ` The sliding penalty returns ${fmtUSD(A.slide)} on liquidations that stand.` : '') + (A.c.nocross ? ` Excluded: ${fmtN(A.c.nocross)} liquidations (${fmtUSD(A.nocrossPen)} in penalties) in which the fast price never crossed the threshold.` : '');
    $('tCap').textContent = fmtUSD(A.costF) + ' / yr';
    const dF = A.capSecF / 86400, dAll = A.capSecAll / 86400, yrs = Math.max(1, (P.y1 - P.y0 + 1));
    $('tCapS').textContent = P.exit ? `Cost of capital over ${P.y0} to ${P.y1} at ${fmtPct(P.r, 1)}: ${fmtDays(dF)} dollar-days of seized collateral. All forks: ${fmtDays(dAll)} dollar-days (${fmtUSD(A.costAll)}). Each fork is open for ${fmtDur(P.T)}.` : 'Without the withdrawal rule nothing is held, but a withdrawal may succeed in a timeline that is later discarded.';
    $('tCap').textContent = P.exit ? fmtUSD(A.costF) : '$0';
    $('tBad').textContent = fmtUSD(A.bad);
    $('tBadS').textContent = `${fmtN(A.nBad)} open positions would have been worth less than their debt before the fork closed. ${fmtN(A.reliq)} fell below the threshold again at the fast price, which opens a new fork and not a loss.` + (A.wrong ? ` ${fmtN(A.wrong)} were wrongly reversed (${fmtUSD(A.wrongVal)} returned to borrowers).` : '');
    const L = delayLoss(P, P.dl), Lf = delayLoss(P, P.df);
    $('tDel').textContent = fmtUSD(L.drop - Lf.drop);
    $('tDelS').textContent = `Avoided by moving from a ${fmtDur(META.DG[P.dl])} delay to ${fmtDur(META.DG[P.df])}: ${fmtUSD(L.drop)} lost at the present delay, against ${fmtUSD(Lf.drop)}. Debt left uncovered: ${fmtUSD(L.bad)} against ${fmtUSD(Lf.bad)}.`;

    // verdict bar
    const parts = [
      ['Position retained', A.c.kept, 'var(--slow)'],
      ['Closed at P_res without penalty', A.c.band, 'var(--good)'],
      ['Liquidation upheld (F)', A.c.F, 'var(--fast)'],
      ['S retained, liquidated after the close', A.c.after, 'var(--ink)'],
      ['F, no volume for P_res', A.c.nopres, 'var(--bad)'],
      ['No fork: P_slow had also crossed', A.c.nofork, 'var(--muted)'],
      ['Fast price never crossed the threshold', A.c.nocross, 'var(--grid)'],
    ];
    $('vBar').innerHTML = parts.map(p => p[1] > 0 ? `<span style="width:${100 * p[1] / A.n}%;background:${p[2]}" title="${p[0]}: ${fmtN(p[1])}"></span>` : '').join('');
    $('vLeg').innerHTML = parts.map(p => `<span><i style="background:${p[2]}"></i>${p[0]} <b class="num" style="color:var(--ink)">${fmtN(p[1])}</b> (${fmtPct(p[1] / A.n, 1)})</span>`).join('');
    $('vSub').textContent = `${fmtN(A.n)} liquidations in scope, ${fmtUSD(A.coll)} of collateral seized. ${{ C: 'The CATT rules', B: 'Position at P_res only', A: 'Closest price only' }[P.rule]}, T = ${fmtDur(P.T)}.`;

    // across T
    const TG = META.TG, Tl = TG.map(fmtDur);
    const acrossT = TG.map((_, ti) => aggregate(Object.assign({}, P, { T: TG[ti] }), ti, false));
    $('cT').innerHTML = lineChart({ xs: TG, xLabels: Tl, mark: P.ti, yFmt: fmtUSD, series: [{ name: 'All savings', color: 'var(--good)', ys: acrossT.map(a => a.total) }, { name: 'From the fork alone', color: 'var(--slow)', ys: acrossT.map(a => a.save) }] });
    $('cCap').innerHTML = lineChart({ xs: TG, xLabels: Tl, mark: P.ti, yFmt: fmtUSD, series: [
      { name: 'All forks', color: 'var(--slow)', ys: acrossT.map(a => a.costAll) },
      { name: 'Upheld the liquidation', color: 'var(--fast)', ys: acrossT.map(a => a.costF) }] });

    // penalty rate paid where a liquidation stands
    const edges = [-1, 0.0025, 0.005, 0.01, 0.02, 0.03, 0.05, 0.08, Infinity];
    const labels = ['<0.25%', '0.25%', '0.5%', '1%', '2%', '3%', '5%', '8%+'];
    $('cHist').innerHTML = histChart(A.rates, edges, labels, 'var(--fast)');
    $('hSub').textContent = `The rate paid, as a share of the collateral seized. Median ${fmtPct(quantile(A.rates, 0.5), 2)}, 90th percentile ${fmtPct(quantile(A.rates, 0.9), 2)}. In all, ${fmtN(A.stands)} liquidations stand and pay ${fmtUSD(A.paid)}.`;

    // oracle delay curve
    const DG = META.DG, Ls = DG.map((_, di) => delayLoss(P, di));
    $('cDel').innerHTML = lineChart({ xs: DG, xLabels: DG.map(d => d === 0 ? '0' : fmtDur(d).replace(' ', '')), mark: P.dl, yFmt: fmtUSD, series: [
      { name: 'Collateral value lost', color: 'var(--fast)', ys: Ls.map(l => l.drop) },
      { name: 'Debt uncovered', color: 'var(--bad)', ys: Ls.map(l => l.bad) }] });

    // buffers
    const q = P.q;
    const Lnow = P.measured ? gapQ(P, 'measured', q) : gapQ(P, P.dl, q);
    const Lfast = gapQ(P, P.df, q);
    const dLT = Math.max(0, (Lnow - Lfast) / (1 + P.bI));
    const wAsset = P.cE ? 'eth' : 'btc'; const Wq = META.wick[wAsset][P.T][String(q)];
    const freedP = P.bH * P.bD * dLT / (P.bLT * P.bLT), freedB = Wq * P.bD / P.bLT;
    $('bufSub').textContent = `At the ${q === 0.99 ? '99th' : '90th'} percentile. Price gaps use the Aave liquidations in scope; the borrower margin uses ${wAsset.toUpperCase()} prices over T from 4,000 random starting times. Present oracle: ${P.measured ? 'the measured Chainlink or OSM gap' : fmtDur(META.DG[P.dl]) + ' of delay'}. Fast price: ${fmtDur(META.DG[P.df])}.`;
    $('bufKV').innerHTML = [
      [fmtPct(Lnow, 2), 'Price gap, present oracle'],
      [fmtPct(Lfast, 2), 'Price gap, fast price'],
      [(dLT * 100).toFixed(1) + ' pts', 'Permissible rise in liquidation threshold'],
      [fmtUSD(freedP), 'Collateral released, protocol (' + fmtUSD(freedP * P.r) + '/yr)'],
      [(Wq * 100).toFixed(1) + ' pts', 'Reduction in borrower buffer at T = ' + fmtDur(P.T) + ' (' + wAsset.toUpperCase() + ')'],
      [fmtUSD(freedB), 'Collateral released, borrowers (' + fmtUSD(freedB * P.r) + '/yr)'],
    ].map(([v, s]) => `<div><b>${v}</b><span>${s}</span></div>`).join('');
    $('bufNote').textContent = 'These are upper estimates. They apply the figures in scope to all of the debt entered, and assume that slippage and execution time are unchanged. Excluding the 38% of Aave debt in correlated positions would scale them by 0.62.';

    // by year table
    const ys = Object.keys(A.byYear).sort();
    const yr = (y, r, b) => '<tr>' + [y, fmtN(r.n), fmtUSD(r.pen), fmtN(r.kept), fmtN(r.band), fmtUSD(r.save), fmtUSD(r.slide), fmtPct((r.save + r.slide) / r.pen), fmtUSD(r.bad), fmtDays(r.capF / 86400) + ' $-days'].map(v => `<td>${b ? '<b>' + v + '</b>' : v}</td>`).join('') + '</tr>';
    $('yTbl').innerHTML = `<table><thead><tr><th style="white-space:normal;vertical-align:bottom">Year</th><th style="white-space:normal;vertical-align:bottom">Liquidations</th><th style="white-space:normal;vertical-align:bottom">Penalties</th><th style="white-space:normal;vertical-align:bottom">Retained</th><th style="white-space:normal;vertical-align:bottom">Closed without penalty</th><th style="white-space:normal;vertical-align:bottom">Fork saving</th><th style="white-space:normal;vertical-align:bottom">Sliding saving</th><th style="white-space:normal;vertical-align:bottom">Share returned</th><th style="white-space:normal;vertical-align:bottom">Bad-debt exposure</th><th style="white-space:normal;vertical-align:bottom">Capital held, upheld forks</th></tr></thead><tbody>` +
      ys.map(y => yr(y, A.byYear[y])).join('') + yr('Total', { n: A.n, pen: A.pen, kept: A.c.kept, band: A.c.band, save: A.save, slide: A.slide, bad: A.bad, capF: A.capSecF }, true) + '</tbody></table>';
  }

  // ---------- control wiring and persistence
  const IDS = ['T', 'm', 'slideOn', 's', 'trig', 'penOn', 'pen', 'exit', 'liqCap', 'r', 'dl', 'df', 'ltA', 'matM', 'measured', 'bD', 'bH', 'bLT', 'bI', 'pA', 'pM', 'cE', 'cB', 'y0', 'y1'];
  const SEGS = { anchor: 'cross', rule: 'C', q: '0.99' };
  const DEF = {};
  IDS.forEach(id => { const e = $(id); DEF[id] = e.type === 'checkbox' ? e.checked : e.value; e.addEventListener('input', update); e.addEventListener('change', update); });
  function save() {
    try {
      const s = {}; IDS.forEach(id => { const e = $(id); s[id] = e.type === 'checkbox' ? e.checked : e.value; });
      Object.keys(SEGS).forEach(k => s['seg_' + k] = $(k).querySelector('[aria-pressed="true"]').dataset.v);
      localStorage.setItem('catt-explorer-2', JSON.stringify(s));
    } catch (e) {}
  }
  function restore() {
    try {
      const s = JSON.parse(localStorage.getItem('catt-explorer-2') || 'null'); if (!s) return;
      IDS.forEach(id => { if (id === 'y0' || id === 'y1') return; const e = $(id); if (!(id in s)) return; if (e.type === 'checkbox') e.checked = s[id]; else e.value = s[id]; });
      Object.keys(SEGS).forEach(k => s['seg_' + k] && setSeg(k, s['seg_' + k]));
    } catch (e) {}
  }
  $('reset').onclick = () => {
    IDS.forEach(id => { const e = $(id); if (id === 'y0') { e.selectedIndex = 0; return; } if (id === 'y1') { e.selectedIndex = e.options.length - 1; return; } if (e.type === 'checkbox') e.checked = DEF[id]; else e.value = DEF[id]; });
    Object.entries(SEGS).forEach(([k, v]) => setSeg(k, v));
    if (ANCHOR() !== loadedAnchor) load(ANCHOR()).catch(loadErr); else update();
  };
  restore();
  function loadErr(err) { $('results').innerHTML = `<div class="panel"><p>The replay data did not load (${String(err && err.message || err)}). Reload the page to try again.</p></div>`; }
  load(ANCHOR()).catch(err => { $('results').innerHTML = `<div class="panel"><p>The replay data did not load (${String(err && err.message || err)}). Reload the page to try again.</p></div>`; });

  // ================= SANDBOX =================
  const sandbox = (function () {
    const getRule = seg('sRule', run), getSame = seg('sSame', run), getNest = seg('sNest', run), getRev = seg('sRev', run),
      getOrd = seg('sOrd', run), getAct = seg('sAct', run);
    const sel = $('sbScn'); let spec = null;
    const titles = {
      'big-dip-revert': 'Large decline, reversed', 'big-dip-hold': 'Large decline, sustained', 'small-dip-revert': 'Small decline, reversed', 'small-dip-hold': 'Small decline, sustained',
      'big-rise-revert': 'Large rise, reversed', 'big-rise-hold': 'Large rise, sustained', 'small-rise-revert': 'Small rise, reversed', 'small-rise-hold': 'Small rise, sustained',
      'overshoot': 'An overshooting decline', 'same-block': 'One move, three positions', 'cascade': 'A stepped decline with partial recovery', 'whipsaw': 'Whipsaw',
      'partial': 'Partial recovery', 'lender': 'A lender enters during a fork', 'only-some': 'Action valid in only some timelines', 'early-close': 'An attempt to close a fork early', 'trend': 'Sustained trend' };
    const groups = {};
    (window.SCENARIOS || []).forEach(s => {
      const g = s.group === 'real' ? 'Historical: ' + s.proto + ', liquidation ' + (s.verdict === 'kept' ? 'upheld' : 'not upheld') : 'Illustrative';
      if (!groups[g]) { groups[g] = document.createElement('optgroup'); groups[g].label = g; }
      groups[g].appendChild(new Option(s.title || titles[s.id] || s.id, s.id));
    });
    Object.keys(groups).sort((x, y) => (x === 'Illustrative') - (y === 'Illustrative')).forEach(g => sel.appendChild(groups[g]));
    function loadScn() {
      const s = (window.SCENARIOS || []).find(x => x.id === sel.value); if (!s) return;
      const c = JSON.parse(JSON.stringify(s)); ['group', 'move', 'rev', 'title', 'setup', 'proto', 'verdict'].forEach(k => delete c[k]);
      const sp = s.params || {}; $('sT').value = sp.T || 20;
      $('sbSetup').textContent = s.setup || 'Prices are in index points and time in blocks.';
      $('sbJson').value = JSON.stringify(c, null, 1).replace(/\n\s+(\d|-|\])/g, ' $1').replace(/\[\s+/g, '[');
      spec = c; $('sbTitle').textContent = s.title || titles[s.id] || s.id; run();
    }
    sel.onchange = loadScn;
    $('sbJson').addEventListener('input', () => { try { spec = JSON.parse($('sbJson').value); $('sbErr').textContent = ''; run(); } catch (e) { $('sbErr').textContent = 'The text is not yet valid JSON: ' + e.message; } });
    ['sT', 'sD', 'sDP', 'sM', 'sS', 'sPen', 'sExit'].forEach(id => $(id).addEventListener('input', run));
    $('sExit').addEventListener('change', run);

    function run() {
      if (!spec || $('viewSand').hidden) return;
      const p = { T: +$('sT').value, delta: +$('sD').value, m: +$('sM').value,
        divPersist: +$('sDP').value, rule: getRule(), sameBlock: getSame(), nestPrice: getNest(),
        revPres: getRev(), order: getOrd(), partialAction: getAct(), exitRule: $('sExit').checked };
      $('sT_o').textContent = p.T; $('sD_o').textContent = fmtPct(p.delta, 1); $('sM_o').textContent = fmtPct(p.m, 2); $('sS_o').textContent = (+$('sS').value).toFixed(1);
      $('sDP_o').textContent = p.divPersist;
      $('sPen_o').textContent = fmtPct(+$('sPen').value, 1);
      let r;
      try { r = CATT.simulate(Object.assign({}, spec, { params: Object.assign({}, spec.params || {}, p) })); }
      catch (e) { $('sbErr').textContent = 'The scenario could not run: ' + e.message; return; }
      draw(r, p);
    }

    function draw(r, p) {
      const N = r.Pf.length, w = 760, h = 300, pad = { l: 44, r: 10, t: 12, b: 26 };
      const prices = r.Pf.concat(r.Ps, (spec.positions || []).map(x => x.L));
      const lo = Math.min(...prices) - 1, hi = Math.max(...prices) + 1;
      const X = t => pad.l + (w - pad.l - pad.r) * t / (N - 1), Y = v => pad.t + (h - pad.t - pad.b) * (1 - (v - lo) / (hi - lo));
      let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" style="min-width:520px">`;
      r.forks.forEach(k => { s += `<rect x="${X(k.t0)}" y="${pad.t}" width="${Math.max(1, X(k.resolveAt) - X(k.t0))}" height="${h - pad.t - pad.b}" fill="var(--sunk)" stroke="var(--rule)"/><text x="${X(k.t0) + 3}" y="${pad.t + 12 + 13 * ((k.n - 1) % 2)}">${k.n}→${k.verdict}</text>`; });
      for (let g = 0; g <= 4; g++) { const v = lo + (hi - lo) * g / 4; s += `<text x="${pad.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v >= 1000 ? Math.round(v).toLocaleString('en-US') : v.toFixed(0)}</text>`; }
      for (let t = 0; t < N; t += 10) s += `<text x="${X(t)}" y="${h - 8}" text-anchor="middle">${t}</text>`;
      (spec.positions || []).forEach(x => { s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${Y(x.L)}" y2="${Y(x.L)}" stroke="var(--muted)" stroke-dasharray="4 4"/><text x="${w - pad.r - 2}" y="${Y(x.L) - 4}" text-anchor="end">${x.id} ${x.side} ${x.L}</text>`; });
      const pl = (a, c, wd) => `<polyline fill="none" stroke="${c}" stroke-width="${wd}" points="${a.map((v, t) => X(t) + ',' + Y(v)).join(' ')}"/>`;
      s += pl(r.Ps, 'var(--slow)', 2) + pl(r.Pf, 'var(--fast)', 2);
      $('sbFigure').innerHTML = s + '</svg>';
      // fork table
      const pen = +$('sPen').value, slope = +$('sS').value;
      let comp = 0;
      const rows = r.forks.map(k => {
        const pos = k.pos && (spec.positions || []).find(x => x.id === k.pos);
        const debt = pos && pos.debt ? pos.debt : 1000;
        let set = '–';
        if (k.kind === 'liq') {
          const due = debt * (k.outcome === 'stands' || k.outcome === 'after' ? Math.min(pen, slope * Math.max(0, -k.hf)) : 0);
          comp += debt * pen - due;
          set = { kept: 'position retained; no penalty', band: 'closed at P_res; no penalty', stands: `liquidation stands; penalty ${fmtUSD(due)}`, after: `S retained, then liquidated in the next block; penalty ${fmtUSD(due)}` }[k.outcome];
        }
        return `<tr><td>${k.n}${k.parent ? ' (in ' + k.parent + ')' : ''}</td><td>${k.kind === 'liq' ? 'Liquidation ' + k.pos : 'Divergence'}</td><td>${k.t0}</td><td>${k.P0.toFixed(2)}</td><td>${k.P1.toFixed(2)}</td><td>${k.Pres.toFixed(2)}</td><td>${isFinite(k.x) ? k.x.toFixed(2) : '–'}</td><td>${k.ruleA}</td><td>${k.kind === 'liq' ? (k.hf >= 0 ? '+' : '−') + (Math.abs(k.hf) * 100).toFixed(2) + '%' : '–'}</td><td><b>${k.verdict}</b></td><td>${k.resolveAt}</td><td style="text-align:left;white-space:normal;min-width:180px">${set}</td></tr>`;
      }).join('');
      $('sbForks').innerHTML = r.forks.length ? `<table><thead><tr><th>Fork</th><th>Trigger</th><th>Opens</th><th>P0</th><th>P1</th><th>P_res</th><th>x</th><th>Closer to</th><th>HF − 1 at P_res</th><th>Retained</th><th>Closes</th><th style="text-align:left">Settlement</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted">No fork opens with these settings.</p>';
      $('sbEvents').innerHTML = r.events.length ? `<table><thead><tr><th>Block</th><th>Action</th><th>Lanes passing</th><th>Result</th></tr></thead><tbody>` + r.events.map(e => `<tr><td>${e.t}</td><td style="text-align:left">${e.label}</td><td>${e.okLanes} of ${e.lanes}</td><td style="text-align:left">${!e.appliedLanes ? 'rejected' : e.appliedLanes === e.lanes ? (e.lanes > 1 ? 'applies in every lane' : 'applies') : 'applies in ' + e.appliedLanes + ' of ' + e.lanes + ' lanes'}</td></tr>`).join('') + '</tbody></table>' : '';
      const lockBlocks = r.forks.reduce((a, k) => a + (k.resolveAt - k.t0), 0);
      $('sbKV').innerHTML = [
        [r.forks.length, 'Forks opened'], [r.peak, 'Peak live timelines'], [r.keptPath ? r.keptPath.join(' ') || 'root' : 'unresolved', 'Timeline retained'],
        [lockBlocks, 'Fork-blocks open in total'], [r.forks.filter(k => k.outcome === 'kept').length, 'Positions retained'], [fmtUSD(comp), 'Penalties returned to borrowers'],
      ].map(([v, s]) => `<div><b>${v}</b><span>${s}</span></div>`).join('');

    }
    if (sel.options.length) { sel.selectedIndex = 0; setTimeout(loadScn, 0); }
    return { run: () => { if (!spec) loadScn(); else run(); } };
  })();

})();

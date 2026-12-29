// CATT fork engine: simulates P_fast / P_slow, fork triggers, the timeline tree and resolution.
(function (root) {
  const DEFAULTS = { T: 20, delta: 0.01, m: 0.005, rule: 'mix', divPersist: 0, sameBlock: 'one', nestPrice: 'inner', revPres: 'own', order: 'id', partialAction: 'where', exitRule: true };

  function pathFn(kp) {
    return function (t) {
      if (t <= kp[0][0]) return kp[0][1];
      for (let i = 0; i < kp.length - 1; i++) {
        const [t0, p0] = kp[i], [t1, p1] = kp[i + 1];
        if (t >= t0 && t <= t1) return t1 === t0 ? p1 : p0 + (p1 - p0) * (t - t0) / (t1 - t0);
      }
      return kp[kp.length - 1][1];
    };
  }

  const median = a => { const b = a.slice().sort((x, y) => x - y), h = b.length >> 1; return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; };

  function simulate(spec) {
    const P = Object.assign({}, DEFAULTS, spec.params || {});
    const N = spec.N, T = P.T;
    const f = pathFn(spec.path);
    const Pf = [], Ps = [];
    for (let t = 0; t < N; t++) Pf.push(Math.round(f(t) * 100) / 100);
    const pre = Pf[0];
    // P_slow: trailing median over T blocks (no volume in the scenarios, so every block counts equally)
    for (let t = 0; t < N; t++) {
      const w = [];
      for (let k = t - T + 1; k <= t; k++) w.push(k < 0 ? pre : Pf[k]);
      Ps.push(median(w));
    }
    const positions = spec.positions || [];
    const posById = {}; positions.forEach(p => posById[p.id] = p);
    const liq = (pos, p) => pos.side === 'long' ? p <= pos.L : p >= pos.L;
    const hfOf = (pos, p) => (pos.side === 'long' ? p / pos.L : pos.L / p) - 1;

    // ---- triggers
    const forks = [];
    positions.forEach(pos => {
      for (let t = 0; t < N; t++) {
        if (liq(pos, Pf[t]) && !liq(pos, Ps[t])) { forks.push({ kind: 'liq', pos: pos.id, t0: t }); break; }
        if (liq(pos, Ps[t])) break;
      }
    });
    if (spec.divergenceFork) {
      let run = 0;
      for (let t = 0; t < N; t++) {
        run = Math.abs(Pf[t] - Ps[t]) / Ps[t] > P.delta ? run + 1 : 0;
        if (run > P.divPersist && (P.sameBlock === 'two' || !forks.some(k => k.t0 === t))) { forks.push({ kind: 'div', pos: null, t0: t }); break; }
      }
    }
    const ordKey = k => { const p = posById[k.pos]; if (!p) return 0; return P.order === 'size' ? -(p.debt || 0) : P.order === 'line' ? Math.abs(p.L - Pf[k.t0]) : 0; };
    forks.sort((a, b) => a.t0 - b.t0 || (ordKey(a) - ordKey(b)) || String(a.pos).localeCompare(String(b.pos)));
    forks.forEach((k, i) => {
      k.n = i + 1;
      k.P0 = Ps[k.t0]; k.P1 = Pf[k.t0];
      // the trigger's own block is left out
      const w = []; for (let t = k.t0 + 1; t <= k.t0 + T; t++) w.push(Pf[Math.min(t, N - 1)]);
      k.Pres = median(w);
      decide(k);
      k.readyAt = Math.min(N - 1, k.t0 + T); // fixed close
    });
    function decide(k) {
      k.x = (k.Pres - k.P0) / (k.P1 - k.P0);
      k.ruleA = k.x >= 0.5 ? 'F' : 'S'; // closest price; an exact midpoint goes to the fast side
      if (k.kind !== 'liq') { k.verdict = k.ruleA; return; }
      k.hf = hfOf(posById[k.pos], k.Pres);
      const past = liq(posById[k.pos], k.Pres), band = !past && k.hf < P.m;
      if (P.rule === 'A') k.outcome = k.ruleA === 'F' ? 'stands' : 'kept';
      else if (P.rule === 'B') k.outcome = past ? 'stands' : band ? 'band' : 'kept';
      else k.outcome = k.ruleA === 'S' ? (past ? 'after' : 'kept') : past ? 'stands' : band ? 'band' : 'kept';
      k.verdict = k.outcome === 'stands' || k.outcome === 'band' ? 'F' : 'S';
    }
    // parent-first resolution
    forks.forEach((k, i) => {
      let parent = null;
      for (let j = i - 1; j >= 0; j--) if (forks[j].resolveAt > k.t0 || (forks[j].t0 === k.t0)) { parent = forks[j]; break; }
      k.parent = parent ? parent.n : null;
      k.resolveAt = parent ? Math.max(k.readyAt, parent.resolveAt) : k.readyAt;
      k.waited = parent && parent.resolveAt > k.readyAt;
      // reversal child: optionally resolve on the parent's P_res
      if (parent && P.revPres === 'parent' && Math.sign(k.P1 - k.P0) !== Math.sign(parent.P1 - parent.P0)) { k.Pres = parent.Pres; k.usesParent = true; decide(k); }
    });

    // ---- timeline tree
    let nid = 0;
    const nodes = [];
    function mk(parent, branch, fork, start, state) {
      const n = { id: nid++, parent, branch, fork, start, end: null, children: [], status: 'live', state, marks: [] };
      nodes.push(n); if (parent) parent.children.push(n); return n;
    }
    const st0 = { cash: spec.pool ? spec.pool.cash : 0, liquidated: {}, bal: 0, lender: 0, lateLiq: {} };
    const rootN = mk(null, null, null, 0, st0);
    const lineage = n => { const a = []; while (n && n.parent) { a.unshift(n); n = n.parent; } return a; };
    const leaves = () => nodes.filter(n => n.status === 'live' && n.children.length === 0);
    const settled = {}; // fork n -> verdict
    const lanePrice = (n, t) => {
      const lin = lineage(n).filter(m => !settled[m.fork]);
      if (!lin.length) return { p: Pf[t], src: 'P_fast' };
      const last = P.nestPrice === 'outer' ? lin[0] : lin[lin.length - 1];
      return last.branch === 'F' ? { p: Pf[t], src: 'P_fast' } : { p: Ps[t], src: 'P_slow' };
    };
    let peak = 1; const events = [];
    const clone = s => JSON.parse(JSON.stringify(s));
    for (let t = 0; t < N; t++) {
      // resolutions
      forks.filter(k => k.resolveAt === t).forEach(k => {
        settled[k.n] = k.verdict;
        leaves().forEach(l => {
          const hit = lineage(l).find(m => m.fork === k.n);
          if (hit && hit.branch !== k.verdict) { l.status = 'discarded'; l.end = t; }
        });
      });
      // new forks
      forks.filter(k => k.t0 === t).forEach(k => {
        leaves().forEach(l => {
          if (k.pos && l.state.liquidated[k.pos]) return;
          l.status = 'split'; l.end = t;
          const sF = clone(l.state), sS = clone(l.state);
          if (k.kind === 'liq') { sF.liquidated[k.pos] = 'fast'; sF.cash += (posById[k.pos].debt || 0); }
          mk(l, 'S', k.n, t, sS); mk(l, 'F', k.n, t, sF);
        });
      });
      peak = Math.max(peak, leaves().length);
      // late liquidation in S lanes (P_slow catches up while the fork is open)
      leaves().forEach(l => {
        positions.forEach(pos => {
          if (l.state.liquidated[pos.id]) return;
          const fk = forks.find(k => k.pos === pos.id);
          if (!fk || settled[fk.n] || t <= fk.t0) return;
          if (liq(pos, Ps[t])) { l.state.liquidated[pos.id] = 'slow'; l.state.cash += (pos.debt || 0); l.marks.push({ t, type: 'late', pos: pos.id }); }
        });
      });
      // user events
      (spec.events || []).filter(e => e.t === t).forEach(e => {
        const ls = leaves();
        const res = ls.map(l => {
          const lp = lanePrice(l, t);
          let ok = true;
          if (e.type === 'borrow' && e.collateral) ok = e.collateral * lp.p * e.ltv >= e.amount;
          if (e.type === 'withdraw') ok = l.state.cash >= e.amount;
          if (e.type === 'transfer') ok = l.state.bal >= e.amount;
          return { l, ok, price: lp };
        });
        const allOk = res.every(r => r.ok);
        const ev = { t, type: e.type, label: e.label, amount: e.amount, lanes: res.length, okLanes: res.filter(r => r.ok).length, allOk, per: [] };
        res.forEach(r => {
          let applied = false;
          if (e.type === 'deposit') { r.l.state.cash += e.amount; r.l.state.lender += e.amount; applied = true; }
          if (e.type === 'borrow' && r.ok && (P.partialAction === 'where' || allOk)) { r.l.state.cash -= e.amount; r.l.state.bal += e.amount; applied = true; }
          if ((e.type === 'withdraw' || e.type === 'transfer') && (P.exitRule ? allOk : r.ok)) { if (e.type === 'withdraw') { r.l.state.cash -= e.amount; r.l.state.lender -= e.amount; } else r.l.state.bal -= e.amount; applied = true; }
          r.l.marks.push({ t, type: e.type, ok: r.ok, applied, label: e.label });
          if (applied) ev.appliedLanes = (ev.appliedLanes || 0) + 1;
          ev.per.push({ path: lineage(r.l).map(m => m.branch + m.fork).join(' '), ok: r.ok, price: r.price, cash: r.l.state.cash, bal: r.l.state.bal });
        });
        events.push(ev);
      });
    }
    leaves().forEach(l => { l.end = N - 1; });
    const live = leaves();
    const allSettled = forks.every(k => settled[k.n]);
    const kept = allSettled && live.length === 1 ? live[0] : null;
    if (kept) { let n = kept; while (n) { n.kept = true; n = n.parent; } }
    return { spec, P, Pf, Ps, forks, nodes, root: rootN, peak, events, kept, keptPath: kept ? lineage(kept).map(m => m.branch + m.fork) : null, liveAtEnd: live.length };
  }

  root.CATT = { simulate, DEFAULTS };
})(typeof window !== 'undefined' ? window : globalThis);

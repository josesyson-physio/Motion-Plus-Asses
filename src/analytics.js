/* ---------- Analytics report style (PDF) ----------
   The third report style: data pages with a domain radar, the recovery curve over every visit, clinically meaningful
   change (MCID) per test, left-right symmetry, trends for each test and goal progress. Drawn with the same SVG
   helpers as the body scan pages. Timed and distance tests are compared with a published normal reference, listed
   in the footnote, so they can sit on the same 0 to 100% scale as scored questionnaires. */
const ANC = { navy: "#13233A", navy2: "#1E3554", slate: "#9AA6B6", teal: "#1F8A8A" };
const AN_REF = { tug: [v => 10 / v, "TUG 10 s"], sts5: [v => 12 / v, "5xSTS 12 s"], mwt10: [v => v / 1.2, "10MWT 1.2 m/s"], freach: [v => v / 25, "Reach 25 cm"], sls: [v => v / 30, "Single-leg stance 30 s"] };
const AN_DOM = [["Balance", ["berg", "tinetti", "freach", "sls"]], ["Mobility", ["tug", "sts5", "mwt10"]], ["Endurance", ["mwt6"]], ["Strength", ["mmt", "fmue"]], ["Range of motion", ["rom"]],
  ["Pain relief", ["pain"]], ["Daily function", ["lefs", "odi", "ndi", "qdash", "barthel", "fim", "katz", "lawton", "hand", "mrs"]], ["Posture", ["posture"]], ["Gait", ["gait"]],
  ["Swallow and voice", ["fois", "eat10", "grbas", "intellig"]], ["Mind and mood", ["moca", "phq9", "gad7", "gcs"]], ["Development", ["sensproc", "devscreen", "gmfcs", "commscreen"]]];
const anClamp = v => Math.max(0, Math.min(1, v));
// One assessment on a 0-1 scale where 1 is normal or the best possible score; null when it can't be placed honestly.
function anShare(a, p) {
  const t = getTpl(a); if (!t) return null; const r = runScore(t, a.values, p);
  if (t.id === "rom") { const xs = []; for (const f of t.fields) { const x = lr(a.values, f.id); for (const s of ["L", "R"]) if (has(x[s])) xs.push(f.normal ? anClamp(+x[s] / f.normal) : anClamp(1 - Math.abs(Math.min(0, +x[s])) / 20)); } return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null; }
  if (t.id === "mmt") { const xs = []; for (const f of t.fields) { const x = lr(a.values, f.id); for (const s of ["L", "R"]) if (has(x[s])) xs.push(anClamp(mmtNum(x[s]) / 5)); } return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null; }
  if (r.val == null) return null;
  if (AN_REF[t.id]) return anClamp(AN_REF[t.id][0](r.val));
  if (t.id === "mwt6") { const m = (r.lines[0] || "").match(/Achieved (\d+)%/); return m ? anClamp(+m[1] / 100) : null; }
  if (r.max && t.hb !== undefined) return anClamp(t.hb === false ? 1 - r.val / r.max : r.val / r.max);
  return null;
}
function anData(p, list, D) {
  const all = db.assessments.filter(a => a.pid === p.id).sort(byDate), dates = [...new Set(list.map(a => a.date))].sort();
  const asOf = d => { const m = {}; for (const a of all) if (a.date <= d) m[a.tid] = a; return m; };
  const idxAt = d => { const xs = Object.values(asOf(d)).map(a => anShare(a, p)).filter(v => v != null); return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null; };
  const curve = dates.map(d => ({ d, v: idxAt(d) })).filter(x => x.v != null);
  const domAt = d => { const m = asOf(d); return AN_DOM.map(([name, ids]) => { const xs = ids.map(id => m[id]).filter(Boolean).map(a => anShare(a, p)).filter(v => v != null); return { name, v: xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null }; }); };
  const last = dates.at(-1), first = dates[0], now = last ? domAt(last) : [], then = first && first !== last ? domAt(first) : null;
  const doms = now.map((x, i) => ({ name: x.name, v: x.v, p: then ? then[i].v : null })).filter(x => x.v != null);
  const mcid = D.tests.filter(x => x.c && x.c.d != null && x.t.mcid).map(x => ({ x, ratio: (x.c.better ? 1 : -1) * Math.abs(x.c.d) / x.t.mcid }));
  const sym = [];
  for (const m of D.rom) if (m.L != null && m.R != null && m.n) { const hi = Math.max(Math.abs(m.L), Math.abs(m.R)) || 1; sym.push({ lbl: `${m.joint} ${m.mv}`, pct: Math.abs(m.L - m.R) / hi * 100, weak: m.L < m.R ? "L" : m.R < m.L ? "R" : "", vals: `R ${m.R}° · L ${m.L}°` }); }
  for (const m of D.mmt) if (m.nL != null && m.nR != null) sym.push({ lbl: m.g, pct: Math.abs(m.nL - m.nR) / Math.max(m.nL, m.nR, 1) * 100, weak: m.nL < m.nR ? "L" : m.nR < m.nL ? "R" : "", vals: `R ${m.R} · L ${m.L}` });
  const sls = D.tests.find(x => x.t.id === "sls"); if (sls) { const e = lr(sls.a.values, "eo"); if (has(e.L) && has(e.R)) { const L = +e.L, R = +e.R; sym.push({ lbl: "Single-leg stance", pct: Math.abs(L - R) / Math.max(L, R, 1) * 100, weak: L < R ? "L" : R < L ? "R" : "", vals: `R ${R} s · L ${L} s` }); } }
  sym.sort((a, b) => b.pct - a.pct); for (let i = sym.length - 1; i >= 0; i--) if (sym[i].pct < 1) sym.splice(i, 1);
  const goals = (p.goals || []).map(g => ({ g, pr: goalProgress(p.id, g) }));
  const visits = [...new Set(all.map(a => a.date))], withD = D.tests.filter(x => x.c && x.c.d != null && x.c.better != null);
  return { curve, doms, mcid, sym, goals, visits, days: visits.length > 1 ? Math.round((new Date(visits.at(-1)) - new Date(visits[0])) / 864e5) : 0,
    improved: withD.filter(x => x.c.better).length, compared: withD.length, refs: [...new Set(list.map(a => a.tid))].filter(id => AN_REF[id]).map(id => AN_REF[id][1]) };
}

function anHeader(p, title, sub) {
  const s = db.settings; let o = `<rect width="${SC.W}" height="${SC.H}" fill="#FFFFFF"/><rect width="${SC.W}" height="214" fill="${ANC.navy}"/><rect y="214" width="${SC.W}" height="5" fill="${SC.gold}"/>`;
  o += `<image href="${MP_LOCK_DARK}" x="72" y="42" width="250" height="${(250 / MP_LOCK_AR).toFixed(1)}"/>`;
  const rx = s.logo ? SC.W - 72 - 150 : SC.W - 72;
  if (s.logo) o += `<rect x="${SC.W - 72 - 132}" y="34" width="132" height="68" rx="12" fill="#fff"/><image href="${s.logo}" x="${SC.W - 72 - 124}" y="40" width="116" height="56" preserveAspectRatio="xMidYMid meet"/>`;
  o += scCap(rx, 60, title, "#E9CF86", "end") + scT(rx, 86, fmt(today()), { size: 15, w: 700, c: "#FFFFFF", a: "end" }) + (sub ? scT(rx, 108, sub, { size: 12.5, c: "#AEB9C8", a: "end" }) : "");
  const cells = [["Patient", p.code], ["Age / sex", `${p.age || "-"} yrs · ${p.sex || "-"}`], ["Diagnosis", p.dx || "Not recorded"]];
  let cx = 72; cells.forEach(([l, v], i) => { const w = i === 2 ? SC.W - 72 - cx : i ? 190 : 210, ww = scWrap(v, w - 10, 18, true); o += scCap(cx, 156, l, "#8D9BB0") + scT(cx, 184, ww[0] + (ww.length > 1 ? "…" : ""), { size: 18, f: "S", w: 700, c: "#FFFFFF" }); cx += w; });
  return o;
}
const anTitle = (x, y, t, note) => scT(x, y, t, { size: 17, f: "S", w: 700, c: ANC.navy }) + (note ? scT(x, y + 22, note, { size: 12, c: SC.muted }) : "");
const anPct = v => Math.round(v * 100) + "%";
const anLv = v => v >= 0.85 ? "good" : v >= 0.6 ? "warn" : "bad";

function anKpis(D, A) {
  const idx = A.curve.at(-1)?.v, first = A.curve.length > 1 ? A.curve[0].v : null, onTrack = A.goals.filter(x => x.pr.met || (!x.pr.late && x.pr.pct > 0)).length;
  return [
    ["Function index", idx != null ? anPct(idx) : "–", first != null && idx != null ? `${idx - first >= 0 ? "+" : ""}${Math.round((idx - first) * 100)}% since first visit` : "Share of normal, all tests", idx != null ? anLv(idx) : "neutral"],
    ["Visits", String(A.visits.length), A.days ? `Over ${A.days} days of care` : "First visit", "neutral"],
    ["Tests improved", A.compared ? `${A.improved}/${A.compared}` : "–", A.compared ? "Compared with the last visit" : "Needs a second visit", A.compared ? (A.improved / A.compared >= 0.6 ? "good" : "warn") : "neutral"],
    ["Goals on track", A.goals.length ? `${onTrack}/${A.goals.length}` : "–", A.goals.length ? `${A.goals.filter(x => x.pr.met).length} reached` : "No goals set", A.goals.length ? (onTrack === A.goals.length ? "good" : "warn") : "neutral"]];
}
function anRadar(cx, cy, R, doms) {
  const n = doms.length, ang = i => -Math.PI / 2 + i * 2 * Math.PI / n, pt = (i, v) => [cx + R * v * Math.cos(ang(i)), cy + R * v * Math.sin(ang(i))];
  let s = ""; for (const lvl of [0.25, 0.5, 0.75, 1]) s += `<polygon points="${doms.map((_, i) => pt(i, lvl).map(v => v.toFixed(1)).join(",")).join(" ")}" fill="${lvl === 1 ? "#F7F8FA" : "none"}" stroke="#E2E6EC" stroke-width="1.2"/>`;
  doms.forEach((_, i) => { const [x, y] = pt(i, 1); s += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#E2E6EC"/>`; });
  s += scT(cx + 4, cy - R * 0.5 - 4, "50%", { size: 10, c: SC.faint }) + scT(cx + 4, cy - R - 4, "100%", { size: 10, c: SC.faint });
  if (doms.some(d => d.p != null)) s += `<polygon points="${doms.map((d, i) => pt(i, d.p ?? 0).map(v => v.toFixed(1)).join(",")).join(" ")}" fill="${ANC.slate}" fill-opacity=".14" stroke="${ANC.slate}" stroke-width="2" stroke-dasharray="5 4"/>`;
  s += `<polygon points="${doms.map((d, i) => pt(i, d.v).map(v => v.toFixed(1)).join(",")).join(" ")}" fill="${SC.gold}" fill-opacity=".22" stroke="${SC.gold}" stroke-width="3" stroke-linejoin="round"/>`;
  doms.forEach((d, i) => { const [x, y] = pt(i, d.v); s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" fill="#fff" stroke="${SC.gold}" stroke-width="3"/>`;
    const [lx, ly] = pt(i, 1.17), a = Math.abs(lx - cx) < 8 ? "middle" : lx > cx ? "start" : "end";
    s += scT(lx, ly, d.name, { size: 12.5, w: 700, c: SC.body, a }) + scT(lx, ly + 16, anPct(d.v), { size: 12.5, f: "S", w: 700, c: scLv(anLv(d.v)), a }); });
  return s;
}
function anCurve(x, y, w, h, curve) {
  const L = x + 50, Rr = x + w - 20, T = y + 12, B = y + h - 30, X = i => L + (curve.length === 1 ? (Rr - L) / 2 : i * (Rr - L) / (curve.length - 1)), Y = v => B - v * (B - T);
  let s = `<defs><linearGradient id="curvefill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${SC.gold}" stop-opacity=".35"/><stop offset="1" stop-color="${SC.gold}" stop-opacity="0"/></linearGradient></defs>`;
  for (const [a, b, c] of [[0, 0.6, SC.bad], [0.6, 0.85, SC.warn], [0.85, 1, SC.good]]) s += `<rect x="${L}" y="${Y(b)}" width="${Rr - L}" height="${Y(a) - Y(b)}" fill="${c}" opacity=".06"/>`;
  for (const v of [0, 0.25, 0.5, 0.75, 1]) s += `<line x1="${L}" y1="${Y(v)}" x2="${Rr}" y2="${Y(v)}" stroke="#E6E9EE"/>` + scT(L - 10, Y(v) + 4, anPct(v), { size: 10.5, c: SC.muted, a: "end" });
  const pts = curve.map((c, i) => [X(i), Y(c.v)]);
  if (pts.length > 1) s += `<path d="${scPath(pts)} L${pts.at(-1)[0]},${B} L${pts[0][0]},${B} Z" fill="url(#curvefill)"/><path d="${scPath(pts)}" fill="none" stroke="${SC.gold}" stroke-width="3.5" stroke-linecap="round"/>`;
  const step = Math.max(1, Math.ceil(curve.length / 8));
  curve.forEach((c, i) => { const [px, py] = pts[i], last = i === curve.length - 1; s += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${last ? 7 : 4.5}" fill="${last ? SC.gold : "#fff"}" stroke="${SC.gold}" stroke-width="2.5"/>`;
    if (i % step === 0 || last) s += scT(px, B + 20, fmtShort(c.d), { size: 10.5, c: SC.muted, a: i === 0 && curve.length > 1 ? "start" : last && curve.length > 1 ? "end" : "middle" });
    if (last) s += scT(px - 12, py - 14, anPct(c.v), { size: 15, f: "S", w: 700, c: ANC.navy, a: "end" }); });
  return s;
}
function anMcid(x, y, w, rows) {
  const cx = x + w * 0.62, unit = (w * 0.3) / 3; let s = "";
  s += `<line x1="${cx}" y1="${y}" x2="${cx}" y2="${y + rows.length * 40}" stroke="${SC.faint}"/>` + [-1, 1].map(k => `<line x1="${cx + k * unit}" y1="${y - 6}" x2="${cx + k * unit}" y2="${y + rows.length * 40}" stroke="${SC.ink}" stroke-dasharray="4 4" opacity=".35"/>`).join("");
  s += scT(cx + unit, y - 12, "Meaningful", { size: 10.5, w: 700, c: SC.muted, a: "middle" }) + scT(cx - unit, y - 12, "Meaningful", { size: 10.5, w: 700, c: SC.muted, a: "middle" });
  rows.forEach((r, i) => { const ry = y + i * 40 + 8, v = Math.max(-3, Math.min(3, r.ratio)), col = v >= 1 ? SC.good : v > 0 ? "#7FC6A4" : v > -1 ? "#F0B465" : SC.bad;
    s += scT(x, ry + 13, scWrap(r.x.t.name, cx - x - 3.2 * unit - 20, 13, true)[0], { size: 13, w: 700, c: SC.body });
    s += `<rect x="${v >= 0 ? cx : cx + v * unit}" y="${ry}" width="${Math.max(3, Math.abs(v) * unit)}" height="18" rx="5" fill="${col}"/>`;
    s += scT(x + w, ry + 14, `${r.x.c.d > 0 ? "+" : ""}${r.x.c.d}${r.x.t.unit ? " " + r.x.t.unit : ""} · ${Math.abs(r.ratio).toFixed(1)}× MCID`, { size: 12, f: "S", w: 700, c: SC.ink, a: "end" }); });
  return s;
}
function anSpark(x, y, w, h, it) {
  const sr = it.sr.slice(-8), col = scLv(it.r.band[1]); let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${SC.card}"/>`;
  s += scT(x + 16, y + 26, scWrap(it.t.name, w - 110, 13, true)[0], { size: 13, w: 700, c: SC.body }) + scT(x + w - 16, y + 26, it.r.txt, { size: 15, f: "S", w: 700, c: SC.ink, a: "end" });
  s += scChip(x + 16, y + 54, scWrap(it.r.band[0], w * 0.6, 10.5, true)[0], it.r.band[1]);
  const L = x + 16, Rr = x + w - 16, T = y + 70, B = y + h - 28;
  if (sr.length > 1) { const [lo, hi] = chartRange(sr, it.t), X = i => L + i * (Rr - L) / (sr.length - 1), Y = v => B - (v - lo) / ((hi - lo) || 1) * (B - T);
    const pts = sr.map((q, i) => [X(i), Y(q.val)]); s += `<line x1="${L}" y1="${B}" x2="${Rr}" y2="${B}" stroke="#E2DED4"/><path d="${pts.map((q, i) => (i ? "L" : "M") + q[0].toFixed(1) + "," + q[1].toFixed(1)).join("")}" fill="none" stroke="${col}" stroke-width="3" stroke-linejoin="round"/>`;
    s += pts.map((q, i) => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${i === pts.length - 1 ? 5 : 3.2}" fill="${i === pts.length - 1 ? col : "#fff"}" stroke="${col}" stroke-width="2"/>`).join("");
    s += scT(L, B + 18, fmtShort(sr[0].date), { size: 10, c: SC.muted }) + scT(Rr, B + 18, fmtShort(sr.at(-1).date), { size: 10, c: SC.muted, a: "end" }); }
  else s += scT(x + 16, y + h / 2 + 12, "One visit so far. The trend appears after the next test.", { size: 11.5, c: SC.muted });
  return s;
}

function anPageA(p, D, A, title, sub) {
  let o = anHeader(p, "Clinical analytics  ·  " + title, sub);
  const k = anKpis(D, A), kw = (SC.W - 120 - 3 * 18) / 4;
  k.forEach(([l, v, n, lv], i) => { const x = 60 + i * (kw + 18), y = 246; o += scCard(x, y, kw, 132) + `<rect x="${x}" y="${y}" width="${kw}" height="5" rx="2.5" fill="${lv === "neutral" ? ANC.navy2 : scLv(lv)}"/>`
    + scCap(x + 20, y + 36, l) + scT(x + 20, y + 84, v, { size: 36, f: "S", w: 700, c: ANC.navy }) + scT(x + 20, y + 112, scWrap(n, kw - 40, 12)[0], { size: 12, c: SC.muted }); });
  let y = 400;
  if (A.doms.length >= 3) { const rh = A.doms.length <= 4 ? 470 : 560, rr = A.doms.length <= 4 ? 150 : 190; o += scCard(60, y, SC.W - 120, rh) + anTitle(88, y + 44, "Function profile", "Each area as a share of normal or of the best possible score. Gold is now; dashed grey is the first visit.");
    o += anRadar(400, y + (rh === 470 ? 290 : 330), rr, A.doms);
    const tx = 720; A.doms.slice().sort((a, b) => a.v - b.v).slice(0, 8).forEach((d, i) => { const ry = y + 120 + i * 50;
      o += scT(tx, ry, d.name, { size: 13.5, w: 700, c: SC.body }) + scT(SC.W - 92, ry, anPct(d.v) + (d.p != null ? `  (${d.v - d.p >= 0 ? "+" : ""}${Math.round((d.v - d.p) * 100)})` : ""), { size: 13.5, f: "S", w: 700, c: SC.ink, a: "end" }) + scBar(tx, ry + 10, SC.W - 92 - tx, 8, d.v, scLv(anLv(d.v)), d.p); });
    y += rh + 20; }
  else if (A.doms.length) { const h = 70 + A.doms.length * 52; o += scCard(60, y, SC.W - 120, h) + anTitle(88, y + 44, "Function profile");
    A.doms.forEach((d, i) => { const ry = y + 92 + i * 52; o += scT(88, ry, d.name, { size: 13.5, w: 700, c: SC.body }) + scT(SC.W - 88, ry, anPct(d.v), { size: 14, f: "S", w: 700, c: SC.ink, a: "end" }) + scBar(88, ry + 10, SC.W - 176, 9, d.v, scLv(anLv(d.v)), d.p); }); y += h + 20; }
  if (A.curve.length) { const h = 330; if (y + h < 1640) { o += scCard(60, y, SC.W - 120, h) + anTitle(88, y + 44, "Recovery curve", "Function index at every visit, using the most recent result of each test up to that day.");
    o += anCurve(88, y + 80, SC.W - 176, h - 100, A.curve); y += h + 20; } }
  if (A.mcid.length && y + 110 + A.mcid.length * 40 < 1640) { const rows = A.mcid.slice(0, Math.floor((1640 - y - 110) / 40)), h = 110 + rows.length * 40;
    o += scCard(60, y, SC.W - 120, h) + anTitle(88, y + 44, "Real change or noise?", "Change since the last visit measured in MCIDs, the smallest change that matters to patients. Past the dashed line is a real change.");
    o += anMcid(88, y + 100, SC.W - 176, rows); y += h + 20; }
  return o;
}
function anPageB(p, D, A, title, sub, list) {
  const blocks = [], tl = D.tests.filter(x => x.r.val != null && x.t.hb !== undefined && !["rom", "mmt"].includes(x.t.id)).slice(0, 6);
  if (tl.length) { const rows = Math.ceil(tl.length / 2); blocks.push({ h: 80 + rows * 172, draw: (x, y, w) => { let s = anTitle(x + 28, y + 44, "Trend for each test", "Every visit, oldest to newest. The filled dot is today.");
    const cw = (w - 56 - 20) / 2; tl.forEach((it, i) => { s += anSpark(x + 28 + (i % 2) * (cw + 20), y + 72 + Math.floor(i / 2) * 172, cw, 158, it); }); return s; } }); }
  const hmT = [...new Set(list.map(a => a.tid))].filter(id => { const t = TPLMAP[id] || getTpl(list.find(a => a.tid === id)); return t && t.hb !== undefined && !["rom", "mmt"].includes(id); }).slice(0, 7), hmD = [...new Set(list.map(a => a.date))].sort().slice(-6);
  if (hmT.length && hmD.length > 1) blocks.push({ h: 120 + hmT.length * 44, draw: (x, y, w) => { let s = anTitle(x + 28, y + 44, "Visit by visit", "Each result coloured by its clinical band, so patterns across visits stand out.");
    const lx = x + 28, cx0 = x + 260, cw = (w - 260 - 28) / hmD.length;
    hmD.forEach((d, j) => { s += scT(cx0 + j * cw + cw / 2, y + 96, fmtShort(d), { size: 11.5, w: 700, c: SC.muted, a: "middle" }); });
    hmT.forEach((id, i) => { const ry = y + 110 + i * 44, t0 = getTpl(list.find(a => a.tid === id)); s += scT(lx, ry + 26, scWrap(t0.name, 220, 13, true)[0], { size: 13, w: 700, c: SC.body });
      hmD.forEach((d, j) => { const a = list.filter(b => b.tid === id && b.date === d).at(-1), bx = cx0 + j * cw + 4;
        if (!a) { s += `<rect x="${bx}" y="${ry + 4}" width="${cw - 8}" height="34" rx="8" fill="#F4F2EC"/>` + scT(bx + (cw - 8) / 2, ry + 26, "–", { size: 12, c: SC.faint, a: "middle" }); return; }
        const r = runScore(getTpl(a), a.values, p), col = scLv(r.band[1]); s += `<rect x="${bx}" y="${ry + 4}" width="${cw - 8}" height="34" rx="8" fill="${col}" opacity=".16"/>` + scT(bx + (cw - 8) / 2, ry + 26, scWrap(r.txt, cw - 14, 12.5, true)[0], { size: 12.5, f: "S", w: 700, c: col === SC.neutral ? SC.ink : col, a: "middle" }); }); });
    return s; } });
  if (A.goals.length) { const rows = A.goals.slice(0, 5); blocks.push({ h: 96 + rows.length * 66, draw: (x, y, w) => { let s = anTitle(x + 28, y + 44, "Goals", "Progress from the starting value to the target.");
    rows.forEach(({ g, pr }, i) => { const ry = y + 92 + i * 66, st = pr.met ? ["Reached", "good"] : pr.late ? ["Past due", "bad"] : pr.pct > 0 ? ["On track", "good"] : ["Not started", "warn"];
      s += scT(x + 28, ry + 4, scWrap(g.text, w * 0.62, 13.5, true)[0], { size: 13.5, w: 700, c: SC.body }) + scChip(x + w - 28, ry + 4, st[0], st[1], "end");
      s += scBar(x + 28, ry + 16, w - 56, 9, pr.pct, scLv(st[1]));
      s += scT(x + 28, ry + 42, g.tid ? `Start ${g.base}${g.unit || ""}  ·  now ${pr.cur ?? "–"}${g.unit || ""}  ·  target ${g.target}${g.unit || ""}  ·  by ${fmt(g.by)}` : `By ${fmt(g.by)}`, { size: 11.5, c: SC.muted }); }); return s; } }); }
  if (A.sym.length) { const rows = A.sym.slice(0, 7); blocks.push({ h: 110 + rows.length * 44, draw: (x, y, w) => { let s = anTitle(x + 28, y + 44, "Left and right symmetry", "Difference between the sides as a percentage. Over 15% (dashed line) is usually worth treating.");
    const cx = x + w * 0.58, unit = (w * 0.26) / 40;
    s += `<line x1="${cx}" y1="${y + 86}" x2="${cx}" y2="${y + 92 + rows.length * 44}" stroke="${SC.faint}"/>` + [-15, 15].map(k => `<line x1="${cx + k * unit}" y1="${y + 86}" x2="${cx + k * unit}" y2="${y + 92 + rows.length * 44}" stroke="${SC.ink}" stroke-dasharray="4 4" opacity=".3"/>`).join("");
    s += scT(cx - 20 * unit, y + 82, "Right weaker", { size: 10.5, w: 700, c: SC.muted, a: "middle" }) + scT(cx + 20 * unit, y + 82, "Left weaker", { size: 10.5, w: 700, c: SC.muted, a: "middle" });
    rows.forEach((r, i) => { const ry = y + 96 + i * 44, v = Math.min(40, r.pct), dir = r.weak === "R" ? -1 : 1, col = r.pct >= 15 ? SC.bad : r.pct >= 10 ? SC.warn : SC.good;
      s += scT(x + 28, ry + 14, r.lbl, { size: 13, w: 700, c: SC.body }) + scT(x + 28, ry + 31, r.vals, { size: 11, c: SC.muted });
      s += `<rect x="${dir < 0 ? cx - v * unit : cx}" y="${ry + 2}" width="${Math.max(3, v * unit)}" height="18" rx="5" fill="${col}"/>`;
      s += scT(x + w - 28, ry + 16, r.weak ? `${Math.round(r.pct)}%` : "Equal", { size: 14, f: "S", w: 700, c: SC.ink, a: "end" }); }); return s; } }); }
  if (!blocks.length) return null;
  let o = anHeader(p, "Trends and goals  ·  " + title, sub), y = 246;
  for (const b of blocks) { if (y + b.h > 1610) continue; o += scCard(60, y, SC.W - 120, b.h) + b.draw(60, y, SC.W - 120); y += b.h + 20; }
  const refs = A.refs.length ? ` Normal references: ${A.refs.join(", ")}; six-minute walk against predicted distance.` : "";
  scWrap(`Scores are shown as a share of the best possible result or of a normal reference.${refs} MCID values come from published studies for each test.`, SC.W - 160, 11.5).slice(0, 2).forEach((l, i) => { o += scT(SC.W / 2, 1632 + i * 16, l, { size: 11.5, c: SC.muted, a: "middle" }); });
  return o;
}

/* ---------- Posture analysis page (both visual styles) ----------
   Uses the landmarks the posture tool saved when it has them (front, side and back skeletons on a plumb line),
   otherwise a side-view outline built from the saved measurements next to the ideal alignment. */
const PN = { headTilt: ["Head tilt", "°", 2, 4], headShift: ["Head lateral shift", "%", 1.5, 3], shoulderLevel: ["Shoulder level", "°", 2, 4], trunkShift: ["Trunk lateral shift", "%", 1.5, 3], pelvicLevel: ["Pelvic level", "°", 2, 4],
  kneeFrontL: ["Left knee frontal alignment", "°", 4, 8], kneeFrontR: ["Right knee frontal alignment", "°", 4, 8], fwdHead: ["Forward head angle", "°", 10, 20], earPlumb: ["Ear to plumb line", "%", 2.5, 5],
  shoulderPlumb: ["Shoulder to plumb line", "%", 2.5, 5], hipPlumb: ["Hip to plumb line", "%", 2, 4], kneePlumb: ["Knee to plumb line", "%", 2, 4], trunkIncl: ["Trunk inclination", "°", 4, 8],
  kneeSagL: ["Left knee sagittal angle", "°", 5, 10], kneeSagR: ["Right knee sagittal angle", "°", 5, 10], kneeSag: ["Knee sagittal angle", "°", 5, 10], shankIncl: ["Lower leg inclination", "°", 6, 12],
  kyphosis: ["Thoracic kyphosis", "°", null, 10, 20, 45], lordosis: ["Lumbar lordosis", "°", null, 10, 40, 60], pelvicTilt: ["Pelvic tilt", "°", null, 5, 4, 15] };
const PN_RE = [[/forward head/i, "fwdHead"], [/kyphos/i, "kyphosis"], [/lordos/i, "lordosis"], [/knee sag/i, "kneeSag"], [/pelvic tilt/i, "pelvicTilt"], [/shoulder level/i, "shoulderLevel"], [/pelvic level/i, "pelvicLevel"], [/head tilt/i, "headTilt"], [/trunk incl/i, "trunkIncl"], [/head.*shift/i, "headShift"], [/trunk.*shift/i, "trunkShift"]];
const PN_REG = [["Head and neck", ["headTilt", "headShift", "fwdHead", "earPlumb"], "head"], ["Shoulders", ["shoulderLevel", "shoulderPlumb"], "shoulder"], ["Trunk and spine", ["trunkShift", "trunkIncl", "kyphosis", "lordosis"], "trunk"],
  ["Pelvis and hips", ["pelvicLevel", "hipPlumb", "pelvicTilt"], "pelvis"], ["Knees", ["kneeFrontL", "kneeFrontR", "kneeSagL", "kneeSagR", "kneeSag", "kneePlumb"], "knee"], ["Ankles and feet", ["shankIncl"], "ankle"]];
const pnLv = (k, v) => { const d = PN[k]; if (!d || v == null) return "neutral"; const a = Math.abs(v); if (d[2] != null) return a <= d[2] ? "good" : a <= d[3] ? "warn" : "bad"; return v >= d[4] && v <= d[5] ? "good" : v >= d[4] - d[3] && v <= d[5] + d[3] ? "warn" : "bad"; };
async function pnSession(str) {
  if (typeof str !== "string" || !str) return null;
  try { let json = str; if (str.startsWith("gz:")) json = await new Response(new Blob([unb64(str.slice(3))]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    const d = JSON.parse(json); return d && d.app === "MotionPlus" ? d : null; } catch (e) { return null; }
}
function pnSkeleton(x, y, w, h, v, view, metrics, stat) {
  const P = v.pts || {}, ks = Object.keys(P).filter(k => P[k] && typeof P[k].x === "number"); if (ks.length < 6) return "";
  const xs = ks.map(k => P[k].x), ys = ks.map(k => P[k].y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sc = Math.min((w - 40) / ((x1 - x0) || 1), (h - 70) / ((y1 - y0) || 1)), ox = x + w / 2 - (x0 + x1) / 2 * sc, oy = y + 50 - y0 * sc + ((h - 70) - (y1 - y0) * sc) / 2;
  const X = k => ox + P[k].x * sc, Y = k => oy + P[k].y * sc, has2 = (a, b) => P[a] && P[b];
  const reg = k => /Ear|Eye|nose/.test(k) ? "head" : /Sh|Elb|Wri/.test(k) ? "shoulder" : /Hip/.test(k) ? "pelvis" : /Knee/.test(k) ? "knee" : "ankle";
  const col = k => { const s = stat[reg(k)]; return s === "treat" ? SC.bad : s === "train" ? SC.warn : s === "ok" ? SC.good : SC.gold; };
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="#F6F7F9"/>`; for (let gy = y + 20; gy < y + h; gy += 28) s += `<line x1="${x + 10}" y1="${gy}" x2="${x + w - 10}" y2="${gy}" stroke="#E7EAEE"/>`;
  const frontal = view === "ant" || view === "post", side = view === "latL" ? "l" : "r";
  const plumbX = frontal ? (has2("lAnk", "rAnk") ? (X("lAnk") + X("rAnk")) / 2 : x + w / 2) : P[side + "Ank"] ? X(side + "Ank") : x + w / 2;
  s += `<line x1="${plumbX}" y1="${y + 34}" x2="${plumbX}" y2="${y + h - 14}" stroke="${ANC.teal}" stroke-width="2" stroke-dasharray="7 6"/>`;
  const bones = frontal ? [["lSh", "rSh"], ["lSh", "lElb"], ["lElb", "lWri"], ["rSh", "rElb"], ["rElb", "rWri"], ["lSh", "lHip"], ["rSh", "rHip"], ["lHip", "rHip"], ["lHip", "lKnee"], ["lKnee", "lAnk"], ["rHip", "rKnee"], ["rKnee", "rAnk"], ["lAnk", "lHeel"], ["lHeel", "lToe"], ["rAnk", "rHeel"], ["rHeel", "rToe"]]
    : [["Ear", "Sh"], ["Sh", "Elb"], ["Elb", "Wri"], ["Sh", "Hip"], ["Hip", "Knee"], ["Knee", "Ank"], ["Ank", "Heel"], ["Heel", "Toe"], ["Ank", "Toe"]].map(([a, b]) => [side + a, side + b]);
  for (const [a, b] of bones) if (has2(a, b)) s += `<line x1="${X(a).toFixed(1)}" y1="${Y(a).toFixed(1)}" x2="${X(b).toFixed(1)}" y2="${Y(b).toFixed(1)}" stroke="${ANC.navy}" stroke-width="5" stroke-linecap="round" opacity=".85"/>`;
  const hk = frontal ? ["lEar", "rEar"].filter(k => P[k]) : [side + "Ear"].filter(k => P[k]);
  if (hk.length) { const hx = hk.reduce((t, k) => t + X(k), 0) / hk.length, hy = hk.reduce((t, k) => t + Y(k), 0) / hk.length, r = frontal && hk.length === 2 ? Math.abs(X(hk[0]) - X(hk[1])) * 0.62 : 16; s += `<circle cx="${hx.toFixed(1)}" cy="${(hy - r * 0.15).toFixed(1)}" r="${Math.max(12, r).toFixed(1)}" fill="none" stroke="${ANC.navy}" stroke-width="4" opacity=".85"/>`; }
  if (frontal) for (const [a, b, m] of [["lSh", "rSh", "shoulderLevel"], ["lHip", "rHip", "pelvicLevel"]]) if (has2(a, b)) { const mx = Math.min(X(a), X(b)) - 22, Mx = Math.max(X(a), X(b)) + 22, my = (Y(a) + Y(b)) / 2;
    s += `<line x1="${mx}" y1="${my}" x2="${Mx}" y2="${my}" stroke="${SC.faint}" stroke-dasharray="4 4"/>`; if (metrics[m] != null) s += scT(Mx + 4, my + 4, `${Math.abs(metrics[m]).toFixed(1)}°`, { size: 11.5, f: "S", w: 700, c: scLv(pnLv(m, metrics[m])) }); }
  if (!frontal && metrics.fwdHead != null && P[side + "Ear"]) s += scT(X(side + "Ear") + 22, Y(side + "Ear") - 6, `${Math.abs(metrics.fwdHead).toFixed(0)}° head`, { size: 11.5, f: "S", w: 700, c: scLv(pnLv("fwdHead", metrics.fwdHead)) });
  for (const k of ks) if (!/Eye|nose/.test(k)) s += `<circle cx="${X(k).toFixed(1)}" cy="${Y(k).toFixed(1)}" r="6" fill="#fff" stroke="${col(k)}" stroke-width="3"/>`;
  s += scCap(x + 16, y + 28, { ant: "Front", post: "Back", latL: "Left side", latR: "Right side" }[view] || view, ANC.navy);
  return s;
}
// Side-view outline from the measurements, drawn over the ideal alignment.
function pnSchematic(x, y, w, h, M) {
  const S = (h - 90) / 1000, cx = x + w / 2 - 20, by = y + h - 30, deg = d => (d || 0) * Math.PI / 180;
  const ideal = { ank: [0, 975], knee: [0, 720], hip: [0, 490], sh: [0, 205], ear: [0, 95] }, pt = (q) => [cx + q[0] * S, y + 40 + q[1] * S];
  const knee = M.kneeSag ?? M.kneeSagL ?? M.kneeSagR ?? 0, kyph = M.kyphosis != null ? Math.max(0, M.kyphosis - 45) : 0, ti = M.trunkIncl ?? kyph * 0.6, fh = M.fwdHead ?? 0;
  const pK = [Math.sin(deg(knee)) * 255, 722], pH = [pK[0] - Math.sin(deg(knee)) * 120, 492], pS = [pH[0] + Math.sin(deg(ti)) * 290, 210], pE = [pS[0] + Math.tan(deg(Math.min(60, Math.max(0, fh)))) * 110, 100];
  const line = (pts, st) => `<path d="${scPath(pts.map(pt))}" fill="none" ${st}/>`;
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="#F6F7F9"/>`; for (let gy = y + 20; gy < y + h; gy += 28) s += `<line x1="${x + 10}" y1="${gy}" x2="${x + w - 10}" y2="${gy}" stroke="#E7EAEE"/>`;
  s += `<line x1="${cx}" y1="${y + 30}" x2="${cx}" y2="${by + 10}" stroke="${ANC.teal}" stroke-width="2" stroke-dasharray="7 6"/>`;
  s += line([ideal.ank, ideal.knee, ideal.hip, ideal.sh, ideal.ear], `stroke="${SC.faint}" stroke-width="5" stroke-dasharray="2 9" stroke-linecap="round"`) + `<circle cx="${pt(ideal.ear)[0]}" cy="${pt([0, 70])[1]}" r="${52 * S}" fill="none" stroke="${SC.faint}" stroke-width="3" stroke-dasharray="3 7"/>`;
  const spine = [pH, [pH[0] - 6, 400], [(pH[0] + pS[0]) / 2 - kyph * 1.4 - 8, 320], pS];
  const body = (pts, wd) => line(pts, `stroke="#A3AFBE" stroke-width="${wd * S + 4}" stroke-linecap="round" stroke-linejoin="round"`) + line(pts, `stroke="url(#skinS)" stroke-width="${wd * S}" stroke-linecap="round" stroke-linejoin="round"`);
  s += `<defs><linearGradient id="skinS" x1="0" x2="1"><stop offset="0" stop-color="#DCE3EC"/><stop offset=".5" stop-color="#F6F8FB"/><stop offset="1" stop-color="#DCE3EC"/></linearGradient></defs>`;
  const arm = [[pS[0] + 4, 230], [pS[0] + 14, 420], [pS[0] + 30, 600]];
  s += body([[0, 975], pK, pH], 92) + body([[20, 985], [70, 992]], 34) + body(spine, 150) + body([pS, [pS[0] + (pE[0] - pS[0]) * 0.6, 140]], 70) + body(arm, 52);
  s += `<circle cx="${pt(pE)[0] + 8 * S}" cy="${pt([0, 72])[1]}" r="${58 * S}" fill="url(#skinS)" stroke="#A3AFBE" stroke-width="3"/>`;
  s += line([[0, 975], pK, pH], `stroke="${ANC.navy}" stroke-width="3" opacity=".5" stroke-linecap="round"`) + line(spine, `stroke="${ANC.navy}" stroke-width="3" opacity=".5" stroke-dasharray="6 5" stroke-linecap="round"`) + line([pS, pE], `stroke="${ANC.navy}" stroke-width="3" opacity=".5" stroke-linecap="round"`);
  const tag = (q, k, v, txt) => { if (v == null) return ""; const [px, py] = pt(q); return `<circle cx="${px}" cy="${py}" r="8" fill="#fff" stroke="${scLv(pnLv(k, v))}" stroke-width="3.5"/>` + scT(px + 18, py + 5, txt, { size: 12.5, f: "S", w: 700, c: scLv(pnLv(k, v)) }); };
  s += tag(pE, "fwdHead", M.fwdHead, `Head ${Math.round(M.fwdHead ?? 0)}°`) + tag([pS[0] - kyph * 0.7, 300], "kyphosis", M.kyphosis, `Upper back ${Math.round(M.kyphosis ?? 0)}°`) + tag(pK, "kneeSag", M.kneeSag ?? M.kneeSagL ?? M.kneeSagR, `Knee ${Math.round(knee)}°`);
  s += scCap(x + 16, y + 28, "Side view from measurements", ANC.navy) + scT(x + 16, y + h - 12, "Dotted grey: ideal alignment.  Teal: plumb line.", { size: 11, c: SC.muted });
  return s;
}
function pnGauge(x, y, w, k, v) {
  const d = PN[k], lv = pnLv(k, v); let s = scT(x, y, d[0], { size: 13.5, w: 700, c: SC.body }) + scT(x + w, y, `${v.toFixed(1).replace(/\.0$/, "")}${d[1]}`, { size: 14.5, f: "S", w: 700, c: scLv(lv), a: "end" });
  const by = y + 12, bh = 9; let zones, max;
  if (d[2] != null) { max = Math.max(d[3] * 1.6, Math.abs(v) * 1.15); zones = [[0, d[2], SC.good], [d[2], d[3], SC.warn], [d[3], max, SC.bad]]; }
  else { max = Math.max(d[5] + d[3] * 2, v * 1.15); zones = [[0, d[4] - d[3], SC.bad], [d[4] - d[3], d[4], SC.warn], [d[4], d[5], SC.good], [d[5], d[5] + d[3], SC.warn], [d[5] + d[3], max, SC.bad]].filter(z => z[1] > z[0]); }
  const X = q => x + w * Math.max(0, Math.min(1, q / max));
  for (const [a, b, c] of zones) s += `<rect x="${X(a)}" y="${by}" width="${Math.max(0, X(b) - X(a) - 1.5)}" height="${bh}" fill="${c}" opacity=".28"/>`;
  s += `<circle cx="${X(Math.abs(d[2] != null ? Math.abs(v) : v))}" cy="${by + bh / 2}" r="8" fill="${scLv(lv)}" stroke="#fff" stroke-width="3"/>`;
  s += scT(x, by + 28, d[2] != null ? `Normal up to ${d[2]}${d[1]}` : `Normal ${d[4]} to ${d[5]}${d[1]}`, { size: 11, c: SC.muted });
  return s;
}
async function pnPage(p, list, title, sub, head) {
  const a = list.filter(x => x.tid === "posture").at(-1); if (!a) return null;
  const v = a.values, ses = await pnSession(v.session), M = {}, stat = {};
  if (ses && ses.metrics) for (const [k, x] of Object.entries(ses.metrics)) if (PN[k] && typeof x === "number" && isFinite(x)) M[k] = x;
  for (const ln of String(v.measures || "").split("\n")) { const m = ln.match(/^\s*([^:]+):\s*(-?[\d.]+)/); if (!m) continue; const k = (PN_RE.find(([re]) => re.test(m[1])) || [])[1]; if (k && M[k] == null && !(k === "kneeSag" && (M.kneeSagL != null || M.kneeSagR != null))) M[k] = +m[2]; }
  if (ses && ses.regionStatus) Object.assign(stat, ses.regionStatus);
  const regs = PN_REG.map(([name, ks, key]) => { const lvs = ks.filter(k => M[k] != null).map(k => pnLv(k, M[k])); const sc0 = ses?.regionScores?.[key];
    const lv = stat[key] ? { ok: "good", train: "warn", treat: "bad" }[stat[key]] || "neutral" : lvs.includes("bad") ? "bad" : lvs.includes("warn") ? "warn" : lvs.length ? "good" : null;
    return lv ? { name, lv, score: typeof sc0 === "number" ? Math.round(sc0) : null } : null; }).filter(Boolean);
  for (const r of regs) { const key = PN_REG.find(q => q[0] === r.name)[2]; if (!stat[key]) stat[key] = { good: "ok", warn: "train", bad: "treat" }[r.lv]; }
  let o = head(p, "Posture analysis  ·  " + title, sub), y = 246;
  // Figures
  const views = ses?.views ? ["ant", "latR", "latL", "post"].filter(k => ses.views[k]?.pts).slice(0, 3) : [];
  const fh = 720; o += scCard(60, y, SC.W - 120, fh + 40);
  const figW = views.length ? Math.min(330, (SC.W - 120 - 40 - 380 - 20 * (views.length - 1)) / views.length) : 420; let fx = 80;
  if (views.length) for (const k of views) { o += pnSkeleton(fx, y + 20, figW, fh, ses.views[k], k, M, stat); fx += figW + 20; }
  else { o += pnSchematic(fx, y + 20, figW, fh, M); fx += figW + 20; }
  // Score and regions beside the figures
  const rx = fx + 10, rw = SC.W - 80 - rx, n = Math.round(+v.score || 0), lv = n >= 80 ? "good" : n >= 60 ? "warn" : "bad";
  o += scCap(rx, y + 52, "Posture score", ANC.navy) + scRing(rx + 64, y + 136, 56, 14, n / 100, scLv(lv), null) + scT(rx + 64, y + 148, String(n), { size: 32, f: "S", w: 700, c: SC.ink, a: "middle" });
  o += scT(rx + 140, y + 128, v.rating || "", { size: 20, f: "S", w: 700, c: scLv(lv) }) + scT(rx + 140, y + 150, "out of 100", { size: 12, c: SC.muted });
  regs.slice(0, 6).forEach((r, i) => { const ry = y + 236 + i * 58; o += scT(rx, ry, r.name, { size: 13.5, w: 700, c: SC.body }) + scChip(rx + rw, ry, { good: "Good", warn: "Train", bad: "Treat", neutral: "–" }[r.lv], r.lv, "end");
    o += scBar(rx, ry + 12, rw, 8, r.score != null ? r.score / 100 : { good: 0.9, warn: 0.6, bad: 0.3 }[r.lv] ?? 0.5, scLv(r.lv)); if (r.score != null) o += scT(rx, ry + 36, `${r.score}/100`, { size: 11, c: SC.muted }); });
  y += fh + 60;
  // Measurements against normal ranges
  const mk = Object.keys(M).filter(k => PN[k]).slice(0, 10);
  if (mk.length) { const rows = Math.ceil(mk.length / 2), h = 80 + rows * 66; if (y + h < 1610) { o += scCard(60, y, SC.W - 120, h) + anTitle(88, y + 44, "Measurements against normal");
    const cw = (SC.W - 176 - 40) / 2; mk.forEach((k, i) => { o += pnGauge(88 + (i % 2) * (cw + 40), y + 92 + Math.floor(i / 2) * 66, cw, k, M[k]); }); y += h + 20; } }
  const fo = String(v.focus || "").split("\n").filter(Boolean).slice(0, 3), fi = String(v.findings || "").split("\n").filter(Boolean)[0];
  if ((fo.length || fi) && y + 150 < 1640) { const h = Math.min(1640 - y, 70 + (fi ? 30 : 0) + fo.length * 26); o += scCard(60, y, SC.W - 120, h) + anTitle(88, y + 40, "What to work on");
    let ty = y + 70; if (fi) { o += scT(88, ty, scWrap(fi, SC.W - 200, 13)[0], { size: 13, c: SC.body }); ty += 30; } for (const f of fo) { o += `<rect x="88" y="${ty - 9}" width="10" height="3" fill="${SC.gold}"/>` + scT(108, ty, scWrap(f, SC.W - 220, 13)[0], { size: 13, c: SC.body }); ty += 26; } }
  return o;
}

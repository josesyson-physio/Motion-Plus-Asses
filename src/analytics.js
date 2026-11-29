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

/* ---------- Body scan pages (PDF) ----------
   The first one or two report pages are drawn as an SVG picture, turned into a high resolution image and placed
   in the PDF. They show what a patient wants to know: which body areas are affected, how each measurement compares
   with normal, left against right, fall risk, walking speed, pain and the change since the last visit.
   Every number on these pages comes from the saved assessments; a panel with no data is left out. */
const SC = { W: 1240, H: 1754, ink: "#15161A", body: "#3D3F46", muted: "#8A867D", faint: "#B9B4A8", gold: "#B8902F", goldL: "#EADBB0", card: "#F8F6F1", line: "#ECE7DC",
  good: "#1E9E6A", warn: "#E08A12", bad: "#D9443A", neutral: "#B8902F", track: "#ECE8DF" };
const scLv = lv => SC[lv] || SC.neutral;
const scX = s => esc(pdfSafe(s));
// Rough text width for wrapping (Manrope/Sora average glyph width).
const scW = (t, size, bold) => String(t).length * size * (bold ? 0.56 : 0.52);
function scWrap(t, max, size, bold) { const out = []; let cur = ""; for (const w of String(t).split(/\s+/)) { const n = cur ? cur + " " + w : w; if (scW(n, size, bold) > max && cur) { out.push(cur); cur = w; } else cur = n; } if (cur) out.push(cur); return out; }
const scT = (x, y, t, { size = 15, f = "M", w = 400, c = SC.body, a = "start", ls = 0 } = {}) => `<text x="${x}" y="${y}" font-family="${f === "S" ? "Sora" : "Manrope"}" font-weight="${w}" font-size="${size}" fill="${c}" text-anchor="${a}"${ls ? ` letter-spacing="${ls}"` : ""}>${scX(t)}</text>`;
const scCap = (x, y, t, c = SC.muted, a = "start") => scT(x, y, String(t).toUpperCase(), { size: 11.5, w: 700, c, a, ls: 2.2 });
// Smooth closed/open path through points (Catmull-Rom as cubic Bezier).
function scPath(pts, close) { let d = `M${pts[0][0]},${pts[0][1]}`; const n = pts.length, P = i => pts[close ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < (close ? n : n - 1); i++) { const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0]},${p2[1]}`; }
  return d + (close ? "Z" : ""); }

// Right half of a front-view body (x is distance from the midline), head top to crotch, in a 1000-unit tall figure.
const SC_HALF = [[0, 0], [26, 5], [41, 25], [46, 56], [43, 86], [34, 106], [23, 122], [21, 140], [30, 157], [70, 170], [106, 180], [125, 198], [135, 230], [139, 284], [144, 340], [148, 398],
  [155, 478], [160, 552], [168, 590], [172, 628], [165, 660], [153, 670], [144, 661], [140, 630], [137, 560], [129, 480], [119, 400], [111, 332], [103, 284], [96, 258],
  [92, 300], [85, 350], [76, 406], [84, 450], [96, 492], [99, 545], [95, 622], [83, 690], [72, 730], [76, 782], [73, 832], [59, 900], [45, 946], [51, 976], [55, 992], [36, 1000],
  [17, 996], [13, 972], [18, 942], [24, 880], [26, 802], [22, 742], [20, 710], [18, 640], [12, 562], [4, 522], [0, 514]];
// Where each body area sits on that figure (x from the midline; sided areas are mirrored for the left side).
const SC_RG = { head: [0, 58, "Head and brain"], throat: [0, 138, "Throat and voice"], neck: [0, 146, "Neck"], shoulder: [120, 204, "Shoulder"], upper: [0, 262, "Upper back"],
  low: [0, 432, "Lower back"], elbow: [136, 400, "Elbow"], hand: [155, 612, "Wrist and hand"], hip: [70, 505, "Hip"], knee: [50, 722, "Knee"], ankle: [42, 948, "Ankle and foot"] };
const SC_SIDED = new Set(["shoulder", "elbow", "hand", "hip", "knee", "ankle"]);
const SC_KW = [[/knee|patell|menisc|\bacl\b|\bpcl\b|\btkr\b/i, "knee"], [/\bhip\b|femur|acetab|\bthr\b/i, "hip"], [/ankle|foot|heel|achilles|plantar|\btoe/i, "ankle"], [/shoulder|rotator|frozen|cuff/i, "shoulder"],
  [/elbow|epicond/i, "elbow"], [/wrist|hand|finger|carpal|thumb/i, "hand"], [/neck|cervical/i, "neck"], [/lumbar|low(er)? back|sciatica|\bdisc\b|\blbp\b|spondyl/i, "low"], [/thoracic|kyphos|scolio|upper back/i, "upper"],
  [/stroke|\bcva\b|parkinson|brain|head injur|cogniti|dementia|\btbi\b|cerebral|concuss|multiple sclerosis/i, "head"], [/dysphag|swallow|voice|larynx/i, "throat"]];
const SC_TR = { odi: ["low"], ndi: ["neck"], qdash: ["shoulder", "elbow", "hand"], hand: ["hand"], fmue: ["shoulder", "hand"], lefs: ["knee"], berg: ["hip", "knee", "ankle"], tinetti: ["hip", "knee", "ankle"],
  freach: ["ankle"], sls: ["ankle"], tug: ["hip", "knee"], sts5: ["hip", "knee"], mwt6: ["hip", "knee"], mwt10: ["hip", "knee"], gait: ["hip", "knee", "ankle"], posture: ["neck", "upper"],
  moca: ["head"], gcs: ["head"], phq9: ["head"], gad7: ["head"], commscreen: ["head"], intellig: ["head"], sensproc: ["head"], devscreen: ["head"], grbas: ["throat"], fois: ["throat"], eat10: ["throat"] };
const SC_ROMJ = { Cervical: "neck", Shoulder: "shoulder", Elbow: "elbow", Forearm: "elbow", Wrist: "hand", Lumbar: "low", Hip: "hip", Knee: "knee", Ankle: "ankle" };
const SC_MMTJ = [[/^Neck/, "neck"], [/^Shoulder/, "shoulder"], [/^Elbow/, "elbow"], [/^Wrist|^Grip/, "hand"], [/^Trunk/, "low"], [/^Hip/, "hip"], [/^Knee/, "knee"], [/^Ankle/, "ankle"]];
const SC_MEASJ = [[/head|neck|cervical/i, "neck"], [/kyphos|thoracic|trunk|scoli|spine/i, "upper"], [/lordos|lumbar|low back/i, "low"], [/shoulder/i, "shoulder"], [/pelvi|hip/i, "hip"], [/knee|valgus|varus/i, "knee"], [/ankle|foot|heel|step/i, "ankle"]];
const SC_RANK = { bad: 3, warn: 2, good: 1, neutral: 0 };

// Everything the pages need, worked out from the assessments in this report.
function scanData(p, list) {
  const latest = {}; for (const a of list) latest[a.tid] = a;
  const share = (t, r) => r.val == null || !r.max ? null : Math.max(0, Math.min(1, t.hb === false ? 1 - r.val / r.max : r.val / r.max));
  const tests = Object.values(latest).map(a => { const t = getTpl(a); if (!t) return null; const r = runScore(t, a.values, p); const c = compare(t, a, p), q = c && c.prev ? runScore(t, c.prev.values, p) : null;
    return { t, a, r, c, q, pct: share(t, r), prev: q ? share(t, q) : null, sr: series(p.id, a.tid) }; }).filter(Boolean);
  const scored = tests.filter(x => x.r.val != null && x.t.hb !== undefined);
  const dx = p.dx || "", hemi = dx.match(/\b(right|left)[- ](?:sided )?hemi/i);
  const side = hemi ? hemi[1][0].toUpperCase() : /\bright\b/i.test(dx) && !/\bleft\b/i.test(dx) ? "R" : /\bleft\b/i.test(dx) && !/\bright\b/i.test(dx) ? "L" : "";
  const dxR = SC_KW.filter(([re]) => re.test(dx)).map(k => k[1]); if (hemi) for (const k of ["shoulder", "hand", "knee"]) if (!dxR.includes(k)) dxR.push(k);
  const areas = {}; const area = k => areas[k] || (areas[k] = { k, lv: "neutral", params: [], tests: [], score: 0 });
  const bump = (g, lv, w = 1) => { if (SC_RANK[lv] > SC_RANK[g.lv]) g.lv = lv; g.score += w * (SC_RANK[lv] || 0); };
  // Range of motion: each measured movement against its normal value.
  const rom = [], mmt = [];
  const romA = latest.rom; if (romA) { const t = getTpl(romA); for (const f of t.fields) { const x = lr(romA.values, f.id); if (!has(x.L) && !has(x.R)) continue;
    const [joint, ...mv] = f.label.split(" "), n = f.normal ?? null, pc = v => !has(v) ? null : n ? Math.max(0, Math.min(1.1, +v / n)) : Math.max(0, 1 - Math.abs(Math.min(0, +v)) / 20);
    const prevA = compare(t, romA, p)?.prev, px = prevA ? lr(prevA.values, f.id) : {};
    rom.push({ joint, mv: mv.join(" "), n, L: has(x.L) ? +x.L : null, R: has(x.R) ? +x.R : null, pL: pc(x.L), pR: pc(x.R), prevL: has(px.L) ? +px.L : null, prevR: has(px.R) ? +px.R : null, k: SC_ROMJ[joint] }); } }
  const mmtA = latest.mmt; if (mmtA) { const t = getTpl(mmtA); for (const f of t.fields) { const x = lr(mmtA.values, f.id); if (!has(x.L) && !has(x.R)) continue;
    mmt.push({ g: f.label, L: x.L ?? null, R: x.R ?? null, nL: has(x.L) ? mmtNum(x.L) : null, nR: has(x.R) ? mmtNum(x.R) : null, k: (SC_MMTJ.find(([re]) => re.test(f.label)) || [])[1] }); } }
  const lvPct = v => v == null ? "neutral" : v >= 0.9 ? "good" : v >= 0.7 ? "warn" : "bad", lvMmt = v => v == null ? "neutral" : v >= 4.5 ? "good" : v >= 3.5 ? "warn" : "bad";
  for (const m of rom) { if (!m.k) continue; const worst = [m.pL, m.pR].filter(v => v != null).reduce((a, b) => Math.min(a, b), 9); const lv = lvPct(worst); const g = area(m.k);
    g.params.push({ kind: "rom", m, lv, w: 1 - worst }); bump(g, lv, 0.6); }
  for (const m of mmt) { if (!m.k) continue; const worst = Math.min(...[m.nL, m.nR].filter(v => v != null)); const lv = lvPct(worst / 5 >= 0.9 ? 1 : worst >= 3.5 ? 0.8 : 0.5); const g = area(m.k);
    g.params.push({ kind: "mmt", m, lv: lvMmt(worst), w: (5 - worst) / 5 }); bump(g, lvMmt(worst), 0.6); }
  // Posture and gait tool measurements, such as "Forward head: 28° (Moderate)".
  const meas = [];
  for (const id of ["posture", "gait"]) { const a = latest[id]; if (!a) continue; for (const ln of String(a.values.measures || "").split("\n")) { const m = ln.match(/^\s*([^:]{2,40}):\s*([^()]+?)\s*(?:\(([^)]+)\))?\s*$/); if (!m) continue;
    const sev = (m[3] || "").toLowerCase(), lv = /severe|marked|high/.test(sev) ? "bad" : /moderate/.test(sev) ? "warn" : /mild|slight/.test(sev) ? "warn" : /normal|good|none/.test(sev) ? "good" : "neutral";
    const k = (SC_MEASJ.find(([re]) => re.test(m[1])) || [])[1]; const it = { name: m[1].trim(), val: m[2].trim(), sev: m[3] || "", lv: /mild|slight/.test(sev) ? "good" : lv, tool: id, k }; meas.push(it);
    if (k) { const g = area(k); g.params.push({ kind: "meas", m: it, lv: it.lv, w: SC_RANK[it.lv] / 3 }); bump(g, it.lv, 0.5); } } }
  // Pain: placed on the area its location names, else on the diagnosis areas.
  const painA = latest.pain; let pain = null;
  if (painA) { const v = painA.values, prevA = compare(getTpl(painA), painA, p)?.prev; pain = { now: has(v.now) ? +v.now : null, worst: has(v.worst) ? +v.worst : null, best: has(v.best) ? +v.best : null, prev: prevA && has(prevA.values.now) ? +prevA.values.now : null, loc: v.loc || "" };
    const ks = SC_KW.filter(([re]) => re.test(pain.loc)).map(k => k[1]), at = ks.length ? ks : dxR.filter(k => k !== "head");
    if (pain.now != null) for (const k of at.slice(0, 2)) { const lv = pain.now <= 3 ? "good" : pain.now <= 6 ? "warn" : "bad"; const g = area(k); g.params.unshift({ kind: "pain", m: pain, lv, w: pain.now / 10 }); bump(g, lv, 1); } }
  // Tests point to areas too, so a balance test lights the legs.
  for (const x of tests) { if (x.r.val == null && !x.r.band) continue; let ks = SC_TR[x.t.id]; if (!ks) ks = x.t.custom ? SC_KW.filter(([re]) => re.test(x.t.name)).map(k => k[1]) : [];
    if (!ks.length && !["rom", "mmt", "pain", "vitals", "soap"].includes(x.t.id)) ks = dxR; for (const k of ks) { const g = area(k); g.tests.push(x); bump(g, x.r.band[1], 0.4); } }
  for (const k of dxR) { const g = area(k); g.dx = true; g.score += 2; }
  const regions = Object.values(areas).filter(g => g.dx || g.params.length || g.lv === "bad" || g.lv === "warn").sort((a, b) => b.score - a.score).slice(0, 6);
  // Fall risk from the balance tests, highest weight first.
  const byId = id => tests.find(x => x.t.id === id && x.r.val != null);
  let fall = null; for (const [id, how] of [["berg", v => v <= 20 ? 2 : v <= 40 ? 1 : v < 45 ? 1 : 0], ["tinetti", v => v <= 18 ? 2 : v <= 23 ? 1 : 0], ["tug", v => v >= 20 ? 2 : v >= 13.5 ? 1 : 0], ["freach", v => v <= 15.2 ? 2 : v <= 25.3 ? 1 : 0], ["sts5", v => v > 15 ? 1 : 0]]) {
    const x = byId(id); if (x) { fall = { level: how(x.r.val), x }; break; } }
  return { tests, scored, regions, rom, mmt, meas, pain, fall, side, dxR, speed: byId("mwt10"), walk6: byId("mwt6") };
}

// ---------- Drawing pieces ----------
function scBody(cx, top, sc, D) {
  const P = (x, y) => [+(cx + x * sc).toFixed(1), +(top + y * sc).toFixed(1)];
  const right = SC_HALF.map(([x, y]) => P(x, y)), left = SC_HALF.map(([x, y]) => P(-x, y)).reverse();
  const outline = scPath([...right, ...left.slice(1, -1)], true), head = "";
  const ln = (pts, wd = 1.4, op = 0.5, col = "#97A3B2") => `<path d="${scPath(pts.map(([x, y]) => P(x, y)))}" fill="none" stroke="${col}" stroke-width="${wd}" stroke-linecap="round" opacity="${op}"/>`;
  const both = (pts, ...r) => ln(pts, ...r) + ln(pts.map(([x, y]) => [-x, y]), ...r);
  const bone = (a, b, wd) => both([a, b], wd * sc, 0.16, "#7F8EA3");
  let s = `<defs>
    <linearGradient id="skin" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#DCE3EC"/><stop offset=".5" stop-color="#F6F8FB"/><stop offset="1" stop-color="#DCE3EC"/></linearGradient>
    <radialGradient id="aura" cx=".5" cy=".45" r=".6"><stop offset="0" stop-color="#F3E7C4" stop-opacity=".55"/><stop offset="1" stop-color="#F3E7C4" stop-opacity="0"/></radialGradient>
    <clipPath id="bodyclip"><path d="${outline}"/></clipPath>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${(9 * sc).toFixed(1)}"/></filter>
    ${["good", "warn", "bad", "neutral"].map(k => `<radialGradient id="hot-${k}"><stop offset="0" stop-color="${scLv(k)}" stop-opacity=".9"/><stop offset=".45" stop-color="${scLv(k)}" stop-opacity=".45"/><stop offset="1" stop-color="${scLv(k)}" stop-opacity="0"/></radialGradient>`).join("")}
  </defs>`;
  s += `<ellipse cx="${cx}" cy="${top + 470 * sc}" rx="${330 * sc}" ry="${560 * sc}" fill="url(#aura)"/>`;
  s += `<ellipse cx="${cx}" cy="${top + 1006 * sc}" rx="${110 * sc}" ry="${9 * sc}" fill="#1B1D22" opacity=".08"/>`;
  s += `<path d="${outline}" fill="url(#skin)" stroke="#A3AFBE" stroke-width="${1.6}"/>`;
  // Faint skeleton for the imaging look.
  s += `<g clip-path="url(#bodyclip)">`;
  for (let y = 150; y <= 505; y += 17) s += `<rect x="${cx - 7 * sc}" y="${top + y * sc}" width="${14 * sc}" height="${11 * sc}" rx="${4 * sc}" fill="#7F8EA3" opacity=".14"/>`;
  for (let i = 0; i < 8; i++) { const y = 212 + i * 21, w = 70 - Math.abs(i - 3) * 4; s += both([[8, y], [w * 0.7, y + 6], [w, y + 22], [w * 0.85, y + 40]], 5 * sc, 0.13, "#7F8EA3"); }
  s += both([[12, 182], [60, 176], [104, 188]], 6 * sc, 0.14, "#7F8EA3");
  s += both([[10, 470], [44, 448], [78, 462], [82, 496], [58, 516], [22, 520]], 8 * sc, 0.13, "#7F8EA3");
  s += bone([118, 212], [136, 390], 12) + bone([138, 412], [150, 550], 9) + bone([64, 512], [50, 706], 14) + bone([48, 742], [42, 936], 11);
  s += `<circle cx="${P(-49, 722)[0]}" cy="${P(0, 722)[1]}" r="${11 * sc}" fill="#7F8EA3" opacity=".16"/><circle cx="${P(49, 722)[0]}" cy="${P(0, 722)[1]}" r="${11 * sc}" fill="#7F8EA3" opacity=".16"/>`;
  // Heat on the affected areas.
  for (const sp of D.spots) s += `<circle cx="${sp.x}" cy="${sp.y}" r="${sp.r}" fill="url(#hot-${sp.lv})"/>`;
  s += `</g>`;
  // Muscle contours.
  s += both([[26, 162], [62, 196], [100, 196]], 1.3, 0.45) + both([[8, 238], [40, 262], [80, 252], [96, 232]], 1.3, 0.4) + ln([[0, 200], [0, 470]], 1.1, 0.35)
    + both([[18, 300], [40, 304]], 1.1, 0.35) + both([[18, 345], [42, 348]], 1.1, 0.35) + both([[18, 390], [40, 392]], 1.1, 0.35) + both([[66, 420], [52, 470], [20, 508]], 1.2, 0.4)
    + both([[108, 186], [126, 230], [124, 268]], 1.2, 0.4) + both([[114, 300], [126, 360], [122, 410]], 1, 0.3) + both([[78, 560], [70, 640], [62, 700]], 1.1, 0.35) + both([[26, 610], [34, 680], [40, 708]], 1.1, 0.35)
    + both([[36, 712], [42, 736], [58, 736], [62, 714]], 1.1, 0.4) + both([[64, 770], [66, 830], [54, 890]], 1, 0.3) + both([[28, 790], [32, 850]], 1, 0.3);
  s += `<path d="${outline}" fill="none" stroke="#8C99AA" stroke-width="1.8"/>`;
  return s;
}
function scRing(cx, cy, r, wd, pct, col, prev) { const C = 2 * Math.PI * r, arc = v => `stroke-dasharray="${(C * Math.max(0.004, Math.min(1, v))).toFixed(1)} ${C.toFixed(1)}"`;
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${SC.track}" stroke-width="${wd}"/>`
    + (prev != null ? `<circle cx="${cx}" cy="${cy}" r="${r - wd * 1.15}" fill="none" stroke="#C9C3B6" stroke-width="${wd * 0.35}" stroke-linecap="round" ${arc(prev)} transform="rotate(-90 ${cx} ${cy})"/>` : "")
    + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${col}" stroke-width="${wd}" stroke-linecap="round" ${arc(pct)} transform="rotate(-90 ${cx} ${cy})"/>`; }
const scBar = (x, y, w, h, pct, col, mark) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${SC.track}"/><rect x="${x}" y="${y}" width="${Math.max(h, w * Math.max(0, Math.min(1, pct)))}" height="${h}" rx="${h / 2}" fill="${col}"/>`
  + (mark != null ? `<rect x="${x + w * Math.min(1, mark) - 1}" y="${y - 4}" width="2" height="${h + 8}" fill="${SC.ink}" opacity=".55"/>` : "");
const scChip = (x, y, t, lv, a = "start") => { const tw = scW(String(t).toUpperCase(), 10.5, true) + 2 * String(t).length * 0.9 + 18, x0 = a === "end" ? x - tw : x;
  return `<rect x="${x0}" y="${y - 15}" width="${tw}" height="21" rx="10.5" fill="${scLv(lv)}" opacity=".13"/>` + scT(x0 + tw / 2, y - 0.5, String(t).toUpperCase(), { size: 10.5, w: 700, c: scLv(lv), a: "middle", ls: 0.9 }); };
const scCard = (x, y, w, h, fill = "#FFFFFF") => `<rect x="${x}" y="${y + 3}" width="${w}" height="${h}" rx="18" fill="#2B2410" opacity=".05" filter="url(#cardsh)"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="${fill}" stroke="${SC.line}"/>`;

// One body-area card: the area, then its measurements as rows with bars against normal.
function scAreaRows(g, D, used) {
  const rows = [], sideLbl = s => s === "L" ? "left" : "right";
  for (const pr of g.params.sort((a, b) => (b.kind === "pain") - (a.kind === "pain") || b.w - a.w)) {
    if (rows.length >= 4) break; const m = pr.m;
    if (pr.kind === "pain") rows.push({ lbl: "Pain now", val: `${m.now}/10${m.prev != null ? `  (was ${m.prev})` : ""}`, pct: m.now / 10, lv: pr.lv, note: m.worst != null ? `Worst in 24 h: ${m.worst}/10` : "" });
    else if (pr.kind === "rom") { const sides = (D.side && g.dx ? [D.side, D.side === "R" ? "L" : "R"] : ["R", "L"]).filter(s => m[s] != null);
      const s0 = sides[0], v = m[s0], pc = m["p" + s0], other = sides[1];
      rows.push({ lbl: `${m.mv[0].toUpperCase() + m.mv.slice(1)} (${sideLbl(s0)})`, val: `${v}°`, pct: Math.min(1, pc), lv: pr.lv, mark: m.n ? 1 / 1.0 : null,
        note: m.n ? `Normal ${m.n}° · ${Math.round(Math.min(1.1, pc) * 100)}% of normal${other ? ` · ${sideLbl(other)} ${m[other]}°` : ""}` : `Normal 0° · ${v < 0 ? `lacks ${-v}° of full straightening` : "full straightening"}${other ? ` · ${sideLbl(other)} ${m[other]}°` : ""}` }); }
    else if (pr.kind === "mmt") rows.push({ lbl: m.g, val: [m.R != null && `R ${m.R}`, m.L != null && `L ${m.L}`].filter(Boolean).join("  ·  ") + " /5", pct: Math.min(...[m.nL, m.nR].filter(v => v != null)) / 5, lv: pr.lv,
      note: m.nL != null && m.nR != null && Math.abs(m.nL - m.nR) >= 0.5 ? `The ${m.nL < m.nR ? "left" : "right"} side is weaker` : "Muscle strength, 5 is normal" });
    else if (pr.kind === "meas") rows.push({ lbl: m.name, val: m.val, pct: null, lv: pr.lv, note: m.sev ? `${m.sev} · from ${m.tool === "gait" ? "gait" : "posture"} analysis` : `From ${m.tool} analysis` });
  }
  for (const x of g.tests) { if (rows.length >= 4) break; if (used.has(x.t.id)) continue; used.add(x.t.id); rows.push({ tid: x.t.id, lbl: x.t.short || x.t.name, val: x.r.txt, pct: x.pct, lv: x.r.band[1], note: x.r.band[0] }); }
  if (!rows.length && g.dx) rows.push({ lbl: "Diagnosis", val: "", pct: null, lv: "neutral", note: "From the diagnosis, not measured yet" });
  return rows;
}
function scAreaCard(x, y, w, g, n, D, used) {
  const rows = scAreaRows(g, D, used), h = 62 + rows.length * 58, col = scLv(g.lv);
  const nm = SC_RG[g.k][2] + (SC_SIDED.has(g.k) && g.dx && D.side ? (D.side === "R" ? " · right" : " · left") : "");
  let s = scCard(x, y, w, h) + `<rect x="${x}" y="${y + 16}" width="4" height="${h - 32}" rx="2" fill="${col}"/>`;
  s += `<circle cx="${x + 30}" cy="${y + 30}" r="13" fill="${col}"/>` + scT(x + 30, y + 35, n, { size: 13, f: "S", w: 700, c: "#fff", a: "middle" });
  s += scT(x + 52, y + 36, nm, { size: 17, f: "S", w: 700, c: SC.ink });
  rows.forEach((r, i) => { const ry = y + 66 + i * 58;
    s += scT(x + 22, ry, r.lbl, { size: 13.5, w: 700, c: SC.body }) + scT(x + w - 22, ry, r.val, { size: 15, f: "S", w: 700, c: SC.ink, a: "end" });
    if (r.pct != null) s += scBar(x + 22, ry + 9, w - 44, 7, r.pct, scLv(r.lv), r.mark); else s += `<rect x="${x + 22}" y="${ry + 9}" width="${w - 44}" height="7" rx="3.5" fill="${scLv(r.lv)}" opacity=".22"/>`;
    if (r.note) s += scT(x + 22, ry + 32, scWrap(r.note, w - 44, 11.5)[0], { size: 11.5, c: SC.muted }); });
  return { s, h };
}

// "At a glance": the few numbers a patient asks about first.
function scGlance(D, w) {
  const rows = [], xs = D.scored.filter(x => x.pct != null), pv = xs.filter(x => x.prev != null);
  if (pv.length) { const d = Math.round(pv.reduce((a, x) => a + x.pct - x.prev, 0) / pv.length * 100); rows.push([`${d > 0 ? "+" : ""}${d}%`, d >= 0 ? "Overall function since the last visit" : "Overall function, lower than last visit", d > 0 ? "good" : d < 0 ? "bad" : "neutral"]); }
  const best = D.tests.filter(x => x.c && x.c.better && x.c.d).sort((a, b) => (b.c.meaningful === true) - (a.c.meaningful === true))[0];
  if (best) rows.push([`${best.c.d > 0 ? "+" : ""}${best.c.d}${best.t.unit ? " " + best.t.unit : ""}`, `${best.t.short || best.t.name} improved${best.c.meaningful ? ", a real change" : ""}`, "good"]);
  if (D.pain && D.pain.now != null) rows.push([`${D.pain.now}/10`, D.pain.prev != null ? `Pain now, was ${D.pain.prev}/10` : "Pain now", D.pain.now <= 3 ? "good" : D.pain.now <= 6 ? "warn" : "bad"]);
  const rw = D.rom.map(m => ({ m, v: Math.min(...[m.pL, m.pR].filter(v => v != null)) })).filter(x => x.m.n).sort((a, b) => a.v - b.v)[0];
  if (rw && rw.v < 0.95) rows.push([`${Math.round(rw.v * 100)}%`, `${rw.m.joint} ${rw.m.mv}, share of normal range`, rw.v >= 0.9 ? "good" : rw.v >= 0.7 ? "warn" : "bad"]);
  const mw = D.mmt.map(m => ({ m, v: Math.min(...[m.nL, m.nR].filter(v => v != null)) })).sort((a, b) => a.v - b.v)[0];
  if (mw && mw.v < 4.5) { const sd = mw.m.nL != null && mw.m.nR != null ? (mw.m.nL < mw.m.nR ? "left" : "right") : ""; rows.push([`${mw.m.nL === mw.v ? mw.m.L : mw.m.R}/5`, `${mw.m.g}${sd ? `, ${sd} side` : ""}, weakest muscle group`, mw.v >= 3.5 ? "warn" : "bad"]); }
  if (D.fall) rows.push([["Low", "Moderate", "High"][D.fall.level], "Risk of falling", ["good", "warn", "bad"][D.fall.level]]);
  const R = rows.slice(0, 4); if (!R.length) return null;
  const h = 64 + R.length * 56; let o = scCard(0, 0, w, h, "#FFFFFF") + `<rect x="0" y="0" width="${w}" height="6" rx="3" fill="${SC.gold}" opacity=".85"/>` + scCap(22, 38, "At a glance", SC.gold);
  const vw = Math.max(...R.map(r => scW(r[0], r[0].length > 6 ? 20 : 26, true))), lx = 22 + Math.max(96, vw * 1.12 + 18);
  R.forEach(([v, l, lv], i) => { const y = 72 + i * 56, ww = scWrap(l, w - lx - 18, 12); o += scT(22, y + 14, v, { size: v.length > 6 ? 20 : 26, f: "S", w: 700, c: scLv(lv) }); ww.slice(0, 2).forEach((t, j) => { o += scT(lx, y + (ww.length > 1 ? 2 : 9) + j * 15, t, { size: 12, c: SC.body }); });
    if (i < R.length - 1) o += `<line x1="22" y1="${y + 32}" x2="${w - 22}" y2="${y + 32}" stroke="${SC.line}"/>`; });
  return { s: o, h };
}

// Bottom gauges: each only when its data exists.
function scTiles(D) {
  const out = [];
  if (D.scored.some(x => x.pct != null)) { const xs = D.scored.filter(x => x.pct != null), idx = xs.reduce((a, x) => a + x.pct, 0) / xs.length, pv = xs.filter(x => x.prev != null), pidx = pv.length ? pv.reduce((a, x) => a + x.prev, 0) / pv.length : null;
    out.push(({ x, y, w, h }) => { const lv = idx >= 0.7 ? "good" : idx >= 0.45 ? "warn" : "bad", d = pidx != null ? Math.round((idx - pidx) * 100) : null;
      return scCap(x + 24, y + 34, "Function index") + scRing(x + 80, y + 120, 52, 13, idx, scLv(lv), pidx) + scT(x + 80, y + 132, Math.round(idx * 100) + "%", { size: 30, f: "S", w: 700, c: SC.ink, a: "middle" })
        + (d != null ? scT(x + 152, y + 112, `${d > 0 ? "+" : ""}${d}%`, { size: 26, f: "S", w: 700, c: d > 0 ? SC.good : d < 0 ? SC.bad : SC.ink }) + scT(x + 152, y + 134, "since last visit", { size: 12, c: SC.muted }) : scT(x + 152, y + 120, "Baseline", { size: 16, f: "S", w: 700, c: SC.ink }) + scT(x + 152, y + 140, "first visit", { size: 12, c: SC.muted }))
        + scWrap(`Average of ${xs.length} scored test${xs.length > 1 ? "s" : ""}. 100% is the best possible result.`, w - 48, 11.5).slice(0, 2).map((l, i) => scT(x + 24, y + h - 34 + i * 16, l, { size: 11.5, c: SC.muted })).join(""); }); }
  if (D.fall) { const f = D.fall, lv = ["good", "warn", "bad"][f.level];
    out.push(({ x, y, w, h }) => { const cx = x + w / 2, cy = y + 140, r = 74; let s = scCap(x + 24, y + 34, "Fall risk");
      const seg = (a0, a1, col) => { const p = a => [cx + r * Math.cos(a), cy + r * Math.sin(a)], [x0, y0] = p(a0), [x1, y1] = p(a1); return `<path d="M${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}" fill="none" stroke="${col}" stroke-width="14"/>`; };
      s += seg(Math.PI, Math.PI * 4 / 3 - 0.03, SC.good) + seg(Math.PI * 4 / 3 + 0.03, Math.PI * 5 / 3 - 0.03, SC.warn) + seg(Math.PI * 5 / 3 + 0.03, Math.PI * 2, SC.bad);
      const a = Math.PI * (7 / 6 + f.level / 3), nx = cx + (r - 20) * Math.cos(a), ny = cy + (r - 20) * Math.sin(a);
      s += `<line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="${SC.ink}" stroke-width="4" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="8" fill="${SC.ink}"/>`;
      s += scT(cx, cy + 34, ["Low", "Moderate", "High"][f.level], { size: 20, f: "S", w: 700, c: scLv(lv), a: "middle" });
      s += scT(cx, y + h - 22, `${f.x.t.short || f.x.t.name} ${f.x.r.txt}`, { size: 12, c: SC.muted, a: "middle" }); return s; }); }
  if (D.speed) { const sp = D.speed.r.val, pv = D.speed.q?.val ?? null;
    out.push(({ x, y, w, h }) => { const bx = x + 24, bw = w - 48, by = y + 128, X = v => bx + bw * Math.min(1, v / 1.6); let s = scCap(x + 24, y + 34, "Walking speed");
      s += scT(x + 24, y + 86, `${sp}`, { size: 38, f: "S", w: 700, c: SC.ink }) + scT(x + 24 + scW(String(sp), 38, true) + 6, y + 86, "m/s", { size: 15, w: 700, c: SC.muted });
      [[0, 0.4, SC.bad], [0.4, 0.8, SC.warn], [0.8, 1.2, "#7FC6A4"], [1.2, 1.6, SC.good]].forEach(([a, b, c]) => { s += `<rect x="${X(a) + 1}" y="${by}" width="${X(b) - X(a) - 2}" height="10" rx="5" fill="${c}" opacity=".85"/>`; });
      if (pv != null) s += `<circle cx="${X(pv)}" cy="${by + 5}" r="7" fill="#fff" stroke="#9A958A" stroke-width="2.5"/>`;
      s += `<circle cx="${X(sp)}" cy="${by + 5}" r="10" fill="${SC.ink}" stroke="#fff" stroke-width="3"/>`;
      s += ["Home", "Limited", "Community", "Crossing roads"].map((t, i) => scT(X(i * 0.4 + 0.2), by + 30, t, { size: 10.5, c: SC.muted, a: "middle" })).join("");
      s += scT(x + 24, y + h - 22, sp >= 1.2 ? "Fast enough to cross a road safely" : `Road crossing needs about 1.2 m/s`, { size: 12, c: SC.muted }); return s; }); }
  else if (D.walk6) { const x6 = D.walk6; out.push(({ x, y, w, h }) => scCap(x + 24, y + 34, "Walking endurance") + scT(x + 24, y + 90, x6.r.txt, { size: 38, f: "S", w: 700, c: SC.ink })
    + scChip(x + 24, y + 128, x6.r.band[0], x6.r.band[1]) + scWrap(x6.r.lines[0] || "Six-minute walk distance", w - 48, 12).slice(0, 2).map((l, i) => scT(x + 24, y + h - 40 + i * 16, l, { size: 12, c: SC.muted })).join("")); }
  if (D.pain && D.pain.now != null) { const P = D.pain;
    out.push(({ x, y, w, h }) => { const bx = x + 24, bw = w - 48, by = y + 128, X = v => bx + bw * v / 10; let s = scCap(x + 24, y + 34, "Pain");
      s += scT(x + 24, y + 86, `${P.now}`, { size: 38, f: "S", w: 700, c: SC.ink }) + scT(x + 24 + scW(String(P.now), 38, true) + 6, y + 86, "/ 10 now", { size: 15, w: 700, c: SC.muted });
      s += `<defs><linearGradient id="paing" x1="0" x2="1"><stop offset="0" stop-color="${SC.good}"/><stop offset=".5" stop-color="${SC.warn}"/><stop offset="1" stop-color="${SC.bad}"/></linearGradient></defs><rect x="${bx}" y="${by}" width="${bw}" height="10" rx="5" fill="url(#paing)"/>`;
      if (P.best != null && P.worst != null) s += `<rect x="${X(P.best)}" y="${by - 9}" width="${Math.max(2, X(P.worst) - X(P.best))}" height="4" rx="2" fill="${SC.ink}" opacity=".35"/>`;
      if (P.prev != null) s += `<circle cx="${X(P.prev)}" cy="${by + 5}" r="7" fill="#fff" stroke="#9A958A" stroke-width="2.5"/>`;
      s += `<circle cx="${X(P.now)}" cy="${by + 5}" r="10" fill="${SC.ink}" stroke="#fff" stroke-width="3"/>`;
      s += scT(bx, by + 30, "0 none", { size: 10.5, c: SC.muted }) + scT(bx + bw, by + 30, "10 worst", { size: 10.5, c: SC.muted, a: "end" });
      s += scT(x + 24, y + h - 22, P.prev != null ? `${P.prev > P.now ? "Down" : P.prev < P.now ? "Up" : "Same"} from ${P.prev}/10 last visit` : P.worst != null ? `Range today ${P.best ?? "?"} to ${P.worst}/10` : "Numeric pain rating", { size: 12, c: SC.muted }); return s; }); }
  return out.slice(0, 4);
}

function scHeader(p, title, sub) {
  const s = db.settings, dates = `${fmt(today())}`;
  let o = `<rect width="${SC.W}" height="${SC.H}" fill="#FFFFFF"/><rect width="${SC.W}" height="6" fill="${SC.gold}"/>`;
  o += `<image href="${MP_LOCK_LIGHT}" x="72" y="46" width="250" height="${(250 / MP_LOCK_AR).toFixed(1)}"/>`;
  if (s.logo) o += `<image href="${s.logo}" x="${SC.W - 72 - 120}" y="40" width="120" height="56" preserveAspectRatio="xMaxYMid meet"/>`;
  const rx = s.logo ? SC.W - 72 - 138 : SC.W - 72;
  o += scCap(rx, 62, title, SC.gold, "end") + scT(rx, 88, dates, { size: 15, w: 700, c: SC.ink, a: "end" }) + (sub ? scT(rx, 110, sub, { size: 12.5, c: SC.muted, a: "end" }) : "");
  o += `<line x1="72" y1="136" x2="${SC.W - 72}" y2="136" stroke="${SC.line}" stroke-width="1.5"/>`;
  const cells = [["Patient", p.code], ["Age / sex", `${p.age || "-"} yrs · ${p.sex || "-"}`], ["Diagnosis", p.dx || "Not recorded"]];
  let cx = 72; cells.forEach(([l, v], i) => { const w = i === 2 ? SC.W - 72 - cx : i ? 190 : 210; o += scCap(cx, 172, l) + scT(cx, 200, scWrap(v, w - 10, 18, true)[0] + (scWrap(v, w - 10, 18, true).length > 1 ? "…" : ""), { size: 18, f: "S", w: 700, c: SC.ink }); cx += w; });
  return o;
}

// Page 1: the body with each affected area explained, and the key gauges.
function scPage1(p, D, title, sub) {
  let o = scHeader(p, "Body scan  ·  " + title, sub);
  const figTop = 270, sc = 1.12, cx = SC.W / 2;
  const spots = []; D.regions.forEach((g, i) => { const [ox, oy] = SC_RG[g.k]; const sides = SC_SIDED.has(g.k) ? (g.dx && D.side ? [D.side === "R" ? -1 : 1] : [-1, 1]) : [0];
    sides.forEach(sg => spots.push({ g, n: i + 1, lv: g.lv, x: +(cx + sg * ox * sc).toFixed(1), y: +(figTop + oy * sc).toFixed(1), r: (SC_SIDED.has(g.k) ? 62 : 74) * sc })); });
  o += scT(cx - 250, figTop - 26, "RIGHT", { size: 11, w: 700, c: SC.faint, a: "middle", ls: 2.5 }) + scT(cx + 250, figTop - 26, "LEFT", { size: 11, w: 700, c: SC.faint, a: "middle", ls: 2.5 });
  o += scBody(cx, figTop, sc, { spots });
  // Area cards down both sides, joined to their spot on the body.
  const colW = 330, L = [], R = [], flex = [], used = new Set();
  D.regions.forEach((g, i) => { const sp = spots.filter(s => s.n === i + 1), it = { g, n: i + 1, sp, ay: sp[0].y };
    if (sp.every(s => s.x < cx)) L.push(it); else if (sp.every(s => s.x > cx)) R.push(it); else flex.push(it); });
  for (const it of flex) (L.length <= R.length ? L : R).push(it);
  const cards = []; // build in priority order so a test is shown once, on the most affected area
  for (const it of [...L.map(i => [i, -1]), ...R.map(i => [i, 1])].sort((a, b) => a[0].n - b[0].n)) cards.push({ ...it[0], side: it[1], c: scAreaCard(0, 0, colW, it[0].g, it[0].n, D, used) });
  const gl = scGlance(D, colW); if (gl) { const tot = sd => cards.filter(c => c.side === sd).reduce((t, c) => t + c.c.h, 0); cards.push({ sum: true, side: tot(-1) <= tot(1) ? -1 : 1, ay: -1, c: gl }); }
  const place = (side, x) => { const arr = cards.filter(c => c.side === side).sort((a, b) => a.ay - b.ay); let y = 250; const room = 1385;
    const total = arr.reduce((t, c) => t + c.c.h + 20, 0); let slack = Math.max(0, room - 250 - total);
    for (const it of arr) { const want = Math.max(y, Math.min(it.ay - 40, y + slack)); slack -= want - y; y = want; if (y + it.c.h > room) break;
      if (it.sum) { o += `<g transform="translate(${x},${y})">${it.c.s}</g>`; y += it.c.h + 20; continue; }
      const ex = side < 0 ? x + colW : x, ey = y + 30;
      const tgt = it.sp.slice().sort((a, b) => side < 0 ? a.x - b.x : b.x - a.x)[0];
      o += `<path d="M${ex},${ey} C${ex - side * 70},${ey} ${tgt.x - side * 50},${tgt.y} ${tgt.x},${tgt.y}" fill="none" stroke="${scLv(it.g.lv)}" stroke-width="1.6" stroke-dasharray="2 5" stroke-linecap="round" opacity=".9"/>`;
      o += `<g transform="translate(${x},${y})">${it.c.s}</g>`; y += it.c.h + 20; } };
  place(-1, 60); place(1, SC.W - 60 - colW);
  for (const sp of spots) o += `<circle cx="${sp.x}" cy="${sp.y}" r="15" fill="#fff" stroke="${scLv(sp.lv)}" stroke-width="3"/><circle cx="${sp.x}" cy="${sp.y}" r="5" fill="${scLv(sp.lv)}"/>`
    + `<circle cx="${sp.x}" cy="${sp.y}" r="24" fill="none" stroke="${scLv(sp.lv)}" stroke-width="1.2" opacity=".5"/>`;
  if (!D.regions.length) o += scT(cx, figTop + 1150, "No single body area was flagged by these tests.", { size: 14, c: SC.muted, a: "middle" });
  // Gauges.
  const tiles = scTiles(D), ty = 1418, th = 236;
  if (tiles.length) { const gap = 20, tw = (SC.W - 120 - gap * (tiles.length - 1)) / tiles.length;
    tiles.forEach((fn, i) => { const x = 60 + i * (tw + gap); o += scCard(x, ty, tw, th, SC.card) + fn({ x, y: ty, w: tw, h: th }); }); }
  return o;
}

// Page 2: range of motion and strength left against right, every test over time, posture and gait measurements.
function scPage2(p, D, title, sub) {
  const blocks = [];
  if (D.rom.length) blocks.push({ h: 96 + Math.min(10, D.rom.length) * 52, draw: (x, y, w) => { let s = scCap(x + 26, y + 38, "Range of motion against normal") + scT(x + w - 26, y + 38, "Right   Left", { size: 11.5, w: 700, c: SC.muted, a: "end" });
    D.rom.slice(0, 10).forEach((m, i) => { const ry = y + 78 + i * 52, bx = x + 230, bw = w - 230 - 150;
      s += scT(x + 26, ry + 4, `${m.joint} ${m.mv}`, { size: 13.5, w: 700, c: SC.body }) + scT(x + 26, ry + 22, m.n ? `Normal ${m.n}°` : "Normal 0°", { size: 11, c: SC.muted });
      const lvOf = v => v == null ? "neutral" : v >= 0.9 ? "good" : v >= 0.7 ? "warn" : "bad";
      [["R", 0], ["L", 14]].forEach(([sd, dy]) => { const v = m["p" + sd]; if (v == null) return; s += scBar(bx, ry - 6 + dy, bw, 8, Math.min(1, v / 1.1), scLv(lvOf(v)), 1 / 1.1); });
      s += scT(x + w - 26, ry + 4, `${m.R ?? "–"}°  ·  ${m.L ?? "–"}°`, { size: 14, f: "S", w: 700, c: SC.ink, a: "end" });
      const worst = Math.min(...[m.pR, m.pL].filter(v => v != null)); s += scT(x + w - 26, ry + 22, m.n ? `${Math.round(worst * 100)}% of normal` : (Math.min(m.R ?? 0, m.L ?? 0) < 0 ? "Not fully straight" : "Full"), { size: 11, c: scLv(lvOf(worst)), a: "end" }); });
    return s; } });
  if (D.mmt.length) blocks.push({ h: 96 + Math.min(8, D.mmt.length) * 46, draw: (x, y, w) => { let s = scCap(x + 26, y + 38, "Muscle strength  ·  0 to 5, 5 is normal");
    D.mmt.slice(0, 8).forEach((m, i) => { const ry = y + 78 + i * 46, bx = x + 250, seg = (w - 250 - 140) / 5;
      s += scT(x + 26, ry + 8, m.g, { size: 13.5, w: 700, c: SC.body });
      [["R", 0], ["L", 13]].forEach(([sd, dy]) => { const v = m["n" + sd]; if (v == null) return; const lv = v >= 4.5 ? "good" : v >= 3.5 ? "warn" : "bad";
        for (let k = 0; k < 5; k++) { const fill = Math.max(0, Math.min(1, v - k)); s += `<rect x="${bx + k * seg}" y="${ry - 4 + dy}" width="${seg - 4}" height="8" rx="4" fill="${SC.track}"/>` + (fill > 0 ? `<rect x="${bx + k * seg}" y="${ry - 4 + dy}" width="${(seg - 4) * fill}" height="8" rx="4" fill="${scLv(lv)}"/>` : ""); } });
      s += scT(x + w - 26, ry + 10, `R ${m.R ?? "–"}  ·  L ${m.L ?? "–"}`, { size: 14, f: "S", w: 700, c: SC.ink, a: "end" }); });
    return s; } });
  const timeline = D.tests.filter(x => x.r.val != null && x.t.hb !== undefined && !["rom", "mmt"].includes(x.t.id));
  if (timeline.length) { const cols = 2, rows = Math.ceil(Math.min(8, timeline.length) / cols);
    blocks.push({ h: 70 + rows * 150, draw: (x, y, w) => { let s = scCap(x + 26, y + 38, "Every test, then and now"); const cw = (w - 52 - 20) / 2;
      timeline.slice(0, 8).forEach((it, i) => { const cx0 = x + 26 + (i % 2) * (cw + 20), cy0 = y + 60 + Math.floor(i / 2) * 150, col = scLv(it.r.band[1]);
        s += `<rect x="${cx0}" y="${cy0}" width="${cw}" height="134" rx="14" fill="${SC.card}"/>`;
        s += scT(cx0 + 18, cy0 + 28, scWrap(it.t.name, cw - 150, 13.5, true)[0], { size: 13.5, w: 700, c: SC.body }) + scT(cx0 + 18, cy0 + 64, it.r.txt, { size: 26, f: "S", w: 700, c: SC.ink });
        s += scChip(cx0 + 18, cy0 + 94, scWrap(it.r.band[0], cw * 0.5, 10.5, true)[0], it.r.band[1]);
        if (it.c && it.c.d != null) { const good = it.c.better; s += scT(cx0 + cw - 18, cy0 + 28, `${it.c.d > 0 ? "+" : ""}${it.c.d}${it.t.unit ? " " + it.t.unit : ""}`, { size: 16, f: "S", w: 700, c: good ? SC.good : good === false ? SC.bad : SC.ink, a: "end" }); }
        // Sparkline of every visit.
        const sr = it.sr.slice(-6); if (sr.length > 1) { const [lo, hi] = chartRange(sr, it.t), sx0 = cx0 + cw - 150, sw = 132, sy0 = cy0 + 44, sh = 46;
          const pts = sr.map((q, j) => [sx0 + j * sw / (sr.length - 1), sy0 + sh - (q.val - lo) / ((hi - lo) || 1) * sh]);
          s += `<path d="${pts.map((q, j) => (j ? "L" : "M") + q[0].toFixed(1) + "," + q[1].toFixed(1)).join("")}" fill="none" stroke="${col}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
          s += pts.map((q, j) => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${j === pts.length - 1 ? 5.5 : 3.5}" fill="${j === pts.length - 1 ? col : "#fff"}" stroke="${col}" stroke-width="2"/>`).join("");
          s += scT(sx0, sy0 + sh + 18, fmtShort(sr[0].date), { size: 10, c: SC.muted }) + scT(sx0 + sw, sy0 + sh + 18, fmtShort(sr.at(-1).date), { size: 10, c: SC.muted, a: "end" }); }
        const ln = it.r.lines[0]; if (ln) s += scT(cx0 + 18, cy0 + 122, scWrap(ln, cw - 36, 11)[0] + (scWrap(ln, cw - 36, 11).length > 1 ? "…" : ""), { size: 11, c: SC.muted }); });
      return s; } }); }
  if (D.meas.length) blocks.push({ h: 84 + Math.ceil(Math.min(10, D.meas.length) / 2) * 62, draw: (x, y, w) => { let s = scCap(x + 26, y + 38, "Posture and gait measurements"); const cw = (w - 72) / 2;
    D.meas.slice(0, 10).forEach((m, i) => { const mx = x + 26 + (i % 2) * (cw + 20), my = y + 64 + Math.floor(i / 2) * 62;
      s += `<rect x="${mx}" y="${my}" width="${cw}" height="50" rx="12" fill="${SC.card}"/>` + scT(mx + 16, my + 31, m.name, { size: 13.5, w: 700, c: SC.body }) + scT(mx + cw - 16, my + 31, m.val, { size: 16, f: "S", w: 700, c: SC.ink, a: "end" });
      if (m.sev) s += scChip(mx + cw - 26 - scW(m.val, 16, true), my + 31, m.sev, m.lv, "end"); });
    return s; } });
  if (!blocks.length) return null;
  let o = scHeader(p, "Measurements  ·  " + title, sub), y = 238; const maxY = 1640;
  for (const b of blocks) { if (y + b.h > maxY) continue; o += scCard(60, y, SC.W - 120, b.h) + b.draw(60, y, SC.W - 120); y += b.h + 22; }
  o += scT(SC.W / 2, maxY + 14, "Bars show each result against the normal value (the dark tick). Green: normal or close. Amber: below normal. Red: well below normal. Hollow dots are the last visit.", { size: 11.5, c: SC.muted, a: "middle" });
  return o;
}

const scFontCss = () => `@font-face{font-family:Sora;font-weight:700;src:url(data:font/ttf;base64,${PDF_FONTS["Sora-Bold.ttf"]})}@font-face{font-family:Manrope;font-weight:400;src:url(data:font/ttf;base64,${PDF_FONTS["Manrope-Regular.ttf"]})}@font-face{font-family:Manrope;font-weight:700;src:url(data:font/ttf;base64,${PDF_FONTS["Manrope-Bold.ttf"]})}`;
function scSvg(inner) { return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${SC.W}" height="${SC.H}" viewBox="0 0 ${SC.W} ${SC.H}"><style>${scFontCss()}</style><defs><filter id="cardsh" x="-10%" y="-10%" width="120%" height="130%"><feGaussianBlur stdDeviation="10"/></filter></defs>${inner}</svg>`; }
async function scImage(svg, scale = 1.75) {
  const img = new Image(); img.decoding = "sync";
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
  try { await img.decode(); } catch (e) {}
  const c = document.createElement("canvas"); c.width = Math.round(SC.W * scale); c.height = Math.round(SC.H * scale);
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.9);
}
// Returns the page images, or [] if there is nothing to show or the browser can't draw them (the report then opens as before).
async function scanImages(p, list, title) {
  try { const D = scanData(p, list); if (!D.tests.some(x => x.r.val != null) && !D.rom.length && !D.mmt.length) return [];
    const cp = typeof campOf === "function" ? campOf(p) : null, s = db.settings;
    const sub = cp ? `Screening camp · ${cp.name}` : [s.clinic, s.branch].filter(Boolean).join("  ·  ");
    const st = db.settings.reportStyle || "scan"; if (st === "classic") return [];
    let pages; if (st === "analytics") { const A = anData(p, list, D); pages = [scPage1(p, D, title, sub), anPageA(p, D, A, title, sub), anPageB(p, D, A, title, sub, list), await pnPage(p, list, title, sub, anHeader)]; }
    else pages = [scPage1(p, D, title, sub), scPage2(p, D, title, sub), await pnPage(p, list, title, sub, scHeader)];
    pages = pages.filter(Boolean); const out = [];
    for (const pg of pages) out.push(await scImage(scSvg(pg)));
    return out; }
  catch (e) { console.warn("scan pages", e); return []; }
}

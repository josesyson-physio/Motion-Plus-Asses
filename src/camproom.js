/* ---------- Camp consultation room ----------
   For people seen at a screening camp: the first time they meet us. The deck is built only from their own posture
   and gait results. A full-body 3D scan lights up each place where something was found. Then, one finding per
   slide, a moving lever or pulley shows how the body's mechanics changed, with the person's own number, why it
   tends to happen, and simple habits to prevent it. Exercises are kept to a single move per finding.
   Every explanation is worded as a likely mechanism, never a diagnosis. */
const CC = { cache: {}, busy: {} };
const CC_TIDS = ["posture", "gait", "camptests"];
const ccIs = p => !!(p && p.camp && db.assessments.some(a => a.pid === p.id && CC_TIDS.includes(a.tid)));
const ccKey = p => db.assessments.filter(a => a.pid === p.id && CC_TIDS.includes(a.tid)).map(a => a.id + (a.date || "") + (a.tid === "camptests" ? JSON.stringify(a.values) : "")).join("|");
// Where each physio test lights up the 3D body.
const CC_TREG = { adam: ["spine", "Spine"], dnf: ["neck", "Neck"], trend: ["pelvis", "Hip muscles"], thomas: ["low", "Hip flexors"], slr: ["kneeBack", "Hamstrings"], slsq: ["knee", "Knee control"], ktw: ["foot", "Ankles"], stance: ["foot", "Balance"], chair30: ["knee", "Leg strength"], reach: ["kneeBack", "Flexibility"], apley: ["shoulder", "Shoulder reach"] };
// Measure lines saved with each result, for records whose session can't be read.
const CC_LINE = [[/forward head angle/i, "fwdHead"], [/forward head distance/i, "headFwdCm"], [/craniovertebral/i, "cva"], [/shoulder level/i, "shoulderLevel"], [/pelvic level/i, "pelvicLevel"],
  [/kyphos/i, "kyphosis"], [/lordos/i, "lordosis"], [/pelvic tilt/i, "pelvicTilt"], [/trunk lateral shift/i, "trunkShift"], [/left knee frontal/i, "kneeFrontL"], [/right knee frontal/i, "kneeFrontR"],
  [/left knee sagittal/i, "kneeSagL"], [/right knee sagittal/i, "kneeSagR"], [/left arch/i, "archL"], [/right arch/i, "archR"], [/left rearfoot/i, "rearfootL"], [/right rearfoot/i, "rearfootR"],
  [/trunk rotation|rib hump|adam/i, "atr"], [/left.*pelvic drop|pelvic drop.*left/i, "pelvicDropL"], [/right.*pelvic drop|pelvic drop.*right/i, "pelvicDropR"],
  [/left.*dynamic knee valgus|dynamic knee valgus.*left/i, "dynValgusL"], [/right.*dynamic knee valgus|dynamic knee valgus.*right/i, "dynValgusR"], [/trunk side lean/i, "trunkSway"]];

async function ccLoad(p) {
  const key = ccKey(p); if (CC.cache[p.id]?.key === key) return CC.cache[p.id];
  const as = db.assessments.filter(a => a.pid === p.id).sort(byDate), post = as.filter(a => a.tid === "posture").at(-1), gait = as.filter(a => a.tid === "gait").at(-1);
  const M = {}, E = {}, ps = post ? await pnSession(post.values?.session) : null, gs = gait ? await pnSession(gait.values?.session) : null;
  const num = v => typeof v === "number" && isFinite(v) ? v : null;
  for (const [k, v] of Object.entries(ps?.metrics || {})) if (num(v) != null) M[k] = v;
  for (const [k, v] of Object.entries(ps?.metricsEst || {})) if (num(v) != null && M[k] == null) { M[k] = v; E[k] = 1; }
  for (const [k, v] of Object.entries(gs?.gait?.metrics || {})) if (num(v) != null) M[k] = v;
  for (const a of [post, gait]) for (const line of String(a?.values?.measures || "").split("\n")) { const m = /^\s*([^:]+):\s*(≈\s*)?(-?[\d.]+)/.exec(line); if (!m) continue;
    const hit = CC_LINE.find(r => r[0].test(m[1])); if (hit && M[hit[1]] == null) { M[hit[1]] = +m[3]; if (m[2]) E[hit[1]] = 1; } }
  // Sides and directions come from the saved landmarks, since the numbers alone are stored without them.
  const V = ps?.views || {}, A = V.ant?.pts || V.post?.pts, flip = !V.ant?.pts && !!V.post?.pts, D = {};
  if (A?.lSh && A?.rSh) D.shoulder = A.lSh.y > A.rSh.y ? "left" : "right";
  if (A?.lHip && A?.rHip) D.pelvis = A.lHip.y > A.rHip.y ? "left" : "right";
  if (A?.lHip && A?.rHip) { const mid = (A.lHip.x + A.rHip.x) / 2;
    for (const s of ["l", "r"]) { const h = A[s + "Hip"], k = A[s + "Knee"], an = A[s + "Ank"]; if (!h || !k || !an) continue; const u = (k.y - h.y) / ((an.y - h.y) || 1), lx = h.x + (an.x - h.x) * u;
      D["knee" + s.toUpperCase()] = Math.abs(k.x - mid) < Math.abs(lx - mid) ? "in" : "out"; } }
  for (const [vk, s] of [["latL", "l"], ["latR", "r"]]) { const P = V[vk]?.pts; if (!P) continue; const h = P[s + "Hip"], k = P[s + "Knee"], an = P[s + "Ank"], toe = P[s + "Toe"], heel = P[s + "Heel"]; if (!h || !k || !an || !toe || !heel) continue;
    const fw = Math.sign(toe.x - heel.x) || 1, u = (k.y - h.y) / ((an.y - h.y) || 1), lx = h.x + (an.x - h.x) * u; D["sag" + s.toUpperCase()] = (k.x - lx) * fw < 0 ? "back" : "bent"; }
  if (flip) for (const k of ["shoulder", "pelvis"]) if (D[k]) D[k] = D[k]; // from behind the patient's left is still lSh; nothing to flip
  const tests = as.filter(a => a.tid === "camptests").at(-1), tf = tests ? campTestFlags(tests.values || {}, p).flags : [];
  if (M.atr == null && tests && has(tests.values?.adam)) M.atr = +tests.values.adam;
  const out = { key, post, gait, tests, M, E, D, ps, gs, probs: [], ok: [], tf: [] }; ccFind(p, out);
  out.tf = tf.filter(f => CC_TREG[f.id] && !(f.id === "adam" && out.probs.some(x => x.id === "spine"))).map(f => { const [reg, area] = CC_TREG[f.id], one = f.side === "left" || f.side === "right";
    return { id: "t_" + f.id, reg: reg === "knee" && one ? "knee" + (f.side === "left" ? "L" : "R") : reg, side: one ? f.side : null, sev: f.sev, area, title: f.name, val: f.val, valSub: "", norm: f.note, est: false, test: f }; });
  return (CC.cache[p.id] = out);
}

/* What each finding means, how its lever changes, and how to prevent it. sev: 2 marked, 1 mild. */
const CC_COL = { 2: "#ff5a47", 1: "#ffb21f", 0: "#3ddc97" };
function ccFind(p, d) {
  const { M, E, D } = d, age = +p.age || 0, kid = age && age < 18, add = o => d.probs.push(o), est = (...ks) => ks.some(k => E[k]);
  const sev = (v, a, b) => v == null ? 0 : v > b ? 2 : v > a ? 1 : 0, sevLo = (v, a, b) => v == null ? 0 : v < b ? 2 : v < a ? 1 : 0, r1 = v => Math.round(v * 10) / 10;
  const bagKg = kid ? "a tenth of your body weight" : "a load you can carry close to the body";
  // Neck: head ahead of the shoulders.
  { const ang = M.fwdHead ?? (M.headFwdCm != null ? Math.atan(M.headFwdCm / 12) * 180 / Math.PI : null), s = Math.max(sev(M.fwdHead, 10, 20), sev(M.headFwdCm, 3, 6), sevLo(M.cva, 48, 42));
    if (s) add({ id: "head", reg: "neck", sev: s, est: est("fwdHead", "headFwdCm", "cva"), area: "Neck", title: "Your head sits ahead of your shoulders",
      val: M.headFwdCm != null ? `${r1(M.headFwdCm)} cm` : `${Math.round(ang)}°`, valSub: M.headFwdCm != null ? `forward${M.fwdHead != null ? ` · ${Math.round(M.fwdHead)}°` : ""}` : "forward tilt", norm: M.headFwdCm != null ? "Typical: under 3 cm" : "Typical: under 10°",
      lever: { kind: "head", ang: Math.max(0, ang || 0), cm: M.headFwdCm }, cls: "First-class lever: a see-saw",
      why: ["Hours looking down at a phone, books or a screen", "The head drifts forward, so its lever gets longer", "Muscles at the back of the neck pull harder all day", "Neck ache, tired shoulders, headaches"],
      prevent: [["eye", "Raise the screen or book to eye level"], ["clock", "Every 20 minutes: ears back over shoulders for 10 seconds"], ["bed", "One pillow that keeps the neck level"]],
      move: "Chin tuck: slide the chin straight back, hold 5 seconds, 10 times a day." }); }
  // Upper back: rounding.
  { const s = sev(M.kyphosis, 45, 55); if (s) add({ id: "kyph", reg: "upper", sev: s, est: est("kyphosis"), area: "Upper back", title: "Your upper back is more rounded",
      val: `${Math.round(M.kyphosis)}°`, valSub: "upper-back curve", norm: "Typical: 20 to 45°", lever: { kind: "kyph", ang: M.kyphosis }, cls: "Lever plus a bowstring",
      why: ["Slumped sitting and a heavy bag", "Chest muscles shorten like a bowstring across the front", "The upper body leans ahead of the spine, so the back muscles work harder", "Upper-back ache, rounded shoulders"],
      prevent: [["chair", "Sit with your hips right at the back of the chair"], ["bag", "Carry the bag on both shoulders, high and tight"], ["clock", "Stand and stretch tall every 30 minutes"]],
      move: "Open the chest: hands behind the head, elbows wide, 5 slow breaths." }); }
  // Shoulders: one side lower.
  { const s = sev(M.shoulderLevel, 2, 4); if (s) { const lo = D.shoulder || "one";
    add({ id: "bag", reg: "shoulder", side: D.shoulder, sev: s, est: est("shoulderLevel"), area: "Shoulders", title: `Your ${lo} shoulder sits lower`,
      val: `${r1(M.shoulderLevel)}°`, valSub: "shoulder tilt", norm: "Typical: under 2°", lever: { kind: "bag", ang: M.shoulderLevel, side: D.shoulder }, cls: "First-class lever across the spine",
      why: [kid ? "A school bag carried on one shoulder" : "A bag or load carried on the same side every day", "The body leans to balance it, like a see-saw", "Muscles on one side stay short and tight, the other side long", "Uneven shoulders, neck and upper-back ache"],
      prevent: [["bag", kid ? "Both straps on, bag high, no heavier than a tenth of body weight" : "Switch sides, or use a backpack with both straps"], ["mirror", "Check in a mirror: ears, shoulders and hips level"], ["phone", "Don't hold the phone between ear and shoulder"]],
      move: "Shoulder rolls: lift, roll back and down, 10 times twice a day." }); } }
  // Pelvis: one side lower, the trunk shifted, or the hip dropping while walking.
  { const drop = Math.max(M.pelvicDropL || 0, M.pelvicDropR || 0) || null, s = Math.max(sev(M.pelvicLevel, 2, 4), sev(M.trunkShift, 1.5, 3), sev(drop, 5, 8));
    if (s) { const walk = sev(drop, 5, 8) >= Math.max(sev(M.pelvicLevel, 2, 4), sev(M.trunkShift, 1.5, 3)) && drop;
      add({ id: "hip", reg: "pelvis", side: D.pelvis, sev: s, est: est("pelvicLevel", "trunkShift"), area: "Hips and pelvis", title: walk ? "Your pelvis dips when you walk" : `Your pelvis sits lower on the ${D.pelvis || "one"} side`,
        val: walk ? `${r1(drop)}°` : M.pelvicLevel != null ? `${r1(M.pelvicLevel)}°` : `${r1(M.trunkShift)}%`, valSub: walk ? "hip drop per step" : M.pelvicLevel != null ? "pelvic tilt side to side" : "trunk shift", norm: walk ? "Typical: under 5°" : M.pelvicLevel != null ? "Typical: under 2°" : "Typical: under 1.5%",
        lever: { kind: "hip", ang: walk ? drop : M.pelvicLevel || 2 }, cls: "First-class lever: the hip see-saw",
        why: ["Standing on one hip, sitting cross-legged the same way", "The side hip muscles are long and lose strength", "On one leg they must balance about twice your body weight", "The pelvis dips, the back and knee take the strain"],
        prevent: [["feet", "Stand with weight on both feet, not hanging on one hip"], ["chair", "Switch the leg you cross, or keep both feet flat"], ["walk", "Walk tall, with even steps"]],
        move: "Side-lying leg lift: top leg up and slightly back, 10 slow lifts each side." }); } }
  // Pelvis tipped forward.
  { const s = Math.max(sev(M.pelvicTilt, 15, 20), sev(M.lordosis, 60, 70)); if (s) add({ id: "tilt", reg: "low", sev: s, est: M.pelvicTilt != null ? est("pelvicTilt") : est("lordosis"), area: "Low back", title: "Your pelvis tips forward",
      val: M.pelvicTilt != null ? `${Math.round(M.pelvicTilt)}°` : `${Math.round(M.lordosis)}°`, valSub: M.pelvicTilt != null ? "pelvic tilt" : "low-back curve", norm: M.pelvicTilt != null ? "Typical: 4 to 15°" : "Typical: 40 to 60°",
      lever: { kind: "tilt", ang: M.pelvicTilt ?? 10 + (M.lordosis - 50) / 2 }, cls: "Pulley: the hip flexor over the pelvis",
      why: ["Long hours sitting with the hips bent", "The hip flexor shortens and runs over the front of the pelvis like a rope over a pulley", "It pulls the low back forward and tips the pelvis", "A deep low-back curve, ache after standing"],
      prevent: [["clock", "Stand up every 30 minutes and walk a few steps"], ["feet", "When standing long, keep knees soft and the tummy gently in"], ["bed", "Sleep on your side with a pillow between the knees"]],
      move: "Kneeling hip stretch: one knee down, tuck the tail under, 30 seconds each side." }); }
  // Knees: falling in or bowing out.
  for (const s of ["L", "R"]) {
    const v = Math.max(M["kneeFront" + s] || 0, M["dynValgus" + s] || 0) || null, sv = Math.max(sev(M["kneeFront" + s], 4, 8), sev(M["dynValgus" + s], 8, 13)); if (!sv) continue;
    const out = D["knee" + s] === "out" && !M["dynValgus" + s], side = s === "L" ? "left" : "right";
    add({ id: "knee" + s, reg: "knee" + s, side, sev: sv, est: est("kneeFront" + s), area: `${side[0].toUpperCase() + side.slice(1)} knee`, title: out ? `Your ${side} knee bows outward` : `Your ${side} knee falls inward`,
      val: `${r1(v)}°`, valSub: M["dynValgus" + s] && M["dynValgus" + s] >= (M["kneeFront" + s] || 0) ? "inward while walking" : out ? "outward" : "inward", norm: "Typical: under 4° standing",
      lever: { kind: "knee", ang: v, out }, cls: "Lever: the body-weight line and the knee",
      why: out ? ["Bone shape, or weight carried on the outer foot", "The body-weight line passes inside the knee", "The inner knee is squeezed with every step", "Inner-knee ache over time"]
        : ["Weak hip muscles and feet that roll in", "The knee drifts in, off the body-weight line", "The line passes outside the knee and bends it inward", "Pain at the front or inside of the knee"],
      prevent: [["feet", "Knees over toes when you squat, climb stairs or land"], ["shoe", "Shoes with a firm heel and good support"], ["walk", "Build up running and jumping slowly"]],
      move: "Mini squat in front of a mirror, knees pointing over the second toe, 10 times." }); }
  // Knees locked back.
  { const ks = ["L", "R"].filter(s => D["sag" + s] === "back" && sev(M["kneeSag" + s], 5, 10)), v = ks.length ? Math.max(...ks.map(s => M["kneeSag" + s])) : null;
    if (v) add({ id: "lock", reg: "kneeBack", sev: sev(v, 5, 10), est: est(...ks.map(s => "kneeSag" + s)), area: "Knees", title: "Your knees lock backward when standing",
      val: `${r1(v)}°`, valSub: "knee pushed back", norm: "Typical: under 5°", lever: { kind: "lock", ang: v }, cls: "Lever: the body-weight line in front of the knee",
      why: ["Standing with the knees pushed straight back", "The body-weight line passes in front of the knee", "Ligaments at the back hold you instead of the muscles", "Ache behind the knee, tired legs"],
      prevent: [["feet", "Stand with soft, slightly unlocked knees"], ["walk", "Shift weight from foot to foot when standing long"], ["shoe", "Avoid high heels for long standing"]],
      move: "Thigh tightening with the knee soft, hold 5 seconds, 10 times." }); }
  // Feet: low arch or heel rolling in.
  { const arch = Math.min(M.archL ?? 99, M.archR ?? 99), rf = Math.max(M.rearfootL ?? -99, M.rearfootR ?? -99), s = Math.max(sevLo(arch === 99 ? null : arch, 31, 28), sev(rf === -99 ? null : rf, 5, 9));
    if (s) { const useArch = arch !== 99; add({ id: "foot", reg: "foot", sev: s, est: false, area: "Feet", title: useArch ? "Your arch sits low" : "Your heel rolls inward",
      val: useArch ? `${r1(arch)}%` : `${r1(rf)}°`, valSub: useArch ? "arch height index" : "heel roll", norm: useArch ? "Typical: 31 to 37%" : "Typical: under 5°",
      lever: { kind: "foot", arch: useArch ? arch : 29 }, cls: "Pulley: the windlass of the foot",
      why: ["Weak foot muscles, long standing, soft unsupportive shoes", "The arch flattens, so the sole's cable (the plantar fascia) goes slack", "The foot rolls in and the shin turns in with it", "Tired feet, heel pain, knee strain"],
      prevent: [["shoe", "Shoes with a firm heel counter and arch support"], ["feet", "Walk barefoot on sand or grass when you can"], ["clock", "Break up long standing with short walks"]],
      move: "Toe lift: lift the big toe and feel the arch rise, 10 times each foot." }); } }
  // Spine: rib hump in forward bending.
  { const s = sev(M.atr, 5, 7); if (s) add({ id: "spine", reg: "spine", sev: s, est: false, area: "Spine", title: "Your back is uneven when you bend forward",
      val: `${r1(M.atr)}°`, valSub: "trunk rotation", norm: "Typical: under 5°. 7° or more: specialist check", lever: { kind: "spine", ang: M.atr }, cls: "A screening sign, not a lever problem",
      why: ["A sideways curve with a twist in the spine (scoliosis) can show this way", "The ribs on one side turn backward", "In bending, that side of the back sits higher", "Often painless; a check tells us if it needs follow-up"],
      prevent: [["doc", s === 2 ? "See a spine specialist for a check; an X-ray may be advised" : "Watch for changes during growth spurts and see a physio if it grows"], ["walk", "Stay active: sport and play are good for the spine"], ["bag", "Carry loads evenly on both sides"]],
      move: "No special exercise is needed before the check." }); }
  d.probs.sort((a, b) => b.sev - a.sev); d.probs = d.probs.slice(0, 6);
  const used = new Set(d.probs.map(x => x.reg.replace(/[LR]$/, ""))), any = Object.keys(M).length;
  d.ok = any ? [["neck", "Neck"], ["upper", "Upper back"], ["shoulder", "Shoulders"], ["pelvis", "Hips and pelvis"], ["knee", "Knees"], ["foot", "Feet"]].filter(([k]) => !used.has(k) && !(k === "upper" && used.has("spine"))).map(x => x[1]) : [];
}


/* Education for each finding: a fact worth remembering, a short rule to take home, and a common myth set straight. */
const CC_EDU = {
  head: { fact: "Bending the head forward 60° to look at a phone loads the neck with about 27 kg, as much as carrying a 7-year-old on the neck.", rule: ["Ears over shoulders", "Phone and books up at eye level"],
    myth: ["Posture problems only happen to older people", "Neck strain from phones is now common in school children and young adults."] },
  kyph: { fact: "Sitting slumped forward can nearly double the pressure inside the discs of the back compared with standing tall.", rule: ["Sit tall, back to the chair", "Hips right at the back of the seat"],
    myth: ["Sitting straight like a soldier all day is the perfect posture", "Your best posture is your next one: changing position often matters more than one perfect position."] },
  bag: { fact: "A school bag should weigh no more than a tenth of body weight. Many children carry one and a half to two times that.", rule: ["Two straps, not one", "Bag high, tight and light"],
    myth: ["A heavy bag on one shoulder is fine for a short walk", "It's the daily repetition that counts: short carries add up over a whole school year."] },
  hip: { fact: "On one leg, the hip joint carries about two and a half times body weight. The side hip muscles hold the pelvis level at every step.", rule: ["Stand on both feet", "Don't hang on one hip"],
    myth: ["Only athletes need strong hip muscles", "Everyone uses them at every step: they keep the pelvis level when we walk."] },
  tilt: { fact: "The psoas is the only muscle that joins the spine to the leg, so long sitting changes the low back as well as the hip.", rule: ["Move every 30 minutes", "Stand up, walk a few steps"],
    myth: ["Back pain means you should rest in bed", "Gentle movement and walking usually help back pain settle faster than bed rest."] },
  knee: { fact: "Climbing stairs loads the knee with about three times body weight, so the knee's line matters with every step.", rule: ["Knees over toes", "On stairs, squats and landings"],
    myth: ["Knee pain means you should stop all activity", "Most knees do better with the right movement: how you move matters more than stopping."] },
  lock: { fact: "Locked knees hand the load to ligaments. Muscles grow stronger with use, but stretched ligaments don't tighten again.", rule: ["Soft knees, never locked", "Shift weight when standing long"],
    myth: ["Standing with the knees pushed back is good posture", "Slightly soft knees keep the muscles working and protect the ligaments."] },
  foot: { fact: "Each foot has 26 bones and 33 joints, and takes more than your body weight at every walking step.", rule: ["Strong feet, firm shoes", "Barefoot on sand or grass when you can"],
    myth: ["Flat feet always need special shoes", "Many flat feet work well. Support helps when the feet hurt or tire easily."] },
  spine: { fact: "About 2 to 3 in every 100 children have a sideways curve of the spine. Most only need watching, and finding it early matters.", rule: ["Check the spine in growth spurts", "A specialist check if advised"],
    myth: ["Carrying a bag causes scoliosis", "Bags don't cause scoliosis. It often runs in families and shows during growth."] },
};
const ccEdu = pr => CC_EDU[pr.id.replace(/[LR]$/, "")] || CC_EDU.head;
const CC_MYTH_ANY = [["If it doesn't hurt, nothing is wrong", "Posture changes often build up quietly for years before they hurt. That's why we screen."], ["Good posture means standing stiff and straight", "Good posture is relaxed and balanced: ears, shoulders and hips stacked, and moving often."]];
const CC_DOC = ["Pain that wakes you at night", "Numbness, tingling or weakness in an arm or leg", "Back or neck pain with fever or weight loss", "Pain after a fall or an injury", "Any change in bladder or bowel control: go the same day"];

/* ---------- The lever drawings: one per finding, moving from typical (t=0) to this person (t=1) ---------- */
const CL = { gold: "#ffd60a", ink: "#f6f1e3", mute: "#8b8678", eff: "#38d6c0", load: "#ff6b57", pivot: "#ffffff", bone: "#e9dfc8", line: "#2b2a26" };
const clArrow = (x1, y1, x2, y2, col, w = 3, lab = "", lx = 0, ly = 0, anchor = "middle") => { const a = Math.atan2(y2 - y1, x2 - x1), h = 7 + w * 1.6, p = (t) => `${(x2 - h * Math.cos(a + t)).toFixed(1)},${(y2 - h * Math.sin(a + t)).toFixed(1)}`;
  return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${(x2 - h * .7 * Math.cos(a)).toFixed(1)}" y2="${(y2 - h * .7 * Math.sin(a)).toFixed(1)}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/><polygon points="${x2.toFixed(1)},${y2.toFixed(1)} ${p(.45)} ${p(-.45)}" fill="${col}"/>${lab ? `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" class="cl-t" fill="${col}">${lab}</text>` : ""}`; };
const clPivot = (x, y, lab) => `<polygon points="${x},${y} ${x - 11},${y + 17} ${x + 11},${y + 17}" fill="${CL.pivot}"/><circle cx="${x}" cy="${y}" r="4.5" fill="#0c0c0c" stroke="${CL.pivot}" stroke-width="2"/>${lab ? `<text x="${x}" y="${y + 33}" text-anchor="middle" class="cl-s">${lab}</text>` : ""}`;
const clDim = (x1, x2, y, lab, col = CL.gold) => Math.abs(x2 - x1) < 2 ? "" : `<g stroke="${col}" stroke-width="1.4"><line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}"/><line x1="${x1}" y1="${y - 6}" x2="${x1}" y2="${y + 6}"/><line x1="${x2}" y1="${y - 6}" x2="${x2}" y2="${y + 6}"/></g><text x="${(x1 + x2) / 2}" y="${y - 8}" text-anchor="middle" class="cl-s" fill="${col}">${lab}</text>`;
const clGhost = s => `<g opacity=".28" class="cl-ghost">${s}</g>`;
const lerp = (a, b, t) => a + (b - a) * t;
const HANSRAJ = [[0, 5.4], [15, 12.2], [30, 18.1], [45, 22.2], [60, 27.2]];
const hansraj = a => { a = Math.max(0, Math.min(60, a)); for (let i = 1; i < HANSRAJ.length; i++) if (a <= HANSRAJ[i][0]) { const [x0, y0] = HANSRAJ[i - 1], [x1, y1] = HANSRAJ[i]; return y0 + (y1 - y0) * (a - x0) / (x1 - x0); } return 27.2; };

// Each returns { svg, read: [big, small] } for blend t between typical and this person, plus o (options like the bag weight or toe lift).
const CL_DRAW = {
  head(L, t) { const ang = lerp(3, L.ang, t), a = ang * Math.PI / 180, B = { x: 168, y: 232 }, len = 92, P = { x: B.x + len * Math.sin(a), y: B.y - len * Math.cos(a) }, kg = hansraj(ang), x = kg / 5.4;
    const H = { x: P.x + 30 + 14 * Math.sin(a), y: P.y - 34 }, cm = L.cm != null ? lerp(1, L.cm, t) : Math.tan(a) * 12;
    const vert = [...Array(6)].map((_, i) => { const u = (i + .5) / 6, cx = B.x + (P.x - B.x) * u, cy = B.y + (P.y - B.y) * u; return `<rect x="${(cx - 12).toFixed(1)}" y="${(cy - 6).toFixed(1)}" width="24" height="11" rx="4" fill="${CL.bone}" transform="rotate(${ang.toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})"/>`; }).join("");
    const skull = (c, r, op = 1) => `<g opacity="${op}" transform="rotate(${(r * .5).toFixed(1)} ${c.x.toFixed(1)} ${c.y.toFixed(1)})"><path d="M${c.x - 44},${c.y + 6} C${c.x - 50},${c.y - 46} ${c.x - 8},${c.y - 66} ${c.x + 22},${c.y - 56} C${c.x + 50},${c.y - 46} ${c.x + 52},${c.y - 14} ${c.x + 48},${c.y + 4} L${c.x + 56},${c.y + 20} L${c.x + 46},${c.y + 24} C${c.x + 46},${c.y + 40} ${c.x + 38},${c.y + 52} ${c.x + 18},${c.y + 50} L${c.x - 12},${c.y + 44} C${c.x - 30},${c.y + 40} ${c.x - 42},${c.y + 26} ${c.x - 44},${c.y + 6}Z" fill="url(#clHead)" stroke="${CL.ink}" stroke-opacity=".35"/><circle cx="${c.x + 28}" cy="${c.y - 8}" r="3.5" fill="#3a3326"/></g>`;
    const G = { x: B.x + 30 + 14 * Math.sin(.05), y: B.y - len - 34 };
    const torso = `<path d="M70,272 C70,248 96,236 ${B.x - 24},${B.y + 4} L${B.x + 30},${B.y + 6} C${B.x + 70},${B.y + 12} 300,250 306,272Z" fill="#3a352a" opacity=".85"/><text x="300" y="266" text-anchor="end" class="cl-s">Shoulders</text>`;
    const ms = `<path d="M${P.x - 34},${P.y - 18} C${P.x - 50},${P.y + 30} ${B.x - 40},${B.y - 30} ${B.x - 46},${B.y + 4}" stroke="${CL.eff}" stroke-width="${(3 + x * 1.5).toFixed(1)}" fill="none" stroke-linecap="round" opacity=".95"/>`;
    const svg = `${torso}<line x1="${B.x}" y1="${B.y}" x2="${B.x}" y2="34" stroke="${CL.gold}" stroke-dasharray="5 6" opacity=".6"/><text x="${B.x - 6}" y="30" text-anchor="end" class="cl-s" fill="${CL.gold}">Ideal line</text>
      ${clGhost(skull(G, 3))}${vert}${ms}${skull(H, ang)}${clArrow(H.x + 4, H.y + 4, H.x + 4, H.y + 86, CL.load, 4, "Head weight", H.x + 12, H.y + 70, "start")}
      ${clArrow(B.x - 40, B.y - 50, B.x - 48, B.y - 8, CL.eff, 3, "Neck muscles pull", B.x - 56, B.y - 30, "end")}${clPivot(P.x, P.y + 4, "")}${clDim(B.x, H.x + 4, 22, `${cm.toFixed(1)} cm forward`)}`;
    return { svg, read: [`${x.toFixed(1)}×`, `the weight of your head on your neck muscles (≈ ${Math.round(kg)} kg for an adult)`] }; },
  kyph(L, t) { const k = lerp(36, L.ang, t), bend = (k - 30) / 40, cx = 210, base = 236;
    const sp = (b) => { const tx = cx + 40 * b, ty = 60; return `M${cx},${base} C${cx - 8},${base - 60} ${cx + 4 + 60 * b},${base - 110} ${tx},${ty + 16 * b}`; };
    const lx = cx + 40 * bend + 34, lever = Math.max(.6, 2 + (k - 40) * .18);
    const svg = `${clGhost(`<path d="${sp(.15)}" stroke="${CL.bone}" stroke-width="12" fill="none" stroke-linecap="round"/>`)}<path d="${sp(bend)}" stroke="${CL.bone}" stroke-width="14" fill="none" stroke-linecap="round"/>
      <path d="M${cx + 14 + 40 * bend},${80 + 16 * bend} Q${cx + 70 + 40 * bend},${140} ${cx + 22},${base - 24}" stroke="${CL.load}" stroke-width="3" stroke-dasharray="2 5" fill="none" opacity=".85"/>
      <text x="${cx + 80 + 40 * bend}" y="146" class="cl-s" fill="${CL.load}">Chest muscles: a tight bowstring</text>
      <circle cx="${lx}" cy="${108 + 10 * bend}" r="20" fill="${CL.load}" opacity=".18"/>${clArrow(lx, 110 + 10 * bend, lx, 190, CL.load, 4, "Upper-body weight", lx + 6, 206, "start")}
      ${clArrow(cx - 30, 120, cx - 30, 70, CL.eff, 3 + bend * 4, "Back muscles hold", cx - 36, 60, "end")}${clPivot(cx + 6, 170, "")}${clDim(cx + 6, lx, 250, "lever ahead of the spine")}`;
    return { svg, read: [`${(lever / 2).toFixed(1)}×`, "the effort a typical back needs to hold you upright (estimate)"] }; },
  bag(L, t, o) { const kg = o.bag ?? 5, ang = lerp(0, Math.min(14, L.ang * 2.2), t) * (L.side === "right" ? -1 : 1), a = ang * Math.PI / 180, cx = 200, cy = 110, w = 120;
    const lx = cx - w * Math.cos(a), ly = cy - w * Math.sin(a), rx = cx + w * Math.cos(a), ry = cy + w * Math.sin(a), bagL = L.side !== "right";
    const bx = bagL ? rx : lx, by = bagL ? ry : ly, ex = cx + (bagL ? -1 : 1) * 30 * Math.cos(a), pull = kg * 18 / 5;
    const svg = `${clGhost(`<line x1="${cx - w}" y1="${cy}" x2="${cx + w}" y2="${cy}" stroke="${CL.bone}" stroke-width="10" stroke-linecap="round"/>`)}
      <line x1="${cx}" y1="${cy}" x2="${cx}" y2="246" stroke="${CL.bone}" stroke-width="12" stroke-linecap="round" opacity=".9"/><line x1="${lx}" y1="${ly}" x2="${rx}" y2="${ry}" stroke="${CL.bone}" stroke-width="12" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${cy - 46}" r="28" fill="url(#clHead)" stroke="${CL.ink}" stroke-opacity=".3"/>
      <rect x="${bx - 22}" y="${by + 22}" width="44" height="54" rx="10" fill="${CL.load}" opacity=".9"/><line x1="${bx}" y1="${by}" x2="${bx}" y2="${by + 24}" stroke="${CL.load}" stroke-width="3"/><text x="${bx}" y="${by + 55}" text-anchor="middle" class="cl-b" fill="#160b08">${kg} kg</text>
      ${clArrow(ex, cy + 70, ex, cy + 8, CL.eff, 3 + pull / 8, "Side muscles pull", ex + (bagL ? -8 : 8), cy + 92, bagL ? "end" : "start")}${clPivot(cx, cy, "")}
      ${clDim(cx, bx, 34, "18 cm")}${clDim(Math.min(cx, ex), Math.max(cx, ex), 20, "5 cm", CL.eff)}<text x="14" y="262" class="cl-s">Tilt drawn larger to show it</text>`;
    return { svg, read: [`≈ ${Math.round(pull)} kg`, `pulled by the muscles on the other side to balance a ${kg} kg bag on one shoulder`] }; },
  hip(L, t) { const ang = lerp(0, Math.min(16, L.ang * 2), t), a = -ang * Math.PI / 180, hx = 205, hy = 120, mx = hx + 100, x2 = hx + 170;
    const P = (dx, dy) => [hx + dx * Math.cos(a) - dy * Math.sin(a), hy + dx * Math.sin(a) + dy * Math.cos(a)], [ax, ay] = P(-48, 0), [bx, by] = P(170, 0), [mxx, myy] = P(100, 0), [tx, ty] = P(-42, -8);
    const svg = `${clGhost(`<line x1="${hx - 48}" y1="${hy}" x2="${x2}" y2="${hy}" stroke="${CL.bone}" stroke-width="12" stroke-linecap="round"/>`)}
      <line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="${CL.bone}" stroke-width="14" stroke-linecap="round"/><line x1="${hx}" y1="${hy}" x2="${hx - 16}" y2="248" stroke="${CL.bone}" stroke-width="13" stroke-linecap="round" opacity=".9"/>
      <circle cx="${tx}" cy="${ty}" r="11" fill="none" stroke="${CL.gold}" stroke-width="2.5"/><text x="${tx - 16}" y="${ty - 18}" text-anchor="end" class="cl-s" fill="${CL.gold}">Bony bump: a pulley</text>
      <path d="M${ax + 4},${ay - 30} Q${tx - 18},${ty - 4} ${hx - 30},${hy + 70}" stroke="${CL.eff}" stroke-width="4" fill="none" stroke-linecap="round"/>${clArrow(hx - 36, hy + 40, hx - 30, hy - 10, CL.eff, 4, "Side hip muscles", hx - 46, hy + 58, "end")}
      ${clArrow(mxx, myy, mxx, myy + 92, CL.load, 5, "Body weight", mxx + 8, myy + 104, "start")}${clPivot(hx, hy, "")}${clDim(hx - 48, hx, 34, "1 part", CL.eff)}${clDim(hx, mx, 34, "2 parts")}
      ${ang > .5 ? `<text x="${bx}" y="${by + 26}" text-anchor="end" class="cl-s" fill="${CL.load}">dips ${L.ang.toFixed(1)}°</text>` : ""}`;
    return { svg, read: [t < .5 ? "2×" : `${L.ang.toFixed(1)}°`, t < .5 ? "your body weight: what these muscles balance at every step" : "dip on the other side when these muscles tire"] }; },
  tilt(L, t) { const ang = lerp(10, L.ang, t), a = (ang - 10) * Math.PI / 180, hj = { x: 214, y: 182 };
    const R = (x, y) => { const dx = x - hj.x, dy = y - hj.y; return [hj.x + dx * Math.cos(a) - dy * Math.sin(a), hj.y + dx * Math.sin(a) + dy * Math.cos(a)]; }, f = v => v.toFixed(1), pt = (x, y) => R(x, y).map(f).join(",");
    const asis = R(282, 118), psis = R(150, 104), pul = R(274, 156), sac = R(166, 98);
    const pelvis = `<path d="M${pt(150, 104)} C${pt(176, 76)} ${pt(250, 78)} ${pt(282, 118)} L${pt(276, 158)} C${pt(268, 176)} ${pt(258, 196)} ${pt(250, 214)} L${pt(214, 226)} C${pt(196, 212)} ${pt(176, 196)} ${pt(170, 170)} C${pt(160, 150)} ${pt(150, 130)} ${pt(150, 104)}Z" fill="url(#clHead)" stroke="${CL.ink}" stroke-opacity=".35"/>
      <circle cx="${f(hj.x)}" cy="${f(hj.y)}" r="15" fill="#2a261d" stroke="${CL.bone}" stroke-width="2"/>`;
    const curve = 10 + (ang - 10) * 2.4, vs = [...Array(5)].map((_, i) => { const u = (i + .6) / 5.4, x = sac[0] + 4 - Math.sin(u * Math.PI) * curve * .9 + u * 6, y = sac[1] - 8 - u * 92; return [x, y]; });
    const spine = vs.map(([x, y], i) => `<rect x="${f(x - 17)}" y="${f(y - 8)}" width="34" height="15" rx="5" fill="${CL.bone}" transform="rotate(${f(-(ang - 10) * (1 - i / 5) * .8)} ${f(x)} ${f(y)})"/>`).join("");
    const [l1x, l1y] = vs[3], lt = [226, 236];
    const psoas = `<path d="M${f(l1x + 16)},${f(l1y + 4)} C${f(l1x + 60)},${f(l1y + 30)} ${f(pul[0] - 8)},${f(pul[1] - 40)} ${f(pul[0] + 6)},${f(pul[1])} C${f(pul[0] + 10)},${f(pul[1] + 30)} ${lt[0] + 24},${lt[1] - 14} ${lt[0]},${lt[1]}" stroke="${CL.eff}" stroke-width="${f(5 + (ang - 10) * .3)}" fill="none" stroke-linecap="round" opacity=".95"/>`;
    const svg = `<line x1="${hj.x}" y1="${hj.y}" x2="232" y2="266" stroke="${CL.bone}" stroke-width="16" stroke-linecap="round" opacity=".85"/>${pelvis}${spine}${psoas}
      <circle cx="${f(pul[0] + 6)}" cy="${f(pul[1])}" r="13" fill="none" stroke="${CL.gold}" stroke-width="3"/><text x="${f(pul[0] + 24)}" y="${f(pul[1] + 4)}" class="cl-t" fill="${CL.gold}">Pulley: front of the pelvis</text>
      ${clArrow(l1x + 40, l1y + 18, pul[0] - 14, pul[1] - 34, CL.eff, 3)}<text x="${f(l1x + 40)}" y="${f(l1y - 6)}" class="cl-t" fill="${CL.eff}">Hip flexor (psoas) pulls</text>
      <line x1="${f(psis[0] - 20)}" y1="${f(psis[1])}" x2="${f(asis[0] + 40)}" y2="${f(psis[1])}" stroke="${CL.mute}" stroke-dasharray="4 6"/><line x1="${f(psis[0])}" y1="${f(psis[1])}" x2="${f(asis[0])}" y2="${f(asis[1])}" stroke="${CL.load}" stroke-width="2.5"/>
      <text x="${f(asis[0] + 10)}" y="${f(asis[1] + 26)}" class="cl-t" fill="${CL.load}">tilt ${Math.round(ang)}°</text><text x="${f(vs[1][0] - 26)}" y="${f(vs[1][1] + 4)}" text-anchor="end" class="cl-s">Low back</text><text x="388" y="262" text-anchor="end" class="cl-s">Front →</text>`;
    return { svg, read: [`${Math.round(ang)}°`, t < .5 ? "a typical forward tilt of the pelvis" : "your pelvic tilt: the rope over the pulley pulls the low back into a deeper curve"] }; },
  knee(L, t) { const ang = lerp(1, L.ang, t) * (L.out ? -1 : 1), a = ang * Math.PI / 180, hx = 200, hy = 40, ay = 240, ky = 140, kx = 200 - 100 * Math.tan(a) * 3.2;
    const off = Math.abs(kx - 200), cm = 45 * Math.sin(Math.abs(L.ang) * Math.PI / 180) * t;
    const svg = `${clGhost(`<line x1="${hx}" y1="${hy}" x2="200" y2="${ay}" stroke="${CL.bone}" stroke-width="12"/>`)}<path d="M${hx},${hy} L${kx},${ky} L200,${ay}" stroke="${CL.bone}" stroke-width="14" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${kx}" cy="${ky}" r="13" fill="url(#clHead)" stroke="${CL.ink}" stroke-opacity=".35"/><line x1="200" y1="${ay + 10}" x2="${hx}" y2="${hy - 8}" stroke="${CL.load}" stroke-width="3" stroke-dasharray="7 6"/>
      ${clArrow(206, ay + 14, 206, ay - 30, CL.load, 3, "Body-weight line", 214, ay - 8, "start")}${off > 3 ? `<line x1="${kx}" y1="${ky}" x2="200" y2="${ky}" stroke="${CL.gold}" stroke-width="2"/><circle cx="200" cy="${ky}" r="3" fill="${CL.gold}"/><text x="${L.out ? 188 : 212}" y="${ky + 5}" text-anchor="${L.out ? "end" : "start"}" class="cl-t" fill="${CL.gold}">${cm.toFixed(1)} cm lever</text>` : ""}<text x="14" y="262" class="cl-s">Angle drawn larger to show it</text>
      <rect x="170" y="${ay}" width="60" height="10" rx="5" fill="${CL.mute}"/><text x="${hx}" y="${hy - 14}" text-anchor="middle" class="cl-s">Hip</text><text x="${kx + (L.out ? 22 : -22)}" y="${ky + 22}" text-anchor="${L.out ? "start" : "end"}" class="cl-s">Knee</text>`;
    return { svg, read: [`${cm.toFixed(1)} cm`, `between your knee and the body-weight line: that gap is the lever bending the knee ${L.out ? "outward" : "inward"}`] }; },
  lock(L, t) { const ang = lerp(0, L.ang, t), a = ang * Math.PI / 180, ky = 140, kx = 200 - 100 * Math.tan(a) * 3, cm = 45 * Math.sin(L.ang * Math.PI / 180) * t;
    const svg = `${clGhost(`<line x1="200" y1="40" x2="200" y2="240" stroke="${CL.bone}" stroke-width="12"/>`)}<path d="M200,40 L${kx},${ky} L200,240" stroke="${CL.bone}" stroke-width="14" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${kx}" cy="${ky}" r="13" fill="url(#clHead)" stroke="${CL.ink}" stroke-opacity=".35"/><line x1="220" y1="250" x2="214" y2="30" stroke="${CL.load}" stroke-width="3" stroke-dasharray="7 6"/>
      ${clArrow(226, 250, 222, 200, CL.load, 3, "Body-weight line", 232, 214, "start")}<text x="${kx - 22}" y="${ky + 4}" text-anchor="end" class="cl-s">Knee pushed back</text><text x="240" y="40" class="cl-s">Front</text>
      ${clDim(kx, 218, ky + 32, `${(cm + 1).toFixed(1)} cm`)}<rect x="170" y="240" width="80" height="10" rx="5" fill="${CL.mute}"/>`;
    return { svg, read: [`${(cm + 1).toFixed(1)} cm`, "in front of the knee: the line pushes it back, so ligaments, not muscles, hold you up"] }; },
  foot(L, t, o) { const arch = lerp(34, L.arch, t), lift = o.toe ? 1 : 0, h = (arch - 20) * 3.2 + lift * 18, hx = 100, hy = 210, mx = 290, my = 210, tx = 340;
    const tang = -lift * .6, txe = mx + 50 * Math.cos(tang), tye = my + 50 * Math.sin(tang);
    const svg = `<path d="M${hx - 20},${hy + 6} Q${hx - 26},${hy - 30} ${hx + 10},${hy - 46} Q${(hx + mx) / 2},${hy - 40 - h} ${mx},${my - 22} L${mx + 6},${my}" stroke="${CL.bone}" stroke-width="14" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="${mx}" y1="${my}" x2="${txe}" y2="${tye}" stroke="${CL.bone}" stroke-width="11" stroke-linecap="round"/><circle cx="${mx}" cy="${my - 4}" r="12" fill="none" stroke="${CL.gold}" stroke-width="2.5"/>
      <path d="M${hx - 8},${hy + 4} Q${(hx + mx) / 2},${hy + 8 - h * .35} ${mx - 8},${my + 8} A12,12 0 0 0 ${mx + 10},${my + 6} L${txe - 4},${tye + 6}" stroke="${CL.eff}" stroke-width="4" fill="none"/>
      <text x="${(hx + mx) / 2}" y="${hy + 34}" text-anchor="middle" class="cl-s" fill="${CL.eff}">Plantar fascia: the cable</text><text x="${mx + 14}" y="${my - 24}" class="cl-s" fill="${CL.gold}">Big-toe joint: the drum</text>
      ${clDim(170, 170, 0, "")}<line x1="${(hx + mx) / 2}" y1="${hy}" x2="${(hx + mx) / 2}" y2="${hy - 40 - h * .55}" stroke="${CL.gold}" stroke-dasharray="3 4"/><text x="${(hx + mx) / 2 + 8}" y="${hy - 26 - h * .3}" class="cl-s" fill="${CL.gold}">arch</text>
      <line x1="${hx - 40}" y1="${hy + 14}" x2="${tx + 20}" y2="${hy + 14}" stroke="${CL.mute}" stroke-width="2"/>`;
    return { svg, read: [`${arch.toFixed(1)}%`, o.toe ? "arch height with the toe lifted: the cable winds round the drum and lifts the arch" : t < .5 ? "a typical arch height" : "your arch height: a slack cable lets the arch drop"] }; },
  spine(L, t) { const c = lerp(0, L.ang, t), cx = 200;
    const svg = `<path d="M60,200 Q200,${150 - c * 1.2} 340,200" stroke="${CL.bone}" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M${cx},${150 - c * .6} q${-90},${-10 - c * 3} -150,40 M${cx},${150 - c * .6} q90,${-10 + c * 3} 150,40" stroke="${CL.ink}" stroke-opacity=".3" fill="none" stroke-width="2"/>
      <line x1="80" y1="${140 - c * 2.1}" x2="320" y2="${140 + c * 2.1}" stroke="${CL.gold}" stroke-width="3"/><circle cx="200" cy="140" r="5" fill="${CL.gold}"/>
      <text x="200" y="100" text-anchor="middle" class="cl-s" fill="${CL.gold}">Scoliometer across the back</text><text x="200" y="250" text-anchor="middle" class="cl-s">Bending forward, seen from behind</text>`;
    return { svg, read: [`${c.toFixed(1)}°`, "trunk rotation in forward bending (7° or more: specialist check)"] }; },
};
function clSVG(pr, t, o = {}) { const r = CL_DRAW[pr.lever.kind](pr.lever, t, o);
  return { svg: `<svg viewBox="0 0 400 270" class="clsvg" role="img" aria-label="${esc(pr.cls)}"><defs><radialGradient id="clHead" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#fff7e0"/><stop offset=".55" stop-color="#e7d6b0"/><stop offset="1" stop-color="#8d7a55"/></radialGradient></defs>${r.svg}</svg>`, read: r.read }; }
// Animate a finding's drawing between typical and this person.
const CLV = new Map();
function clMount(host, pr) { const st = { t: 0, to: 1, o: { bag: 5, toe: false }, raf: 0 }; CLV.set(host, st);
  const box = host.querySelector(".clbox"), big = host.querySelector(".clbig b"), sm = host.querySelector(".clbig small");
  const draw = () => { const r = clSVG(pr, st.t, st.o); box.innerHTML = r.svg; big.textContent = r.read[0]; sm.textContent = r.read[1]; };
  st.go = to => { st.to = to; cancelAnimationFrame(st.raf); const t0 = performance.now(), from = st.t, dur = reduced() ? 1 : 1100;
    const step = n => { const u = Math.min(1, (n - t0) / dur), e = u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2; st.t = from + (to - from) * e; draw(); if (u < 1) st.raf = requestAnimationFrame(step); }; st.raf = requestAnimationFrame(step); };
  st.redraw = draw; draw(); return st; }

/* ---------- Full-body 3D scan ---------- */
const C3_REG = {
  neck: { view: [[0, 1500, -10], 520], az: 35, body: ["spine_cervical"], hx: /sternocleidomastoid|scalenus|(third|fourth|fifth|sixth|seventh) cervical vertebra|disk of (fourth|fifth|sixth) cervical/ },
  upper: { view: [[0, 1300, 0], 760], az: 150, body: ["spine_thoracic", "scapula_l", "scapula_r"], hx: /pectoralis major|(fourth|fifth|sixth|seventh|eighth) thoracic vertebra/ },
  shoulder: { view: [[0, 1360, 0], 760], az: 0, body: s => [`deltoid_${s}`, `rotator_cuff_${s}`, `clavicle_${s}`, `scapula_${s}`], hx: /(acromial|clavicular) part of .*deltoid|supraspinatus/ },
  pelvis: { view: [[0, 1000, 0], 700], az: 160, body: s => ["pelvis", `gluteal_${s}`], hx: /gluteus medius|gluteus minimus/ },
  low: { view: [[0, 1020, -20], 640], az: 70, body: ["spine_lumbar", "iliopsoas_l", "iliopsoas_r", "pelvis"], hx: /psoas major|iliacus|(fourth|fifth) lumbar vertebra|disk of (fourth|fifth) lumbar/ },
  knee: { view: [[0, 520, 0], 640], az: 0, body: s => [`patella_${s}`, `quadriceps_${s}`, `femur_${s}`, `lower_leg_${s}`], hx: /vastus medialis|gluteus medius/ },
  kneeBack: { view: [[0, 520, 0], 760], az: 110, body: ["hamstrings_l", "hamstrings_r", "calf_l", "calf_r", "patella_l", "patella_r"], hx: /gastrocnemius|biceps femoris|semitendinosus/ },
  foot: { view: [[0, 120, 40], 520], az: 40, body: ["foot_l", "foot_r", "foot_muscles_l", "foot_muscles_r", "calf_l", "calf_r"], hx: /soleus|gastrocnemius/ },
  spine: { view: [[0, 1150, 0], 1000], az: 180, body: ["spine_thoracic", "spine_lumbar", "ribs_l", "ribs_r"], hx: /thoracic vertebra|lumbar vertebra/ },
};
const c3Side = s => s === "left" ? "l" : s === "right" ? "r" : null;
let C3 = null;
function c3Stop() { if (!C3) return; cancelAnimationFrame(C3.raf); C3.ro?.disconnect(); try { C3.renderer.dispose(); C3.renderer.forceContextLoss?.(); } catch (e) {} C3.renderer.domElement.remove(); C3 = null; }
function c3Ids(pr, byId, det) { const R = C3_REG[pr.reg.replace(/[LR]$/, "")] || C3_REG[pr.reg], s = pr.reg.endsWith("L") ? "l" : pr.reg.endsWith("R") ? "r" : c3Side(pr.side);
  const sides = s ? [s] : ["l", "r"], ids = new Set();
  for (const sd of sides) for (const id of (typeof R.body === "function" ? R.body(sd) : R.body)) if (byId[id]) ids.add(id);
  for (const p of det) { const n = p.n.toLowerCase(); if (!R.hx.test(n)) continue; if (s && /\b(left|right)\b/.test(n) && !new RegExp(`\\b${s === "l" ? "left" : "right"}\\b`).test(n)) continue; ids.add(p.id); }
  return [...ids]; }
async function c3Start(host, probs) {
  c3Stop(); const stage = host.querySelector(".c3stage"), out = host.querySelector(".c3msg"), tok = c3Start.tok = (c3Start.tok || 0) + 1;
  try { await need("three"); } catch (e) { out.textContent = "The 3D body needs an internet connection the first time it opens."; return; }
  let data, det; try { [data, det] = await Promise.all([anatLoad("body"), anatLoad("detail").catch(() => null)]); } catch (e) { out.textContent = "The 3D body could not load."; return; }
  if (!host.isConnected || tok !== c3Start.tok) return;
  c3Stop(); const T = THREE; let renderer;
  try { renderer = new T.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { out.textContent = "This device can't show 3D."; return; }
  out.textContent = ""; renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.outputEncoding = T.sRGBEncoding; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  stage.prepend(renderer.domElement);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, 20, 20000);
  scene.add(new T.HemisphereLight(0xfff6e0, 0x101418, .7));
  const k1 = new T.DirectionalLight(0xfff0d8, 1.1); k1.position.set(-900, 2000, 2400); scene.add(k1);
  const k2 = new T.DirectionalLight(0xffd60a, .55); k2.position.set(1200, 900, -2200); scene.add(k2);
  const k3 = new T.DirectionalLight(0x9fd8ff, .35); k3.position.set(1800, 400, 900); scene.add(k3);
  const root = new T.Group(); scene.add(root); const parts = [], byId = {};
  const mk = (q, kind, n) => { const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.BufferAttribute(q.pos, 3)); geo.setIndex(new T.BufferAttribute(q.idx, 1)); geo.computeVertexNormals(); geo.computeBoundingBox();
    const col = kind === "skin" ? 0xcfe6ff : kind === "bone" || kind === "vertebra" ? 0xf2e8d2 : kind === "disc" ? 0x7cc4f0 : 0xb8392c;
    const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: col, roughness: kind === "skin" ? .35 : .5, metalness: kind === "skin" ? .1 : 0, transparent: true, opacity: 0, depthWrite: false, emissive: new T.Color(0) }));
    root.add(m); const p = { id: q.id, kind, n, m, c: geo.boundingBox.getCenter(new T.Vector3()), base: new T.Color(col), op: 0 }; parts.push(p); byId[q.id] = p; return p; };
  for (const q of data.parts) if (["skin", "bone", "muscle"].includes(q.kind)) mk(q, q.kind);
  const dets = []; for (const q of det?.parts || []) if (["muscle", "vertebra", "disc"].includes(q.g)) dets.push(mk(q, q.g === "muscle" ? "hx" : q.g, q.n));
  // A glowing floor ring and a scan band that sweeps up the body, for the scanner feel.
  const ring = new T.Mesh(new T.RingGeometry(260, 300, 96), new T.MeshBasicMaterial({ color: 0xffd60a, transparent: true, opacity: .35, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 4; scene.add(ring);
  const disc = new T.Mesh(new T.CircleGeometry(300, 96), new T.MeshBasicMaterial({ color: 0xffd60a, transparent: true, opacity: .06, blending: T.AdditiveBlending, depthWrite: false })); disc.rotation.x = -Math.PI / 2; disc.position.y = 3; scene.add(disc);
  const scan = new T.Mesh(new T.CylinderGeometry(270, 270, 14, 96, 1, true), new T.MeshBasicMaterial({ color: 0x7fe0ff, transparent: true, opacity: .16, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false })); scene.add(scan);
  const halos = probs.map(pr => { const h = new T.Mesh(new T.SphereGeometry(1, 32, 20), new T.MeshBasicMaterial({ color: new T.Color(CC_COL[pr.sev]), transparent: true, opacity: .15, blending: T.AdditiveBlending, depthWrite: false })); scene.add(h); return h; });
  const hot = probs.map(pr => { const ids = c3Ids(pr, byId, dets), ps = ids.map(i => byId[i]).filter(Boolean), c = ps.length ? ps.reduce((a, p) => a.add(p.c), new T.Vector3()).divideScalar(ps.length) : new T.Vector3(0, 900, 0);
    for (const p of ps) { p.hot = Math.max(p.hot || 0, pr.sev); p.hcol = new T.Color(CC_COL[pr.sev]); } return { pr, ids, c }; });
  const V = a => new T.Vector3(...a);
  C3 = { renderer, scene, cam, host, parts, byId, hot, halos, az: 20, azTo: null, el: 6, at: V([0, 880, 0]), atTo: V([0, 880, 0]), h: 1950, hTo: 1950, raf: 0, visible: true, t0: performance.now(), sel: -1, tour: true, tourT: 0 };
  const lab = host.querySelector(".c3tags");
  lab.innerHTML = hot.map((h, i) => `<button class="c3tag s${h.pr.sev}" data-act="c3Pick" data-i="${i}"><i></i><b>${esc(h.pr.area)}</b><span>${esc(h.pr.val)}</span></button>`).join("");
  const resize = () => { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  C3.ro = new ResizeObserver(resize); C3.ro.observe(stage); resize();
  const cv = renderer.domElement, fingers = new Map(); let drag = null, pinch = null; const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  cv.addEventListener("pointerdown", e => { C3.tour = false; C3.azTo = null; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); cv.setPointerCapture(e.pointerId);
    if (fingers.size === 2) { drag = null; pinch = { d: gap(), h: C3.hTo }; } else drag = { x: e.clientX, y: e.clientY, az: C3.az, el: C3.el }; });
  cv.addEventListener("pointermove", e => { if (!C3 || !fingers.has(e.pointerId)) return; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && fingers.size === 2) { C3.hTo = C3.h = Math.max(240, Math.min(2400, pinch.h * pinch.d / Math.max(20, gap()))); return; }
    if (drag) { C3.az = drag.az - (e.clientX - drag.x) * .45; C3.el = Math.max(-40, Math.min(60, drag.el + (e.clientY - drag.y) * .3)); } });
  const up = e => { fingers.delete(e.pointerId); drag = null; if (fingers.size < 2) pinch = null; }; cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  cv.addEventListener("wheel", e => { e.preventDefault(); C3.tour = false; C3.hTo = C3.h = Math.max(240, Math.min(2400, C3.h * (e.deltaY > 0 ? 1.1 : .91))); }, { passive: false });
  const v3 = new T.Vector3(), sm = (a, b, k) => a + (b - a) * k;
  const frame = t => {
    if (!C3 || C3.renderer !== renderer) return; if (!host.isConnected) return c3Stop(); C3.raf = requestAnimationFrame(frame); if (!C3.visible) return;
    const s = (t - C3.t0) / 1000, dt = Math.min(.25, (t - (C3.tl || t)) / 1000), k = 1 - Math.exp(-dt * 4); C3.tl = t;
    // Guided tour: the whole body first, then each finding in turn.
    if (C3.tour) { C3.tourT += dt; const n = hot.length, slot = 4.2, i = Math.floor(C3.tourT / slot) - 1; if (C3.tourT > slot * (n + 1)) { C3.tour = false; c3Pick(-1); } else if (i !== C3.sel) c3Pick(i, true); }
    if (C3.azTo != null) { const d = ((C3.azTo - C3.az + 540) % 360) - 180; C3.az += d * k; if (Math.abs(d) < .3) C3.azTo = null; } else if (C3.sel < 0) C3.az += 7 * dt;
    C3.at.lerp(C3.atTo, k); C3.h = sm(C3.h, C3.hTo, k);
    const pulse = .5 + .5 * Math.sin(s * 3.2), focus = C3.sel >= 0 ? new Set(hot[C3.sel].ids) : null;
    for (const p of parts) { const m = p.m.material, isHot = p.hot && (!focus || focus.has(p.id));
      let want = p.kind === "skin" ? (focus ? .07 : .13) : p.kind === "bone" ? (focus ? .28 : .5) : p.kind === "vertebra" || p.kind === "disc" ? (isHot ? 1 : 0) : isHot ? .96 : p.kind === "muscle" && !focus ? .05 : 0;
      if (Math.abs(p.op - want) > .003) { p.op = sm(p.op, want, k * 1.5); if (Math.abs(p.op - want) < .01) p.op = want; m.opacity = p.op; m.transparent = p.op < 1; m.depthWrite = p.op >= 1; }
      p.m.visible = p.op > .01;
      if (isHot) { m.color.copy(p.hcol).lerp(new T.Color(0xffffff), .12); m.emissive.copy(p.hcol); m.emissiveIntensity = .25 + .6 * pulse; } else { m.color.copy(p.base); m.emissiveIntensity = 0; }
    }
    hot.forEach((h, i) => { const on = C3.sel < 0 || C3.sel === i; halos[i].visible = on; halos[i].position.copy(h.c); halos[i].scale.setScalar((C3.sel === i ? 70 : 55) * (1 + .45 * pulse)); halos[i].material.opacity = .05 + .14 * (1 - pulse); });
    const sy = (s * 380) % 2100 - 100; scan.position.y = sy; scan.material.opacity = .14 * Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, sy / 1900)))); ring.material.opacity = .25 + .15 * pulse;
    const W = stage.clientWidth, H = stage.clientHeight, fov = cam.fov * Math.PI / 360, d = Math.max(C3.h / 2 / Math.tan(fov), C3.h * .5 / 2 / Math.tan(fov) / Math.max(.3, cam.aspect)) * 1.05;
    const az = C3.az * Math.PI / 180, el = C3.el * Math.PI / 180;
    cam.position.set(C3.at.x + d * Math.sin(az) * Math.cos(el), C3.at.y + d * Math.sin(el), C3.at.z + d * Math.cos(az) * Math.cos(el)); cam.near = d / 20; cam.far = d * 6; cam.updateProjectionMatrix(); cam.lookAt(C3.at);
    renderer.render(scene, cam);
    const spots = [];
    [...lab.children].forEach((el2, i) => { v3.copy(hot[i].c).project(cam); if (v3.z > 1 || (C3.sel >= 0 && C3.sel !== i)) { el2.style.opacity = C3.sel >= 0 && C3.sel !== i ? "0" : "0"; return; } el2.style.opacity = "1"; spots.push({ el: el2, x: (v3.x * .5 + .5) * W, y: (-v3.y * .5 + .5) * H }); });
    spots.sort((a, b) => a.y - b.y); spots.forEach((q, i) => { for (let j = 0; j < i; j++) { const r = spots[j]; if (Math.abs(q.y - r.y) < 34 && Math.abs(q.x - r.x) < 150) q.y = r.y + 34; } const right = q.x < W / 2; q.el.classList.toggle("lft", !right); q.el.style.transform = `translate(${Math.round(q.x)}px, ${Math.round(q.y)}px) translate(${right ? "18px" : "calc(-100% - 18px)"}, -50%)`; });
  };
  C3.raf = requestAnimationFrame(frame);
}
function c3Pick(i, fromTour) { if (!C3) return; if (!fromTour) C3.tour = false; C3.sel = i; const host = C3.host;
  host.querySelectorAll(".c3chips button").forEach((b, j) => b.setAttribute("aria-pressed", j === i + 1));
  const cap = host.querySelector(".c3cap");
  if (i < 0) { C3.atTo.set(0, 880, 0); C3.hTo = 1950; C3.azTo = 20; if (cap) cap.innerHTML = C3.hot.length ? `<b>${C3.hot.length} area${C3.hot.length > 1 ? "s" : ""} to look after</b><span>Tap a glowing area, or swipe on for each explanation.</span>` : `<b>Everything measured is in a typical range</b>`; return; }
  const h = C3.hot[i], R = C3_REG[h.pr.reg.replace(/[LR]$/, "")] || C3_REG[h.pr.reg]; C3.atTo.set(h.c.x * .6, h.c.y, h.c.z * .4); C3.hTo = R.view[1]; C3.azTo = (R.az ?? 0) * (h.c.x > 40 ? -1 : 1); C3.el = 6;
  if (cap) cap.innerHTML = `<b>${esc(h.pr.title)}</b><span>${esc(h.pr.val)} ${esc(h.pr.valSub)} · ${esc(h.pr.norm)}${h.pr.est ? " · estimated" : ""}</span>`; hz("tap"); }

/* ---------- The deck ---------- */
const CC_IC = { eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6", clock: "M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 7v5l3 2", bed: "M3 18V7M3 13h18v5M7 13V9h6a4 4 0 0 1 4 4", chair: "M6 3v9h11M6 12v9M17 12v9M9 12V6", bag: "M7 8V6a5 5 0 0 1 10 0v2M5 8h14l-1 13H6z",
  mirror: "M12 2a6 8 0 1 0 0 16 6 8 0 1 0 0-16M12 18v4M8 22h8", phone: "M8 2h8a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2", feet: "M8 3c2 0 3 3 3 6s-1 5-3 5-3-2-3-5 1-6 3-6zM16 9c2 0 3 3 3 6s-1 5-3 5-3-2-3-5 1-6 3-6z",
  walk: "M13 4a2 2 0 1 0 0 .1M10 21l2-6 3 3v3M9 12l3-4 3 3h3M12 8l-3 1-2 4", shoe: "M3 16l1-8h5l2 3 8 2a2 2 0 0 1 2 2v1H3z", doc: "M6 2h9l4 4v16H6zM14 2v5h5M9 13h6M9 17h6" };
function ccSlides(p, d) {
  const c = campOf(p), S = [], age = +p.age || 0, probs = d.probs, first = (p.name || "").trim(), score = d.post ? +d.post.values.score : null, gscore = d.gait ? +d.gait.values.score : null;
  const head = (k, h, sub) => `<div class="chead2"><span class="ckick">${esc(k)}</span><h2>${esc(h)}</h2>${sub ? `<p>${esc(sub)}</p>` : ""}</div>`;
  S.push({ id: "ccover", html: `<div class="cccover"><div class="ccglow" aria-hidden="true"></div>${RP_MARK("rpmark ccmark")}<span class="ckick">${esc(c?.name || db.settings.clinic || "MotionPlus")}${c?.type ? ` · ${esc(c.type)}` : ""}</span>
    <h1>Your body,<br><em>explained</em></h1><p>A 3D look at how you stand and move today, and what keeps you moving well.</p>
    <div class="ccstats">${score != null ? `<div><b>${Math.round(score)}</b><small>Posture score</small></div>` : ""}${gscore != null ? `<div><b>${Math.round(gscore)}</b><small>Walking score</small></div>` : ""}<div><b>${probs.length + d.tf.length}</b><small>${probs.length + d.tf.length === 1 ? "Area to look after" : "Areas to look after"}</small></div></div>
    <span class="cswipe">${esc(p.code)} · ${fmt(today())} · Swipe to begin</span></div>`,
    say: `Welcome. This is a 3D look at how you stand and move today${probs.length ? `. We found ${probs.length} area${probs.length > 1 ? "s" : ""} to look after, and we will show you why each one happens and how to prevent it` : ", and everything we measured is in a typical range"}.` });
  S.push({ id: "cscan", html: `<div class="c3"><div class="c3stage"><div class="c3tags"></div><p class="c3msg">Preparing your body scan…</p><div class="c3cap" aria-live="polite"></div></div>
    <div class="c3chips" role="group" aria-label="Show an area"><button class="fchip" data-act="c3Pick" data-i="-1" aria-pressed="true">Whole body</button>${[...probs, ...d.tf].map((x, i) => `<button class="fchip s${x.sev}" data-act="c3Pick" data-i="${i}" aria-pressed="false"><i></i>${esc(x.area)}</button>`).join("")}</div>
    <div class="c3legend"><span><i class="s2"></i>Needs attention</span><span><i class="s1"></i>Mild</span>${d.ok.length ? `<span class="c3ok"><i class="s0"></i>Looking good: ${esc(d.ok.join(", "))}</span>` : ""}</div>
    <p class="ancredit">${esc(NEURO_CREDIT)}. A reference body, not your own scan.</p></div>`,
    say: probs.length ? `This is your body scan. The glowing areas are where we found something: ${probs.map(x => x.area).join(", ")}. Red needs attention, amber is mild.` : "This is your body scan. Everything we measured is in a typical range." });
  probs.forEach((pr, i) => {
    S.push({ id: "cp" + i, pr, html: `<div class="ccp">
      <div class="ccphead"><span class="ckick">Finding ${i + 1} of ${probs.length} · ${esc(pr.area)}</span><h2>${esc(pr.title)}</h2>
        <div class="ccmet s${pr.sev}"><b>${pr.est ? "≈ " : ""}${esc(pr.val)}</b><span>${esc(pr.valSub)}</span><small>${esc(pr.norm)}${pr.est ? " · estimated, a point was hidden by clothing" : ""}</small><em>${pr.sev === 2 ? "Needs attention" : "Mild"}</em></div></div>
      <div class="ccgrid">
        <section class="cllab"><div class="clhead"><span>${esc(pr.cls)}</span><div class="segc" role="group" aria-label="Compare"><button data-act="clMode" data-v="0" aria-pressed="false">Typical</button><button data-act="clMode" data-v="1" aria-pressed="true">You</button></div></div>
          <div class="clbox"></div><div class="clbig"><b></b><small></small></div>
          ${pr.lever.kind === "bag" ? `<label class="lvs clbag"><span>Bag 2 kg</span><input type="range" min="2" max="10" step="1" value="5" aria-label="Bag weight in kilograms"><span>10 kg</span></label>` : ""}
          ${pr.lever.kind === "foot" ? `<div class="segc" role="group" aria-label="Toe"><button data-act="clToe" data-v="0" aria-pressed="true">Standing</button><button data-act="clToe" data-v="1" aria-pressed="false">Lift the big toe</button></div>` : ""}
          <dl class="lvkey"><div><dt class="k-f">Pivot</dt></div><div><dt class="k-e">Muscle effort</dt></div><div><dt class="k-l">Load</dt></div></dl></section>
        <section class="ccwhy"><p class="ccfact"><b>Did you know?</b>${esc(ccEdu(pr).fact)}</p><h3>Why it happens</h3><ol class="ccflow">${pr.why.map((w, j) => `<li style="--i:${j}"><span>${j + 1}</span>${esc(w)}</li>`).join("")}</ol>
          <h3>How to prevent it</h3><div class="ccprev">${pr.prevent.map(([ic, t], j) => `<div style="--i:${j}">${icon(CC_IC[ic] || CC_IC.clock)}<span>${esc(t)}</span></div>`).join("")}</div>
          <p class="ccmove"><b>One simple move</b>${esc(pr.move)}</p></section></div></div>`,
      say: `${pr.title}: ${pr.val} ${pr.valSub}. ${pr.norm}. Did you know? ${ccEdu(pr).fact} Why it happens: ${pr.why.join(". ")}. To prevent it: ${pr.prevent.map(x => x[1]).join(". ")}.` }); });
  const myths = [...new Map(probs.map(x => { const m = ccEdu(x).myth; return [m[0], m]; })).values(), ...CC_MYTH_ANY].slice(0, 3);
  if (d.tests) { const all = d.tf, done = campTestFlags(d.tests.values || {}, p).done;
    S.push({ id: "ctests", html: `${head("Hands-on tests", all.length ? "What the physio tests showed" : "Your physio tests were all clear")}<p class="cmuted">${done} test${done === 1 ? "" : "s"} done today${all.length ? `, ${done - all.length} clear` : ""}.</p>
      ${all.length ? `<div class="cctests">${all.map((x, i) => `<div class="s${x.sev}" style="--i:${i}"><em>${esc(x.area)}</em><b>${esc(x.title)}</b><span>${esc(x.val)}</span><p>${esc(x.norm)}</p></div>`).join("")}</div>` : ""}
      ${d.tests.values?.notes ? `<p class="ctake">${icon(TAKE_IC)}<span>${esc(d.tests.values.notes)}</span></p>` : ""}`,
      say: all.length ? `What the physio tests showed: ${all.map(x => `${x.title}, ${x.val}. ${x.norm}`).join(" ")}` : "Your physio tests were all clear." }); }
  S.push({ id: "cmyth", html: `${head("Myth or fact?", "What people often believe")}<p class="cmuted">Tap each card to see the truth.</p>
    <div class="ccmyths">${myths.map(([m, f], i) => `<button class="ccmyth" style="--i:${i}" data-act="ccMyth" aria-pressed="false"><span class="ccm-f"><em>Myth</em><b>${esc(m)}</b><small>Tap to see the fact</small></span><span class="ccm-b"><em>Fact</em><b>${esc(f)}</b></span></button>`).join("")}</div>`,
    say: myths.map(([m, f]) => `Myth: ${m}. Fact: ${f}`).join(" ") });
  const rules = probs.length ? [...new Map(probs.map(x => [ccEdu(x).rule[0], ccEdu(x).rule])).values()].slice(0, 3) : [["Keep moving", "Walk, play and stretch every day"], ["Change position often", "Every 30 minutes"], ["Carry loads evenly", "Both hands, both straps"]];
  S.push({ id: "chome", html: `${head("Take home", probs.length ? `${rules.length} things to remember` : "Keep doing what you're doing")}
    <ol class="ccrules">${rules.map(([r, sub], i) => `<li style="--i:${i}"><span>${i + 1}</span><b>${esc(r)}</b><small>${esc(sub)}</small></li>`).join("")}</ol>
    ${d.ok.length ? `<div class="ccokrow">${icon("M5 12l4 4 10-10")}<span>Looking good today: ${esc(d.ok.join(", "))}</span></div>` : ""}
    <p class="ctake">${icon(TAKE_IC)}<span>Small habits, every day, change how your body carries load.</span></p>`,
    say: `Three things to remember: ${rules.map(r => r[0]).join(". ")}. Small habits every day change how your body carries load.` });
  S.push({ id: "cdoc", html: `${head("Look after yourself", "When to see a doctor")}<p class="cmuted">Posture and walking problems are usually not serious. See a doctor soon if you notice any of these:</p>
    <ul class="ccdoc">${CC_DOC.map((x, i) => `<li style="--i:${i}" class="${i === CC_DOC.length - 1 ? "urg" : ""}">${icon("M12 8v5M12 16.5v.5M10.3 3.6 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.6a2 2 0 0 0-3.4 0z")}<span>${esc(x)}</span></li>`).join("")}</ul>
    <div class="cnext"><button class="primary" data-act="pdfPatient" data-id="${p.id}">PDF report</button><button class="ghost" data-act="cExit">Close</button></div>`,
    say: `See a doctor soon if you notice: ${CC_DOC.join(". ")}.` });
  return S;
}
// Called from the consultation room when each slide is shown.
function ccShow(slide, host) {
  if (slide.id === "cscan") { if (!C3 || C3.host !== host) c3Start(host, [...(CC.cache[CS.pid]?.probs || []), ...(CC.cache[CS.pid]?.tf || [])]); else C3.visible = true; } else if (C3) C3.visible = false;
  if (slide.pr) { let st = CLV.get(host); if (!st || !host.isConnected) st = clMount(host, slide.pr); st.t = 0; st.redraw(); host.querySelectorAll("[data-act=clMode]").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === "1")); setTimeout(() => st.go(1), reduced() ? 0 : 450);
    const r = host.querySelector(".clbag input"); if (r && !r.dataset.on) { r.dataset.on = 1; r.addEventListener("input", e => { st.o.bag = +e.target.value; st.redraw(); }); } }
}
const CC_ACT = {
  ccMyth: (d, b) => { b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true"); hz("tap"); },
  cFull: () => { const el = document.documentElement; if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); else el.requestFullscreen?.().then(() => CS.fs = true).catch(() => toast("This browser can't go full screen. Use the projector's own full-screen key.")); },
  c3Pick: d => c3Pick(+d.i),
  clMode: (d, b) => { const host = b.closest(".cslide"), st = CLV.get(host); if (!st) return; b.parentElement.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); st.go(+d.v); hz("tap"); },
  clToe: (d, b) => { const host = b.closest(".cslide"), st = CLV.get(host); if (!st) return; b.parentElement.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); st.o.toe = d.v === "1"; st.go(st.to); hz("tap"); },
};

/* ---------- Camp mode ----------
   For screening camps outside the clinic. The app narrows to what a camp needs: camp patients, posture and gait
   analysis, reports and the consultation room. Camp patients are kept apart from clinic patients.
   One camp PIN, set the same on every phone at the camp, opens camp mode, is needed to leave it, and locks the QR
   codes that pass a patient from the assessing phone to the explaining phone. Nothing goes over the internet. */
const CAMP_TYPES = ["School screening", "Corporate wellness", "Sports", "Senior citizens", "Community health", "Women's health", "Other"];
let campPin = null, campMsg = "", campTick = 0, campCam = null, campParts = { sid: "", got: {} }, campBad = "", campDet = null;
function campList() { return db.camps || (db.camps = []); }
function curCamp() { return db.settings && db.settings.camp ? campList().find(c => c.id === db.settings.camp) : null; }
function campOn() { return !locked && !!curCamp(); }
function campOf(p) { return p && p.camp ? campList().find(c => c.id === p.camp) || null : null; }
// Clinic screens hide camp patients; camp screens show only this camp's patients.
function inScope(p) { return campOn() ? p.camp === db.settings.camp : !campOf(p); }
async function campHash(pin, salt) { const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: unb64(salt), iterations: 150000, hash: "SHA-256" }, base, 256))); }
const campPinIn = id => `<input id="${id}" type="password" inputmode="numeric" autocomplete="off" maxlength="8">`;

// Camp screens take over the home, settings and library screens while camp mode is on.
const campRender0 = render;
render = function () {
  const on = campOn(); document.body.classList.toggle("campmode", on);
  if (view.name !== "campRecv") campStopCam(); if (view.name !== "campSend") clearInterval(campTick);
  if (on && view.name !== "lock") {
    if (!campPin && view.name !== "campLock") view = { name: "campLock", args: [] };
    else if (campPin && ["today", "welcome", "settings", "library", "campSetup", "builder", "campLock"].includes(view.name)) view = { name: "camp", args: [] };
  }
  campRender0();
};
const campPatient0 = VIEWS.patient;
VIEWS.patient = id => { campPatient0(id); const p = P(id); if (!campOn() || !p) return; const n = db.assessments.filter(a => a.pid === id).length;
  chrome(null, `<button data-act="campSend" data-id="${id}" ${n ? "" : "disabled"}>Send by QR</button><button class="primary wide" data-act="consult" data-pid="${id}" ${n ? "" : "disabled"}>Consultation room</button>`);
  const h = $("#app header h1"); if (h) h.insertAdjacentHTML("afterend", `<span class="camptag">Camp</span>`); };

VIEWS.camp = () => {
  const c = curCamp(); if (!c) return go("today"); chrome("today");
  const ps = db.patients.filter(p => p.camp === c.id), ids = new Set(ps.map(p => p.id)), as = db.assessments.filter(a => ids.has(a.pid));
  $("#app").innerHTML = `
  <header class="thead">${RP_MARK("rpmark hm")}<div class="grow"><div class="psub"><span class="camptag">Screening camp</span> ${esc(c.type)} · ${fmt(c.date)}</div><h1>${esc(c.name)}</h1></div>${pinKey ? `<button class="ghost headlock" data-act="lockNow" aria-label="Lock the app">${LOCK_IC}</button>` : ""}</header>
  <div class="stack">
    <div class="stats"><div class="stat">${cnum(ps.length)}<span>Patients</span></div><div class="stat">${cnum(as.filter(a => a.tid === "posture").length)}<span>Posture</span></div><div class="stat">${cnum(as.filter(a => a.tid === "gait").length)}<span>Gait</span></div></div>
    <div class="campgo">
      <button class="primary" data-act="newPatient"><b>+ New camp patient</b><small>Code ${esc(nextCodePreview())}</small></button>
      <button data-act="campRecvGo">${CAMP_QR_IC}<b>Receive by QR</b><small>From another camp phone</small></button>
    </div>
    <input id="q" type="search" placeholder="Search ${ps.length} camp patients" value="${esc(q)}" aria-label="Search camp patients">
    <div class="stack" id="plist"></div>
    <p class="note">This phone shows only camp tools. Assess with Posture or Gait, then tap Send by QR on the patient so the explaining phone receives the results for the consultation room.</p>
    <div class="danger"><button class="link-danger" data-act="campEnd">End camp mode</button></div>
  </div>`;
  listPatients();
};
const CAMP_QR_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="3.5" width="6" height="6" rx="1"/><rect x="14.5" y="3.5" width="6" height="6" rx="1"/><rect x="3.5" y="14.5" width="6" height="6" rx="1"/><path d="M14.5 14.5h2.5v2.5M20.5 14.5v6h-6M17 20.5v-1"/></svg>';
const CAMP_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 3 20h18L12 3z"/><path d="M12 3v17M9 20l3-6 3 6"/></svg>';

VIEWS.campSetup = () => {
  chrome(null, `<button class="primary wide" data-act="campStart">Start camp mode</button>`);
  $("#app").innerHTML = `
  <header>${back("tab", 'data-tab="settings"')}<h1>New screening camp</h1></header>
  <form class="stack" onsubmit="return false">
    <p class="note">Camp mode keeps only camp patients, posture and gait analysis, reports and the consultation room. Clinic patients stay on this phone but are hidden until camp mode ends.</p>
    <div class="field"><label class="label" for="cname">Camp name</label><input id="cname" autocomplete="off" placeholder="e.g. St Mary's School, Hyderabad" maxlength="60"></div>
    <div class="field"><label class="label" for="ctype">Type of camp</label><select id="ctype">${CAMP_TYPES.map(t => `<option>${t}</option>`).join("")}</select></div>
    <div class="row2"><div class="field"><label class="label" for="cdate">Date</label><input id="cdate" type="date" value="${today()}"></div>
      <div class="field"><label class="label" for="cpre">Patient code prefix</label><input id="cpre" value="CAMP" maxlength="10" autocomplete="off"></div></div>
    <div class="row2"><div class="field"><label class="label" for="cpin1">Camp PIN (6 to 8 digits)</label>${campPinIn("cpin1")}</div>
      <div class="field"><label class="label" for="cpin2">Repeat camp PIN</label>${campPinIn("cpin2")}</div></div>
    <p class="note">Set the same camp PIN on every phone at this camp. It opens camp mode, is needed to leave it, and locks the QR codes that pass patients between phones. Give each phone a different code prefix (for example CAMP-A and CAMP-B) so codes never clash.</p>
  </form>`;
};

VIEWS.campLock = () => {
  const c = curCamp(); chrome(null);
  $("#app").innerHTML = `<div class="lock">${RP_MARK("rpmark lockmark")}<div><span class="camptag">Screening camp</span></div><h1>${esc(c?.name || "Camp")}</h1>
    <p class="note">Enter the camp PIN to open camp mode on this phone.</p>
    <form id="camplockform" onsubmit="return false"><label class="label" for="cpinin">Camp PIN</label>${campPinIn("cpinin")}
    <p class="err" role="alert">${esc(campMsg)}</p><button class="primary" type="button" data-act="campUnlock">Open camp</button></form>
    <button class="link-danger" data-act="campForgot">Forgot the camp PIN?</button></div>`;
  setTimeout(() => $("#cpinin")?.focus(), 50);
};

// ---------- QR handoff ----------
function qrSVG(text) { const q = qrcode(0, "L"); q.addData(text, "Byte"); q.make(); const n = q.getModuleCount(); let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`; }
async function campPack(p) {
  const c = curCamp(), as = db.assessments.filter(a => a.pid === p.id);
  const json = new TextEncoder().encode(JSON.stringify({ app: "MotionPlus Camp", v: 1, camp: { name: c.name, type: c.type, date: c.date }, patient: p, assessments: as }));
  let body = json, z = 0;
  if (window.CompressionStream) { try { body = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()); z = 1; } catch (e) {} }
  const plain = new Uint8Array(body.length + 1); plain[0] = z; plain.set(body, 1);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyFrom(campPin, salt), plain));
  const all = new Uint8Array(28 + ct.length); all.set(salt); all.set(iv, 16); all.set(ct, 28);
  const s = b64(all), sid = Math.random().toString(36).slice(2, 7), size = 650, n = Math.ceil(s.length / size);
  return Array.from({ length: n }, (_, i) => `MPC1|${sid}|${i + 1}|${n}|${s.slice(i * size, (i + 1) * size)}`);
}
async function campOpen(s) {
  const u = unb64(s), pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(16, 28) }, await keyFrom(campPin, u.slice(0, 16)), u.slice(28)));
  let body = pt.slice(1); if (pt[0] === 1) body = new Uint8Array(await new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
  return JSON.parse(new TextDecoder().decode(body));
}
VIEWS.campSend = id => {
  const p = P(id); if (!p) return go("camp"); chrome(null);
  $("#app").innerHTML = `<header>${back("patient", `data-id="${id}"`)}<h1>Send ${esc(p.code)}</h1></header>
  <div class="stack"><div class="qrbox" id="qrbox"><div class="empty">Locking the results with the camp PIN…</div></div>
    <p class="qrstep" id="qrnote" aria-live="polite"></p>
    <p class="note">On the explaining phone, open the camp home and tap Receive by QR, then point it at this screen. Both phones need the same camp PIN. Turn the screen brightness up if it struggles.</p></div>`;
  campPack(p).then(parts => { let i = 0; const show = () => { const el = $("#qrbox"); if (!el || view.name !== "campSend") return clearInterval(campTick);
      el.innerHTML = qrSVG(parts[i]); $("#qrnote").textContent = parts.length > 1 ? `Code ${i + 1} of ${parts.length}. The codes change by themselves; keep the phones steady.` : "Ready to scan."; i = (i + 1) % parts.length; };
    clearInterval(campTick); show(); if (parts.length > 1) campTick = setInterval(show, 1100); })
    .catch(() => { const el = $("#qrbox"); if (el) el.innerHTML = `<div class="empty">The code couldn't be made on this phone.</div>`; });
};
function campStopCam() { if (campCam) { campCam.getTracks().forEach(t => t.stop()); campCam = null; } }
VIEWS.campRecv = () => {
  chrome(null); campParts = { sid: "", got: {} };
  $("#app").innerHTML = `<header>${back("tab", 'data-tab="today"')}<h1>Receive by QR</h1></header>
  <div class="stack"><div class="qrcam"><video id="qrv" playsinline muted></video><i class="qrframe" aria-hidden="true"></i></div>
    <p class="qrstep" id="qrstat" aria-live="polite">Point the camera at the code on the other phone.</p>
    <label class="filebtn">${CAMP_QR_IC}<span>Take a photo of the code instead</span><input type="file" id="qrphoto" accept="image/*" capture="environment"></label>
    <p class="note">The patient is added to this camp. If the code shows "Code 1 of 3", keep pointing until all parts are read.</p></div>`;
  campCamStart();
};
async function campCamStart() {
  try { const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    if (view.name !== "campRecv") { st.getTracks().forEach(t => t.stop()); return; }
    campCam = st; const v = $("#qrv"); v.srcObject = st; await v.play(); campScanLoop(v); }
  catch (e) { const s = $("#qrstat"); if (s) s.textContent = "The camera isn't available here. Use Take a photo of the code instead."; }
}
async function qrRead(src, w, h) {
  if (campDet === null && "BarcodeDetector" in window) { campDet = false; try { if ((await BarcodeDetector.getSupportedFormats()).includes("qr_code")) campDet = new BarcodeDetector({ formats: ["qr_code"] }); } catch (e) {} }
  if (campDet) { try { const r = await campDet.detect(src); if (r[0]) return r[0].rawValue; } catch (e) {} }
  if (!window.jsQR || !w) return null;
  const c = qrRead.c || (qrRead.c = document.createElement("canvas")), k = Math.min(1, 900 / Math.max(w, h)); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(src, 0, 0, c.width, c.height);
  const r = jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "dontInvert" }); return r ? r.data : null;
}
async function campScanLoop(v) { while (campCam && view.name === "campRecv") { if (v.videoWidth) { const t = await qrRead(v, v.videoWidth, v.videoHeight); if (t && await campPart(t)) return; } await new Promise(r => setTimeout(r, 160)); } }
async function campPart(t) {
  const st = $("#qrstat"), say = m => { if (st) st.textContent = m; }, m = /^MPC1\|(\w{1,8})\|(\d{1,3})\|(\d{1,3})\|([A-Za-z0-9+/=]+)$/.exec(t);
  if (!m) { say("That isn't a MotionPlus camp code."); return false; }
  const [, sid, i, n, d] = m; if (sid === campBad) return false;
  if (campParts.sid !== sid) campParts = { sid, n: +n, got: {} };
  if (!campParts.got[i]) { campParts.got[i] = d; hz("tick"); }
  const k = Object.keys(campParts.got).length;
  if (k < campParts.n) { say(`Got ${k} of ${campParts.n} codes. Keep pointing at the screen.`); return false; }
  const s = Array.from({ length: campParts.n }, (_, j) => campParts.got[j + 1]).join(""); campParts = { sid: "", got: {} };
  try { const data = await campOpen(s); campStopCam(); campImport(data); return true; }
  catch (e) { campBad = sid; say("This code was locked with a different camp PIN. Check both phones use the same camp PIN."); hz("warn"); return false; }
}
function campImport(data) {
  if (!data || data.app !== "MotionPlus Camp") throw new Error("not camp");
  const cp = cleanPatient(data.patient, false); if (!cp) throw new Error("bad patient");
  const cid = db.settings.camp; let p = db.patients.find(x => x.code === cp.code && x.camp === cid), added = 0;
  if (!p) { p = { ...cp, id: uid(), created: Date.now(), camp: cid }; delete p.ex; db.patients.unshift(p); }
  else for (const k of ["age", "sex", "dx", "notes", "rehab", "goals", "consent"]) if (cp[k] != null && cp[k] !== "") p[k] = cp[k];
  const have = new Set(db.assessments.map(a => a.id));
  for (const raw of Array.isArray(data.assessments) ? data.assessments : []) { const a = cleanAssessment(raw && { ...raw, pid: p.id });
    if (a && !have.has(a.id) && (a.tpl || TPLMAP[a.tid])) { db.assessments.push(a); added++; } }
  save(); hz("success"); go("patient", p.id);
  toast(added ? `Received ${p.code} with ${added} result${added > 1 ? "s" : ""}. Open the consultation room to explain them.` : `${p.code} is already up to date on this phone.`);
}
document.addEventListener("change", async e => {
  if (e.target.id !== "qrphoto" || !e.target.files?.[0]) return;
  try { const bmp = await createImageBitmap(e.target.files[0]), t = await qrRead(bmp, bmp.width, bmp.height);
    if (!t) { $("#qrstat").textContent = "No code found in that photo. Hold the phone closer and steady, then try again."; return; }
    campBad = ""; await campPart(t); }
  catch (err) { $("#qrstat").textContent = "That photo couldn't be read. Try again."; }
  e.target.value = "";
});
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "cpinin") { e.preventDefault(); ACT.campUnlock(); } if (e.key === "Enter" && e.target.id === "cpinx") { e.preventDefault(); ACT.campEndGo(); } });

function campLeave(msg) { db.settings.camp = null; campPin = null; campMsg = ""; save(); closeSheet(true); document.body.classList.remove("campmode"); toast(msg || "Camp mode ended. Back to the clinic app."); home(); }
function campSettingsHTML() {
  const cs = campList();
  return `<h2 class="sec">Screening camps</h2>
    <p class="note">For camps outside the clinic: a simpler app with only camp patients, posture and gait analysis, reports and the consultation room. Camp patients are kept apart from clinic patients and pass between phones by QR code, with no internet.</p>
    <button data-act="campNew">Start a new camp</button>
    ${cs.length ? `<div>${cs.slice().reverse().map(c => `<button class="hist" data-act="campResume" data-id="${c.id}"><span class="grow"><b>${esc(c.name)}</b><span class="psub">${esc(c.type)} · ${fmt(c.date)} · ${db.patients.filter(p => p.camp === c.id).length} patients</span></span><span class="chip neutral">Open</span></button>`).join("")}</div>` : ""}`;
}
const CAMP_ACT = {
  campNew: () => go("campSetup"),
  campStart: async () => {
    const name = $("#cname").value.trim(), type = $("#ctype").value, date = $("#cdate").value || today(), prefix = ($("#cpre").value.trim() || "CAMP").replace(/[^\w-]/g, "").slice(0, 10) || "CAMP", a = $("#cpin1").value, b = $("#cpin2").value;
    if (!name) { toast("Give the camp a name, such as the school or place."); $("#cname").focus(); return; }
    if (!/^\d{6,8}$/.test(a)) { toast("Use 6 to 8 digits for the camp PIN."); return; }
    if (weakPin(a)) { toast("That PIN is too easy to guess. Avoid repeated digits and runs like 123456."); return; }
    if (a !== b) { toast("The two PINs don't match."); return; }
    const salt = b64(crypto.getRandomValues(new Uint8Array(16))), c = { id: uid(), name, type, date: okDate(date) ? date : today(), prefix, next: 1, salt, ver: await campHash(a, salt) };
    campList().push(c); db.settings.camp = c.id; campPin = a; save(); celebrate("Camp mode on"); go("camp");
  },
  campResume: d => { if (!campList().some(c => c.id === d.id)) return; db.settings.camp = d.id; campPin = null; campMsg = ""; save(); go("camp"); },
  campUnlock: async () => {
    const c = curCamp(), pin = $("#cpinin")?.value || ""; if (!c || !pin) return;
    if (await campHash(pin, c.salt) === c.ver) { campPin = pin; campMsg = ""; hz("success"); go("camp"); }
    else { campMsg = "That isn't the camp PIN."; hz("warn"); render(); }
  },
  campEnd: () => openSheet("End camp mode", `<p class="note">Enter the camp PIN to go back to the full clinic app. Camp patients stay on this phone under Settings, Screening camps.</p>
    <div class="field"><label class="label" for="cpinx">Camp PIN</label>${campPinIn("cpinx")}</div><p class="err" id="cpinerr" role="alert"></p>
    <button class="primary wide" data-act="campEndGo">End camp mode</button>`),
  campEndGo: async () => { const c = curCamp(), pin = $("#cpinx")?.value || "";
    if (c && await campHash(pin, c.salt) === c.ver) campLeave(); else { const e = $("#cpinerr"); if (e) e.textContent = "That isn't the camp PIN."; hz("warn"); } },
  // A forgotten camp PIN: the staff PIN can end camp mode when one is set. The camp's patients stay hidden behind its PIN.
  campForgot: (d, btn) => {
    if (localStorage.getItem(LOCK)) return openSheet("Forgot the camp PIN", `<p class="note">Enter the staff PIN for this phone to leave camp mode. The camp's patients stay under its PIN.</p>
      <div class="field"><label class="label" for="cstaff">Staff PIN</label><input id="cstaff" type="password" inputmode="numeric" autocomplete="off" maxlength="16"></div><p class="err" id="cstafferr" role="alert"></p>
      <button class="primary wide" data-act="campStaffGo">Leave camp mode</button>`);
    if (armed("campForgot", btn, "Tap again to leave camp mode")) campLeave("Camp mode ended. Set a staff PIN in Settings so only staff can do this.");
  },
  campStaffGo: async () => { try { await openLock($("#cstaff").value); campLeave(); } catch (e) { const el = $("#cstafferr"); if (el) el.textContent = "That isn't the staff PIN."; } },
  campSend: d => { if (!campPin) return render(); go("campSend", d.id); },
  campRecvGo: () => go("campRecv"),
};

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
// What this device does at the camp: "explain" (consultation laptop), "assess" (camp phone) or "both" (one device runs it all).
const CAMP_ROLES = { explain: ["Explaining", "Consultation laptop: shows reports to patients. No assessment tools."], assess: ["Assessing", "Camp phone: posture, gait and physio tests. Results go to the laptop."], both: ["Both", "One device runs the whole camp."] };
function campRole() { const r = curCamp()?.role; return CAMP_ROLES[r] ? r : "both"; }
const CAMP_NOT = { assess: ["consult", "campDesk", "campHub"], explain: ["campJoin", "campSend", "pickPatient", "tool", "tools", "form", "editPatient"] };
function campOf(p) { return p && p.camp ? campList().find(c => c.id === p.camp) || null : null; }
// Clinic screens hide camp patients; camp screens show only this camp's patients.
function inScope(p) { return campOn() ? p.camp === db.settings.camp : !campOf(p); }
async function campHash(pin, salt) { const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: unb64(salt), iterations: 150000, hash: "SHA-256" }, base, 256))); }
const campPinIn = id => `<input id="${id}" type="password" inputmode="numeric" autocomplete="off" maxlength="8">`;

// Camp screens take over the home, settings and library screens while camp mode is on.
const campRender0 = render;
render = function () {
  const on = campOn(); document.body.classList.toggle("campmode", on); document.body.classList.toggle("campexplain", on && campRole() === "explain");
  if (!["campRecv", "campLink", "campHub", "campJoin"].includes(view.name)) campStopCam(); if (!["campSend", "campLink", "campHub", "campJoin"].includes(view.name)) clearInterval(campTick);
  if (on && view.name !== "lock") {
    if (!campPin && view.name !== "campLock") view = { name: "campLock", args: [] };
    else if (campPin && ["today", "welcome", "settings", "library", "campSetup", "builder", "campLock"].includes(view.name)) view = { name: "camp", args: [] };
    else if (campPin && (CAMP_NOT[campRole()] || []).includes(view.name)) { toast(campRole() === "assess" ? "This phone assesses. Patients are explained on the laptop." : "This laptop explains. Assessing is done on the camp phones."); view = { name: "camp", args: [] }; }
  }
  campRender0();
};
const campPatient0 = VIEWS.patient;
VIEWS.patient = id => { campPatient0(id); const p = P(id); if (!campOn() || !p) return; const n = db.assessments.filter(a => a.pid === id).length;
  const toLap = linkOpen().some(l => l.role === "send"), role = campRole();
  if (role === "explain") { $("#app .ptools")?.remove(); const h = $("#app header h1"); if (h) h.insertAdjacentHTML("afterend", `<span class="camptag">Camp</span>`);
    return chrome(null, `<button class="primary wide" data-act="consult" data-pid="${id}" ${n ? "" : "disabled"}>${n ? "Open consultation room" : "No results yet"}</button>`); }
  if (role === "assess") chrome(null, `<button ${toLap || !n ? "disabled" : `data-act="campFileSave"`}>${toLap ? (n ? "✓ On the laptop" : "Assess to send") : n ? "Save file for laptop" : "Assess to send"}</button><button class="primary wide" data-act="newPatient">+ Next patient</button>`); else
  chrome(null, toLap ? `<button disabled>${n ? "✓ On the laptop" : "Assess to send"}</button><button class="primary wide" data-act="consult" data-pid="${id}" ${n ? "" : "disabled"}>Consultation room</button>`
    : `<button data-act="campFileSave" ${n ? "" : "disabled"}>Save file for laptop</button><button class="primary wide" data-act="consult" data-pid="${id}" ${n ? "" : "disabled"}>Consultation room</button>`);
  if (n && !toLap) $("#app .ptools")?.insertAdjacentHTML("afterend", `<button class="linkbar" data-act="campSend" data-id="${id}"><span class="grow"><b>Send this patient by QR</b><small>Only if there's no link and no way to share a file</small></span><span class="chev" aria-hidden="true">›</span></button>`);
  const h = $("#app header h1"); if (h) h.insertAdjacentHTML("afterend", `<span class="camptag">Camp</span>`);
  const done = db.assessments.some(a => a.pid === id && a.tid === "camptests");
  $("#app .ptools")?.insertAdjacentHTML("beforeend", `<button class="ptool" data-act="startForm" data-tid="camptests" data-pid="${id}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3M7.5 15h9"/></svg><span><b>Physio tests</b><small>${done ? "Done · tap to add more" : "Special tests for the report"}</small></span></button>`); };

VIEWS.camp = () => {
  const c = curCamp(); if (!c) return go("today"); chrome("today");
  const ps = db.patients.filter(p => p.camp === c.id), ids = new Set(ps.map(p => p.id)), as = db.assessments.filter(a => ids.has(a.pid));
  $("#app").innerHTML = `
  <header class="thead">${RP_MARK("rpmark hm")}<div class="grow"><div class="psub"><span class="camptag">Screening camp</span> ${esc(c.type)} · ${fmt(c.date)}</div><h1>${esc(c.name)}</h1></div>${pinKey ? `<button class="ghost headlock" data-act="lockNow" aria-label="Lock the app">${LOCK_IC}</button>` : ""}</header>
  <div class="stack">
    <div class="stats"><div class="stat">${cnum(ps.length)}<span>Patients</span></div><div class="stat">${cnum(as.filter(a => a.tid === "posture").length)}<span>Posture</span></div><div class="stat">${cnum(as.filter(a => a.tid === "gait").length)}<span>Gait</span></div></div>
    ${campRole() !== "both" ? campRoleHome(c, ps) : `${linkStatusHTML()}
    <div class="campgo">
      <button class="primary" data-act="newPatient"><b>+ New camp patient</b><small>Code ${esc(nextCodePreview())}</small></button>
      <button data-act="campRecvGo">${CAMP_QR_IC}<b>Receive by QR</b><small>From another camp phone</small></button>
    </div>
    <div class="campgo"><button data-act="campFileSave">${CAMP_FILE_IC}<b>Save results file</b><small>${ps.length === 1 ? "1 patient" : `All ${ps.length} patients`}, to send to the laptop by WhatsApp, Bluetooth or USB</small></button>
      <label class="filebtn campup">${CAMP_FILE_IC}<span><b>Upload results files</b><small>On the laptop: files from the phones</small></span><input type="file" class="campfiles" multiple accept=".json,application/json,text/plain"></label></div>
    <button class="linkbar desk" data-act="campDeskGo"><span class="grow"><b>Consultation desk</b><small>Type the patient code to open their report. For the laptop or tablet in the consultation room.</small></span><span class="chev" aria-hidden="true">›</span></button>
    <input id="q" type="search" placeholder="Search ${ps.length} camp patients" value="${esc(q)}" aria-label="Search camp patients">
    <div class="stack" id="plist"></div>
    <p class="note">This phone shows only camp tools. Once connected to the laptop, every result goes there by itself. Without Wi-Fi, tap Save results file and send it to the laptop.</p>`}
    <button class="rolebtn" data-act="campRolePick"><span class="grow"><small>This device</small><b>${CAMP_ROLES[campRole()][0]}</b></span><span class="chip neutral">Change</span></button>
    <div class="danger"><button class="link-danger" data-act="campEnd">End camp mode</button></div>
  </div>`;
  listPatients();
};
function campRoleHome(c, ps) {
  const search = `<input id="q" type="search" placeholder="Search ${ps.length} camp patients" value="${esc(q)}" aria-label="Search camp patients"><div class="stack" id="plist"></div>`;
  if (campRole() === "explain") { const wait = ps.filter(p => !p.explained && db.assessments.some(a => a.pid === p.id)).length;
    return `${hubBarHTML()}
    <button class="linkbar desk big" data-act="campDeskGo"><span class="grow"><b>Consultation desk</b><small>${wait ? `${wait} patient${wait > 1 ? "s" : ""} waiting to be explained` : "Patients appear here as the phones send results"}</small></span><span class="chev" aria-hidden="true">›</span></button>
    <div class="campgo"><label class="filebtn campup">${CAMP_FILE_IC}<span><b>Upload results files</b><small>Files saved on phones that couldn't connect</small></span><input type="file" class="campfiles" multiple accept=".json,application/json,text/plain"></label>
      <button data-act="campZip">${CAMP_ZIP_IC}<b>Finish camp</b><small>Download everything as one ZIP</small></button></div>
    ${search}
    <p class="note">This laptop only explains. Phones do the assessing: on each phone tap Join with QR and scan the code from Connect phones.</p>`; }
  const on = linkOpen().some(l => l.role === "send");
  return `${on ? linkStatusHTML() : `${hubWas ? `<div class="linkbar warnbar"><span class="ldot off"></span><span class="grow"><b>Not connected to the laptop</b><small>Results are kept on this phone and go across by themselves once you join again.</small></span></div>` : ""}<button class="linkbar" data-act="campJoinGo">${CAMP_QR_IC}<span class="grow"><b>Join with QR</b><small>Scan the code on the consultation laptop</small></span><span class="chev" aria-hidden="true">›</span></button>`}
    <button class="primary wide bigadd" data-act="newPatient"><b>+ New camp patient</b><small>Code ${esc(nextCodePreview())}</small></button>
    <button class="wide savefile" data-act="campFileSave">${CAMP_FILE_IC}<span>Save results file <small>(only if the laptop link isn't working)</small></span></button>
    ${search}
    <p class="note">This phone only assesses: posture, gait and physio tests. Every saved result goes to the laptop by itself.</p>`;
}
const CAMP_QR_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="3.5" width="6" height="6" rx="1"/><rect x="14.5" y="3.5" width="6" height="6" rx="1"/><rect x="3.5" y="14.5" width="6" height="6" rx="1"/><path d="M14.5 14.5h2.5v2.5M20.5 14.5v6h-6M17 20.5v-1"/></svg>';
const CAMP_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 3 20h18L12 3z"/><path d="M12 3v17M9 20l3-6 3 6"/></svg>';

VIEWS.campSetup = () => {
  chrome(null, `<button class="primary wide" data-act="campStart">Start camp mode</button>`);
  $("#app").innerHTML = `
  <header>${back("tab", 'data-tab="settings"')}<h1>New screening camp</h1></header>
  <form class="stack" onsubmit="return false">
    <p class="note">Camp mode keeps only camp patients, posture and gait analysis, reports and the consultation room. Clinic patients stay on this phone but are hidden until camp mode ends.</p>
    <div class="field"><label class="label" for="cname">Camp name</label><input id="cname" autocomplete="off" placeholder="e.g. St Mary's School, Hyderabad" maxlength="60"></div>
    <div class="field"><label class="label" for="crole">This device will be</label><select id="crole">${["explain", "both", "assess"].map(r => `<option value="${r}" ${r === (innerWidth >= 900 ? "explain" : "both") ? "selected" : ""}>${CAMP_ROLES[r][0]}: ${CAMP_ROLES[r][1]}</option>`).join("")}</select></div>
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
// Keep the whole code on screen and clear of the header, so the other phone can read it.
function qrCenter() { requestAnimationFrame(() => { const el = $("#qrbox"); if (!el) return; const r = el.getBoundingClientRect(), top = (document.querySelector("#app header")?.getBoundingClientRect().bottom || 0) + 8;
  if (r.top < top || r.bottom > innerHeight - 8) window.scrollTo({ top: Math.max(0, scrollY + r.top - top - Math.max(0, (innerHeight - top - r.height) / 2)) }); }); }
function qrSVG(text) { const q = qrcode(0, "L"); q.addData(text, "Byte"); q.make(); const n = q.getModuleCount(); let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`; }
function campBundle(p) { const c = curCamp(); return { app: "MotionPlus Camp", v: 1, camp: { name: c.name, type: c.type, date: c.date }, patient: p, assessments: db.assessments.filter(a => a.pid === p.id) }; }
async function campPack(p) { return campChunks(await campSeal(campBundle(p))); }
function campChunks(s) { const sid = Math.random().toString(36).slice(2, 7), size = 950, n = Math.ceil(s.length / size); return Array.from({ length: n }, (_, i) => `MPC1|${sid}|${i + 1}|${n}|${s.slice(i * size, (i + 1) * size)}`); }
async function campSeal(obj) {
  const json = new TextEncoder().encode(JSON.stringify(obj));
  let body = json, z = 0;
  if (window.CompressionStream) { try { body = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()); z = 1; } catch (e) {} }
  const plain = new Uint8Array(body.length + 1); plain[0] = z; plain.set(body, 1);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyFrom(campPin, salt), plain));
  const all = new Uint8Array(28 + ct.length); all.set(salt); all.set(iv, 16); all.set(ct, 28);
  return b64(all);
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
    clearInterval(campTick); show(); qrCenter(); if (parts.length > 1) campTick = setInterval(show, 1100); })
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
    if (!["campRecv", "campLink", "campHub", "campJoin"].includes(view.name)) { st.getTracks().forEach(t => t.stop()); return; }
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
async function campScanLoop(v) { while (campCam && ["campRecv", "campLink", "campHub", "campJoin"].includes(view.name)) { if (v.videoWidth) { const t = await qrRead(v, v.videoWidth, v.videoHeight); if (t && await campPart(t)) return; } await new Promise(r => setTimeout(r, 160)); } }
async function campPart(t) {
  const st = $("#qrstat"), say = m => { if (st) st.textContent = m; }, m = /^MPC1\|(\w{1,8})\|(\d{1,3})\|(\d{1,3})\|([A-Za-z0-9+/=]+)$/.exec(t);
  if (!m) { say("That isn't a MotionPlus camp code."); return false; }
  const [, sid, i, n, d] = m; if (sid === campBad) return false;
  if (campParts.sid !== sid) campParts = { sid, n: +n, got: {} };
  if (!campParts.got[i]) { campParts.got[i] = d; hz("tick"); }
  const k = Object.keys(campParts.got).length;
  if (k < campParts.n) { say(`Got ${k} of ${campParts.n} codes. Keep pointing at the screen.`); return false; }
  const s = Array.from({ length: campParts.n }, (_, j) => campParts.got[j + 1]).join(""); campParts = { sid: "", got: {} };
  try { const data = await campOpen(s); campStopCam(); if (data && data.app === "MotionPlus Link") { if (view.name === "campJoin" && data.hub && data.t === "offer") await joinGot(data); else if (view.name === "campHub" && data.hub && data.t === "answer") await hubGot(data); else if (view.name === "campJoin" || view.name === "campHub") { say(view.name === "campHub" ? "That isn't a phone's join code." : "That isn't the laptop's code. Scan the code on the laptop screen."); campCamStart(); } else await linkGot(data); } else if (view.name === "campJoin" || view.name === "campHub") { say("That's a patient code. Use Receive by QR for patients."); campCamStart(); } else campImport(data); return true; }
  catch (e) { campBad = sid; const joining = view.name === "campJoin" && !campOn(); say(joining ? "That code didn't open with this PIN." : "This code was locked with a different camp PIN. Check both phones use the same camp PIN."); hz("warn"); if (joining) { campPin = null; campStopCam(); joinSt = { stage: "pin", err: "That PIN didn't open the laptop's code. Check the camp PIN." }; setTimeout(() => view.name === "campJoin" && render(), 1200); } return false; }
}
function campImport(data, quiet) {
  if (!data || data.app !== "MotionPlus Camp") throw new Error("not camp");
  const cp = cleanPatient(data.patient, false); if (!cp) throw new Error("bad patient");
  const cid = db.settings.camp; let p = db.patients.find(x => x.code === cp.code && x.camp === cid), added = 0;
  if (!p) { p = { ...cp, id: uid(), created: Date.now(), camp: cid }; delete p.ex; db.patients.unshift(p); }
  else for (const k of ["age", "sex", "dx", "notes", "rehab", "goals", "consent"]) if (cp[k] != null && cp[k] !== "") p[k] = cp[k];
  const have = new Set(db.assessments.map(a => a.id));
  for (const raw of Array.isArray(data.assessments) ? data.assessments : []) { const a = cleanAssessment(raw && { ...raw, pid: p.id });
    if (!a || !(a.tpl || TPLMAP[a.tid])) continue;
    if (!have.has(a.id)) { db.assessments.push(a); added++; }
    else { const i = db.assessments.findIndex(x => x.id === a.id); if (JSON.stringify(db.assessments[i].values) !== JSON.stringify(a.values)) { db.assessments[i] = a; added++; } } }
  save(); hz("success");
  if (quiet === "file") return;
  if (quiet) { linkLog.unshift({ code: p.code, at: Date.now() }); linkLog.length = Math.min(linkLog.length, 20);
    if (added) toast(`${p.code} arrived from the assessing phone, ${added} result${added > 1 ? "s" : ""}.`);
    if (view.name === "camp" || view.name === "patients" || view.name === "campDesk" || (view.name === "patient" && view.args && view.args[0] === p.id)) render(); return; }
  go("patient", p.id);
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
    <div class="campgo"><button data-act="campNew"><b>Start a new camp</b><small>On the consultation laptop, or a single phone</small></button><button class="primary" data-act="campJoinGo">${CAMP_QR_IC}<b>Join a camp with QR</b><small>Scan the laptop's code. Needs the camp PIN</small></button></div>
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
    const salt = b64(crypto.getRandomValues(new Uint8Array(16))), c = { id: uid(), name, type, date: okDate(date) ? date : today(), prefix, next: 1, salt, ver: await campHash(a, salt), role: CAMP_ROLES[$("#crole")?.value] ? $("#crole").value : "both" };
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

/* ---------- Linked phones ----------
   Pair once at the start of the camp: the assessing phone shows a code, the explaining phone scans it and shows one
   back. After that every result saved on the assessing phone reaches the explaining phone by itself, over the camp's
   Wi-Fi or one phone's hotspot (no internet or mobile data needed). The phones talk directly with no server, and
   every message is also locked with the camp PIN. Both apps need to stay open. */
let links = [], linkLog = [], linkSt = null, linkWake = null; const linkSent = new Map();
const linkOpen = () => links.filter(l => l.dc && l.dc.readyState === "open"); let hubWas = false;
function linkStatusHTML() {
  const on = linkOpen(), send = on.some(l => l.role === "send"), recv = on.filter(l => l.role === "recv").length;
  if (on.some(l => l.hub && l.role === "recv") || (hubSeen.size && !on.some(l => l.role === "send"))) return `${hubBarHTML()}<button class="linkbar desk" data-act="campDeskGo"><span class="grow"><b>Consultation desk</b><small>Patients waiting to be explained, and the end-of-camp ZIP</small></span><span class="chev" aria-hidden="true">›</span></button>`;
  if (!on.length && hubWas) return `<div class="linkbar warnbar"><span class="ldot off"></span><span class="grow"><b>Not connected to the laptop</b><small>Results are kept on this phone. Tap Join with QR to reconnect (unsent results go across by themselves), or Save results file.</small></span></div><div class="campgo"><button class="primary" data-act="campJoinGo">${CAMP_QR_IC}<b>Join with QR</b><small>Reconnect to the laptop</small></button><button data-act="campFileSave">${CAMP_FILE_IC}<b>Save results file</b><small>Send it to the laptop</small></button></div>`;
  if (!on.length) return `<div class="campgo"><button class="primary" data-act="campJoinGo">${CAMP_QR_IC}<b>Join with QR</b><small>Phones: scan the consultation laptop</small></button><button data-act="campHubGo">${CAMP_QR_IC}<b>Connect phones</b><small>Laptop: show the code for phones</small></button></div><button class="linkbar" data-act="linkStart"><span class="ldot off"></span><span class="grow"><b>Link phones</b><small>Pair once with the other phone. Results then go across by themselves.</small></span><span class="chev" aria-hidden="true">›</span></button>`;
  const last = linkLog[0], when = last ? new Date(last.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  return `<div class="linkbar on"><span class="ldot"></span><span class="grow"><b>${send ? (on.some(l => l.hub) ? `${hubDot(curCamp()?.prefix)}${esc(curCamp()?.prefix || "")} phone: results go to the laptop` : "Linked: results go to the explaining phone") : `Connected: receiving from ${recv} phone${recv > 1 ? "s" : ""}`}</b><small>${last ? `Last ${send ? "sent" : "arrived"}: ${esc(last.code)} at ${when}.` : send ? "Every saved result is sent straight away." : "New patients appear here as they arrive."} Keep this app open.</small></span>${recv ? `<button class="ghost sm" data-act="${on.some(l => l.hub) ? "campHubGo" : "linkAdd"}">+ Phone</button>` : ""}</div>`;
}
const linkCfg = { iceServers: [] };
const iceDone = pc => new Promise(r => { if (pc.iceGatheringState === "complete") return r(); const t = setTimeout(r, 3000); pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); r(); } }); });
function linkWire(l) {
  const dc = l.dc, buf = {};
  dc.onopen = () => { hz("success"); keepAwake(true); if (l.hub && l.role === "send") hubWas = true; if (l.hub && l.role === "recv") { hubSeen.set(l.letter, l); toast(`${l.letter} phone connected.`); if (view.name === "campHub" || view.name === "campDesk") render(); return; }
    toast(l.role === "send" ? (l.hub ? "Connected to the laptop. Results now go there by themselves." : "Phones linked. Results now go across by themselves.") : "Phones linked. Results will arrive here."); linkSt = null; joinSt = null; if (l.role === "send") linkSync(); go("camp"); };
  dc.onclose = () => { const was = links.includes(l); links = links.filter(x => x !== l); if (!linkOpen().length) keepAwake(false); if (was) toast(l.hub && l.role === "recv" ? `${l.letter} phone disconnected. It can scan the laptop code again.` : l.hub ? "The link to the laptop was lost. Tap Join with QR to connect again." : "The link to the other phone was lost. Tap Link phones to pair again."); if (["camp", "campHub", "campDesk"].includes(view.name)) render(); };
  dc.onmessage = async e => { let m; try { m = JSON.parse(e.data); } catch (err) { return; }
    if (!m || typeof m.k !== "string" || typeof m.d !== "string" || !(m.n > 0 && m.n < 400) || !(m.i >= 0 && m.i < m.n)) return;
    const b = buf[m.k] || (buf[m.k] = []); b[m.i] = m.d; if (b.filter(x => x != null).length < m.n) return; delete buf[m.k];
    try { const data = await campOpen(b.join("")); if (data && data.app === "MotionPlus Camp") { l.got = (l.got || 0) + 1; campImport(data, true); if (view.name === "campHub") render(); } } catch (err) { toast("A result arrived that this camp PIN can't open."); } };
  l.pc.onconnectionstatechange = () => { if (["failed", "closed", "disconnected"].includes(l.pc.connectionState)) { try { dc.close(); } catch (e) {} dc.onclose(); } };
}
async function keepAwake(on) { try { if (on && !linkWake && navigator.wakeLock) { linkWake = await navigator.wakeLock.request("screen"); linkWake.addEventListener("release", () => { linkWake = null; }); } if (!on && linkWake) { await linkWake.release(); linkWake = null; } } catch (e) {} }
document.addEventListener("visibilitychange", () => { if (!document.hidden && linkOpen().length) keepAwake(true); });
// Assessing phone: send every camp patient whose records changed since the last send.
let linkBusy = false;
async function linkSync() {
  const outs = linkOpen().filter(l => l.role === "send"); if (linkBusy || !outs.length || !campOn() || !campPin) return; linkBusy = true;
  try { let sent = 0;
    for (const p of db.patients.filter(x => x.camp === db.settings.camp)) {
      const b = campBundle(p); if (!b.assessments.length) continue;
      const sig = JSON.stringify([p.age, p.sex, p.dx, b.assessments.map(a => [a.id, a.values])]);
      if (outs.every(l => (l.sent || (l.sent = new Map())).get(p.id) === sig)) continue;
      const s = await campSeal(b), k = Math.random().toString(36).slice(2, 9), size = 48000, n = Math.ceil(s.length / size);
      for (const l of outs) { if (l.sent.get(p.id) === sig) continue; for (let i = 0; i < n; i++) l.dc.send(JSON.stringify({ k, i, n, d: s.slice(i * size, (i + 1) * size) })); l.sent.set(p.id, sig); }
      linkLog.unshift({ code: p.code, at: Date.now() }); linkLog.length = Math.min(linkLog.length, 20); sent++;
    }
    if (sent && view.name === "camp") render();
  } catch (e) {} finally { linkBusy = false; }
}
setInterval(() => { if (linkOpen().some(l => l.role === "send")) linkSync(); }, 2500);
// Pairing screens.
VIEWS.campLink = () => {
  const st = linkSt; chrome(null); if (!st) return go("camp");
  const head = `<header>${back("tab", 'data-tab="today"')}<h1>Link phones</h1></header>`;
  if (st.stage === "role") { $("#app").innerHTML = `${head}<div class="stack"><p class="note">Do this once at the start of the camp. Both phones must be on the same Wi-Fi, or on one phone's hotspot (mobile data can stay off), and be in this camp with the same camp PIN.</p>
    <div class="campgo"><button class="primary" data-act="linkRole" data-v="send"><b>This phone assesses</b><small>Posture and gait are done here</small></button><button data-act="linkRole" data-v="recv"><b>This phone explains</b><small>Consultation room and reports</small></button></div></div>`; return; }
  if (st.stage === "wait") { $("#app").innerHTML = `${head}<div class="stack"><div class="qrbox"><div class="empty">Preparing the pairing code…</div></div></div>`; return; }
  const show = st.stage === "show";
  const steps = st.role === "send" ? ["Show this code to the explaining phone", "Scan the code the explaining phone shows back"] : ["Scan the code on the assessing phone", "Show this code back to the assessing phone"];
  const k = st.role === "send" ? (show ? 0 : 1) : (show ? 1 : 0);
  $("#app").innerHTML = `${head}<div class="stack"><p class="qrstep">Step ${k + 1} of 2: ${steps[k]}</p>
    ${show ? `<div class="qrbox" id="qrbox"></div><p class="qrstep" id="qrnote" aria-live="polite"></p>${st.role === "send" ? `<button class="primary wide" data-act="linkNext">Next: scan the code back</button>` : `<p class="note">The phones link as soon as the assessing phone scans this.</p>`}`
      : `<div class="qrcam"><video id="qrv" playsinline muted></video><i class="qrframe" aria-hidden="true"></i></div><p class="qrstep" id="qrstat" aria-live="polite">Point the camera at the other phone's code.</p>
      <label class="filebtn">${CAMP_QR_IC}<span>Take a photo of the code instead</span><input type="file" id="qrphoto" accept="image/*" capture="environment"></label>`}</div>`;
  if (show) { const parts = st.parts; let i = 0; const tick = () => { const el = $("#qrbox"); if (!el || view.name !== "campLink") return clearInterval(campTick); el.innerHTML = qrSVG(parts[i]); $("#qrnote").textContent = parts.length > 1 ? `Code ${i + 1} of ${parts.length}, changing by itself.` : ""; i = (i + 1) % parts.length; };
    clearInterval(campTick); tick(); qrCenter(); if (parts.length > 1) campTick = setInterval(tick, 1100); }
  else { campParts = { sid: "", got: {} }; campBad = ""; campCamStart(); }
};
// Keep only what the other phone needs from the connection details, so the code stays small.
const sdpSlim = sdp => sdp.split(/\r?\n/).filter(x => x && !/^a=(extmap|rtcp-fb|ssrc|msid)/.test(x)).join("\r\n") + "\r\n";
async function linkOffer() {
  linkSt = { role: "send", stage: "wait" }; go("campLink");
  const pc = new RTCPeerConnection(linkCfg), dc = pc.createDataChannel("motionplus", { ordered: true }), l = { role: "send", pc, dc }; linkWire(l); links.push(l);
  await pc.setLocalDescription(await pc.createOffer()); await iceDone(pc);
  linkSt = { role: "send", stage: "show", l, parts: campChunks(await campSeal({ app: "MotionPlus Link", t: "offer", sdp: sdpSlim(pc.localDescription.sdp) })) }; go("campLink");
}
async function linkGot(data) {
  const st = linkSt, say = m => { const s = $("#qrstat"); if (s) s.textContent = m; };
  if (!st || typeof data.sdp !== "string" || data.sdp.length > 20000) return;
  if (st.role === "recv" && data.t === "offer") {
    linkSt = { role: "recv", stage: "wait" }; go("campLink");
    const pc = new RTCPeerConnection(linkCfg), l = { role: "recv", pc, dc: null }; links.push(l);
    pc.ondatachannel = e => { l.dc = e.channel; linkWire(l); if (l.dc.readyState === "open") l.dc.onopen(); };
    await pc.setRemoteDescription({ type: "offer", sdp: data.sdp }); await pc.setLocalDescription(await pc.createAnswer()); await iceDone(pc);
    linkSt = { role: "recv", stage: "show", l, parts: campChunks(await campSeal({ app: "MotionPlus Link", t: "answer", sdp: sdpSlim(pc.localDescription.sdp) })) }; go("campLink");
  } else if (st.role === "send" && data.t === "answer" && st.l) {
    await st.l.pc.setRemoteDescription({ type: "answer", sdp: data.sdp }); say("Connecting…");
    setTimeout(() => { if (linkSt === st && st.l.dc.readyState !== "open") say("Still connecting. Check both phones are on the same Wi-Fi or hotspot."); }, 8000);
  } else { say(st.role === "send" ? "That's this phone's own code. Scan the code the explaining phone shows back." : "Scan the code on the assessing phone first."); campCamStart(); }
}
Object.assign(CAMP_ACT, {
  linkStart: () => { if (!window.RTCPeerConnection) return toast("This browser can't link phones. Use Send by QR on each patient instead."); linkSt = { stage: "role" }; go("campLink"); },
  linkAdd: () => { linkSt = { role: "recv", stage: "scan" }; go("campLink"); },
  linkRole: d => { if (d.v === "send") linkOffer().catch(() => { linkSt = null; toast("The link couldn't start on this phone."); go("camp"); }); else { linkSt = { role: "recv", stage: "scan" }; go("campLink"); } },
  linkNext: () => { if (linkSt) { linkSt.stage = "scan"; go("campLink"); } },
});

/* ---------- Consultation desk ----------
   The consultant keeps this open on the laptop or tablet: type the code the patient was given, and their consultation
   room opens. Results get here from the assessing phone through Link phones (or Send by QR). */
// Returns the matching patients. "12", "0012", "A12" and "CAMP-A-0012" all find CAMP-A-0012.
function deskFind(q) {
  const norm = x => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), t = norm(q); if (!t) return [];
  const ps = db.patients.filter(p => p.camp === db.settings.camp), exact = ps.filter(p => norm(p.code) === t); if (exact.length) return exact;
  const m = /^([A-Z]*)0*(\d+)$/.exec(t); if (!m) return [];
  return ps.filter(p => { const c = /^([A-Z0-9]*?)0*(\d+)$/.exec(norm(p.code)); return c && c[2] === m[2] && (!m[1] || c[1].endsWith(m[1])); });
}
let deskVal = ""; document.addEventListener("input", e => { if (e.target.id === "deskq") deskVal = e.target.value; });
VIEWS.campDesk = () => {
  chrome(null); const ps = db.patients.filter(p => p.camp === db.settings.camp && db.assessments.some(a => a.pid === p.id)).sort((x, y) => (y.created || 0) - (x.created || 0));
  const wait = ps.filter(p => !p.explained), done = ps.filter(p => p.explained);
  const card = p => { const n = db.assessments.filter(a => a.pid === p.id).length; return `<button data-act="deskPick" data-pid="${p.id}" class="${p.explained ? "seen" : ""}"><b>${hubDot(p.code)}${esc(p.code)}</b><small>${esc([p.age && p.age + " yrs", p.sex, `${n} result${n > 1 ? "s" : ""}`].filter(Boolean).join(" · "))}</small>${p.explained ? `<em>✓ Explained</em>` : ""}</button>`; };
  $("#app").innerHTML = `<header>${back("tab", 'data-tab="today"')}<h1>Consultation desk</h1></header>
  <div class="stack desk">
    ${hubBarHTML()}
    <div class="deskstats"><div><b>${wait.length}</b><small>Waiting</small></div><div><b>${done.length}</b><small>Explained</small></div><div><b>${ps.length}</b><small>Total</small></div></div>
    <label class="deskin"><span>Patient code</span><input id="deskq" autocomplete="off" placeholder="e.g. RED12" aria-label="Patient code" value="${esc(deskVal)}"></label>
    <button class="primary wide" data-act="deskOpen">Open report</button>
    <p class="err" id="deskerr" aria-live="polite"></p>
    <h2 class="sect">Waiting to be explained · ${wait.length}</h2>
    ${wait.length ? `<div class="deskgrid">${wait.map(card).join("")}</div>` : `<p class="note">${ps.length ? "Everyone so far has been explained." : "Patients appear here as soon as a phone saves a result."}</p>`}
    ${done.length ? `<details class="deskdone"><summary>Explained · ${done.length}</summary><div class="deskgrid">${done.map(card).join("")}</div></details>` : ""}
    <label class="filebtn">${CAMP_FILE_IC}<span>Upload results files from phones</span><input type="file" class="campfiles" multiple accept=".json,application/json,text/plain"></label>
    <button class="wide" data-act="campZip">${CAMP_ZIP_IC} Finish camp: download everything (ZIP)</button>
    <p class="note">Type the colour and number, like RED12, or just 12 if only one phone has that number. A patient moves to Explained once their consultation room is opened.</p>
  </div>`;
  const i = $("#deskq"); if (i && !matchMedia("(pointer:coarse)").matches) i.focus();
};
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "deskq") { e.preventDefault(); CAMP_ACT.deskOpen(); } });
Object.assign(CAMP_ACT, {
  campDeskGo: () => go("campDesk"),
  deskPick: d => { deskVal = ""; go("consult", d.pid); },
  deskOpen: () => { const q = $("#deskq")?.value, hits = deskFind(q), er = $("#deskerr");
    if (hits.length === 1) { deskVal = ""; return go("consult", hits[0].id); }
    if (hits.length > 1) { if (er) er.innerHTML = `More than one patient has that number. Tap the right one: ${hits.map(p => `<button class="ghost sm" data-act="deskPick" data-pid="${p.id}">${esc(p.code)}</button>`).join(" ")}`; return; }
    if (er) er.textContent = !String(q || "").trim() ? "Type the patient code first." : linkOpen().length ? `${String(q).trim()} hasn't arrived yet. It appears once the assessing phone saves a result.` : `${String(q).trim()} isn't on this device. Link phones once, or receive the patient by QR.`; hz("warn"); },
});

/* ---------- Laptop hub ----------
   The laptop in the consultation room shows one code. Each assessing phone scans it and holds its own code up to
   the laptop camera; the laptop reads it by itself and shows a fresh code for the next phone. Phones that are not in
   the camp yet join it from the same code: they only need the camp PIN, and each gets its own code letter (CAMP-A,
   CAMP-B…) so patient codes never clash. Every result then lands in the laptop's consultation desk. */
let hub = null; const hubPend = new Map(), hubUsed = new Map();
const hubLinks = () => linkOpen().filter(l => l.hub);
// Each phone gets a colour name, easy to say out loud and to tell apart: RED-0012 came from the red phone.
const HUB_NAMES = [["RED", "#ff5a47"], ["BLUE", "#4c8dff"], ["GREEN", "#2fbf7f"], ["GOLD", "#ffd60a"], ["PINK", "#ff6fae"], ["TEAL", "#22c3c3"], ["ORANGE", "#ff9a2e"], ["PURPLE", "#a77bff"], ["SILVER", "#b8c0cc"], ["BROWN", "#b07a4f"], ["NAVY", "#3556a8"], ["LIME", "#a6e22e"]];
const hubLetter = n => HUB_NAMES[n % HUB_NAMES.length][0] + (n >= HUB_NAMES.length ? Math.floor(n / HUB_NAMES.length) + 1 : "");
const hubCol = name => (HUB_NAMES.find(x => String(name || "").toUpperCase().startsWith(x[0])) || [0, "#9aa3ad"])[1];
const hubDot = name => `<i class="hubdot" style="--hc:${hubCol(name)}"></i>`;
async function hubNext() {
  const c = curCamp(); if (!c || !campPin || hubNext.busy) return; hubNext.busy = true;
  try { await hubMake(c); } finally { hubNext.busy = false; }
}
async function hubMake(c) {
  const n = c.hubN || 0, letter = hubLetter(n), id = Math.random().toString(36).slice(2, 10);
  c.hubN = n + 1; save();
  const pc = new RTCPeerConnection(linkCfg), dc = pc.createDataChannel("motionplus", { ordered: true }), l = { role: "recv", pc, dc, hub: true, letter }; linkWire(l); links.push(l);
  await pc.setLocalDescription(await pc.createOffer()); await iceDone(pc);
  const parts = campChunks(await campSeal({ app: "MotionPlus Link", t: "offer", hub: 1, id, prefix: letter, camp: { name: c.name, type: c.type, date: c.date }, sdp: sdpSlim(pc.localDescription.sdp) }));
  hub = { id, l, letter, parts }; hubPend.set(id, hub);
  // Keep the last few codes valid, so a phone that scanned a code just before it changed still connects.
  while (hubPend.size > 6) { const [k, o] = hubPend.entries().next().value; hubPend.delete(k); try { o.l.pc.close(); } catch (e) {} links = links.filter(x => x !== o.l); }
  if (view.name === "campHub") render();
}
VIEWS.campHub = () => {
  const c = curCamp(); chrome(null); if (!c) return go("camp");
  const on = hubLinks();
  $("#app").innerHTML = `<header>${back("tab", 'data-tab="today"')}<h1>Connect phones</h1></header>
  <div class="hubgrid">
    <section class="hubqr"><p class="qrstep">1. One phone at a time: tap <b>Join with QR</b>, then scan this code</p><div class="qrbox big" id="qrbox"><div class="empty">Preparing the code…</div></div><p class="qrstep" id="qrnote" aria-live="polite"></p>
      ${hub ? `<p class="hubnext">Next phone will be <b>${hubDot(hub.letter)}${esc(hub.letter)}</b></p>` : ""}</section>
    <section class="hubcam"><p class="qrstep">2. The phone shows a code back. Hold it up to this camera</p><div class="qrcam"><video id="qrv" playsinline muted></video><i class="qrframe" aria-hidden="true"></i></div><p class="qrstep" id="qrstat" aria-live="polite">Waiting for a phone…</p>
      <h2 class="sect">Connected phones · ${on.length}</h2>
      ${on.length ? `<div class="hubphones">${on.map(l => `<div>${hubDot(l.letter)}<b>${esc(l.letter)} phone</b><small>${l.got ? `${l.got} result${l.got > 1 ? "s" : ""} received` : "Connected"}</small></div>`).join("")}</div>` : `<p class="note">None yet. Every phone must be on the same Wi-Fi or hotspot as this laptop.</p>`}
      <button class="primary wide" data-act="campDeskGo">Open the consultation desk</button></section>
  </div>
  <p class="note">The code is locked with the camp PIN, so only phones that know it can join. Keep this app open on the laptop during the camp.</p>`;
  if (!hub && !hubNext.busy) { hubNext().catch(() => { const el = $("#qrbox"); if (el) el.innerHTML = `<div class="empty">This browser can't connect phones. Use Chrome or Edge.</div>`; }); }
  else if (hub) { const parts = hub.parts; let i = 0; const tick = () => { const el = $("#qrbox"); if (!el || view.name !== "campHub") return clearInterval(campTick); el.innerHTML = qrSVG(parts[i]); $("#qrnote").textContent = parts.length > 1 ? `Code ${i + 1} of ${parts.length}, changing by itself.` : ""; i = (i + 1) % parts.length; };
    clearInterval(campTick); tick(); qrCenter(); if (parts.length > 1) campTick = setInterval(tick, 1100); }
  campParts = { sid: "", got: {} }; campBad = ""; campCamStart();
};
// Phone side: join the camp (or the laptop) by scanning the laptop's code.
let joinSt = null;
VIEWS.campJoin = () => {
  const st = joinSt || (joinSt = { stage: campOn() && campPin ? "scan" : "pin" }); chrome(null);
  const head = `<header>${back("tab", 'data-tab="today"')}<h1>Join with QR</h1></header>`;
  if (st.stage === "pin") { $("#app").innerHTML = `${head}<form class="stack" onsubmit="return false"><p class="note">Ask the team for the camp PIN. It's the PIN set on the consultation laptop.</p>
      <div class="field"><label class="label" for="jpin">Camp PIN</label>${campPinIn("jpin")}</div><p class="err" role="alert">${esc(st.err || "")}</p>
      <button class="primary wide" data-act="joinPin">Next: scan the laptop</button></form>`; setTimeout(() => $("#jpin")?.focus(), 50); return; }
  if (st.stage === "wait") { $("#app").innerHTML = `${head}<div class="stack"><div class="qrbox"><div class="empty">Joining…</div></div></div>`; return; }
  if (st.stage === "show") { $("#app").innerHTML = `${head}<div class="stack"><p class="qrstep">Now hold this screen up to the laptop camera</p><div class="qrbox" id="qrbox"></div><p class="qrstep" id="qrnote" aria-live="polite"></p>
      <p class="note">This is the ${hubDot(curCamp()?.prefix)}<b>${esc(curCamp()?.prefix || "")} phone</b>. Its patient codes start with ${esc(curCamp()?.prefix || "")}. It connects as soon as the laptop reads this code. Turn the brightness up if it struggles.</p>
      <button class="wide" data-act="joinAgain">Scan the laptop again</button></div>`;
    const parts = st.parts; let i = 0; const tick = () => { const el = $("#qrbox"); if (!el || view.name !== "campJoin") return clearInterval(campTick); el.innerHTML = qrSVG(parts[i]); $("#qrnote").textContent = parts.length > 1 ? `Code ${i + 1} of ${parts.length}, changing by itself.` : ""; i = (i + 1) % parts.length; };
    clearInterval(campTick); tick(); qrCenter(); if (parts.length > 1) campTick = setInterval(tick, 1100); return; }
  $("#app").innerHTML = `${head}<div class="stack"><p class="qrstep">Point the camera at the code on the laptop</p><div class="qrcam"><video id="qrv" playsinline muted></video><i class="qrframe" aria-hidden="true"></i></div><p class="qrstep" id="qrstat" aria-live="polite"></p>
    <label class="filebtn">${CAMP_QR_IC}<span>Take a photo of the code instead</span><input type="file" id="qrphoto" accept="image/*" capture="environment"></label></div>`;
  campParts = { sid: "", got: {} }; campBad = ""; campCamStart();
};
async function joinGot(data) {
  const st = joinSt; if (!st) return;
  let c = curCamp();
  if (!campOn() || !c) { // Not in the camp yet: create it from the laptop's code.
    const salt = b64(crypto.getRandomValues(new Uint8Array(16))), cd = data.camp || {};
    c = { id: uid(), name: String(cd.name || "Camp").slice(0, 60), type: CAMP_TYPES.includes(cd.type) ? cd.type : CAMP_TYPES[0], date: okDate(cd.date) ? cd.date : today(), prefix: String(data.prefix || "CAMP").replace(/[^\w-]/g, "").slice(0, 14) || "CAMP", next: 1, salt, ver: await campHash(campPin, salt), role: "assess" };
    campList().push(c); db.settings.camp = c.id; save();
  } else if (data.prefix && !db.patients.some(p => p.camp === c.id)) { c.prefix = String(data.prefix).replace(/[^\w-]/g, "").slice(0, 14) || c.prefix; save(); }
  if (c.role !== "assess") { c.role = "assess"; save(); }
  joinSt = { stage: "wait" }; go("campJoin");
  const pc = new RTCPeerConnection(linkCfg), l = { role: "send", pc, dc: null, hub: true }; links.push(l);
  pc.ondatachannel = e => { l.dc = e.channel; linkWire(l); if (l.dc.readyState === "open") l.dc.onopen(); };
  await pc.setRemoteDescription({ type: "offer", sdp: data.sdp }); await pc.setLocalDescription(await pc.createAnswer()); await iceDone(pc);
  joinSt = { stage: "show", l, parts: campChunks(await campSeal({ app: "MotionPlus Link", t: "answer", hub: 1, id: data.id, sdp: sdpSlim(pc.localDescription.sdp) })) }; go("campJoin");
  setTimeout(() => { if (joinSt && joinSt.l === l && l.dc?.readyState !== "open") { const n = $("#qrnote"); if (n) n.textContent = "Still waiting. Check the laptop camera can see this code, and both are on the same Wi-Fi or hotspot."; } }, 20000);
}
async function hubGot(data) {
  const say = m => { const s = $("#qrstat"); if (s) s.textContent = m; }, pre = curCamp()?.prefix || "", again = () => setTimeout(() => { if (view.name === "campHub") campCamStart(); }, 1500);
  const used = hubUsed.get(data.id);
  if (used) { // The camera read the same phone's code again, or a second phone used a code another phone already took.
    if (used.sdp === data.sdp) say(used.l.dc.readyState === "open" ? `${used.letter} phone is already connected. Next phone: scan the code on screen.` : `Connecting ${used.letter} phone…`);
    else { say(`That phone scanned a code another phone already used. On that phone tap "Scan the laptop again" and scan the code on screen now.`); hz("warn"); }
    return again(); }
  const h = hubPend.get(data.id);
  if (!h) { say(`That code has expired. On the phone tap "Scan the laptop again" and scan the code on screen now.`); hz("warn"); return again(); }
  hubPend.delete(data.id); hubUsed.set(data.id, { l: h.l, letter: h.letter, sdp: data.sdp }); say(`Connecting ${h.letter} phone…`); hz("tick");
  await h.l.pc.setRemoteDescription({ type: "answer", sdp: data.sdp });
  if (hub && hub.id === data.id) { hub = null; hubNext().catch(() => {}); }
  setTimeout(() => { if (h.l.dc.readyState !== "open") say(`${h.letter} phone didn't connect. Check it's on the same Wi-Fi or hotspot as this laptop, then on the phone tap "Scan the laptop again".`); }, 12000);
  again();
}
Object.assign(CAMP_ACT, {
  campHubGo: () => { if (!window.RTCPeerConnection) return toast("This browser can't connect phones. Use Chrome or Edge."); go("campHub"); },
  campJoinGo: () => { if (!window.RTCPeerConnection) return toast("This browser can't connect to the laptop. Use Chrome."); joinSt = null; go("campJoin"); },
  joinAgain: () => { const l = joinSt?.l; if (l) { try { l.pc.close(); } catch (e) {} links = links.filter(x => x !== l); } joinSt = { stage: "scan" }; go("campJoin"); },
  joinPin: () => { const pin = $("#jpin")?.value || ""; if (!/^\d{6,8}$/.test(pin)) { joinSt = { stage: "pin", err: "The camp PIN has 6 to 8 digits." }; return render(); } campPin = pin; joinSt = { stage: "scan", pin }; go("campJoin"); },
});
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "jpin") { e.preventDefault(); CAMP_ACT.joinPin(); } });

/* Phones this laptop has seen today, connected or not, so the team can see at a glance who is still sending. */
const hubSeen = new Map();
function hubBarHTML() {
  const live = hubLinks().filter(l => l.role === "recv"); for (const l of live) hubSeen.set(l.letter, l);
  const all = [...hubSeen.entries()], on = all.filter(([, l]) => l.dc?.readyState === "open");
  return `<div class="hubbar ${on.length ? "on" : ""}"><span class="grow"><b>${on.length} phone${on.length === 1 ? "" : "s"} connected</b>${all.length ? `<span class="hubchips">${all.map(([k, l]) => `<span class="${l.dc?.readyState === "open" ? "" : "off"}">${hubDot(k)}${esc(k)}${l.got ? ` · ${l.got}` : ""}${l.dc?.readyState === "open" ? "" : " · offline"}</span>`).join("")}</span>` : `<small>No phones yet.</small>`}</span>
    <button class="${on.length ? "ghost" : "primary"} sm" data-act="campHubGo">${on.length ? "+ Phone" : "Connect phones"}</button></div>`;
}

/* ---------- Results file ----------
   When the phones can't link (no shared Wi-Fi), each phone saves one file with all its camp results, locked with the
   camp PIN. Send it to the laptop any way (WhatsApp, Bluetooth, Nearby Share, USB) and upload it there. Uploading
   again later only adds what's new. */
const CAMP_FILE_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2h9l5 5v15H6zM14 2v6h6M12 18v-7M9 14l3 3 3-3"/></svg>';
async function campFileSave() {
  const c = curCamp(); if (!c || !campPin) return;
  const items = db.patients.filter(p => p.camp === c.id).map(campBundle).filter(b => b.assessments.length);
  if (!items.length) return toast("No results to save yet. Assess a patient first.");
  const file = JSON.stringify({ app: "MotionPlus Camp File", v: 1, from: c.prefix, n: items.length, data: await campSeal({ app: "MotionPlus Camp Batch", items }) });
  const name = `motionplus-${c.prefix}-${today()}-${new Date().toTimeString().slice(0, 5).replace(":", "")}.json`;
  if (await (window.claude?.use ? saveFile(name, file) : downloadFile(name, file, "application/json"))) toast(`Saved ${items.length} patient${items.length > 1 ? "s" : ""}. Send the file to the laptop and tap Upload results files there.`);
}
document.addEventListener("change", async e => {
  if (!e.target.classList?.contains("campfiles") || !e.target.files?.length) return;
  let pts = 0, bad = 0; const from = new Set();
  for (const f of e.target.files) {
    try { const j = JSON.parse(await f.text()); if (j.app !== "MotionPlus Camp File") throw 0; const d = await campOpen(j.data); if (d.app !== "MotionPlus Camp Batch") throw 0;
      for (const b of d.items || []) { try { campImport(b, "file"); pts++; } catch (err) {} } from.add(j.from); }
    catch (err) { bad++; } }
  e.target.value = ""; hz(pts ? "success" : "warn");
  toast(pts ? `Uploaded ${pts} patient${pts > 1 ? "s" : ""} from ${[...from].join(", ")}${bad ? `. ${bad} file${bad > 1 ? "s" : ""} couldn't open: wrong camp PIN or not a camp file` : ""}.` : "Those files couldn't open. Check they're camp files from phones with the same camp PIN.");
  if (["camp", "campDesk", "patients"].includes(view.name)) render();
});
Object.assign(CAMP_ACT, { campFileSave: () => campFileSave().catch(() => toast("The file couldn't be saved on this phone.")) });

/* ---------- End of camp: everything in one ZIP ----------
   One PDF report per patient, a summary spreadsheet (CSV), a short summary text, and a camp data file locked with
   the camp PIN that can be uploaded again later. Built on the device; nothing leaves it. */
const CAMP_ZIP_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:18px;height:18px;vertical-align:-3px"><path d="M4 7h16v13H4zM4 7l2-4h12l2 4M12 11v6M9 14l3 3 3-3"/></svg>';
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipMake(files) { // files: [{ name, data: Uint8Array }], stored without compression (PDFs are already compressed).
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0; const d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)), dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate());
  for (const f of files) { const nm = enc.encode(f.name), crc = crc32(f.data), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(h.buffer), nm, f.data);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), nm); off += 30 + nm.length + f.data.length; }
  const csize = cen.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: "application/zip" });
}
const csvCell = v => { const t = String(v ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
let zipBusy = false;
async function campZip() {
  const c = curCamp(); if (!c || !campPin || zipBusy) return; zipBusy = true;
  const ps = db.patients.filter(p => p.camp === c.id && db.assessments.some(a => a.pid === p.id)).sort((a, b) => String(a.code).localeCompare(String(b.code)));
  if (!ps.length) { zipBusy = false; return toast("No results in this camp yet."); }
  const say = t => { const el = $("#zipmsg"); if (el) el.textContent = t; };
  openSheet("Finish camp", `<p class="note">Making one ZIP with every report. Keep this screen open.</p><div class="zipbar"><i id="zipfill"></i></div><p class="qrstep" id="zipmsg" aria-live="polite">Starting…</p>`);
  const enc = new TextEncoder(), files = [], rows = [["Code", "Phone", "Age", "Sex", "Date", "Posture score", "Walking score", "Areas found", "Physio tests flagged", "Explained"]], slug = String(c.name).replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "camp";
  let failed = 0;
  try {
    for (let i = 0; i < ps.length; i++) { const p = ps[i], as = db.assessments.filter(a => a.pid === p.id).sort(byDate);
      say(`Report ${i + 1} of ${ps.length}: ${p.code}`); const f = $("#zipfill"); if (f) f.style.width = `${Math.round(100 * i / ps.length)}%`;
      try { const r = await makePdf({ pid: p.id, aids: as.map(a => a.id), title: "Screening Report", asBlob: true }); if (!r) throw 0; files.push({ name: `${slug}/reports/${r.name}`, data: new Uint8Array(await r.blob.arrayBuffer()) }); } catch (e) { failed++; }
      let found = ""; try { const d = await ccLoad(p); found = [...new Set([...d.probs, ...d.tf].map(x => x.area))].join("; "); } catch (e) {}
      const post = as.filter(a => a.tid === "posture").at(-1), gait = as.filter(a => a.tid === "gait").at(-1), tests = as.filter(a => a.tid === "camptests").at(-1);
      rows.push([p.code, String(p.code).split("-")[0], p.age, p.sex, as.at(-1)?.date, post?.values?.score, gait?.values?.score, found, tests ? campTestFlags(tests.values || {}, p).flags.map(x => x.name).join("; ") : "", p.explained ? "Yes" : "No"]);
      await new Promise(r => setTimeout(r, 0)); }
    say("Adding the summary and the camp data file…");
    files.push({ name: `${slug}/camp-summary.csv`, data: enc.encode("﻿" + rows.map(r => r.map(csvCell).join(",")).join("\r\n")) });
    const phones = [...new Set(ps.map(p => String(p.code).split("-")[0]))], expl = ps.filter(p => p.explained).length;
    files.push({ name: `${slug}/README.txt`, data: enc.encode([`${c.name}`, `${c.type} · ${fmt(c.date)}`, "", `Patients with results: ${ps.length}`, `Explained in the consultation room: ${expl}`, `Phones: ${phones.join(", ")}`, `Reports in this ZIP: ${ps.length - failed}${failed ? ` (${failed} couldn't be made; open those patients and tap PDF report)` : ""}`, "", "reports/            one PDF screening report per patient", "camp-summary.csv    every patient in one table (opens in Excel or Google Sheets)", "camp-data-locked.json  all camp records, locked with the camp PIN. Upload it in MotionPlus (Consultation desk, Upload results files) to bring the camp back.", "", `Made ${new Date().toLocaleString()} with MotionPlus Pro.`].join("\r\n")) });
    files.push({ name: `${slug}/camp-data-locked.json`, data: enc.encode(JSON.stringify({ app: "MotionPlus Camp File", v: 1, from: "the camp backup", n: ps.length, data: await campSeal({ app: "MotionPlus Camp Batch", items: ps.map(campBundle) }) })) });
    const f = $("#zipfill"); if (f) f.style.width = "100%"; say("Saving the ZIP…");
    const name = `${slug}-${c.date}-camp.zip`, blob = zipMake(files);
    const ok = await (window.claude?.use ? saveFile(name, blob) : downloadFile(name, blob, "application/zip"));
    closeSheet(true); if (ok) toast(`Saved ${name}: ${ps.length - failed} reports, summary sheet and camp data.${failed ? ` ${failed} report${failed > 1 ? "s" : ""} couldn't be made.` : ""}`);
  } catch (e) { console.error(e); say("The ZIP couldn't be made on this device. Try again, or save reports one by one."); }
  finally { zipBusy = false; }
}
Object.assign(CAMP_ACT, { campZip: () => campZip() });

Object.assign(CAMP_ACT, {
  campRolePick: () => openSheet("What does this device do?", `<p class="note">Each device shows only what it needs, so nobody gets confused.</p>${Object.entries(CAMP_ROLES).map(([k, [n, d]]) => `<button class="hist ${k === campRole() ? "on" : ""}" data-act="campRoleSet" data-r="${k}"><span class="grow"><b>${n}</b><span class="psub">${d}</span></span>${k === campRole() ? `<span class="chip">Now</span>` : ""}</button>`).join("")}`),
  campRoleSet: d => { const c = curCamp(); if (!c || !CAMP_ROLES[d.r]) return; c.role = d.r; save(); closeSheet(true); toast(`This device is now set to ${CAMP_ROLES[d.r][0].toLowerCase()}.`); go("camp"); },
});

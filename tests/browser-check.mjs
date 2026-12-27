/* PetForge Chromium workflow check via CDP. Copyright (c) A.R.J.
   Serves the app locally, drives real user workflows at desktop and
   phone sizes, captures clean screenshots, and fails on console
   errors, horizontal overflow, or broken workflows. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME || [
  path.join(process.env.HOME,
    ".cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell"),
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"
].find((p) => fs.existsSync(p));
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(root, url === "/" ? "index.html" : url);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end(); return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const profile = fs.mkdtempSync("/tmp/petforge-chrome-");
const chrome = spawn(CHROME, ["--headless", "--disable-gpu", "--no-sandbox",
  "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"],
  { stdio: ["ignore", "pipe", "pipe"] });
let wsUrl = null;
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Chrome DevTools timeout")), 30000);
  chrome.stderr.on("data", (d) => {
    const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) { wsUrl = m[1]; clearTimeout(timer); resolve(); }
  });
});
const httpPort = new URL(wsUrl).port;
const target = await (await fetch(
  `http://127.0.0.1:${httpPort}/json/new?http://127.0.0.1:${port}/`,
  { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map();
const consoleErrors = [];
ws.addEventListener("message", (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error")
    consoleErrors.push(msg.params.args.map((a) => a.value || a.description || "").join(" "));
  if (msg.method === "Runtime.exceptionThrown")
    consoleErrors.push("EXCEPTION: " +
      (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
});
const send = (method, params = {}) => new Promise((resolve) => {
  const mid = ++id; pending.set(mid, resolve);
  ws.send(JSON.stringify({ id: mid, method, params }));
});
const evalJs = async (expr) => {
  const r = await send("Runtime.evaluate",
    { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails)
    throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result.result.value;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(name) {
  const r = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(root, "docs", name), Buffer.from(r.result.data, "base64"));
  console.log("screenshot docs/" + name);
}
const checks = [];
const check = (name, cond) => {
  checks.push([name, !!cond]);
  console.log((cond ? "PASS " : "FAIL ") + name);
};
const click = (sel) => evalJs(
  `(()=>{const el=document.querySelector(${JSON.stringify(sel)});
    if(!el) return false; el.click(); return true;})()`);

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride",
  { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await wait(900);

check("empty state offers add pet and samples",
  await evalJs(`document.body.innerText.includes('Welcome to PetForge')`));
check("disclaimer visible on first screen",
  await evalJs(`document.body.innerText.includes('does not diagnose')`));
check("load sample pets", await click('[data-action="load-sample"]'));
await wait(500);
check("today shows sample pets and overdue item",
  await evalJs(`document.body.innerText.includes('Needs attention') &&
    document.body.innerText.includes('Milo')`));
check("dose checklist present",
  await evalJs(`document.querySelectorAll('[data-action="dose-cycle"]').length === 2`));
await evalJs(`document.querySelector('#toast').classList.remove('show')`);
await wait(400);
await shot("screenshot-desktop.png");
// Clean phone screenshot before hostile-data workflow adds test pets
await send("Emulation.setDeviceMetricsOverride",
  { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await wait(600);
await shot("screenshot-mobile.png");
await send("Emulation.setDeviceMetricsOverride",
  { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await wait(500);
check("mark dose given", await click('[data-action="dose-cycle"]'));
await wait(350);
check("dose shows Given and persists",
  await evalJs(`document.body.innerText.includes('✓ Given') &&
    (localStorage.getItem('petforge-v1')||'').includes('"given"')`));
check("feeding toggle present",
  await evalJs(`document.querySelectorAll('[data-action="feed-toggle"]').length >= 2`));

// Pets -> detail -> weight chart
check("nav to pets", await click('[data-action="nav"][data-view="pets"]'));
await wait(350);
check("pet cards for Milo and Luna",
  await evalJs(`document.querySelectorAll('.pet-card').length === 2`));
check("open Milo", await click('.pet-card'));
await wait(400);
check("overview shows microchip and allergy chip",
  await evalJs(`document.body.innerText.includes('985112003456789') &&
    document.body.innerText.includes('Allergy: Chicken protein')`));
check("weight tab", await click('[data-action="tab"][data-tab="weights"]'));
await wait(400);
check("weight chart rendered with stats",
  await evalJs(`!!document.querySelector('.chart-wrap svg polyline') &&
    document.body.innerText.includes('18.6 kg')`));
await evalJs(`document.querySelector('#toast').classList.remove('show');
  window.scrollTo(0, 620)`);
await wait(450);
await shot("screenshot-weight.png");
await evalJs(`window.scrollTo(0, 0)`);
check("medicines tab shows adherence",
  await click('[data-action="tab"][data-tab="medicines"]'));
await wait(350);
check("adherence and supply shown",
  await evalJs(`document.body.innerText.includes('Adherence (30 days)') &&
    document.body.innerText.includes('Supply:')`));
check("vaccines tab shows overdue chip",
  await click('[data-action="tab"][data-tab="vaccines"]'));
await wait(350);
check("overdue vaccine flagged",
  await evalJs(`document.body.innerText.includes('Overdue by')`));
check("back button returns to pets", await click("#backBtn"));
await wait(350);
check("back at pets list",
  await evalJs(`document.querySelector('#viewTitle').innerText === 'Pets'`));

// Add a pet with a hostile name through the real form
check("open add-pet form", await click("#addBtn"));
await wait(450);
check("modal open with focus inside",
  await evalJs(`!!document.querySelector('.modal') &&
    document.querySelector('.modal').contains(document.activeElement)`));
await evalJs(`(()=>{const i=document.querySelector('#f-name');
  i.value='<img src=x onerror=window.__xss=1> Rex';
  i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
await evalJs(`document.querySelector('.modal form').requestSubmit()`);
await wait(500);
check("hostile pet name rendered as text, no injection",
  await evalJs(`window.__xss === undefined &&
    !document.querySelector('img[src="x"]') &&
    document.body.innerText.includes('Rex')`));

// Dirty-form Escape asks before discarding; clean Escape just closes
check("open add-pet form again", await click("#addBtn"));
await wait(450);
await evalJs(`(()=>{const i=document.querySelector('#f-name');
  i.value='Unsaved'; i.dispatchEvent(new Event('input',{bubbles:true}));
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));})()`);
await wait(400);
check("dirty form asks to discard",
  await evalJs(`document.body.innerText.includes('Discard changes?')`));
await evalJs(`(()=>{const b=[...document.querySelectorAll('.modal button')]
  .find(x=>x.innerText==='Cancel'); b && b.click();})()`);
await wait(350);
check("cancel keeps the form open",
  await evalJs(`document.querySelectorAll('.modal').length === 1`));
await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
await wait(350);
await evalJs(`(()=>{const b=[...document.querySelectorAll('.modal button')]
  .find(x=>x.innerText==='Discard'); b && b.click();})()`);
await wait(450);
check("discard closes all dialogs",
  await evalJs(`document.querySelectorAll('.modal').length === 0`));

// Search, emergency, reminders, guide, settings/Pro
check("nav to search", await click('[data-action="nav"][data-view="search"]'));
await wait(350);
await evalJs(`(()=>{const i=document.querySelector('#searchInput');
  i.value='rabies'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
await wait(450);
check("search finds vaccine record",
  await evalJs(`document.body.innerText.includes('Milo · Rabies')`));
check("nav to emergency", await click('[data-action="nav"][data-view="emergency"]'));
await wait(400);
check("switch emergency summary to Milo",
  await evalJs(`(()=>{const b=[...document.querySelectorAll('.switch-btn')]
    .find(x=>x.innerText.includes('Milo')); if(!b) return false; b.click(); return true;})()`));
await wait(350);
check("emergency sheet complete",
  await evalJs(`document.querySelector('#emergencySheet').innerText
    .includes('EMERGENCY SUMMARY') &&
    document.querySelector('#emergencySheet').innerText.includes('Chicken protein')`));
check("nav to reminders", await click('[data-action="nav"][data-view="reminders"]'));
await wait(350);
check("reminders grouped with overdue first",
  await evalJs(`document.body.innerText.includes('Overdue (')`));
check("nav to guide", await click('[data-action="nav"][data-view="guide"]'));
await wait(350);
check("in-app guide complete",
  await evalJs(`document.body.innerText.includes('Backup, import, and data safety') &&
    document.body.innerText.includes('Troubleshooting')`));
check("nav to settings", await click('[data-action="nav"][data-view="settings"]'));
await wait(350);
check("Pro section honest, no fake checkout",
  await evalJs(`document.body.innerText.includes('PetForge Pro') &&
    document.body.innerText.includes('no payment') &&
    !document.body.innerText.toLowerCase().includes('card number')`));
await evalJs(`document.querySelector('#licenseKey').value='PF-XXXX-XXXX-XXXX-XX'`);
check("activate invalid license", await click('[data-action="activate-license"]'));
await wait(350);
check("invalid license rejected with toast",
  await evalJs(`document.querySelector('#toast').innerText.includes('not valid')`));

// Stock follows dose transitions exactly once per dose
check("nav to today for stock cycle", await click('[data-action="nav"][data-view="today"]'));
await wait(350);
const stockOf = () => evalJs(`(()=>{const st=JSON.parse(localStorage.getItem('petforge-v1'));
  const milo=st.pets.find(p=>p.name==='Milo'); return milo.medicines[0].stock;})()`);
const stockBefore = await stockOf();
await click('[data-action="dose-cycle"]'); await wait(300); // given (or next state)
const stockAfterFirst = await stockOf();
check("stock changes by at most one per dose mark",
  Math.abs(stockAfterFirst - stockBefore) <= 1);
// Cycle the same dose three more times back to its starting state
for (let i = 0; i < 3; i++) { await click('[data-action="dose-cycle"]'); await wait(300); }
check("full dose cycle restores stock exactly", (await stockOf()) === stockBefore);

// Quota failure: persistent banner, not hidden by a success toast
await evalJs(`window.__origSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function(){ throw new DOMException('full','QuotaExceededError'); };`);
await click('[data-action="dose-cycle"]'); await wait(400);
check("quota failure shows persistent storage alert",
  await evalJs(`!document.querySelector('#storageAlert').hidden &&
    document.querySelector('#storageAlert').innerText.includes('NOT saved')`));
await evalJs(`Storage.prototype.setItem = window.__origSetItem;`);
await click('[data-action="dose-cycle"]'); await wait(400);
check("storage alert clears after a successful save",
  await evalJs(`document.querySelector('#storageAlert').hidden`));

// Delete a record, then Undo restores it
check("open Milo for delete-undo", await click('[data-action="nav"][data-view="pets"]'));
await wait(350); await click('.pet-card'); await wait(350);
await click('[data-action="tab"][data-tab="vaccines"]'); await wait(350);
const vaccinesBefore = await evalJs(
  `document.querySelectorAll('[data-action="edit-record"]').length`);
await click('[data-action="edit-record"]'); await wait(400);
await evalJs(`document.querySelector('[data-delete]').click()`); await wait(400);
await evalJs(`document.querySelector('[data-confirm]').click()`); await wait(500);
check("record deleted with Undo offered",
  await evalJs(`document.querySelectorAll('[data-action="edit-record"]').length ===
    ${vaccinesBefore} - 1 && !!document.querySelector('.toast-action')`));
await evalJs(`document.querySelector('.toast-action').click()`); await wait(500);
check("undo restores the deleted record",
  await evalJs(`(()=>{const st=JSON.parse(localStorage.getItem('petforge-v1'));
    const milo=st.pets.find(p=>p.name==='Milo');
    return milo && milo.vaccines.length === ${vaccinesBefore};})()`));

// Guide renders as formatted text, never raw markdown
await click('[data-action="nav"][data-view="guide"]'); await wait(350);
check("guide has no raw markdown markers",
  await evalJs(`!document.querySelector('.guide-body').innerText.includes('##') &&
    document.querySelectorAll('.guide-body h3').length >= 10`));

// Long names / labels do not overflow at phone width
await evalJs(`(()=>{const st=JSON.parse(localStorage.getItem('petforge-v1'));
  st.pets[0].name='Averylongpetnamethatmightoverflowthewholelayout'.repeat(2);
  localStorage.setItem('petforge-v1', JSON.stringify(st));})()`);
await send("Page.reload"); await wait(900);
await send("Emulation.setDeviceMetricsOverride",
  { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await wait(600);
check("long pet name: no horizontal overflow (mobile)",
  await evalJs(`document.documentElement.scrollWidth <= window.innerWidth + 1`));
await send("Emulation.setDeviceMetricsOverride",
  { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await wait(400);

// No horizontal overflow, desktop
check("no horizontal overflow (desktop)",
  await evalJs(`document.documentElement.scrollWidth <= window.innerWidth + 1`));

// Phone size
await send("Emulation.setDeviceMetricsOverride",
  { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
check("nav to today (mobile)", await click('[data-action="nav"][data-view="today"]'));
await wait(600);
check("no horizontal overflow (mobile)",
  await evalJs(`document.documentElement.scrollWidth <= window.innerWidth + 1`));
check("phone: bottom nav only, no A.R.J strip above it, no footer bar",
  await evalJs(`(()=>{const r=document.querySelector('#rail').getBoundingClientRect();
    const m=document.querySelector('#main').getBoundingClientRect();
    const vis=(e)=>!!e&&getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().height>0;
    return r.bottom >= window.innerHeight - 2 && r.height < 110 && m.bottom<=r.top+1 &&
      !document.querySelector('.arj-footer') &&
      !vis(document.querySelector('#rail>.arj-links')) &&
      !vis(document.querySelector('.rail-foot')) &&
      !document.querySelector('.arj-panel-links') &&
      document.body.scrollHeight<=window.innerHeight;})()`));
await click('[data-action="nav"][data-view="settings"]'); await wait(450);
check("phone Settings panel: one A.R.J icon set + (c) inside panel, clear of nav",
  await evalJs(`(()=>{const panel=document.querySelector('.arj-panel-links');
    const r=document.querySelector('#rail').getBoundingClientRect();
    const vis=(e)=>!!e&&getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().height>0;
    const links=panel?[...panel.querySelectorAll('.arj-links a')]:[];
    const pr=panel?panel.getBoundingClientRect():null;
    return vis(panel) && links.length===3 &&
      links.map(a=>a.getAttribute('href')).join(' ')==='https://github.com/ARJ-CODEX https://arj-apps.pages.dev https://arj-donate.pages.dev' &&
      panel.innerText.includes('\u00A9 A.R.J') && pr.bottom<=r.top &&
      !vis(document.querySelector('#rail>.arj-links')) &&
      !document.querySelector('.arj-footer');})()`));
await click('[data-action="nav"][data-view="today"]'); await wait(400);
// Reduced motion + offline shell assets
check("service worker file and manifest reachable",
  await evalJs(`Promise.all([fetch('sw.js'),fetch('manifest.webmanifest'),
    fetch('icon-maskable-512.png')]).then(rs=>rs.every(r=>r.ok))`));


// ---- Pre-dump hardening (2026-12-22): export bridge, delete-form,
// Undo interim guard, corrupt-tab recovery, modal chrome, dirty nav ----
await send("Emulation.setDeviceMetricsOverride",
  { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await evalJs(`localStorage.setItem('petforge-v1',
  JSON.stringify(window.PetForgeCore.sampleState())); location.reload();`);
await wait(1000);
const toastText = () => evalJs(`document.querySelector('#toast').innerText`);
await click('[data-action="nav"][data-view="settings"]'); await wait(400);
check("desktop Settings: side-rail A.R.J set only, panel set hidden, no footer",
  await evalJs(`(()=>{const vis=(e)=>!!e&&getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().height>0;
    return vis(document.querySelector('#rail>.arj-links')) &&
      document.querySelectorAll('#rail>.arj-links a').length===3 &&
      !vis(document.querySelector('.arj-panel-links')) &&
      !document.querySelector('.arj-footer');})()`));

// Native save bridge: no success before the shell reports completion
await evalJs(`window.__saved = null;
  window.PetForgeNative = { saveText: (n, m, t) => { window.__saved = [n, m, t]; } };`);
await click('[data-action="export-backup"]'); await wait(350);
check("bridge export asks where to save, no early success toast",
  (await toastText()).includes("Choose where to save") &&
  !(await toastText()).includes("Backup exported."));
check("bridge received a real backup payload",
  await evalJs(`window.__saved && window.__saved[0].endsWith('.json') &&
    JSON.parse(window.__saved[2]).kind === 'petforge-backup'`));
await evalJs(`window.__petforgeSaved(true)`); await wait(250);
check("bridge success toast only after completion",
  (await toastText()).includes("Backup exported."));
await click('[data-action="export-backup"]'); await wait(300);
await evalJs(`window.__petforgeSaved(false)`); await wait(250);
check("bridge cancel reported honestly",
  (await toastText()).includes("not saved"));
await evalJs(`window.PetForgeNative = { saveText: () => { throw new Error('x'); } };`);
await click('[data-action="export-backup"]'); await wait(300);
check("bridge failure reported, export not stuck busy",
  (await toastText()).includes("Export failed"));
await evalJs(`delete window.PetForgeNative;`);

// Capacitor Filesystem + Share with files:[uri], temp copy cleaned up
await evalJs(`window.__share = null; window.__del = null;
  window.Capacitor = { isNativePlatform: () => true, Plugins: {
    Filesystem: {
      writeFile: async (o) => { window.__write = o;
        return { uri: 'file:///cache/' + o.path }; },
      deleteFile: async (o) => { window.__del = o; } },
    Share: { share: async (o) => { window.__share = o;
      return { completed: true }; } } } };`);
await click('[data-action="export-backup"]'); await wait(500);
check("capacitor export shares files:[uri], never a file:// url",
  await evalJs(`window.__share && Array.isArray(window.__share.files) &&
    window.__share.files[0].startsWith('file:///cache/') &&
    !('url' in window.__share) && window.__write.encoding === 'utf8'`));
check("capacitor export shared toast, temp kept for the receiving app",
  (await toastText()).includes("Backup shared.") &&
  await evalJs(`!window.__del`));
await evalJs(`window.__del = null;
  window.Capacitor.Plugins.Share.share =
    async () => { throw new Error('Share canceled'); };`);
await click('[data-action="export-backup"]'); await wait(500);
check("capacitor share cancel is honest and still cleans up",
  (await toastText()).includes("Share cancelled. No file was saved") &&
  await evalJs(`!!window.__del`));
await evalJs(`window.Capacitor = { isNativePlatform: () => true, Plugins: {} };`);
await click('[data-action="export-backup"]'); await wait(350);
check("native shell without save path refuses, no false success",
  (await toastText()).includes("no file was saved"));
await evalJs(`delete window.Capacitor;`);

// Blob download only claims it started; a stray bridge callback
// cannot claim a save that never happened (round-1 Qwen findings)
await click('[data-action="export-backup"]'); await wait(400);
check("blob export claims only download started, not saved",
  (await toastText()).includes("Download started") &&
  !(await toastText()).includes("Backup exported."));
await evalJs(`window.__petforgeSaved(true)`); await wait(300);
check("stray save callback does not claim success",
  !(await toastText()).includes("File saved."));

// Deleting from the edit form closes the form too
await click('[data-action="nav"][data-view="pets"]'); await wait(350);
await click('.pet-card'); await wait(350);
await click('[data-action="tab"][data-tab="vaccines"]'); await wait(350);
const vacBefore = await evalJs(
  `document.querySelectorAll('[data-action="edit-record"]').length`);
await click('[data-action="edit-record"]'); await wait(400);
await evalJs(`document.querySelector('[data-delete]').click()`); await wait(400);
await evalJs(`document.querySelector('[data-confirm]').click()`); await wait(500);
check("delete from form closes confirm and form, Undo offered",
  await evalJs(`document.querySelectorAll('.modal').length === 0 &&
    !!document.querySelector('.toast-action')`));
// Interim change, then Undo must ask instead of discarding it silently
await evalJs(`window.__undoBtn = document.querySelector('.toast-action');`);
await click('[data-action="nav"][data-view="today"]'); await wait(350);
await click('[data-action="dose-cycle"]'); await wait(400);
// The dose toast replaces the Undo toast; invoke the captured Undo
// handler to prove the epoch guard itself refuses a silent revert.
await evalJs(`window.__undoBtn.click()`); await wait(450);
check("undo after an interim change asks first",
  await evalJs(`document.body.innerText.includes('discard newer changes')`));
await evalJs(`(()=>{const b=[...document.querySelectorAll('.modal button')]
  .find(x=>x.innerText==='Cancel'); b && b.click();})()`);
await wait(400);
check("cancelling that undo keeps both changes",
  await evalJs(`(()=>{const st=JSON.parse(localStorage.getItem('petforge-v1'));
    const milo=st.pets.find(p=>p.name==='Milo');
    return milo.vaccines.length === ${vacBefore} - 1;})()`));

// Valid data from another tab reloads here
await evalJs(`(()=>{const st=JSON.parse(localStorage.getItem('petforge-v1'));
  st.pets[0].name='MiloTwo';
  window.dispatchEvent(new StorageEvent('storage',
    { key: 'petforge-v1', newValue: JSON.stringify(st) }));})()`);
await wait(450);
check("valid other-tab data reloads here",
  await evalJs(`document.body.innerText.includes('MiloTwo')`));

// Corrupt data from another tab: preserved, and later saves still work
await evalJs(`window.dispatchEvent(new StorageEvent('storage',
  { key: 'petforge-v1', newValue: '{corrupt-bytes' }));`);
await wait(400);
check("corrupt other-tab data preserved with alert",
  await evalJs(`!document.querySelector('#storageAlert').hidden &&
    localStorage.getItem('petforge-v1-unreadable-backup') === '{corrupt-bytes'`));
await click('[data-action="dose-cycle"]'); await wait(450);
check("save after corrupt adoption succeeds (not blocked forever)",
  await evalJs(`(()=>{try{const st=JSON.parse(localStorage.getItem('petforge-v1'));
    return Array.isArray(st.pets) && st.pets.length > 0;}catch(e){return false;}})()`));

// Corrupt bytes that cannot be preserved separately must not be
// destroyed by an ordinary save (round-1 Qwen findings)
await evalJs(`localStorage.setItem('petforge-v1-unreadable-backup',
  '{older-preserved');
  localStorage.setItem('petforge-v1', '{newer-corrupt');
  window.dispatchEvent(new StorageEvent('storage',
    { key: 'petforge-v1', newValue: '{newer-corrupt' }));`);
await wait(400);
await click('[data-action="dose-cycle"]'); await wait(450);
check("save refuses to destroy unpreserved corrupt bytes",
  await evalJs(`localStorage.getItem('petforge-v1') === '{newer-corrupt' &&
    document.querySelector('#toast').innerText.includes('Not saved') &&
    document.body.innerText.includes('Discard preserved copy')`));
await evalJs(`(()=>{const b=[...document.querySelectorAll('#storageAlert button')]
  .find(x=>x.innerText==='Discard preserved copy'); b && b.click();})()`);
await wait(400);
await evalJs(`document.querySelector('[data-confirm]').click()`);
await wait(450);
check("explicit discard lets saving resume",
  (await toastText()).includes("Preserved copy discarded"));
await evalJs(`localStorage.setItem('petforge-v1',
  JSON.stringify(window.PetForgeCore.sampleState())); location.reload();`);
await wait(1000);

// Unsaved (quota-failed) changes are not silently discarded by an
// other-tab reload; the user chooses explicitly
await evalJs(`window.__origSetItem2 = Storage.prototype.setItem;
  Storage.prototype.setItem = function(k, v){
    if (k === 'petforge-v1')
      throw new DOMException('full','QuotaExceededError');
    return window.__origSetItem2.call(this, k, v); };`);
await click('[data-action="dose-cycle"]'); await wait(400);
await evalJs(`Storage.prototype.setItem = window.__origSetItem2;
  (()=>{const st=window.PetForgeCore.sampleState();
    st.pets[0].name='OtherTabPet';
    localStorage.setItem('petforge-v1', JSON.stringify(st));
    window.dispatchEvent(new StorageEvent('storage',
      { key: 'petforge-v1', newValue: JSON.stringify(st) }));})()`);
await wait(500);
check("other-tab reload held while unsaved changes exist",
  await evalJs(`!document.body.innerText.includes('OtherTabPet') &&
    document.body.innerText.includes('Discard unsaved and reload')`));
await evalJs(`(()=>{const b=[...document.querySelectorAll('#storageAlert button')]
  .find(x=>x.innerText==='Discard unsaved and reload'); b && b.click();})()`);
await wait(500);
check("explicit discard reloads the other-tab data",
  await evalJs(`document.body.innerText.includes('OtherTabPet')`));
await evalJs(`localStorage.setItem('petforge-v1',
  JSON.stringify(window.PetForgeCore.sampleState())); location.reload();`);
await wait(1000);

// Modal locks scroll and inerts the background, then restores both
await click("#addBtn"); await wait(450);
check("long dialog scrolls internally to its end",
  await evalJs(`(()=>{const m=document.querySelector('.modal');
    m.scrollTop = m.scrollHeight;
    return m.scrollHeight > m.clientHeight && m.scrollTop > 0;})()`));
check("open dialog inerts background and locks scroll",
  await evalJs(`document.querySelector('#app').hasAttribute('inert') &&
    document.body.style.overflow === 'hidden'`));
await evalJs(`document.dispatchEvent(
  new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
await wait(500);
check("closing dialog restores background and scroll",
  await evalJs(`!document.querySelector('#app').hasAttribute('inert') &&
    document.body.style.overflow === '' &&
    document.querySelectorAll('.modal').length === 0`));

// Leaving Settings with unsaved preferences asks first
await click('[data-action="nav"][data-view="settings"]'); await wait(400);
await evalJs(`document.querySelector('#setCurrency').value = 'EUR';`);
await click('[data-action="nav"][data-view="today"]'); await wait(450);
check("dirty settings nav asks before discarding",
  await evalJs(`document.body.innerText.includes('Discard unsaved changes?') &&
    document.querySelector('#viewTitle').innerText === 'Settings'`));
await evalJs(`document.querySelector('[data-confirm]').click()`); await wait(500);
check("discard confirms leaving settings",
  await evalJs(`document.querySelector('#viewTitle').innerText === 'Today'`));

// Backdrop click closes a clean dialog; root Back asks Stay/Exit
await click("#addBtn"); await wait(450);
await evalJs(`document.querySelector('.modal-backdrop')
  .dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
await wait(500);
check("backdrop click closes a clean dialog",
  await evalJs(`document.querySelectorAll('.modal').length === 0`));
await evalJs(`window.__arjBack()`); await wait(450);
check("root Back asks Stay or Exit",
  await evalJs(`document.body.innerText.includes('Exit PetForge?') &&
    document.body.innerText.includes('Stay')`));
await evalJs(`(()=>{const b=[...document.querySelectorAll('button')]
  .find(x=>x.innerText==='Stay'); b && b.click();})()`);
await wait(400);
check("Stay keeps the app open",
  await evalJs(`!document.body.innerText.includes('Exit PetForge?')`));

// Round-2 audit: Back button asks before discarding dirty preferences
await click('[data-action="nav"][data-view="settings"]'); await wait(400);
await evalJs(`document.querySelector('#setCurrency').value = 'EUR';`);
await click("#backBtn"); await wait(450);
check("dirty settings Back button asks before discarding",
  await evalJs(`document.body.innerText.includes('Discard unsaved changes?') &&
    document.querySelector('#viewTitle').innerText === 'Settings'`));
await evalJs(`(()=>{const b=[...document.querySelectorAll('.modal button')]
  .find(x=>x.innerText==='Cancel'); b && b.click();})()`);
await wait(400);
check("cancelling keeps dirty settings open",
  await evalJs(`document.querySelector('#viewTitle').innerText === 'Settings' &&
    document.querySelector('#setCurrency').value === 'EUR'`));
await click("#backBtn"); await wait(400);
await evalJs(`document.querySelector('[data-confirm]').click()`); await wait(500);
check("discard confirms leaving settings via Back",
  await evalJs(`document.querySelector('#viewTitle').innerText === 'Today'`));

// Round-2 audit: saving while a chosen photo is still being reduced
// must wait instead of silently saving without the photo
await click("#addBtn"); await wait(450);
await evalJs(`(()=>{const i=document.querySelector('#f-name');
  i.value='PhotoPet';
  i.dispatchEvent(new Event('input',{bubbles:true}));
  const bytes=Uint8Array.from(atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII='),
    c=>c.charCodeAt(0));
  const dt=new DataTransfer();
  dt.items.add(new File([bytes],'pet.png',{type:'image/png'}));
  const input=document.querySelector('input[type="file"]');
  input.files=dt.files;
  input.dispatchEvent(new Event('change',{bubbles:true}));
  document.querySelector('.modal form').requestSubmit();})()`);
await wait(350);
check("save during photo reduction waits, form stays open",
  await evalJs(`!!document.querySelector('.modal') &&
    document.body.innerText.includes('still being prepared') &&
    document.querySelector('#f-name').maxLength === 80`));
await wait(900);
check("photo preview appears after reduction",
  await evalJs(`!!document.querySelector('[data-photo-preview]')`));
await evalJs(`document.querySelector('.modal form').requestSubmit()`);
await wait(600);
check("pet saved with the reduced photo",
  await evalJs(`(()=>{const st=JSON.parse(localStorage.getItem('petforge-v1'));
    const p=st.pets.find(x=>x.name==='PhotoPet');
    return !!p && p.photo.startsWith('data:image/jpeg');})()`));

// Paid-tier improvements free: templates, PDF/ICS buttons, attachments
await evalJs(`(()=>{const st=window.PetForgeCore.sampleState();
  localStorage.setItem('petforge-v1', JSON.stringify(st)); location.reload();})()`);
await wait(700);
await click('[data-action="nav"][data-view="pets"]'); await wait(400);
await click('[data-action="open-pet"]'); await wait(500);
check("pet overview shows free PDF, calendar, and care templates",
  await evalJs(`document.body.innerText.includes('Vet record PDF (free)') &&
    document.body.innerText.includes('Calendar (.ics)') &&
    document.body.innerText.includes('Care plan templates (free)') &&
    document.body.innerText.includes('not a medical schedule')`));
const apptBefore = await evalJs(
  `JSON.parse(localStorage.getItem('petforge-v1')).pets[0].appointments.length`);
await click('[data-action="template-add"]'); await wait(500);
check("template add creates one appointment reminder",
  await evalJs("JSON.parse(localStorage.getItem('petforge-v1'))" +
    ".pets[0].appointments.length === " + (apptBefore + 1)));
// Attach a scanned photo to a document record through the real form
await click('[data-action="tab"][data-tab="documents"]'); await wait(400);
await click('[data-action="add-record"][data-kind="documents"]'); await wait(450);
await evalJs(`(()=>{const t=document.querySelector('#f-title');
  t.value='Lab result scan';
  t.dispatchEvent(new Event('input',{bubbles:true}));
  const bytes=Uint8Array.from(atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII='),
    c=>c.charCodeAt(0));
  const dt=new DataTransfer();
  dt.items.add(new File([bytes],'lab-scan.png',{type:'image/png'}));
  const input=document.querySelector('[data-attachments-input]');
  input.files=dt.files;
  input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
await wait(900);
check("attachment preview listed in form",
  await evalJs(`document.body.innerText.includes('lab-scan.png') &&
    !!document.querySelector('.attachment-item img')`));
await evalJs(`document.querySelector('.modal form').requestSubmit()`);
await wait(600);
check("document saved with bounded JPEG attachment, shown with count",
  await evalJs(`(()=>{const st=JSON.parse(localStorage.getItem('petforge-v1'));
    const d=st.pets[0].documents.find(x=>x.title==='Lab result scan');
    return !!d && d.attachments.length===1 &&
      d.attachments[0].photo.startsWith('data:image/jpeg') &&
      document.body.innerText.includes('lab-scan.png');})()`));
// Phone width: new overview content scrolls, no horizontal overflow
await send("Emulation.setDeviceMetricsOverride",
  { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await click('[data-action="tab"][data-tab="overview"]'); await wait(500);
const phoneMetrics = await evalJs(`(()=>{const m=document.querySelector('#main'); m.scrollTop=100000;
  return {sw: document.documentElement.scrollWidth, iw: window.innerWidth,
    y: m.scrollTop, h: document.body.scrollHeight,
    dh: document.documentElement.scrollHeight,
    tpl: document.body.innerText.includes('Care plan templates'),
    title: document.querySelector('#viewTitle').innerText};})()`);
console.log("phone metrics", JSON.stringify(phoneMetrics));
check("phone overview: no horizontal overflow, page scrolls to templates",
  phoneMetrics.sw <= phoneMetrics.iw + 1 && phoneMetrics.y > 0);
await send("Emulation.setDeviceMetricsOverride",
  { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await wait(400);

check("no console errors", consoleErrors.length === 0);
if (consoleErrors.length) console.error(consoleErrors.join("\n"));

ws.close();
chrome.kill("SIGKILL");
server.close();
fs.rmSync(profile, { recursive: true, force: true });
const failed = checks.filter(([, ok]) => !ok);
console.log(`\nBrowser checks: ${checks.length - failed.length}/${checks.length} passed`);
process.exit(failed.length ? 1 : 0);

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
const CHROME = process.env.CHROME || path.join(process.env.HOME,
  ".cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell");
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
check("bottom paw-trail nav visible",
  await evalJs(`(()=>{const r=document.querySelector('#rail').getBoundingClientRect();
    return r.bottom >= window.innerHeight - 2 && r.height < 120;})()`));
// Reduced motion + offline shell assets
check("service worker file and manifest reachable",
  await evalJs(`Promise.all([fetch('sw.js'),fetch('manifest.webmanifest'),
    fetch('icon-maskable-512.png')]).then(rs=>rs.every(r=>r.ok))`));

check("no console errors", consoleErrors.length === 0);
if (consoleErrors.length) console.error(consoleErrors.join("\n"));

ws.close();
chrome.kill("SIGKILL");
server.close();
fs.rmSync(profile, { recursive: true, force: true });
const failed = checks.filter(([, ok]) => !ok);
console.log(`\nBrowser checks: ${checks.length - failed.length}/${checks.length} passed`);
process.exit(failed.length ? 1 : 0);

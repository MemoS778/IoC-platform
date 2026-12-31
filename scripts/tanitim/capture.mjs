// Gerçek sunucuda (8000) ekran görüntüsü alır. Kullanım: node shots.mjs <çıktı-dizini> <gösterge>...
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [out, ...indicators] = process.argv.slice(2);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = await mkdtemp(join(tmpdir(), 'ioc-shots-'));
const browser = spawn('/usr/bin/brave', ['--headless=new', '--no-sandbox', '--remote-debugging-port=9231', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
async function until(fn, label, tries = 300) {
  for (let i = 0; i < tries; i++) {
    try { const v = await fn(); if (v) return v; } catch {}
    await pause(100);
  }
  throw new Error('Timed out: ' + label);
}
try {
  const endpoint = await until(async () => (await (await fetch('http://127.0.0.1:9231/json/version')).json()).webSocketDebuggerUrl, 'browser');
  const ws = new WebSocket(endpoint);
  await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
  let seq = 0, session;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data); const p = pending.get(m.id);
    if (p) { pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq; pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
  });
  const t = await send('Target.createTarget', { url: 'about:blank' });
  session = (await send('Target.attachToTarget', { targetId: t.targetId, flatten: true })).sessionId;
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1.5, mobile: false });
  const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const shot = async (name, full = true) => {
    await ev("(()=>{if(!document.getElementById('nt')){const s=document.createElement('style');s.id='nt';s.textContent='.toast{display:none!important}';document.head.append(s)}})()");
    await ev('document.fonts.ready'); await pause(400);
    const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full });
    await writeFile(join(out, name + '.png'), Buffer.from(s.data, 'base64'));
    console.log('saved', name);
  };
  const nav = (label) => ev(`[...document.querySelectorAll('.mainnav button')].find(b=>b.textContent===${JSON.stringify(label)}).click()`);
  const go = async () => { await send('Page.navigate', { url: 'http://127.0.0.1:8000' }); await until(() => ev("!!document.querySelector('#indicator')"), 'load'); await pause(800); };

  await go();
  await ev("localStorage.setItem('ioc-theme','dark');localStorage.setItem('ioc-signal','off')");
  await go(); await pause(2500); await shot('start', false);
  const type = async (value) => {
    await ev(`(()=>{const e=document.querySelector('#indicator');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await pause(600);
  };
  // Canlı akış: önbellekte olmayan gerçek bir C2 IP'si, sorgu süresince kare kare.
  await type('50.16.16.211');
  await shot('typed', false);
  await ev("document.querySelector('.query-input button.primary').click()");
  const t0 = Date.now(); let n = 0;
  while (!(await ev("!!document.querySelector('.result-indicator h1')")) && Date.now() - t0 < 60000) {
    const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
    await writeFile(join(out, `live-${String(n++).padStart(3, '0')}.jpg`), Buffer.from(s.data, 'base64'));
    await writeFile(join(out, `live-${String(n - 1).padStart(3, '0')}.t`), String(Date.now() - t0));
    await pause(120);
  }
  console.log('live frames', n, Date.now() - t0);
  const sec = async (name, id, offset = 0) => {
    await ev(`(()=>{const e=document.getElementById(${JSON.stringify(id)});window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 80 + ${offset})})()`);
    await pause(1200); await shot(name, false);
  };
  await go(); await type('162.243.103.246');
  await ev("document.querySelector('.query-input button.primary').click()");
  await until(() => ev("!!document.querySelector('.result-indicator h1')"), 'ip', 900);
  await pause(2000);
  await ev('window.scrollTo(0,0)'); await pause(800); await shot('ip-top', false);
  await sec('ip-timeline', 'sec-zaman', -40);
  await sec('ip-net', 'sec-ag');
  await sec('ip-otx', 'sec-rapor');
  await sec('ip-graph', 'sec-iliski');
  await sec('ip-evidence', 'sec-kanit');
  await go(); await type('github.com');
  await ev("document.querySelector('.query-input button.primary').click()");
  await until(() => ev("!!document.querySelector('.result-indicator h1')"), 'domain', 1500);
  await pause(2500);
  await ev('window.scrollTo(0,0)'); await pause(800); await shot('dom-top', false);
  await sec('dom-subs', 'sec-alt');
  await sec('dom-certs', 'sec-sertifika');
  await sec('dom-graph', 'sec-iliski');
  await go(); await nav('Toplu Analiz'); await pause(1500); await shot('batch', false);
} finally {
  browser.kill();
  await rm(profile, { recursive: true, force: true });
}

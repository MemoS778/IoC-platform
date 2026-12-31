// Isolated Chromium acceptance test. Uses Node's native WebSocket, no browser package.
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import net from 'node:net';
const root = resolve(import.meta.dirname, '../..');
const output = join(root, 'frontend/test-results');
const profile = await mkdtemp(join(tmpdir(), 'ioc-test-browser-'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function available(port) {
  await new Promise((ok, no) => {
    const server = net.createServer();
    server.once('error', no);
    server.listen(port, '127.0.0.1', () => server.close(ok));
  });
}
async function until(fn, label) {
  for (let i = 0; i < 100; i++) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {}
    await pause(100);
  }
  throw new Error('Timed out: ' + label);
}
let browser, server, ws;
try {
  await available(8000);
  await available(9229);
  await mkdir(output, { recursive: true });
  server = spawn(join(root, '.venv/bin/python'), ['tests/browser_server.py'], {
    cwd: root,
    env: { ...process.env, PYTHONPATH: root },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  server.stderr.on('data', () => {});
  await until(async () => (await fetch('http://127.0.0.1:8000/api/config')).ok, 'fixture API');
  browser = spawn(
    process.env.IOC_TEST_BROWSER || 'chromium',
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--remote-debugging-address=127.0.0.1',
      '--remote-debugging-port=9229',
      '--user-data-dir=' + profile,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  browser.on('error', (error) => console.error(error.message));
  const endpoint = await until(
    async () =>
      (await (await fetch('http://127.0.0.1:9229/json/version')).json()).webSocketDebuggerUrl,
    'test browser',
  );
  ws = new WebSocket(endpoint);
  await new Promise((ok, no) => {
    ws.addEventListener('open', ok, { once: true });
    ws.addEventListener('error', no, { once: true });
  });
  let seq = 0,
    session;
  const pending = new Map();
  const runtimeErrors = [];
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === 'Runtime.exceptionThrown')
      runtimeErrors.push(msg.params.exceptionDetails.text);
    const p = pending.get(msg.id);
    if (p) {
      pending.delete(msg.id);
      msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
    }
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }
  const target = await send('Target.createTarget', { url: 'about:blank' });
  session = (await send('Target.attachToTarget', { targetId: target.targetId, flatten: true }))
    .sessionId;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  async function evaluate(expression) {
    const r = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  }
  async function waitText(text) {
    return until(() => evaluate(`document.body.innerText.includes(${JSON.stringify(text)})`), text);
  }
  async function click(text, selector = 'button') {
    const found = await evaluate(
      `(()=>{const b=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.textContent.trim()===${JSON.stringify(text)}||e.getAttribute('aria-label')===${JSON.stringify(text)});if(!b||b.disabled)return false;b.click();return true})()`,
    );
    assert(found, 'Control not found: ' + text);
  }
  async function input(value) {
    await evaluate(
      `(()=>{const e=document.querySelector('#indicator');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`,
    );
    await pause(400);
  }
  async function screenshot(name) {
    await evaluate('document.fonts.ready');
    const shot = await send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
    });
    await writeFile(join(output, name + '.png'), Buffer.from(shot.data, 'base64'));
  }
  async function noOverflow() {
    assert(
      await evaluate('document.documentElement.scrollWidth<=innerWidth'),
      'Page overflows viewport',
    );
  }
  await send('Page.navigate', { url: 'http://127.0.0.1:8000' });
  await waitText('İlk araştırman burada başlayacak');
  await screenshot('desktop-start');
  await click('Analiz Geçmişi');
  await waitText('Henüz gösterilecek analiz yok');
  await click('Gösterge Analizi');
  await click('1.1.1.1');
  assert.equal(await evaluate("document.querySelector('#indicator').value"), '1.1.1.1');
  await waitText('İlk araştırman burada başlayacak');
  await input('geçersiz girdi');
  await click('Analiz Et');
  await until(
    () => evaluate("document.querySelector('#indicator').getAttribute('aria-invalid')==='true'"),
    'inline validation',
  );
  assert(await evaluate("document.querySelector('.field-error').textContent.length>0"));
  console.log('PASS empty history, example chips and invalid input');
  await click('Nasıl Kullanılır');
  await waitText('Tanıtımı dinle');
  assert.equal(await evaluate("document.querySelectorAll('.guide-steps li').length"), 9);
  assert(
    await evaluate(
      "fetch('/sounds/rehber-0.mp3').then(r=>r.ok&&r.headers.get('content-type').includes('audio'))",
    ),
    'narration audio served',
  );
  await click('Tanıtımı dinle');
  await until(
    () => evaluate("!!document.querySelector('.guide-steps li.now#rehber-0')"),
    'guide step',
  );
  await screenshot('desktop-guide');
  await click('Gösterge Analizi');
  console.log('PASS how-to page and narration');
  await input('1.1.1.1');
  await click('Analiz Et');
  await waitText('Kısmi sonuç');
  await waitText('Zaman aşımı');
  await waitText('DEMO · Kurgusal bulgular');
  assert(await evaluate("document.querySelector('.result-indicator h1').textContent==='1.1.1.1'"));
  await screenshot('desktop-result');
  await evaluate(
    `(()=>{const e=document.querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'DEMO: Yerel kayıtları kontrol et.');e.dispatchEvent(new Event('input',{bubbles:true}))})()`,
  );
  await click('Değerlendirmeyi kaydet');
  await waitText('İnceleme notları kaydedildi.');
  // Dosya bölüm menüsü: bağlantı ilgili bölümü seçili yapar.
  await evaluate(
    `[...document.querySelectorAll('.dossier-rail nav a')].find(a=>a.textContent.startsWith('Kaynak kanıtı')).click()`,
  );
  await until(
    () =>
      evaluate(
        `document.querySelector('.dossier-rail nav a.on')?.textContent.startsWith('Kaynak kanıtı')`,
      ),
    'dossier navigation',
  );
  assert(await evaluate(`!document.querySelector('[role=tab]')`), 'tabs removed');
  await waitText('Ağ ve konum');
  await waitText('İstihbarat raporları');
  await waitText('Bağlantı kanıtı');
  await evaluate(
    `document.querySelector('[aria-label="domain: resolver.example"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`,
  );
  assert.equal(
    await evaluate("document.querySelector('.node-panel code').textContent"),
    'resolver.example',
  );
  await click('Yakınlaştır');
  await screenshot('desktop-graph');
  await click('Yeni araştırma');
  await click('Analiz Geçmişi');
  await until(() => evaluate("!!document.querySelector('.indicator-link')"), 'history rows');
  await click('1.1.1.1', '.indicator-link');
  await waitText('Hızlı inceleme');
  await waitText('Tam raporu aç');
  await click('Tam raporu aç');
  await until(
    () => evaluate("document.querySelector('textarea').value.includes('DEMO:')"),
    'persisted notes',
  );
  console.log(
    'PASS valid query, partial results, source graph, dossier navigation, review persistence and quick panel',
  );
  await click('Toplu Analiz');
  await waitText('Toplu analiz');
  await evaluate(
    `(()=>{const e=document.querySelector('#batch-text');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'8.8.8.8\\n10.0.0.1\\n8.8.8.8\\nexample.org');e.dispatchEvent(new Event('input',{bubbles:true}))})()`,
  );
  // Yalnızca InternetDB: hızlı çalışır ve alan adını desteklemediği için "Atlandı" durumu sınanır.
  await evaluate(
    `[...document.querySelectorAll('.batch-panel .provider-chip')].filter(b=>!b.textContent.includes('InternetDB')&&b.getAttribute('aria-pressed')==='true').forEach(b=>b.click())`,
  );
  await click('Toplu analizi başlat');
  await waitText('Toplu sorgu tamamlandı.');
  await waitText('Geçersiz');
  await waitText('Tekrar');
  await waitText('Atlandı');
  await noOverflow();
  await screenshot('desktop-batch');
  await click('Raporu aç');
  await until(
    () => evaluate("document.querySelector('.result-indicator h1')?.textContent==='8.8.8.8'"),
    'batch report opens',
  );
  console.log('PASS batch analysis: invalid, duplicate, unsupported type and report link');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  await click('Yeni araştırma');
  await screenshot('mobile-start');
  await noOverflow();
  await click('Menüyü aç');
  await click('Analiz Geçmişi');
  await waitText('Analiz geçmişi');
  await noOverflow();
  await click('Yeni analiz');
  await click('SHA256 örneği');
  await until(
    () => evaluate("document.querySelector('.query-input .type-badge')?.textContent==='SHA256'"),
    'hash detection',
  );
  await click('Analiz Et');
  await until(() => evaluate("!!document.querySelector('.result-indicator h1')"), 'hash report');
  const hash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  assert.equal(await evaluate("document.querySelector('.result-indicator h1').textContent"), hash);
  await waitText('Dosya kimliği');
  await noOverflow();
  await screenshot('mobile-hash');
  await click('Ham Veri');
  await until(() => evaluate("!!document.querySelector('.raw-panel pre')"), 'raw data');
  await noOverflow();
  assert.deepEqual(runtimeErrors, []);
  console.log('PASS 390px mobile navigation, long hash, raw data overflow and reduced motion');
  console.log('Screenshots: frontend/test-results/');
} finally {
  ws?.close();
  browser?.kill('SIGTERM');
  server?.kill('SIGTERM');
  await pause(500);
  await rm(profile, { recursive: true, force: true });
}

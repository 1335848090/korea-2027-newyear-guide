// Bump VERSION when deploying a new edition. Paths are relative to chongqing/.
const VERSION = '20261226-10';
const EXTRA_SHELL = [
  './aa.js', './aa.css', './trip.js', './trip.css', './sync.js', './geo.js',
  './leaflet.js', './leaflet.css', './tripmap.js','./tripmap.css'
];
const scope = new URL(self.registration.scope);
const home = scope.href;
const key = 'cq-newyear:' + scope.pathname + ':';
const shellName = key + 'shell-' + VERSION;
const mediaName = key + 'media';
const absolute = path => new URL(path, scope).href;
const shell = new Set([
  './', './install.js', './install.css', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './touch-180.png', './travel-icon.svg',
  ...EXTRA_SHELL
].map(absolute));
// Deliberately enumerate public media. No API, location, external map tiles or room URLs.
const media = new Set([
  './share.png',
  ...Array.from({length:38}, (_, i) => './frames/' + String(i+1).padStart(2,'0') + '.svg'),
  "./scenes/039c3bbdc188.jpg",
  "./scenes/1958778fa482.jpg",
  "./scenes/22273698c2b1.jpg",
  "./scenes/2997df084153.jpg",
  "./scenes/35c40b1ddaf4.jpg",
  "./scenes/363cf2ccaa85.jpg",
  "./scenes/399495fa04ad.jpg",
  "./scenes/45f70f11f1b8.jpg",
  "./scenes/595c8aaa4dd3.jpg",
  "./scenes/64e670330da3.jpg",
  "./scenes/68bd844ba8a9.jpg",
  "./scenes/78f664797f4d.jpg",
  "./scenes/8edb051d1dd1.jpg",
  "./scenes/a85377d45423.jpg",
  "./scenes/a9ce94ffe240.jpg",
  "./scenes/bea347b3e4b2.png",
  "./scenes/c15dbe50a532.jpg",
  "./scenes/d19f9bcd856d.jpg",
  "./scenes/d315da89a89f.jpg",
  "./scenes/e9cc8c1bf595.png",
  "./scenes/f50744f42f2d.jpg",
  "./scenes/f57de5c346a4.jpg",
  "./scenes/fac568426059.jpg",
  "./scenes/ff6cf08019f8.jpg",
  "./trio/01-749e175c.jpg",
  "./trio/02-f8151983.jpg",
  "./trio/03-c1ded962.jpg",
  "./trio/04-49115f15.jpg",
  "./trio/05-22f6ee40.jpg",
  "./trio/06-a23ffea7.jpg",
  "./trio/07-dd41c989.jpg",
  "./trio/08-d60571e3.jpg",
  "./trio/09-da557a70.jpg",
  "./trio/10-baaf7969.jpg",
  "./trio/11-485f9150.jpg",
  "./trio/12-922e2779.jpg",
  "./trio/13-3daa15ba.jpg",
  "./trio/14-279684be.jpg",
  "./trio/15-3f3cb85d.jpg",
  "./trio/16-13112674.jpg",
  "./trio/17-c748acc2.jpg",
  "./trio/18-079a37f5.jpg",
  "./trio/19-36722583.jpg",
  "./trio/20-3039d461.jpg",
  "./trio/21-cdb806c5.jpg",
  "./trio/22-cf253da9.jpg",
  "./trio/23-b6ef75d1.jpg",
  "./trio/24-69e3218b.jpg",
  "./trio/25-10b232dd.jpg",
  "./trio/26-4eab9188.jpg",
  "./trio/27-ea88dbfe.jpg",
  "./trio/28-3edc55c3.jpg",
  "./trio/29-f52efc38.jpg",
  "./trio/30-bd7aefef.jpg",
  "./trio/31-dabeba61.jpg",
  "./trio/32-80fe9130.jpg",
  "./trio/33-7f9dfd17.jpg",
  "./trio/34-c0be2c0d.jpg",
  "./trio/35-6724c928.jpg",
  "./trio/36-6f2b80a3.jpg",
  "./trio/37-3428f2e6.jpg",
  "./trio/38-ab44bc21.jpg",
  "./trio/39-f8fde719.jpg",
  "./trio/40-cdc52f0f.jpg",
  "./trio/41-d27733e8.jpg",
  "./trio/42-746268af.jpg",
  "./trio/43-3fd84988.jpg",
  "./trio/44-ab834607.jpg",
  "./trio/45-85a2aa75.jpg",
  "./trio/46-e8183237.jpg",
  "./trio/47-9c59a971.jpg",
  "./trio/48-9229f266.jpg",
  "./trio/49-7113f2c1.jpg",
  "./trio/50-5e42dfa3.jpg",
  "./trio/51-094e5035.jpg",
  "./trio/52-467c47d1.jpg",
  "./trio/53-f985032f.jpg",
  "./trio/54-831a5fdf.jpg",
].map(absolute));
function safeRequest(url) {
  return new Request(url, {
    cache: 'no-cache', credentials: 'omit', mode: 'same-origin',
    redirect: 'error', referrerPolicy: 'no-referrer'
  });
}
function typeOK(url, response) {
  if (response.status !== 200 || response.redirected || response.type !== 'basic') return false;
  const mime = response.headers.get('content-type') || '';
  if (url === home) return mime.includes('text/html');
  if (/\.js$/.test(url)) return /javascript|ecmascript/.test(mime);
  if (/\.css$/.test(url)) return mime.includes('text/css');
  if (/\.webmanifest$/.test(url)) return !mime.includes('text/html');
  return mime.startsWith('image/');
}
async function loadShell() {
  const cache = await caches.open(shellName);
  await Promise.all([...shell].map(async url => {
    const res = await fetch(safeRequest(url));
    if (!typeOK(url, res)) throw new Error('静态资源不可用 ' + url);
    await cache.put(url, res);
  }));
}
self.addEventListener('install', e => {
  e.waitUntil(loadShell().then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  await Promise.all((await caches.keys()).filter(n => n.startsWith(key) &&
    n !== shellName && n !== mediaName).map(n => caches.delete(n)));
  const pics = await caches.open(mediaName);
  await Promise.all((await pics.keys()).filter(r => !media.has(r.url)).map(r => pics.delete(r)));
  await self.clients.claim();
})()));
async function serveShell(url) {
  const cache = await caches.open(shellName);
  const cached = await cache.match(url);
  // A single service worker release pins index, scripts and styles together.
  // A replacement takes control only after every shell file is available.
  if (cached) return cached;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5200);
  try {
    const res = await fetch(safeRequest(url), {signal:controller.signal});
    if (!typeOK(url,res)) throw new Error('未取到静态文件');
    await cache.put(url,res.clone()).catch(() => {});
    return res;
  } catch {
    return Response.error();
  } finally { clearTimeout(timeout); }
}
async function serveImage(url, saveRequired=false) {
  const cache = await caches.open(mediaName);
  const cached = await cache.match(url);
  if (cached) return cached;
  const res = await fetch(safeRequest(url));
  if (!typeOK(url,res)) throw new Error('图片暂不可用');
  const saved = cache.put(url,res.clone());
  if (saveRequired) await saved;
  else await saved.catch(() => {});
  return res;
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('Range')) return;
  const url = new URL(req.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  // Resolve navigations only for the static document itself. Never store the requested URL.
  const clean = url.origin + url.pathname;
  if (req.mode === 'navigate' && (clean === home || clean === absolute('index.html'))) {
    e.respondWith(serveShell(home));
    return;
  }
  if (clean !== home && shell.has(clean)) e.respondWith(serveShell(clean));
  else if (media.has(clean)) e.respondWith(serveImage(clean));
});
let download = null;
const listeners = new Set();
function tell(port, d) { try { port.postMessage(d); } catch {} }
async function status() {
  const pub = await caches.open(shellName);
  const pics = await caches.open(mediaName);
  const existing = new Set((await pics.keys()).map(r => r.url));
  const core = new Set((await pub.keys()).map(r => r.url));
  return {version:VERSION, shell:[...shell].every(k => core.has(k)), total:media.size,
    count:[...media].filter(u => existing.has(u)).length, busy:!!download};
}
async function downloadImages() {
  const files = [...media];
  let count=0,failed=0;
  async function runner(){
    while (files.length) {
      const next=files.shift();
      try { await serveImage(next,true); count++; } catch { failed++; }
      listeners.forEach(p => tell(p,{progress:true,count,failed,total:media.size}));
    }
  }
  await Promise.all(Array.from({length:4},runner));
}
self.addEventListener('message', e => {
  const port=e.ports[0], action=e.data?.action;
  if(!port || !['cq-status','cq-save'].includes(action) || !e.source?.url?.startsWith(home)) return;
  e.waitUntil((async()=>{
    try {
      if (action==='cq-save'){
        listeners.add(port);
        if(!download) download=downloadImages().finally(()=>{download=null});
        await download;
      }
      tell(port,await status());
    } catch { tell(port,{error:true}); }
    finally { listeners.delete(port);port.close(); }
  })());
});

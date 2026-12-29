/* ---------------------------------------------------------------------------
   오프라인 껍데기 (v27) — 신호가 없는 현장에서도 AX 화면이 열리게.
   업무 데이터는 원래 이 기기 안에 있다. 여기에는 화면(HTML·스크립트·글꼴)만 담는다. 데이터는 담지 않는다.
   · 화면은 '네트워크 먼저' — 새 버전이 나오면 바로 새 것이 보인다. 4초 안에 답이 없으면 담아 둔 것을 쓴다
   · 이름에 해시가 붙은 파일(/_next/static)은 '담아 둔 것 먼저' — 이름이 같으면 내용도 같다
   · 사진·아이콘은 이름이 그대로인 채 내용이 바뀔 수 있다 — 담아 둔 것을 보여주고 뒤에서 새 것으로 바꿔 둔다
   · 화면(HTML)은 거기 딸린 파일을 다 담은 뒤에만 바꿔 둔다 — 중간에 끊겨도 예전에 열리던 화면은 계속 열린다
   · 담기는 앱이 시킬 때만(warm) 한다. 고객 사이트만 보는 사람에게는 아무것도 받지 않는다
--------------------------------------------------------------------------- */
const PAGES = "shine-pages-v1", ASSETS = "shine-assets-v1";
const WAIT = 4000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const isAsset = (u) => u.pathname.startsWith("/_next/static/");
const isPicture = (u) => u.pathname.startsWith("/icons/") || u.pathname.startsWith("/images/");
const pageKey = (u) => u.origin + u.pathname.replace(/\/$/, "");

const LOST = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>연결 없음</title><body style="margin:0;font-family:system-ui,sans-serif;background:#faf9f7;color:#16181d;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center;padding:24px;box-sizing:border-box"><div><h1 style="font-size:20px">인터넷에 연결되지 않았습니다</h1><p style="color:#5d6573;line-height:1.6">이 화면은 아직 기기에 담겨 있지 않습니다.<br>입력한 데이터는 그대로 있습니다.</p><p><a href="/ax" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#16181d;color:#fff;text-decoration:none;font-weight:700">대시보드 열기</a></p></div></body></html>`;

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isAsset(url)) { e.respondWith(cacheFirst(req)); return; }
  if (isPicture(url)) { e.respondWith(picture(e, req)); return; }
  if (req.mode === "navigate") e.respondWith(page(e, req, url));
  // 화면 사이를 옮길 때의 조각 요청(RSC)은 건드리지 않는다 — 실패하면 Next가 주소를 통째로 열고, 그때 위에서 답한다
});

async function cacheFirst(req) {
  const c = await caches.open(ASSETS);
  const hit = await c.match(req, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.status === 200) c.put(req, res.clone()).catch(() => {});
  return res;
}

async function picture(e, req) {
  const c = await caches.open(ASSETS), hit = await c.match(req, { ignoreVary: true });
  const net = fetch(req).then((res) => { if (res.ok && res.status === 200) { const copy = res.clone(); e.waitUntil(c.put(req, copy).catch(() => {})); } return res; });
  if (!hit) return net;
  e.waitUntil(net.catch(() => {}));
  return hit;
}

/** 화면이 부르는 파일들. 경로에 괄호가 들어간다: /_next/static/chunks/app/(customer)/page-….js — url(…)의 닫는 괄호만 떼어 낸다 */
const filesOf = (html) => [...new Set([...html.matchAll(/\/_next\/static\/[^"'\\\s<>]+/g)].map((m) => { const f = m[0].replace(/&amp;/g, "&"); return f.includes("(") ? f : f.replace(/\).*$/, ""); }))];
/** 아직 없는 파일만 여섯 개씩 받는다(느린 연결에서 한꺼번에 몰리지 않게). 담긴 파일 이름들을 돌려준다 */
async function store(files) {
  const c = await caches.open(ASSETS), list = [...files], have = new Set();
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let f; (f = list.shift()); ) {
      try { if (!(await c.match(f, { ignoreVary: true }))) { const res = await fetch(f); if (!res.ok) throw 0; await c.put(f, res); } have.add(f); } catch {}
    }
  }));
  return have;
}

async function page(e, req, url) {
  const c = await caches.open(PAGES), key = pageKey(url);
  const saved = () => c.match(key);
  const net = fetch(req).then((res) => {
    // 한 번이라도 담은 화면만 새 것으로 바꿔 둔다 — 딸린 파일을 다 담은 뒤에
    if (res.ok && !res.redirected && url.pathname.startsWith("/ax")) {
      const copy = res.clone();
      e.waitUntil((async () => {
        if (!(await saved())) return;
        const files = filesOf(await copy.clone().text());
        if ((await store(files)).size === files.length) await c.put(key, copy);
      })().catch(() => {}));
    }
    return res;
  });
  e.waitUntil(net.catch(() => {})); // 담아 둔 화면을 먼저 보여준 뒤에도 새 것으로 바꿔 두기까지 마친다
  let timer;
  const slow = new Promise((ok) => { timer = setTimeout(async () => { const hit = await saved(); if (hit) ok(hit); }, WAIT); });
  try {
    return await Promise.race([net, slow]);
  } catch {
    return (await saved()) ?? new Response(LOST, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
  } finally { clearTimeout(timer); }
}

/* 앱이 { type: "warm", routes } 를 보내면 화면과 거기 딸린 파일을 담고 결과를 답한다 */
self.addEventListener("message", (e) => {
  if (e.data?.type !== "warm" || !Array.isArray(e.data.routes)) return;
  e.waitUntil(warm(e.data.routes).then((r) => e.source?.postMessage({ type: "warmed", ...r })));
});

async function warm(routes) {
  const pages = await caches.open(PAGES), assets = await caches.open(ASSETS);
  const got = [];
  for (const r of routes) {
    try {
      const res = await fetch(r, { cache: "no-cache", headers: { accept: "text/html" } });
      if (res.ok && !res.redirected) got.push({ key: pageKey(new URL(r, self.location.origin)), files: filesOf(await res.clone().text()), res });
    } catch {}
  }
  const need = new Set(["/icons/icon-192.png", ...got.flatMap((g) => g.files)]);
  const have = await store(need);
  let ok = 0;
  for (const g of got) if (g.files.every((f) => have.has(f))) { await pages.put(g.key, g.res); ok++; }
  const all = ok === routes.length && have.size === need.size;
  // 모두 담았을 때만 옛 버전 스크립트를 치운다. 글꼴·그림은 쓰면서 담긴 것이라 남긴다
  if (all) for (const k of await assets.keys()) { const p = new URL(k.url).pathname; if (/\/_next\/static\/(chunks|css)\//.test(p) && !need.has(p)) await assets.delete(k); }
  return { ok: all, pages: ok, of: routes.length, files: have.size };
}

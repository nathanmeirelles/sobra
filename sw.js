// Sobra: service worker (v2.4). Abre o app mesmo sem internet. Os dados continuam no cache do próprio Firestore
// (IndexedDB do SDK): aqui ficam só os arquivos do site.
//  - navegação e index.html: rede primeiro, com 4 s de prazo; sem rede (ou rede lenta), a última cópia salva;
//  - arquivos versionados (js, vendor, fonts, icons, manifest): cache primeiro (o ?v= muda a cada versão);
//  - nunca mexe em outras origens (Firebase, Google, reCAPTCHA) nem em métodos diferentes de GET.
// Atualização: a versão nova instala e ESPERA; o app mostra "Nova versão disponível · Atualizar" e só então manda
// {tipo: "pular-espera"}. No activate, os caches de versões antigas são apagados.
"use strict";
const VERSAO = "2.4";
const PREFIXO = "sobra-v";
const CACHE = PREFIXO + VERSAO;
const V = "?v=" + VERSAO;
const PRAZO_REDE = 4000;
// Tudo o que o index.html carrega (o teste confere esta lista contra o HTML e contra os arquivos do site/)
const ARQUIVOS = [
  "./",
  "js/guarda.js" + V, "js/core.js" + V, "js/app.js" + V, "vendor/firebase.js" + V,
  "fonts/inter-latin-400-normal.woff2" + V, "fonts/inter-latin-500-normal.woff2" + V, "fonts/inter-latin-600-normal.woff2" + V,
  "fonts/inter-tight-latin-600-normal.woff2" + V, "fonts/inter-tight-latin-700-normal.woff2" + V,
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png",
];
const VERSIONADOS = /^(?:js|vendor|fonts|icons)\/[^/]+$|^manifest\.webmanifest$/;

const raiz = () => new URL("./", self.location.href).href;   // ex.: https://nathanmeirelles.github.io/sobra/

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIXO) && k !== CACHE).map(k => caches.delete(k)))));
});
self.addEventListener("message", e => {
  if (e.data && e.data.tipo === "pular-espera") self.skipWaiting();
});

self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  let u;
  try { u = new URL(r.url); } catch (x) { return; }
  const base = raiz();
  if (u.origin !== self.location.origin || !u.href.startsWith(base)) return;   // outra origem ou fora do escopo
  const rel = u.pathname.slice(new URL(base).pathname.length);
  // navegação para o app (raiz ou index.html, com qualquer ?query). Outra navegação no escopo (ex.: abrir o
  // manifesto na barra) segue para a rede: guardá-la no lugar do index quebraria a abertura sem internet.
  // v2.4 (supervisor): se o Cache Storage falhar (caches.open/match lançam), segue direto para a rede: o SW nunca
  // pode deixar o app sem abrir quando a internet funciona
  if (rel === "" || rel === "index.html") return e.respondWith(redePrimeiro(r, base).catch(() => fetch(r)));
  if (VERSIONADOS.test(rel)) return e.respondWith(cachePrimeiro(r).catch(() => fetch(r)));
  // o resto (sw.js, arquivos soltos) segue direto para a rede
});

// Resposta que pode ir para o cache: da própria origem, 200 e sem redirecionamento (o Safari recusa navegação
// servida pelo SW com redirect)
const guardavel = res => !!res && res.ok && res.type === "basic" && !res.redirected;

function redePrimeiro(req, base) {
  return caches.open(CACHE).then(cache => new Promise(resolve => {
    let feito = false;
    const entregar = res => { if (!feito && res) { feito = true; resolve(res); } return feito; };
    const doCache = () => cache.match(base).catch(() => undefined);
    // rede lenta: depois de 4 s, a cópia salva (se houver); sem cópia, continua esperando a rede
    const t = setTimeout(() => { doCache().then(entregar); }, PRAZO_REDE);
    fetch(req).then(res => {
      clearTimeout(t);
      if (guardavel(res)) { cache.put(base, res.clone()).catch(() => {}); entregar(res); return; }
      // erro do servidor (ex.: 5xx): a cópia salva é melhor; sem ela, a resposta do servidor
      doCache().then(c => entregar(c || res));
    }, () => {
      clearTimeout(t);
      doCache().then(c => entregar(c || Response.error()));
    });
  }));
}

function cachePrimeiro(req) {
  return caches.open(CACHE).then(cache => cache.match(req).then(c => c || fetch(req).then(res => {
    if (guardavel(res)) cache.put(req, res.clone()).catch(() => {});
    return res;
  })));
}

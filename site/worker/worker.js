// Cloudflare Worker voor de EDV-demo (intern: voor de architecten en de projectmanager).
// Zelfde opzet als C:\AI\elastic-rijkscollectie\src\worker.js:
// 1. Eigen inlogpagina (/login) met een ondertekend sessiecookie, vóór alles behalve style.css (nodig voor die pagina).
//    Geen HTTP Basic Auth: de inlogpop-up van de browser wordt op zakelijke laptops soms stilletjes onderdrukt.
// 2. Proxyroutes, dezelfde als in server.mjs (de lokale server):
//      POST /api/rk                         Rijkscollectie (intern): voegt TRIPLY_TOKEN toe, alleen _search
//      GET  /api/dans/files?doi=…           DANS: de PDF's van een dataset (DANS geeft geen CORS-header)
//      GET  /api/dans/pdf/<id>              DANS: het bestand inline, met Range (DANS levert het als download)
//      HEAD /api/dans/pdf/<id>              DANS: type en grootte
//    Het token komt nooit in de browser. Er wordt niets opgeslagen of gecachet.
//    Daarnaast, openbaar en zonder inlog (voor QGIS en ArcGIS):
//      GET  /ogc/...                        OGC API Features op de zoekprojectie rce/erfgoed (../ogc.js)
//      GET  /api/plek?rm=… | q=… | lat=&lon= het overzicht van een monument, naam of punt als JSON (../plek-api.js);
//                                           alleen openbare bronnen, de Rijkscollectie doet niet mee
// 3. De statische bestanden van de demo via de ASSETS-binding (C:\AI\demo\site, zonder wat in .assetsignore staat).
// Alle andere aanroepen (Elastic, SPARQL, geodiensten, PDOK, Allmaps) doet de browser zelf; die staan CORS toe.
//
// Secrets (niet in een bestand): AUTH_USER, AUTH_PASS, TRIPLY_TOKEN. Zonder secrets blijft alles dicht (503).
// Sessie: cookie "<verloopt-ms>.<HMAC-SHA256>", ondertekend met een sleutel afgeleid van AUTH_USER en AUTH_PASS;
// een nieuw wachtwoord maakt alle sessies ongeldig. Foute inlog: 1 s vertraging.
// Verzoeklimieten (bindings in wrangler.jsonc, "ratelimits"; zie binnenLimiet): inloggen hoogstens 10 keer per minuut
// per adres en 60 keer per minuut in totaal; /api/plek hoogstens 30 keer per minuut per adres en 30 s per aanvraag.

import { AsyncLocalStorage } from 'node:async_hooks'; // vraagt de vlag nodejs_als in wrangler.jsonc
import { ogc } from '../ogc.js';
import { zetLogbron } from '../api.js';
import { plekApi } from '../plek-api.js';

// Elke aanroep van /api/plek heeft een eigen logboek van de bronaanroepen (zie zetLogbron in api.js).
const logboek = new AsyncLocalStorage();
zetLogbron(() => logboek.getStore());

const RK_URL = 'https://api.linkeddata.cultureelerfgoed.nl/datasets/rce/rijkscollectie-rce/services/rijkscollectie-rce-elastic/_search';
const DANS = 'https://archaeology.datastations.nl';
const MAX_BODY = 256 * 1024;
const MAX_LOGIN = 4 * 1024; // het inlogformulier: drie korte velden
const PLEK_BUDGET = 30000; // ms voor alle bronaanroepen van één aanvraag van /api/plek samen
const MAX_SIZE = 500;
const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 dagen
const PUBLIC_PATHS = new Set(['/style.css']);

// Alleen de diensten die de demo echt aanroept. pdf.js draait zijn worker vanuit een blob (cdnjs is cross-origin).
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://unpkg.com https://cdnjs.cloudflare.com",
  "worker-src 'self' blob: https://cdnjs.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://unpkg.com", // Leaflet zet stijlen via JavaScript
  "img-src 'self' data: blob: https://service.pdok.nl https://unpkg.com https://images.memorix.nl https://allmaps.xyz https://services.rce.geovoorziening.nl",
  "connect-src 'self' https://api.linkeddata.cultureelerfgoed.nl https://api.github.com https://datasetregister.netwerkdigitaalerfgoed.nl https://services.rce.geovoorziening.nl https://api.pdok.nl https://allmaps.xyz https://cdnjs.cloudflare.com https://hdl.handle.net", // hdl.handle.net: bestaat de handle al? (controleerHandle in app.js)
  "frame-src 'self'", // de PDF-viewer van DANS-rapporten
  "font-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'private, no-store', // alles staat achter een wachtwoord
};

const enc = new TextEncoder();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const json = (status, data, extra = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra } });
const redirect = (location, extra = {}) => new Response(null, { status: 303, headers: { Location: location, ...extra } });

function withHeaders(response, pathname) {
  const r = new Response(response.body, response);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) r.headers.set(k, v);
  // De OGC-API is openbaar: het antwoord mag kort bewaard worden (een GIS vraagt dezelfde pagina vaak twee keer).
  if (isOgc(pathname)) { r.headers.set('Cache-Control', r.ok ? 'public, max-age=60' : 'no-store'); r.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'"); return r; }
  // Het overzicht van een plek kost een stuk of twintig aanroepen van de LDV: vijf minuten bewaren is genoeg vers.
  if (isPlek(pathname)) { r.headers.set('Cache-Control', r.ok ? 'public, max-age=300' : 'no-store'); r.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'"); return r; }
  // De PDF wordt in de eigen pagina getoond (iframe): daar alleen frame-ancestors 'self', geen volledige CSP
  // (die zou de PDF-viewer van de browser kunnen blokkeren).
  r.headers.set('Content-Security-Policy', pathname.startsWith('/api/dans/pdf/') ? "frame-ancestors 'self'" : CSP);
  return r;
}

async function same(a, b) {
  const [ha, hb] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', enc.encode(s))));
  return crypto.subtle.timingSafeEqual(ha, hb);
}

// ---------- verzoeklimieten ----------
// De tellers zijn Rate Limiting-bindings van Cloudflare (wrangler.jsonc, "ratelimits"): per sleutel, per minuut, per
// locatie van Cloudflare. Ontbreekt een binding of antwoordt hij niet, dan telt de Worker zelf in het geheugen. Dat is
// grover (elke instantie van de Worker telt apart), maar het aantal is nooit onbegrensd.
// De getallen hieronder gelden voor die eigen telling; houd ze gelijk aan wrangler.jsonc.
const LIMIETEN = { LOGIN_PER_ADRES: 10, LOGIN_TOTAAL: 60, PLEK_PER_ADRES: 30 }; // per 60 s
const tellers = new Map();
async function binnenLimiet(env, naam, sleutel) {
  try { if (env[naam]?.limit) return (await env[naam].limit({ key: sleutel })).success; } catch { /* dan de eigen telling */ }
  const nu = Date.now(), k = `${naam}\n${sleutel}`;
  let t = tellers.get(k);
  if (!t || nu - t.start >= 60000) {
    if (tellers.size >= 5000) tellers.clear(); // het geheugen blijft klein, ook bij heel veel verschillende adressen
    t = { start: nu, n: 0 }; tellers.set(k, t);
  }
  return ++t.n <= LIMIETEN[naam];
}
const adresVan = request => request.headers.get('CF-Connecting-IP') ?? 'onbekend';

// De body van een verzoek als tekst, tot een grens in bytes. Stopt met lezen zodra de grens voorbij is: null.
async function leesTekst(request, max) {
  if (Number(request.headers.get('Content-Length')) > max) return null;
  if (!request.body) return '';
  const lezer = request.body.getReader(), delen = [];
  let lengte = 0;
  for (;;) {
    const { done, value } = await lezer.read();
    if (done) break;
    lengte += value.byteLength;
    if (lengte > max) { await lezer.cancel().catch(() => {}); return null; }
    delen.push(value);
  }
  const alles = new Uint8Array(lengte);
  let op = 0;
  for (const d of delen) { alles.set(d, op); op += d.byteLength; }
  return new TextDecoder().decode(alles);
}

// ---------- sessie ----------
const cookieName = url => (url.protocol === 'https:' ? '__Host-edv_sessie' : 'edv_sessie');
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const sessionKey = env => crypto.subtle.importKey('raw', enc.encode(`edv-sessie\n${env.AUTH_USER}\n${env.AUTH_PASS}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

async function sessionCookie(env, url) {
  const expires = String(Date.now() + SESSION_MAX_AGE * 1000);
  const sig = await crypto.subtle.sign('HMAC', await sessionKey(env), enc.encode(expires));
  return `${cookieName(url)}=${expires}.${b64url(sig)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE}${url.protocol === 'https:' ? '; Secure' : ''}`;
}
const clearCookie = url => `${cookieName(url)}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${url.protocol === 'https:' ? '; Secure' : ''}`;

async function hasSession(request, env, url) {
  const name = cookieName(url);
  const raw = (request.headers.get('Cookie') ?? '').split(';').map(p => p.trim()).find(p => p.startsWith(`${name}=`))?.slice(name.length + 1);
  const m = /^(\d+)\.([A-Za-z0-9_-]+)$/.exec(raw ?? '');
  if (!m || Number(m[1]) < Date.now()) return false;
  try { return await crypto.subtle.verify('HMAC', await sessionKey(env), fromB64url(m[2]), enc.encode(m[1])); } catch { return false; }
}
// Waarheen na het inloggen: alleen een pad op deze site. De browser haalt tabs en regeleinden uit een adres en leest
// een backslash als schuine streep ("/<tab>/elders.nl" wordt "//elders.nl", een ander adres). Daarom: geen
// stuurtekens of backslashes, en het pad pas teruggeven nadat de URL-lezer het heeft genormaliseerd en het nog
// steeds op deze site uitkomt.
const LOKAAL = /^\/(?![/\\])/;
function safeNext(next) {
  if (typeof next !== 'string' || !LOKAAL.test(next) || /[\u0000-\u001f\u007f\\]/.test(next)) return '/';
  let u;
  try { u = new URL(next, 'https://deze.invalid'); } catch { return '/'; }
  const pad = u.pathname + u.search + u.hash;
  return u.origin === 'https://deze.invalid' && LOKAAL.test(pad) && !u.pathname.startsWith('/login') ? pad : '/';
}

// error: false, true (onjuiste gegevens) of 'vaak' (te veel pogingen).
function loginPage(next, error) {
  const melding = error === 'vaak' ? 'Te veel inlogpogingen. Wacht een minuut en probeer het opnieuw.' : 'Onjuiste gebruikersnaam of wachtwoord.';
  return new Response(`<!doctype html>
<html lang="nl">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Inloggen | EDV-demo</title>
  <meta name="robots" content="noindex">
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <header class="kop"><span class="merk"><strong>EDV-demo</strong> <span>één vraag, alle bronnen</span></span></header>
  <main class="inlog">
    <h1>Inloggen</h1>
    <p>Deze demo is intern: hij gebruikt ook interne data van de Rijksdienst voor het Cultureel Erfgoed (de Rijkscollectie) en is alleen toegankelijk met een gebruikersnaam en wachtwoord.</p>
    <form method="post" action="/login">
      ${error ? `<p class="foutmelding" role="alert">${melding}</p>` : ''}
      <input type="hidden" name="next" value="${esc(next)}">
      <label>Gebruikersnaam <input name="username" type="text" autocomplete="username" required autofocus></label>
      <label>Wachtwoord <input name="password" type="password" autocomplete="current-password" required></label>
      <button type="submit">Inloggen</button>
    </form>
  </main>
</body>
</html>`, { status: error === 'vaak' ? 429 : error ? 401 : 200, headers: { 'Content-Type': 'text/html; charset=utf-8', ...(error === 'vaak' ? { 'Retry-After': '60' } : {}) } });
}

async function login(request, env, url) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return new Response('Verboden.', { status: 403 });
  // Eerst tellen, dan pas lezen en vergelijken: elke poging telt, ook een goede, en parallel proberen helpt niet.
  // Per adres eerst: wie zijn eigen limiet al voorbij is, verbruikt niets van het totaal.
  if (!(await binnenLimiet(env, 'LOGIN_PER_ADRES', adresVan(request))) || !(await binnenLimiet(env, 'LOGIN_TOTAAL', 'alle'))) return loginPage('/', 'vaak');
  const tekst = await leesTekst(request, MAX_LOGIN);
  if (tekst == null) return new Response('Formulier te groot.', { status: 413 });
  const form = new URLSearchParams(tekst); // het formulier hierboven: application/x-www-form-urlencoded
  const next = safeNext(form.get('next'));
  const [userOk, passOk] = await Promise.all([same(String(form.get('username') ?? ''), env.AUTH_USER), same(String(form.get('password') ?? ''), env.AUTH_PASS)]);
  if (userOk && passOk) return redirect(next, { 'Set-Cookie': await sessionCookie(env, url) });
  await new Promise(resolve => setTimeout(resolve, 1000));
  return loginPage(next, true);
}

// ---------- proxyroutes ----------
async function rijkscollectie(request, env) {
  if (request.method !== 'POST') return json(405, { error: 'alleen POST' }, { Allow: 'POST' });
  const text = await leesTekst(request, MAX_BODY);
  if (text == null) return json(413, { error: 'zoekvraag te groot' });
  let body;
  try { body = JSON.parse(text); } catch { return json(400, { error: 'geen geldige JSON' }); }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return json(400, { error: 'verwacht een zoekvraag (object)' });
  if (Number(body.size ?? 10) > MAX_SIZE) return json(400, { error: `size hoogstens ${MAX_SIZE}` });
  const upstream = await fetch(RK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.TRIPLY_TOKEN}` }, body: JSON.stringify(body) });
  return new Response(upstream.body, { status: upstream.status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}

async function dansFiles(url) {
  const doi = url.searchParams.get('doi') ?? '';
  if (!/^10\.17026\/dans-[a-z0-9-]+$/i.test(doi)) return json(400, { error: 'verwacht een DANS-DOI (10.17026/dans-...)' });
  const r = await fetch(`${DANS}/api/datasets/:persistentId/?persistentId=doi:${encodeURIComponent(doi)}`);
  if (!r.ok) return json(r.status, { error: `DANS gaf ${r.status}` });
  const v = (await r.json()).data?.latestVersion ?? {};
  const bestanden = (v.files ?? []).filter(f => f.dataFile?.contentType === 'application/pdf')
    .map(f => ({ id: f.dataFile.id, naam: f.dataFile.filename, grootte: f.dataFile.filesize, besloten: !!f.restricted }));
  return json(200, { doi, titel: v.metadataBlocks?.citation?.fields?.find(x => x.typeName === 'title')?.value ?? null, bestanden });
}

async function dansPdf(request, id) {
  if (!['GET', 'HEAD'].includes(request.method)) return json(405, { error: 'alleen GET of HEAD' });
  const eerst = await fetch(`${DANS}/api/access/datafile/${id}`, { redirect: 'manual' });
  if (eerst.status === 401 || eerst.status === 403) return json(403, { error: 'besloten bestand' });
  const naar = eerst.headers.get('location');
  if (!naar || new URL(naar).hostname !== 'objectstore.surf.nl') return json(502, { error: `onverwacht antwoord van DANS (${eerst.status})` });
  const range = request.method === 'HEAD' ? 'bytes=0-0' : request.headers.get('Range');
  const r = await fetch(naar, { headers: range ? { Range: range } : {} });
  if (!(r.headers.get('content-type') ?? '').includes('pdf')) { await r.body?.cancel(); return json(415, { error: 'geen PDF' }); }
  const kop = new Headers({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline', 'Accept-Ranges': 'bytes' });
  if (request.method === 'HEAD') {
    const totaal = (r.headers.get('content-range') ?? '').split('/')[1];
    await r.body?.cancel();
    if (totaal) kop.set('Content-Length', totaal);
    return new Response(null, { status: 200, headers: kop });
  }
  for (const h of ['content-length', 'content-range']) if (r.headers.get(h)) kop.set(h, r.headers.get(h));
  return new Response(r.body, { status: r.status, headers: kop });
}

// /ogc/...: OGC API Features op de zoekprojectie (../ogc.js; dezelfde module als in server.mjs). Openbaar en zonder
// inlog, zodat QGIS of ArcGIS het adres kan openen: alleen lezen, alleen openbare data uit rce/erfgoed, geen secrets.
const isOgc = pathname => pathname === '/ogc' || pathname.startsWith('/ogc/');
async function ogcApi(request, url, env) {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS', 'Access-Control-Allow-Headers': 'Accept, Content-Type' };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (!['GET', 'HEAD'].includes(request.method)) return json(405, { error: 'alleen GET' }, { Allow: 'GET, HEAD, OPTIONS', ...cors });
  // Objecten per pagina: standaard 100 (past in de rekentijd van het gratis abonnement); met de variabele OGC_MAX
  // (wrangler.jsonc, "vars") tot 1000 bij een betaald abonnement.
  const a = await ogc(url, `${url.origin}/ogc`, fetch, { maximum: Number(env.OGC_MAX) || 100 });
  return new Response(request.method === 'HEAD' ? null : a.body, { status: a.status, headers: { 'Content-Type': a.type, ...cors } });
}

// /api/plek: "wat speelt er op deze plek?" als één JSON-antwoord (../plek-api.js; dezelfde module als in server.mjs).
// Openbaar en zonder inlog, net als /ogc: alleen lezen, alleen openbare bronnen van de LDV, geen secrets. De
// Rijkscollectie (intern, met token) doet daarom niet mee.
const isPlek = pathname => pathname === '/api/plek';
async function plek(request, url, env) {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS', 'Access-Control-Allow-Headers': 'Accept, Content-Type' };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (!['GET', 'HEAD'].includes(request.method)) return json(405, { error: 'alleen GET' }, { Allow: 'GET, HEAD, OPTIONS', ...cors });
  if (!(await binnenLimiet(env, 'PLEK_PER_ADRES', adresVan(request)))) return json(429, { fout: 'te veel aanvragen vanaf dit adres; probeer het over een minuut opnieuw' }, { 'Retry-After': '60', ...cors });
  // Eén aanvraag doet een stuk of twintig bronaanroepen. Samen krijgen ze PLEK_BUDGET: daarna breekt call() (api.js) wat
  // nog loopt af en begint er niets nieuws meer; het antwoord komt dan met wat er is, en de afgebroken stappen als fout.
  // Gelijktijdig staan er per aanvraag hoogstens zes aanroepen open: dat is de grens van Cloudflare zelf.
  const log = [];
  log.signaal = AbortSignal.timeout(PLEK_BUDGET);
  let a;
  try {
    a = await Promise.race([
      logboek.run(log, () => plekApi(url, `${url.origin}/api/plek`, { log })),
      new Promise((_, nee) => setTimeout(() => nee(new Error('tijdsbudget')), PLEK_BUDGET + 5000)),
    ]);
  } catch (e) {
    return e.message === 'tijdsbudget' ? json(504, { fout: `geen antwoord binnen ${Math.round(PLEK_BUDGET / 1000)} s` }, cors) : json(500, { fout: String(e.message ?? e) }, cors);
  }
  return new Response(request.method === 'HEAD' ? null : a.body, { status: a.status, headers: { 'Content-Type': a.type, ...cors } });
}

async function handle(request, env) {
  const url = new URL(request.url);
  const { pathname } = url;
  if (isOgc(pathname)) return ogcApi(request, url, env);
  if (isPlek(pathname)) return plek(request, url, env);
  if (!env.AUTH_USER || !env.AUTH_PASS || !env.TRIPLY_TOKEN) return new Response('De demo is nog niet geconfigureerd (secrets ontbreken).', { status: 503 });

  if (pathname === '/login') {
    if (request.method === 'POST') return login(request, env, url);
    const next = safeNext(url.searchParams.get('next'));
    return (await hasSession(request, env, url)) ? redirect(next) : loginPage(next, false);
  }
  if (pathname === '/logout') return redirect('/login', { 'Set-Cookie': clearCookie(url) });
  if (PUBLIC_PATHS.has(pathname)) return env.ASSETS.fetch(request);

  if (!(await hasSession(request, env, url))) {
    if (pathname.startsWith('/api/') || request.method !== 'GET') return json(401, { error: 'Niet ingelogd of sessie verlopen.' });
    return redirect(`/login?next=${encodeURIComponent(pathname + url.search)}`);
  }

  try {
    if (pathname === '/api/rk') return await rijkscollectie(request, env);
    if (pathname === '/api/dans/files') return await dansFiles(url);
    const pdf = /^\/api\/dans\/pdf\/(\d{1,9})$/.exec(pathname);
    if (pdf) return await dansPdf(request, pdf[1]);
  } catch (e) {
    return json(502, { error: `bron niet bereikbaar (${e.name})` });
  }
  if (pathname.startsWith('/api/')) return json(404, { error: 'onbekend endpoint' });
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env) {
    const response = await handle(request, env);
    return withHeaders(response, new URL(request.url).pathname);
  },
};

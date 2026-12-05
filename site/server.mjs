// Lokale server voor de demopagina: de statische bestanden in deze map, en één proxyroute.
// Alle data komt live uit de LDV en de geodiensten.
//
// /ogc/...: OGC API Features op de kennisregistratie (ogc.js). /api/plek: het overzicht van een monument, naam of punt
// als JSON (plek-api.js). Beide zonder opslag: elk antwoord wordt samengesteld uit de zoekdiensten van de LDV.
//
// /api/rk: zoeken in de Rijkscollectie (rce/rijkscollectie-rce, intern). De service geeft zonder TriplyDB-token
// "Not found or unauthorized", en het token mag niet in de browser. De server voegt het token toe uit de
// omgevingsvariabele TRIPLY_TOKEN (de Windows-gebruikersvariabele); het komt nooit in een antwoord of log.
// Alleen POST, alleen _search, body hoogstens 256 kB en size hoogstens 500, zoals de Worker van elastic-rijkscollectie.
// Online komt dezelfde route in een Cloudflare Worker, met het token als secret en een inlogpagina.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { ogc } from './ogc.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import { zetLogbron } from './api.js';
import { plekApi } from './plek-api.js';

// Elke aanroep van /api/plek heeft een eigen logboek van de bronaanroepen (zie zetLogbron in api.js).
const logboek = new AsyncLocalStorage();
zetLogbron(() => logboek.getStore());

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const files = new Set(['index.html', 'style.css', 'app.js', 'api.js', 'bronnen.js', 'kaartlagen.js', 'tijd.js', 'geo.js', 'lagen.json', 'oude-kaarten.js', 'oude-kaarten.json', 'voorbeelden.json']);
const RK_URL = 'https://api.linkeddata.cultureelerfgoed.nl/datasets/rce/rijkscollectie-rce/services/rijkscollectie-rce-elastic/_search';
const MAX_BODY = 256 * 1024, MAX_SIZE = 500;

const json = (res, status, data) => res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));

async function rijkscollectie(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'alleen POST' });
  if (!process.env.TRIPLY_TOKEN) return json(res, 503, { error: 'TRIPLY_TOKEN ontbreekt op de server' });
  const delen = [];
  let lengte = 0;
  for await (const deel of req) { lengte += deel.length; if (lengte > MAX_BODY) return json(res, 413, { error: 'zoekvraag te groot' }); delen.push(deel); }
  let vraag;
  try { vraag = JSON.parse(Buffer.concat(delen).toString('utf-8')); } catch { return json(res, 400, { error: 'geen geldige JSON' }); }
  if (typeof vraag !== 'object' || vraag === null || Array.isArray(vraag)) return json(res, 400, { error: 'verwacht een zoekvraag (object)' });
  if (Number(vraag.size ?? 10) > MAX_SIZE) return json(res, 400, { error: `size hoogstens ${MAX_SIZE}` });
  try {
    const antwoord = await fetch(RK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.TRIPLY_TOKEN}` }, body: JSON.stringify(vraag), signal: AbortSignal.timeout(58000) });
    res.writeHead(antwoord.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(await antwoord.text());
  } catch (e) { json(res, 502, { error: `Rijkscollectie niet bereikbaar: ${e.name}` }); }
}

// /api/dans/...: open rapporten uit het DANS Data Station Archaeology. De API geeft geen CORS-header en levert een
// bestand via een 303 naar de objectstore van SURF, als download (attachment). De server:
//   GET  /api/dans/files?doi=10.17026/dans-...   de publieke PDF's van een dataset (id, naam, grootte)
//   GET  /api/dans/pdf/<id>                      het bestand inline, met Range (de PDF-viewer vraagt stukken op)
//   HEAD /api/dans/pdf/<id>                      alleen type en grootte
// Er wordt niets opgeslagen of gecachet: elk stuk komt rechtstreeks uit de objectstore.
const DANS = 'https://archaeology.datastations.nl';
async function dansFiles(req, res, url) {
  const doi = url.searchParams.get('doi') ?? '';
  if (!/^10\.17026\/dans-[a-z0-9-]+$/i.test(doi)) return json(res, 400, { error: 'verwacht een DANS-DOI (10.17026/dans-...)' });
  try {
    const r = await fetch(`${DANS}/api/datasets/:persistentId/?persistentId=doi:${encodeURIComponent(doi)}`, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) return json(res, r.status, { error: `DANS gaf ${r.status}` });
    const v = (await r.json()).data?.latestVersion ?? {};
    const bestanden = (v.files ?? []).filter(f => f.dataFile?.contentType === 'application/pdf').map(f => ({
      id: f.dataFile.id, naam: f.dataFile.filename, grootte: f.dataFile.filesize, besloten: !!f.restricted,
    }));
    json(res, 200, { doi, titel: v.metadataBlocks?.citation?.fields?.find(x => x.typeName === 'title')?.value ?? null, bestanden });
  } catch (e) { json(res, 502, { error: `DANS niet bereikbaar: ${e.name}` }); }
}
async function dansPdf(req, res, id) {
  if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: 'alleen GET of HEAD' });
  try {
    const eerst = await fetch(`${DANS}/api/access/datafile/${id}`, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
    const naar = eerst.headers.get('location');
    if (eerst.status === 403 || eerst.status === 401) return json(res, 403, { error: 'besloten bestand' });
    if (!naar || new URL(naar).hostname !== 'objectstore.surf.nl') return json(res, 502, { error: `onverwacht antwoord van DANS (${eerst.status})` });
    const range = req.method === 'HEAD' ? 'bytes=0-0' : req.headers.range;
    const r = await fetch(naar, { headers: range ? { Range: range } : {}, signal: AbortSignal.timeout(120000) });
    const type = r.headers.get('content-type') ?? '';
    if (!type.includes('pdf')) { r.body?.cancel(); return json(res, 415, { error: `geen PDF (${type})` }); }
    const kop = { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
    if (req.method === 'HEAD') {
      const totaal = (r.headers.get('content-range') ?? '').split('/')[1];
      r.body?.cancel();
      return res.writeHead(200, { ...kop, ...(totaal ? { 'Content-Length': totaal } : {}) }).end();
    }
    for (const h of ['content-length', 'content-range']) if (r.headers.get(h)) kop[h.replace(/(^|-)(\w)/g, (m, a, b) => a + b.toUpperCase())] = r.headers.get(h);
    res.writeHead(r.status, kop);
    for await (const deel of r.body) if (!res.write(deel)) await new Promise(ok => res.once('drain', ok));
    res.end();
  } catch (e) { if (!res.headersSent) json(res, 502, { error: `bestand niet op te halen: ${e.name}` }); else res.destroy(); }
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pad = url.pathname.slice(1) || 'index.html';
  // /ogc/...: OGC API Features op de zoekprojectie (ogc.js; dezelfde module draait in de Worker). Openbaar, alleen lezen.
  if (pad === 'ogc' || pad.startsWith('ogc/')) {
    if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: 'alleen GET' });
    const a = await ogc(url, `http://${req.headers.host ?? 'localhost'}/ogc`);
    return res.writeHead(a.status, { 'Content-Type': a.type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }).end(req.method === 'HEAD' ? undefined : a.body);
  }
  // /api/plek: het overzicht van een monument, naam of punt als JSON (plek-api.js; dezelfde module draait in de Worker).
  if (pad === 'api/plek') {
    if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: 'alleen GET' });
    const log = [];
    const a = await logboek.run(log, () => plekApi(url, `http://${req.headers.host ?? 'localhost'}/api/plek`, { log })).catch(e => ({ status: 500, type: 'application/json; charset=utf-8', body: JSON.stringify({ fout: String(e.message ?? e) }) }));
    return res.writeHead(a.status, { 'Content-Type': a.type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }).end(req.method === 'HEAD' ? undefined : a.body);
  }
  if (pad === 'api/rk') return rijkscollectie(req, res);
  if (pad === 'api/dans/files') return dansFiles(req, res, url);
  const pdf = /^api\/dans\/pdf\/(\d{1,9})$/.exec(pad);
  if (pdf) return dansPdf(req, res, pdf[1]);
  if (!files.has(pad) && !/^[\w.-]+\.(html|css|js|json)$/.test(pad)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Niet gevonden.'); return; }
  try {
    const body = await readFile(new URL(`./${pad}`, import.meta.url));
    res.writeHead(200, { 'Content-Type': types[extname(pad)], 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }).end(body);
  } catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Niet gevonden.'); }
}).listen(Number(process.env.PORT) || 4180, '127.0.0.1', function () { console.log(`EDV-demo: http://127.0.0.1:${this.address().port}`); });

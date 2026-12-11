// Elke aanroep van de demo loopt via call(): die meet de duur, telt de treffers en zet alles in het paneel API-verkeer.
// De website slaat zelf niets op; alles komt live uit de LDV-API's en de RCE-geodiensten.

export const LDV = 'https://api.linkeddata.cultureelerfgoed.nl/datasets';
export const GEO = 'https://services.rce.geovoorziening.nl';

const log = [];
const listeners = new Set();
let volgnummer = 0;

export const onLog = fn => { listeners.add(fn); fn(log); };
export const clearLog = () => { log.length = 0; listeners.forEach(fn => fn(log)); };
const notify = () => listeners.forEach(fn => fn(log));
// Op de server (de API /api/plek) krijgt elke aanroep van buiten een eigen logboek, zodat gelijktijdige aanroepen niet
// door elkaar lopen en er niets blijft hangen. logbron() geeft dat logboek (een lijst), of niets: dan het paneel.
// Heeft het logboek een signaal (een AbortSignal: het tijdsbudget van de aanvraag), dan breekt dat ook elke aanroep af.
let logbron = null;
export const zetLogbron = fn => { logbron = fn; };

// Een curl-opdracht die precies dezelfde aanroep doet (voor bash; enkele aanhalingstekens ontsnapt).
const sh = s => `'${String(s).replace(/'/g, `'\\''`)}'`;
export function asCurl(entry) {
  const parts = ['curl', '-s'];
  if (entry.method !== 'GET') parts.push('-X', entry.method);
  parts.push(sh(entry.url));
  if (entry.contentType) parts.push('-H', sh(`Content-Type: ${entry.contentType}`));
  if (entry.accept) parts.push('-H', sh(`Accept: ${entry.accept}`));
  if (entry.form) for (const [k, v] of Object.entries(entry.form)) parts.push('--data-urlencode', sh(`${k}=${v}`));
  else if (entry.body) parts.push('--data', sh(entry.body));
  return parts.join(' ');
}

// opts: bron (label), soort (Elastic/SPARQL/WFS/WMS), url, method, json (body als object), form (velden), accept, tel (antwoord -> aantal)
export async function call(opts) {
  const entry = {
    id: ++volgnummer, bron: opts.bron, soort: opts.soort, method: opts.method ?? (opts.json || opts.form ? 'POST' : 'GET'),
    url: opts.url, accept: opts.accept, status: '…', ms: null, n: null, start: performance.now(), stil: !!opts.stil,
  };
  // Time-out: standaard 45 s (de Elastic-services van Triply stoppen zelf na 58 s), korter waar gevraagd.
  const ctrl = new AbortController();
  const klok = setTimeout(() => ctrl.abort(), opts.timeout ?? 45000);
  const eigen = logbron?.();
  const budget = eigen?.signaal;
  const init = { method: entry.method, headers: {}, signal: budget ? AbortSignal.any([ctrl.signal, budget]) : ctrl.signal };
  if (opts.json) { entry.body = JSON.stringify(opts.json); entry.contentType = 'application/json'; init.body = entry.body; }
  if (opts.form) { entry.form = opts.form; entry.contentType = 'application/x-www-form-urlencoded'; init.body = new URLSearchParams(opts.form); }
  if (entry.contentType) init.headers['Content-Type'] = entry.contentType;
  if (opts.accept) init.headers.Accept = opts.accept;
  if (eigen) eigen.push(entry); else { log.unshift(entry); notify(); }
  try {
    const res = await fetch(opts.url, init);
    if (opts.binair) {
      // Beeld (bv. een kaarttegel): niet als tekst tonen, alleen type, grootte en eventuele foutkop.
      const blob = await res.blob();
      entry.status = res.status; entry.ms = Math.round(performance.now() - entry.start);
      const fout = res.headers.get('X-Allmaps-Error');
      entry.response = `${blob.type || 'binair'}, ${blob.size.toLocaleString('nl-NL')} bytes${fout ? `\nX-Allmaps-Error: ${res.headers.get('X-Allmaps-Error-Message') ?? fout}` : ''}`;
      entry.n = fout ? 0 : 1;
      notify();
      if (!res.ok || fout) throw new Error(fout ? `Allmaps: ${res.headers.get('X-Allmaps-Error-Message') ?? 'fout'}` : `HTTP ${res.status}`);
      return blob;
    }
    const text = await res.text();
    entry.status = res.status; entry.ms = Math.round(performance.now() - entry.start);
    entry.response = text.length > 20000 ? `${text.slice(0, 20000)}\n… (${text.length.toLocaleString('nl-NL')} tekens, ingekort)` : text;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = opts.text ? text : JSON.parse(text.replace(/^﻿/, ''));
    try { entry.n = opts.tel ? opts.tel(data) : null; } catch { entry.n = null; }
    notify();
    return data;
  } catch (err) {
    if (entry.ms == null) entry.ms = Math.round(performance.now() - entry.start);
    const afgebroken = err.name === 'AbortError' || err.name === 'TimeoutError';
    if (entry.status === '…') entry.status = afgebroken ? 'time-out' : 'fout';
    entry.fout = afgebroken && budget?.aborted ? 'afgebroken: het tijdsbudget van de aanvraag is op' : afgebroken ? `geen antwoord binnen ${Math.round((opts.timeout ?? 45000) / 1000)} s` : String(err.message ?? err);
    notify();
    throw new Error(entry.fout);
  } finally { clearTimeout(klok); }
}

// Elastic-service in de LDV: POST {dataset}/services/{service}/_search
// Bij elk antwoord onthoudt de pagina welke vraag het gaf (vraagVan): zo kan een zoekkolom dezelfde vraag herhalen
// vanaf de volgende treffer ("Toon meer"), welke zoekweg die vraag ook maakte.
const vragen = new WeakMap();
export const vraagVan = antwoord => vragen.get(antwoord);
export const elastic = (bron, pad, body, extra = {}) => call({
  // Een pad dat met / begint, is een proxyroute van de eigen server (de Rijkscollectie: /api/rk).
  bron, soort: 'Elastic', url: pad.startsWith('/') ? pad : `${LDV}/${pad}/_search`, json: body, tel: d => d.hits?.total?.value ?? d.hits?.hits?.length, ...extra,
}).then(d => { if (d && typeof d === 'object') vragen.set(d, { pad, body }); return d; });

// SPARQL op de Speedy-ingang van een LDV-dataset (of een andere service-URL)
export const sparql = (bron, dataset, query, extra = {}) => call({
  bron, soort: 'SPARQL', url: dataset.startsWith('http') ? dataset : `${LDV}/${dataset}/sparql`, form: { query },
  accept: 'application/sparql-results+json', tel: d => d.results?.bindings?.length, ...extra,
}).then(d => d.results.bindings.map(b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value]))));

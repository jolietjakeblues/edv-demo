// OGC API - Features (deel 1: Core) op de zoekprojectie van de kennisregistratie (rce/erfgoed, service Erfgoed-ceo).
// Eén module voor de lokale server (server.mjs) en de Cloudflare Worker (worker/worker.js): geen DOM, alleen fetch.
// Er wordt niets opgeslagen: elke aanroep wordt één zoekvraag aan de Elastic-service van de LDV, en het antwoord
// wordt omgezet naar GeoJSON (WGS84, lengte-breedte). Zo opent QGIS of ArcGIS de data als gewone kaartlaag, en heeft
// elk object zijn URI in de linked data bij zich.
//
//   /ogc                                    startpagina (links naar de rest)
//   /ogc/conformance                        welke onderdelen van de standaard
//   /ogc/api                                OpenAPI 3.0-beschrijving
//   /ogc/collections                        de lagen
//   /ogc/collections/{laag}                 één laag
//   /ogc/collections/{laag}/items           objecten: limit, bbox, cursor/offset, q, en een filter per eigenschap
//   /ogc/collections/{laag}/items/{id}      één object
//
// Bladeren: Elastic geeft met from/size hoogstens 10.000 resultaten. Daarom is elke lijst gesorteerd op de URI
// (@id.keyword) en wijst de link "next" met cursor=<laatste URI> naar het vervolg (search_after). QGIS volgt die link.

import { verwijzingen } from './verwijzingen.js';
import { VERSIE } from './versie.js';

const ELASTIC = 'https://api.linkeddata.cultureelerfgoed.nl/datasets/rce/erfgoed/services/Erfgoed-ceo/_search';
const NS = 'https://linkeddata cultureelerfgoed nl/def/ceo-elastic#';
const E = k => `${NS}${k}`;
const WKT = 'http://www opengis net/ont/geosparql#asWKT';
const GELEEND = E('geleendeGeometrie');
const KLASSE = k => ({ term: { [E('klasse')]: `https://linkeddata.cultureelerfgoed.nl/def/ceo#${k}` } });
// Rijksmonument = klasse Rijksmonument met de juridische status "rijksmonument" (zie IS_RM in bronnen.js).
const STATUS_RM = 'https://data.cultureelerfgoed.nl/term/id/rn/2/b2d9a59a-fe1e-4552-9a05-3c2acddff864';
const URI = 'https://linkeddata.cultureelerfgoed.nl/cho-kennis/id';
const NEDERLAND = [3.2, 50.7, 7.3, 53.6];
const STANDAARD = 100, MAXIMUM = 1000; // MAXIMUM: zie opties.maximum bij ogc()

// De lagen: alleen de soorten objecten die in de zoekprojectie een geometrie hebben (eigen, of geleend van het object
// waarin ze liggen). Complexen, vondsten en grondsporen hebben geen geometrie en zijn daarom geen laag.
export const LAGEN = [
  { id: 'rijksmonumenten', titel: 'Rijksmonumenten', pad: 'rijksmonument', filter: [KLASSE('Rijksmonument'), { term: { [E('heeftJuridischeStatus')]: STATUS_RM } }], sleutel: 'rijksmonumentnummer',
    uitleg: 'Objecten van de klasse Rijksmonument met de juridische status "rijksmonument". Het id is het rijksmonumentnummer.' },
  { id: 'gezichten', titel: 'Beschermde stads- en dorpsgezichten', pad: 'gezicht', filter: [KLASSE('Gezicht')], uitleg: 'Stads- en dorpsgezichten, met gezichtsnummer en status.' },
  { id: 'werelderfgoed', titel: 'Werelderfgoed', pad: 'werelderfgoed', filter: [KLASSE('Werelderfgoed')], uitleg: 'Werelderfgoed en bufferzones.' },
  { id: 'archeologische-terreinen', titel: 'Archeologische terreinen', pad: 'archeologischterrein', filter: [KLASSE('ArcheologischTerrein')], uitleg: 'Archeologische terreinen. De geometrie is geleend van het rijksmonument waarin het terrein ligt; een terrein zonder zo\'n monument heeft geen geometrie.' },
  { id: 'onderzoeksgebieden', titel: 'Archeologische onderzoeksgebieden', pad: 'archeologischonderzoeksgebied', filter: [KLASSE('ArcheologischOnderzoeksgebied')], uitleg: 'Gebieden waar archeologisch onderzoek is gedaan.' },
  { id: 'vondstlocaties', titel: 'Vondstlocaties', pad: 'vondstlocatie', filter: [KLASSE('Vondstlocatie')], uitleg: 'Vondstlocaties. De geometrie is geleend van het onderzoeksgebied waarin de vondstlocatie ligt.' },
];

// Eigenschappen waarop gefilterd kan worden (?gemeente=Overbetuwe&hoofdfunctie=Kerk). Niet elke laag heeft ze allemaal.
export const FILTERS = ['naam', 'locatienaam', 'woonplaatsnaam', 'gemeente', 'provincie', 'hoofdfunctie', 'functie', 'oorspronkelijkeFunctie', 'monumentAard', 'stijl', 'type',
  'rijksmonumentnummer', 'cultuurhistorischObjectnummer', 'postcode', 'kadastraleGemeente', 'gezichtsnummer', 'gezichtsstatus', 'werelderfgoednummer', 'werelderfgoedstatus', 'zone',
  'archeologischeWaardering', 'archis2Monumentnummer', 'verwerving'];
const VAST = new Set(['f', 'limit', 'offset', 'cursor', 'bbox', 'bbox-crs', 'crs', 'datetime', 'q']);
const CRS84 = 'http://www.opengis.net/def/crs/OGC/1.3/CRS84';

class Fout extends Error { constructor(status, bericht) { super(bericht); this.status = status; } }

// WKT (lengte breedte, eventueel met een CRS-voorvoegsel) naar een GeoJSON-geometrie. Coördinaten afgekapt op zeven
// decimalen (ongeveer een centimeter). Vlakken altijd als MultiPolygon: dan heeft een laag één soort geometrie.
export function wktNaarGeometrie(wkt) {
  if (typeof wkt !== 'string') return null;
  const m = /^\s*(?:<[^>]*>\s*)?(MULTIPOLYGON|POLYGON|MULTIPOINT|POINT|MULTILINESTRING|LINESTRING)\s*Z?\s*(\(.*\))\s*$/is.exec(wkt);
  if (!m) return null;
  try {
    const c = JSON.parse(m[2]
      .replace(/(-?\d+(?:\.\d{1,7})?)\d*\s+(-?\d+(?:\.\d{1,7})?)\d*(?:\s+-?[\d.]+)?/g, '[$1,$2]')
      .replace(/\(/g, '[').replace(/\)/g, ']'));
    switch (m[1].toUpperCase()) {
      case 'POINT': return { type: 'Point', coordinates: c[0] };
      case 'MULTIPOINT': return { type: 'MultiPoint', coordinates: c.map(p => (typeof p[0] === 'number' ? p : p[0])) };
      case 'LINESTRING': return { type: 'LineString', coordinates: c };
      case 'MULTILINESTRING': return { type: 'MultiLineString', coordinates: c };
      case 'POLYGON': return { type: 'MultiPolygon', coordinates: [c] };
      default: return { type: 'MultiPolygon', coordinates: c };
    }
  } catch { return null; }
}

const lijst = v => (Array.isArray(v) ? v : v == null ? [] : [v]);
const VERWIJS_TITEL = { handle: 'Handle: de vaste verwijzing naar dit monument in het monumentenregister', monumentenregister: 'Dit object in het monumentenregister', kennisbank: 'Dit object in de kennisbank van de RCE' };
// Een document uit de zoekdienst als GeoJSON-feature. Veldnamen zonder de IRI ervoor; meer waarden in één veld met " | ".
function feature(hit, laag, basis) {
  const s = hit._source ?? {}, eigen = lijst(s[WKT])[0], geleend = lijst(s[GELEEND])[0];
  const uri = s['@id'] ?? hit._id, een = k => lijst(s[E(k)])[0];
  // Vaste verwijzingen naar buiten de LDV (verwijzingen.js): de handle, het monumentenregister en de kennisbank.
  const verw = Object.entries(verwijzingen({ klasse: String(een('klasse') ?? '').split('#').pop(), uri, nummer: een('cultuurhistorischObjectnummer'), rm: een('rijksmonumentnummer'),
    isRm: lijst(s[E('heeftJuridischeStatus')]).includes(STATUS_RM), complexnummer: een('complexnummer'), gezichtsnummer: een('gezichtsnummer') }) ?? {}).filter(([, adres]) => adres);
  const eigenschappen = { uri, ...Object.fromEntries(verw) };
  for (const [k, v] of Object.entries(s)) {
    if (k === WKT || k === GELEEND || k === 'geoPoint' || k === '@id') continue;
    const naam = k.startsWith(NS) ? k.slice(NS.length) : k.split(/[#/ ]/).pop();
    const w = lijst(v);
    eigenschappen[naam] = w.length > 1 ? w.join(' | ') : w[0] ?? null;
  }
  if (!eigen && geleend) eigenschappen.geometrieGeleend = true;
  const id = laag.sleutel ? String(lijst(s[E(laag.sleutel)])[0] ?? '') : String(s['@id'] ?? hit._id).split('/').pop();
  return {
    type: 'Feature', id, geometry: wktNaarGeometrie(eigen ?? geleend), properties: eigenschappen,
    links: [
      { href: `${basis}/collections/${laag.id}/items/${encodeURIComponent(id)}`, rel: 'self', type: 'application/geo+json', title: 'Dit object' },
      { href: `${basis}/collections/${laag.id}`, rel: 'collection', type: 'application/json', title: laag.titel },
      { href: eigenschappen.uri, rel: 'alternate', type: 'text/html', title: 'Dit object als linked data (LDV)' },
      ...verw.map(([soort, href]) => ({ href, rel: 'related', type: 'text/html', title: VERWIJS_TITEL[soort] })),
    ],
  };
}

async function zoek(vraag, fetchFn) {
  let r;
  try { r = await fetchFn(ELASTIC, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(vraag) }); }
  catch (e) { throw new Fout(502, `de zoekdienst van de LDV is niet bereikbaar (${e.name})`); }
  if (!r.ok) throw new Fout(502, `de zoekdienst van de LDV gaf ${r.status}`);
  return r.json();
}

function leesBbox(tekst) {
  const n = tekst.split(',').map(Number);
  if (![4, 6].includes(n.length) || n.some(x => !Number.isFinite(x))) throw new Fout(400, 'bbox: verwacht vier getallen (minLengte,minBreedte,maxLengte,maxBreedte) in WGS84');
  const [w, z, o, nd] = n.length === 4 ? n : [n[0], n[1], n[3], n[4]];
  if (w > o || z > nd || Math.abs(z) > 90 || Math.abs(nd) > 90) throw new Fout(400, 'bbox: de volgorde is minLengte,minBreedte,maxLengte,maxBreedte (WGS84, bijvoorbeeld 5.83,51.91,5.86,51.93)');
  const vak = { type: 'envelope', coordinates: [[w, nd], [o, z]] };
  return { bool: { should: [WKT, GELEEND].map(f => ({ geo_shape: { [f]: { shape: vak, relation: 'intersects' } } })), minimum_should_match: 1 } };
}

const laagJson = (l, basis) => ({
  id: l.id, title: l.titel, description: `${l.uitleg} Bron: de kennisregistratie van de RCE (rce/cho), via de zoekprojectie rce/erfgoed.`,
  itemType: 'feature', crs: [CRS84], storageCrs: CRS84,
  extent: { spatial: { bbox: [NEDERLAND], crs: CRS84 } },
  links: [
    { href: `${basis}/collections/${l.id}`, rel: 'self', type: 'application/json', title: l.titel },
    { href: `${basis}/collections/${l.id}/items`, rel: 'items', type: 'application/geo+json', title: `${l.titel} als GeoJSON` },
    { href: 'https://linkeddata.cultureelerfgoed.nl/rce/cho', rel: 'describedby', type: 'text/html', title: 'De kennisregistratie in de Linked Data Voorziening' },
  ],
});

function openapi(basis, maximum) {
  const laagParam = { name: 'collectionId', in: 'path', required: true, schema: { type: 'string', enum: LAGEN.map(l => l.id) } };
  const json = (beschrijving, type = 'application/json') => ({ 200: { description: beschrijving, content: { [type]: { schema: { type: 'object' } } } }, 400: { description: 'Ongeldige vraag' }, 404: { description: 'Niet gevonden' } });
  return {
    openapi: '3.0.3',
    info: { title: 'EDV-demo: OGC API Features op de kennisregistratie', version: VERSIE, description: 'Demo. Rijksmonumenten, gezichten, werelderfgoed en archeologie uit de Linked Data Voorziening van de RCE als GeoJSON. Elke aanroep is één zoekvraag aan de Elastic-service Erfgoed-ceo; er wordt niets opgeslagen.' },
    servers: [{ url: basis }],
    paths: {
      '/': { get: { operationId: 'getLandingPage', summary: 'Startpagina', responses: json('Links naar de onderdelen') } },
      '/conformance': { get: { operationId: 'getConformanceDeclaration', summary: 'Onderdelen van de standaard', responses: json('Lijst van conformance classes') } },
      '/collections': { get: { operationId: 'getCollections', summary: 'De lagen', responses: json('De lagen') } },
      '/collections/{collectionId}': { get: { operationId: 'describeCollection', summary: 'Eén laag', parameters: [laagParam], responses: json('De laag') } },
      '/collections/{collectionId}/items': { get: {
        operationId: 'getFeatures', summary: 'Objecten van een laag',
        parameters: [laagParam,
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum, default: Math.min(STANDAARD, maximum) }, description: 'Aantal objecten per pagina. Vraagt iemand meer dan het maximum, dan komt het maximum terug met een link "next".' },
          { name: 'bbox', in: 'query', style: 'form', explode: false, schema: { type: 'array', minItems: 4, maxItems: 6, items: { type: 'number' } }, description: 'Kaartvak in WGS84: minLengte,minBreedte,maxLengte,maxBreedte.' },
          { name: 'cursor', in: 'query', schema: { type: 'string' }, description: 'Vervolg van een lijst; staat in de link "next".' },
          { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0 }, description: 'Begin bij dit volgnummer (tot 10.000; daarboven de link "next" volgen).' },
          { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Vrije tekst: alle woorden moeten voorkomen.' },
          { name: 'datetime', in: 'query', schema: { type: 'string' }, description: 'Geaccepteerd, zonder effect: de objecten hebben geen tijdvak.' },
          ...FILTERS.map(f => ({ name: f, in: 'query', schema: { type: 'string' }, description: `Alleen objecten met deze waarde in "${f}".` }))],
        responses: json('Een FeatureCollection', 'application/geo+json') } },
      '/collections/{collectionId}/items/{featureId}': { get: { operationId: 'getFeature', summary: 'Eén object', parameters: [laagParam, { name: 'featureId', in: 'path', required: true, schema: { type: 'string' } }], responses: json('Een Feature', 'application/geo+json') } },
    },
  };
}

async function items(laag, url, basis, fetchFn, maximum) {
  const p = url.searchParams;
  const limit = p.has('limit') ? Number(p.get('limit')) : STANDAARD;
  if (!Number.isInteger(limit) || limit < 1) throw new Fout(400, 'limit: verwacht een geheel getal vanaf 1');
  const size = Math.min(limit, maximum);
  const filter = [...laag.filter], gebruikt = new URLSearchParams();
  for (const [k, v] of p) {
    if (VAST.has(k)) { if (!['cursor', 'offset', 'f'].includes(k)) gebruikt.append(k, v); continue; }
    if (!FILTERS.includes(k)) throw new Fout(400, `onbekende parameter "${k}". Filteren kan op: ${FILTERS.join(', ')}`);
    filter.push({ match_phrase: { [E(k)]: v } });
    gebruikt.append(k, v);
  }
  if (p.has('bbox-crs') && p.get('bbox-crs') !== CRS84) throw new Fout(400, 'bbox-crs: alleen WGS84 (CRS84)');
  if (p.has('crs') && p.get('crs') !== CRS84) throw new Fout(400, 'crs: alleen WGS84 (CRS84)');
  if (p.has('bbox')) filter.push(leesBbox(p.get('bbox')));
  const must = p.get('q')?.trim() ? [{ simple_query_string: { query: p.get('q').trim(), default_operator: 'and' } }] : [];
  const vraag = { size, track_total_hits: true, sort: [{ '@id.keyword': 'asc' }], query: { bool: { must, filter } } };
  const offset = p.has('offset') ? Number(p.get('offset')) : 0;
  if (p.has('cursor')) vraag.search_after = [p.get('cursor')];
  else if (offset) {
    if (!Number.isInteger(offset) || offset < 0) throw new Fout(400, 'offset: verwacht een geheel getal vanaf 0');
    if (offset + size > 10000) throw new Fout(400, 'offset: hoogstens 10.000 objecten ver; volg daarna de link "next" (cursor)');
    vraag.from = offset;
  }
  const d = await zoek(vraag, fetchFn);
  const hits = d.hits?.hits ?? [], totaal = d.hits?.total?.value ?? hits.length;
  const zelf = `${basis}/collections/${laag.id}/items`, staart = gebruikt.toString();
  const links = [
    { href: `${zelf}${url.search}`, rel: 'self', type: 'application/geo+json', title: 'Deze pagina' },
    { href: `${basis}/collections/${laag.id}`, rel: 'collection', type: 'application/json', title: laag.titel },
  ];
  // Een volle pagina: er kan meer zijn. De cursor is de URI van het laatste object.
  if (hits.length === size && hits.length) links.push({ href: `${zelf}?${staart ? `${staart}&` : ''}${p.has('limit') ? '' : `limit=${size}&`}cursor=${encodeURIComponent(hits.at(-1).sort?.[0] ?? hits.at(-1)._id)}`, rel: 'next', type: 'application/geo+json', title: 'Volgende pagina' });
  return {
    type: 'FeatureCollection', timeStamp: new Date().toISOString(), numberMatched: totaal, numberReturned: hits.length,
    links, features: hits.map(h => feature(h, laag, basis)),
  };
}

async function item(laag, id, basis, fetchFn) {
  const query = laag.sleutel
    ? { bool: { filter: [...laag.filter, { term: { [E(laag.sleutel)]: id } }] } }
    : { bool: { filter: [...laag.filter, { ids: { values: [`${URI}/${laag.pad}/${id}`] } }] } };
  const d = await zoek({ size: 1, query }, fetchFn);
  const hit = d.hits?.hits?.[0];
  if (!hit) throw new Fout(404, `geen object "${id}" in de laag ${laag.id}`);
  return feature(hit, laag, basis);
}

// url: de URL van de aanroep (object URL); basis: het openbare adres van /ogc; fetchFn: fetch.
// opties.maximum: het grootste aantal objecten per pagina. Het omzetten van 1.000 rijksmonumenten kost ongeveer 50 ms
// rekentijd (gemeten op 5 december); een Cloudflare Worker in het gratis abonnement heeft 10 ms per aanroep, dus de
// Worker geeft standaard 100 per pagina (zie worker.js, OGC_MAX). De lokale server geeft er 1.000.
// Geeft { status, type, body } terug; de aanroeper maakt er een HTTP-antwoord van.
export async function ogc(url, basis, fetchFn = fetch, opties = {}) {
  const maximum = Math.max(1, Math.min(Number(opties.maximum) || MAXIMUM, MAXIMUM));
  const pad = url.pathname.replace(/^.*?\/ogc/, '').replace(/\/+$/, '');
  const goed = (data, type = 'application/json', compact = false) => ({ status: 200, type, body: compact ? JSON.stringify(data) : JSON.stringify(data, null, 2) });
  try {
    const f = url.searchParams.get('f');
    if (f && !['json', 'geojson', 'application/json', 'application/geo+json'].includes(f)) throw new Fout(400, 'f: alleen json');
    if (pad === '') {
      return goed({
        title: 'EDV-demo: OGC API Features op de kennisregistratie van de RCE',
        description: 'Demo. Rijksmonumenten, gezichten, werelderfgoed en archeologie uit de Linked Data Voorziening als kaartlaag (GeoJSON, WGS84). In QGIS: Laag toevoegen > WFS / OGC API - Features, en dit adres invullen. Elk object heeft in "uri" zijn adres in de linked data; een rijksmonument heeft ook "handle", "monumentenregister" en "kennisbank", een gezicht en werelderfgoed "kennisbank".',
        versie: VERSIE,
        links: [
          { href: basis, rel: 'self', type: 'application/json', title: 'Deze pagina' },
          { href: `${basis}/api`, rel: 'service-desc', type: 'application/vnd.oai.openapi+json;version=3.0', title: 'Beschrijving van de API (OpenAPI 3.0)' },
          { href: `${basis}/conformance`, rel: 'conformance', type: 'application/json', title: 'Onderdelen van de standaard' },
          { href: `${basis}/collections`, rel: 'data', type: 'application/json', title: 'De lagen' },
        ],
      });
    }
    if (pad === '/conformance') return goed({ conformsTo: ['core', 'oas30', 'geojson'].map(c => `http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/${c}`) });
    if (pad === '/api') return goed(openapi(basis, maximum), 'application/vnd.oai.openapi+json;version=3.0');
    if (pad === '/collections') {
      return goed({ links: [{ href: `${basis}/collections`, rel: 'self', type: 'application/json', title: 'De lagen' }], collections: LAGEN.map(l => laagJson(l, basis)) });
    }
    const m = /^\/collections\/([^/]+)(?:\/(items)(?:\/(.+))?)?$/.exec(pad);
    const laag = m && LAGEN.find(l => l.id === decodeURIComponent(m[1]));
    if (!m || !laag) throw new Fout(404, `onbekend adres. De lagen zijn: ${LAGEN.map(l => l.id).join(', ')}`);
    if (!m[2]) return goed(laagJson(laag, basis));
    if (m[3]) return goed(await item(laag, decodeURIComponent(m[3]), basis, fetchFn), 'application/geo+json');
    return goed(await items(laag, url, basis, fetchFn, maximum), 'application/geo+json', true);
  } catch (e) {
    const status = e instanceof Fout ? e.status : 500;
    return { status, type: 'application/json', body: JSON.stringify({ code: String(status), description: e instanceof Fout ? e.message : `onverwachte fout (${e.name})` }, null, 2) };
  }
}

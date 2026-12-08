// Downloads: wat op het scherm staat als bestand, en elke aanroep uit het paneel API-verkeer als bestand.
// CSV volgens RFC 4180 (komma's, UTF-8 met BOM zodat Excel de letters goed leest); GeoJSON in WGS84 (lengte, breedte).
// GeoPackage kan niet vanuit de browser; QGIS en ArcGIS openen GeoJSON direct en slaan het op als GeoPackage.
import { LDV } from './api.js';

// Een cel die Excel of LibreOffice als formule zou lezen (begint met = + - @, een tab of een regeleinde) krijgt een
// apostrof ervoor: dan blijft het tekst. Een gewoon getal (-12,5 of +31) blijft zoals het is.
const GETAL = /^[+-]?(\d+([.,]\d+)?|[.,]\d+)(e[+-]?\d+)?$/i;
const geenFormule = s => (s.length > 1 && /^[=+\-@\t\r\n]/.test(s) && !GETAL.test(s) ? `'${s}` : s); // een los streepje is geen formule
const cel = v => { const s = geenFormule(v == null ? '' : Array.isArray(v) ? v.join(' | ') : String(v)); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
// rijen: objecten; kolommen: de sleutels in volgorde (standaard: alle sleutels, in volgorde van eerste voorkomen).
export function csv(rijen, kolommen = [...new Set(rijen.flatMap(r => Object.keys(r)))]) {
  return `﻿${[kolommen, ...rijen.map(r => kolommen.map(k => r[k]))].map(r => r.map(cel).join(',')).join('\r\n')}\r\n`;
}

export function bewaar(naam, inhoud, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(inhoud instanceof Blob ? inhoud : new Blob([inhoud], { type }));
  a.download = naam;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export const bestandsnaam = (deel, ext) => `edv-demo-${String(deel).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'download'}.${ext}`;
export const bewaarCsv = (deel, rijen, kolommen) => bewaar(bestandsnaam(deel, 'csv'), csv(rijen, kolommen), 'text/csv;charset=utf-8');

// Geometrie zoals geo.js hem geeft (Leaflet: [breedte, lengte]) naar GeoJSON ([lengte, breedte]).
export function naarGeoJson(geom) {
  if (!geom) return null;
  if (geom.kind === 'vlak') return { type: 'MultiPolygon', coordinates: geom.polygons.map(ringen => ringen.map(ring => ring.map(([lat, lon]) => [lon, lat]))) };
  return { type: 'Point', coordinates: [geom.point.lon, geom.point.lat] };
}
// items: [{ geom (van geo.js), ...eigenschappen }]; alleen wat een ligging heeft komt in het bestand.
export function bewaarGeoJson(deel, items) {
  const features = items.filter(i => i.geom).map(({ geom, ...eigenschappen }) => ({ type: 'Feature', geometry: naarGeoJson(geom), properties: eigenschappen }));
  bewaar(bestandsnaam(deel, 'geojson'), JSON.stringify({ type: 'FeatureCollection', features }), 'application/geo+json');
  return features.length;
}

// Een rij knoppen. knoppen: [[tekst, functie]]; de functie mag een melding teruggeven die achter de knoppen komt.
export function downloadbalk(inleiding, knoppen, na = null) {
  const p = document.createElement('p'); p.className = 'downloads';
  const melding = document.createElement('span'); melding.className = 'bronregel';
  p.append(inleiding, ' ');
  for (const [tekst, doe] of knoppen) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'downloadknop'; b.textContent = tekst;
    b.addEventListener('click', async () => {
      b.disabled = true; melding.textContent = ' bezig…';
      try { melding.textContent = ` ${(await doe()) ?? ''}`; } catch (e) { melding.textContent = ` mislukt: ${e.message}`; }
      b.disabled = false;
    });
    p.append(b, ' ');
  }
  if (na) p.append(na, ' ');
  p.append(melding);
  return p;
}

// ---- een aanroep uit het paneel API-verkeer als bestand: dezelfde vraag nog een keer, nu om te bewaren.
const kortVeld = k => (k.includes('#') ? k.split('#').pop() : k.split(/[/ ]/).pop());
async function opnieuw(e, accept) {
  const init = { method: e.method, headers: {} };
  if (e.form) { init.body = new URLSearchParams(e.form); init.headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
  else if (e.body) { init.body = e.body; init.headers['Content-Type'] = e.contentType ?? 'application/json'; }
  if (accept) init.headers.Accept = accept;
  const r = await fetch(e.url, init);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r;
}
// Geeft [[tekst, functie]] voor de soorten aanroepen die als tabel te bewaren zijn; anders een lege lijst.
export function downloadsVoor(e) {
  const naam = `${e.bron}`;
  if (e.soort === 'SPARQL' && e.form?.query) {
    // De SPARQL-dienst van de LDV geeft zelf ook CSV (Accept: text/csv), maar dat bestand zou ongezien naar de gebruiker
    // gaan. Daarom hier het JSON-antwoord, door dezelfde csv() als de andere downloads (zie geenFormule).
    return [['download als CSV', async () => {
      const d = await (await opnieuw(e, 'application/sparql-results+json')).json();
      const rijen = (d.results?.bindings ?? []).map(b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
      bewaar(bestandsnaam(naam, 'csv'), csv(rijen, d.head?.vars), 'text/csv;charset=utf-8');
      return `${rijen.length.toLocaleString('nl-NL')} rijen`;
    }]];
  }
  if (e.soort === 'Elastic' && e.body && (e.url.startsWith(LDV) || e.url.startsWith('/'))) {
    // Elastic geeft JSON; de treffers worden een tabel met één kolom per veld (veldnaam zonder de IRI ervoor).
    return [['download treffers als CSV', async () => {
      const d = await (await opnieuw(e)).json();
      const rijen = (d.hits?.hits ?? []).map(h => ({ id: h._id, ...Object.fromEntries(Object.entries(h._source ?? {}).map(([k, v]) => [kortVeld(k), v])) }));
      if (!rijen.length) return 'geen treffers';
      bewaarCsv(naam, rijen);
      return `${rijen.length.toLocaleString('nl-NL')} van ${(d.hits?.total?.value ?? rijen.length).toLocaleString('nl-NL')} treffers`;
    }]];
  }
  return [];
}
// Een WFS-aanroep (GeoServer van de RCE) in een ander formaat: dezelfde URL met een ander outputFormat.
export function wfsAls(url, formaat) {
  const u = new URL(url);
  u.searchParams.set('outputFormat', formaat);
  return u.href;
}
// De hele kaartlaag als bestand, rechtstreeks uit de kaartdienst.
export const laagAls = (geo, laag, formaat) => `${geo}/${laag.split(':')[0]}/ows?${new URLSearchParams({ service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: laag, outputFormat: formaat })}`;

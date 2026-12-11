// EDV-demo: één zoekvraag naar alle Elastic-services, een objectscherm per rijksmonument (SPARQL, Elastic, WFS)
// en een paneel dat elke aanroep toont. Geen eigen database, geen kopieën: alles live uit de LDV en de RCE-geodiensten.
import { onLog, clearLog, asCurl, elastic, vraagVan, sparql, LDV, GEO } from './api.js';
import { BRONNEN, NOG_NIET, WKT, kort, eerste, get, list, IS_RM, SPARQL_IS_RM, STATUS_RM, statusVan, verwijzingen, verwijsLinks, HANDLE } from './bronnen.js';
import { SELECTIE, TIJDLAGEN, wfsOpPunt, alleLagen, generiek } from './kaartlagen.js';
import { geometryFor, mapGeometryFor } from './geo.js';
import { zoekset, puntDoorDeTijd, grens, TYPE_LABEL } from './tijd.js';
import { tegels, viewerUrl, kaartenOp, tegelOp } from './oude-kaarten.js';
import { call } from './api.js';
import { toonStatus, toonKwaliteit, toonControle } from './status.js';
import { toonAanwas } from './aanwas.js';
import { toonVelden } from './velden.js';
import { openDans } from './dans.js';
import { zoekSoepel } from './zoek.js';
import { toonDossier } from './dossier.js';
import { leesGebiedsvraag, gebiedenLijst, kiesGebied, laadGebied, monumentenIn, monumentenOpKaart, zoekInGebied, ligtIn, gebiedVanTreffer, functiesIn,
  zoekGezichten, samen, samenCode, inDezelfdePlaats, raaktAan, tellingPerDeel, MAX_SAMEN } from './gebied.js';
import { vanCeoNaarDocument, padTekst, DIEPTE } from './projectie.js';
import { bewaarCsv, bewaarGeoJson, downloadbalk, downloadsVoor, wfsAls, laagAls } from './download.js';
import { lijktAdres, zoekAdres, monumentenOpAdres } from './adres.js';
import { VERSIE, VERSIE_DATUM } from './versie.js';
import { toonSparql } from './vragen.js';

// Het eigen OGC-adres van de demo (ogc.js, via de server of de Worker): de kennisregistratie als kaartlaag.
const OGC_EIGEN = `${location.origin}/ogc`;
// Het overzicht van een monument, naam of punt als één JSON-antwoord (plek-api.js; server.mjs en de Worker).
const PLEK_API = `${location.origin}/api/plek`;
// Wat de zoekkolommen nu tonen, voor de downloadknoppen: één regel per treffer, met de ligging als die er is.
let zoekTreffers = [];

// Knop bij een rapport met een DANS-DOI: opent de PDF via de proxy, op de pagina met het zoekwoord.
// Op het objectscherm geldt de laatste zoekvraag (eerst "tempels Elst", dan de kerk: het rapport opent bij "tempel").
let laatsteVraag = '';
function dansKnop(k, vraag = laatsteVraag) {
  if (!k.doi) return null;
  const b = el('button', 'dansknop', vraag ? 'open het rapport op de vindplek (DANS)' : 'open het rapport (DANS)');
  b.type = 'button';
  b.addEventListener('click', () => openDans(k.doi, vraag, k.titel));
  return b;
}

const $ = id => document.getElementById(id);
function el(tag, cls, ...kids) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return n;
}
// De inhoud van een element vervangen; lijsten worden uitgevouwen, lege plekken vervallen.
const vul = (n, ...kids) => n.replaceChildren(...kids.flat(Infinity).filter(k => k != null && k !== false && k !== ''));
const link = (href, tekst) => { if (!href) return el('span', null, tekst); const a = el('a', null, tekst); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
const nl = n => Number(n).toLocaleString('nl-NL');
// Highlight van Elastic: markeringen als \u0001…\u0002, de rest als tekst (geen HTML uit de bron).
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function markeer(s) { const p = el('p', 'tekst'); p.innerHTML = esc(s).replace(/\u0001/g, '<mark>').replace(/\u0002/g, '</mark>'); return p; }
const objectLink = rm => { const a = el('a', 'naar-object', `Bekijk overzicht van rijksmonument ${rm} →`); a.href = `#rm=${rm}`; return a; };
const r5 = x => Number(x).toFixed(5);
const plekHash = p => `#plek=${r5(p.lat)},${r5(p.lon)}`;
// Een plek met een naam erbij (een adres uit de Locatieserver): de naam staat dan boven het overzicht.
const adresHash = a => `${plekHash(a)},${encodeURIComponent(a.naam)}`;
const plekLink = p => { const a = el('a', 'naar-object', 'Bekijk overzicht van deze plek →'); a.href = plekHash(p); return a; };

// "Toon wat erin ligt": de doorzoeker (de zoekdemo op Erfgoed-ceo, C:\AI\elastic-ceo) toont alles wat in een
// onderzoeksgebied, terrein of vondstlocatie ligt, op alle niveaus: vondstlocaties, complexen, grondsporen en vondsten.
// De link staat er alleen als het object iets bevat (bevatObject in de zoekprojectie); het nummer is het getal in de URI.
const DOORZOEKER = 'https://erfgoed-cho-zoekdemo.jolietjakeblues64.workers.dev/';
const ERIN_SOORTEN = ['archeologischonderzoeksgebied', 'archeologischterrein', 'vondstlocatie'];
const BEVAT = 'https://linkeddata cultureelerfgoed nl/def/ceo-elastic#bevatObject';
function erin(src) {
  const m = /\/id\/([a-z]+)\/(\d+)$/.exec(src?.['@id'] ?? ''), aantal = list(src?.[BEVAT]).length;
  return m && ERIN_SOORTEN.includes(m[1]) && aantal ? { aantal, url: `${DOORZOEKER}?binnen=in:${m[1]}:${m[2]}` } : null;
}
function erinLink(src) {
  const e = erin(src);
  if (!e) return '';
  const a = link(e.url, 'Toon wat erin ligt, tot en met de vondsten (doorzoeker) →');
  a.className = 'naar-object'; a.title = `Bevat ${nl(e.aantal)} ${e.aantal === 1 ? 'object' : 'objecten'} direct. Opent de doorzoeker in een nieuw tabblad.`;
  return a;
}
// Zonder naam (veel onderzoeksgebieden): de soort en het nummer als titel.
const titelOfSoort = (k, id) => (k.titel && k.titel !== 'zonder naam' ? k.titel : (k.sub ?? '').split(' · ').slice(0, 2).join(' ') || id);

// Bovenaan elk objectscherm: een ander object kiezen (rijksmonumentnummer, voorbeeld, of een klik op de kaart).
function kiesbalk(map) {
  const form = $('kiesbalk'), sel = $('kies-voorbeeld');
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const v = $('kies-rm').value.trim(), adres = $('kies-adres').value.trim();
    if (/^\d+$/.test(v)) { location.hash = `rm=${v}`; return; }
    if (!adres) return;
    // Een adres: is het één adres met één monument, dan meteen naar dat overzicht; zonder monument naar de plek.
    // Bij twijfel (meer adressen of meer monumenten) naar het zoekscherm, waar de keuzes staan.
    const adressen = await zoekAdres(adres).catch(() => []);
    if (adressen.length === 1) {
      const mon = await monumentenOpAdres(adressen[0].vbo).catch(() => null);
      if (mon?.length === 1) { location.hash = `rm=${mon[0].rm}`; return; }
      if (mon && !mon.length) { location.hash = adresHash(adressen[0]).slice(1); return; }
    }
    location.hash = `zoek=${encodeURIComponent(adres)}`;
  });
  fetch('voorbeelden.json').then(r => r.json()).then(({ voorbeelden }) => {
    for (const v of voorbeelden) {
      const o = el('option', null, `${v.nr || '★'} ${v.titel}`);
      o.value = v.object.rm ? `rm=${v.object.rm}` : `vondst=${v.object.vondst},${v.object.wn}`;
      if (`#${o.value}` === location.hash) o.selected = true;
      sel.append(o);
    }
  }).catch(() => {});
  sel.addEventListener('change', () => { if (sel.value) location.hash = sel.value; });
  // Een klik op de kaart: een popup met een link naar het objectscherm van die plek (geen sprong bij elke klik).
  map.on('click', e => {
    const a = el('a', null, 'alles over deze plek →'); a.href = plekHash({ lat: e.latlng.lat, lon: e.latlng.lng });
    L.popup().setLatLng(e.latlng).setContent(a).openOn(map);
  });
}

// Het menu "Object" gaat naar het laatst gekozen object.
const OBJECT_SLEUTEL = 'edv-demo-object';
function onthoudObject(hash) {
  try { sessionStorage.setItem(OBJECT_SLEUTEL, hash); } catch { /* privémodus */ }
  $('nav-object').href = hash; $('nav-object').hidden = false;
}
try { const h = sessionStorage.getItem(OBJECT_SLEUTEL); if (h) { $('nav-object').href = h; $('nav-object').hidden = false; } } catch { /* privémodus */ }

const PDOK = 'https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/standaard/EPSG:3857/{z}/{x}/{y}.png';
// De luchtfoto van PDOK (Beeldmateriaal Nederland, de actuele opname in hoge resolutie, CC BY 4.0) als tweede
// ondergrond. Een knop linksonder in elke kaart wisselt; de keuze geldt ook voor de volgende kaart.
const PDOK_FOTO = 'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg';
let metFoto = false;
function ondergrond(map) {
  const kaart = L.tileLayer(PDOK, { minZoom: 6, maxZoom: 19, attribution: 'Kaart: PDOK / Kadaster' });
  const foto = L.tileLayer(PDOK_FOTO, { minZoom: 6, maxZoom: 19, attribution: 'Luchtfoto: Beeldmateriaal Nederland / PDOK (CC BY 4.0)' });
  const knop = el('button', 'knop ondergrond');
  knop.type = 'button';
  const zet = () => {
    map.removeLayer(metFoto ? kaart : foto);
    (metFoto ? foto : kaart).addTo(map).bringToBack(); // onder de oude kaarten en de kaartlagen van de RCE
    knop.textContent = metFoto ? 'Kaart' : 'Luchtfoto';
    knop.title = metFoto ? 'Terug naar de kaart (BRT-achtergrondkaart, PDOK)' : 'Toon de luchtfoto als ondergrond (PDOK, Beeldmateriaal Nederland)';
  };
  knop.addEventListener('click', () => { metFoto = !metFoto; zet(); });
  zet();
  return knop;
}

// Kadastrale percelen, aan en uit te zetten met de knop Percelen (linksonder, naast Luchtfoto); standaard uit.
//   1. De perceelgrenzen van de Kadastrale kaart, als kaartbeeld van PDOK (WMS). Het Kadaster tekent ze pas vanaf
//      schaal 1:6.000, dus vanaf zoomniveau 17.
//   2. Op het overzicht van een rijksmonument: de percelen van het monument zelf. De kennisregistratie (rce/cho) noemt
//      per monument de kadastrale aanduiding (BRK-relatie: kadastrale gemeente, sectie, perceelnummer) en geen vorm;
//      de vorm komt op die aanduiding van PDOK (OGC API Features, Kadastrale kaart). toonObject zet daarvoor
//      map.eigenPercelen.
const KADASTER_WMS = 'https://service.pdok.nl/kadaster/kadastralekaart/wms/v5_0';
const KADASTER_OGC = 'https://api.pdok.nl/kadaster/brk-kadastrale-kaart/ogc/v1';
const PERCEEL_ZOOM = 17, MAX_PERCELEN = 40;
function percelenknop(map) {
  const grenzen = L.tileLayer.wms(KADASTER_WMS, { layers: 'Kadastralekaart', styles: '', format: 'image/png', transparent: true, minZoom: PERCEEL_ZOOM, maxZoom: 19, zIndex: 4, attribution: 'Percelen: Kadaster / PDOK' });
  const knop = el('button', 'knop ondergrond');
  knop.type = 'button';
  let aan = false, eigen = null, melding = '';
  const zet = () => {
    knop.classList.toggle('vol', aan);
    knop.textContent = !aan ? 'Percelen' : map.getZoom() < PERCEEL_ZOOM ? 'Percelen: zoom in voor de grenzen' : melding || 'Percelen';
    knop.title = aan ? `Zet de kadastrale percelen uit.${map.eigenPercelen ? ' Paars: de percelen die de RCE bij dit monument noemt, met de vorm van PDOK.' : ''}` : 'Toon de kadastrale percelen (Kadastrale kaart, PDOK)';
  };
  knop.addEventListener('click', async () => {
    aan = !aan; melding = '';
    if (!aan) { map.removeLayer(grenzen); (await eigen)?.laag.remove(); return zet(); }
    grenzen.addTo(map);
    if (!map.eigenPercelen) return zet();
    melding = 'Percelen ophalen…'; zet();
    eigen ??= map.eigenPercelen().catch(e => ({ laag: L.featureGroup(), fout: e.message }));
    const uit = await eigen;
    if (!aan) return; // intussen weer uitgezet
    uit.laag.addTo(map);
    if (uit.laag.getLayers().length) map.fitBounds(uit.laag.getBounds().pad(0.4), { maxZoom: 18 });
    melding = uit.fout ? `Percelen: ${uit.fout}` : uit.tekst ?? '';
    zet();
  });
  map.on('zoomend', zet);
  zet();
  return knop;
}

// De percelen van één rijksmonument: de aanduidingen uit rce/cho, de vorm van PDOK. Geeft de kaartlaag en een regel
// voor op de knop.
async function percelenVan(rm) {
  const rijen = await sparql(`Percelen van rijksmonument ${rm} (BRK-relatie in rce/cho)`, 'rce/cho', `${CEO}SELECT DISTINCT ?code ?gemeente ?sectie ?nummer WHERE {
  ?rm ceo:rijksmonumentnummer "${rm}" ; ceo:heeftBasisregistratieRelatie/ceo:heeftBRKRelatie ?brk .
  ?brk ceo:gemeentecode ?code ; ceo:sectie ?sectie ; ceo:perceelnummer ?nummer .
  OPTIONAL { ?brk ceo:gemeentenaam ?gemeente }
} ORDER BY ?gemeente ?sectie ?nummer LIMIT 200`);
  const laag = L.featureGroup();
  if (!rijen.length) return { laag, tekst: 'Percelen (monument: geen in de RCE-data)' };
  let gevonden = 0;
  await Promise.all(rijen.slice(0, MAX_PERCELEN).map(async r => {
    const naam = `${r.gemeente ?? r.code} ${r.sectie} ${r.nummer}`;
    const q = new URLSearchParams({ f: 'json', limit: '5', kadastrale_gemeente_code: r.code, sectie: r.sectie, perceelnummer: r.nummer });
    const d = await call({ bron: `Perceel ${naam}: de vorm (PDOK, Kadastrale kaart)`, soort: 'OGC', url: `${KADASTER_OGC}/collections/perceel/items?${q}`, accept: 'application/geo+json', tel: j => j.features?.length }).catch(() => null);
    for (const f of d?.features ?? []) {
      gevonden++;
      L.geoJSON(f.geometry, { style: { color: '#b3005e', weight: 3, fillOpacity: 0.12 } }).bindPopup(el('div', null,
        el('strong', null, `Perceel ${naam}`), el('br'), `${nl(f.properties.kadastrale_grootte_waarde)} m²`, el('br'),
        el('span', 'bronregel', 'aanduiding uit de kennisregistratie (BRK-relatie), vorm van PDOK (Kadastrale kaart)'))).addTo(laag);
    }
  }));
  // Kort houden: de knop staat in de kaart. "1 van 1": zoveel percelen uit de RCE-data vond PDOK.
  const rest = rijen.length > MAX_PERCELEN ? `, eerste ${MAX_PERCELEN} gevraagd` : '';
  return { laag, tekst: `Percelen (monument: ${nl(gevonden)} van ${nl(rijen.length)}${rest})` };
}

function maakKaart(id) {
  const map = L.map(id, { scrollWheelZoom: false }).setView([52.1, 5.3], 7);
  const knoppen = el('div', 'kaartknoppen', ondergrond(map), percelenknop(map));
  const Knoppen = L.Control.extend({ onAdd() { L.DomEvent.disableClickPropagation(knoppen); return knoppen; } });
  new Knoppen({ position: 'bottomleft' }).addTo(map);
  // De kaart verandert van maat met het venster, met het paneel API-verkeer en met de indeling (op een breed scherm
  // staat hij links vast in beeld, zie "kaart links" in style.css). Leaflet merkt alleen het venster op.
  // Staat de kaart vast in beeld, dan zoomt het muiswiel; in de schuivende pagina niet (dan schuift de pagina).
  const vak = map.getContainer();
  new ResizeObserver(() => {
    if (!vak.isConnected) return;
    map.invalidateSize();
    map.scrollWheelZoom[kaartStaatVast(vak) ? 'enable' : 'disable']();
  }).observe(vak);
  return map;
}
// Staat de kaart links vast in beeld (breed scherm), of in de pagina zelf (smal scherm)?
const kaartStaatVast = kaart => getComputedStyle(kaart.closest('.kaartvak') ?? kaart).position === 'sticky';
function tekenGeometrie(laag, geom, kleur, popup) {
  if (!geom) return null;
  const v = geom.kind === 'vlak'
    ? L.polygon(geom.polygons, { color: kleur, weight: 2, fillOpacity: 0.15 })
    : L.circleMarker([geom.point.lat, geom.point.lon], { radius: 7, color: '#fff', weight: 1.5, fillColor: kleur, fillOpacity: 0.95 });
  if (popup) v.bindPopup(popup);
  v.addTo(laag);
  return v;
}

// ---------------------------------------------------------------- API-verkeer
const open = new Set();
let gepland = false;
function tekenVerkeer(log) {
  if (gepland) return;
  gepland = true;
  // setTimeout en niet requestAnimationFrame: die loopt niet in een verborgen tabblad.
  setTimeout(() => {
    gepland = false;
    const lijst = $('verkeer-lijst');
    const zichtbaar = log.filter(e => !e.stil).slice(0, 300);
    const stil = log.filter(e => e.stil);
    const klaar = log.filter(e => e.ms != null);
    // In gewone woorden, voor de zaal: hoeveel vragen, aan hoeveel bronnen, hoe snel.
    const bronnen = new Set(log.map(e => systeem(e.url)));
    const sec = (klaar.reduce((s, e) => s + e.ms, 0) / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 });
    $('verkeer-telling').textContent = log.length ? `${nl(log.length)} ${log.length === 1 ? 'vraag' : 'vragen'} aan ${bronnen.size} ${bronnen.size === 1 ? 'bron' : 'bronnen'}${klaar.length ? `, samen ${sec} s` : ''}` : 'nog niets gevraagd';
    lijst.replaceChildren();
    if (stil.length) {
      const met = stil.filter(e => e.n > 0).length, bezig = stil.filter(e => e.ms == null).length;
      lijst.append(el('li', 'reeks', `Reeksen naar de RCE-geodiensten (alle kaartlagen, proefbeelden van historische kaarten): ${nl(stil.length)} aanroepen, ${nl(met)} met iets op het punt${bezig ? `, ${bezig} bezig` : ''}. Niet afzonderlijk getoond.`));
    }
    for (const e of zichtbaar) lijst.append(regel(e));
  }, 60);
}
// Welke bron een aanroep bevraagt: de dataset in de LDV, of anders de server.
function systeem(url) {
  try { const u = new URL(url, location.href); const m = /\/datasets\/([^/]+\/[^/]+)/.exec(u.pathname); return m ? m[1] : u.host === location.host && u.pathname.startsWith('/ogc') ? 'OGC-API van de demo (op rce/erfgoed)' : u.host === location.host && u.pathname === '/api/plek' ? 'API van de demo (op de LDV)' : u.pathname.startsWith('/api/rk') ? 'rce/rijkscollectie-rce' : u.pathname.startsWith('/api/dans') ? 'DANS' : u.host === location.host ? 'deze pagina' : u.hostname; } catch { return url; }
}
const SOORT_UITLEG = { Elastic: 'zoekdienst', SPARQL: 'linked data', WFS: 'kaartdienst', WMS: 'kaartdienst', OGC: 'kaartdienst', API: 'overzicht', Allmaps: 'oude kaart', DANS: 'rapportenarchief', Index: 'lijst', Handle: 'vaste verwijzing', PDOK: 'adressen' };
function regel(e) {
  const li = el('li');
  const d = el('details');
  d.open = open.has(e.id);
  d.addEventListener('toggle', () => (d.open ? open.add(e.id) : open.delete(e.id)));
  // Samenvatting in gewone woorden; de techniek (methode, URL, statuscode, vraag, antwoord) staat onder de klik.
  const st = e.ms == null ? el('span', 'st-bezig', 'bezig…') : e.fout ? el('span', 'st-fout', 'mislukt') : el('span', 'st-ok', `${nl(e.ms)} ms`);
  const aantal = e.n == null || e.fout ? '' : e.n === 0 ? 'geen treffers' : e.n === 1 ? '1 treffer' : `${nl(e.n)} treffers`;
  d.append(el('summary', null,
    el('span', `soort soort-${e.soort}`, e.soort),
    el('span', 'wie', e.bron, el('small', null, `${SOORT_UITLEG[e.soort] ?? e.soort} · ${systeem(e.url)}`)),
    el('span', 'meting', st, aantal ? el('div', null, aantal) : '')));
  const det = el('div', 'details');
  det.append(el('h4', null, `${e.method} · status ${e.status}`), el('pre', null, e.url));
  if (e.form?.query) det.append(el('h4', null, 'SPARQL'), el('pre', null, e.form.query));
  else if (e.body) det.append(el('h4', null, 'Body'), el('pre', null, JSON.stringify(JSON.parse(e.body), null, 2)));
  // De curl-opdracht staat er voluit: dezelfde vraag, zo in een terminal te plakken. Dat is deel van de demo.
  const curl = asCurl({ ...e, url: new URL(e.url, location.href).href });
  const kopie = el('button', null, 'kopieer');
  kopie.type = 'button';
  kopie.addEventListener('click', () => navigator.clipboard?.writeText(curl).then(() => { kopie.textContent = 'gekopieerd'; }));
  det.append(el('h4', null, 'Dezelfde vraag als curl ', kopie, e.method === 'GET' ? link(e.url, 'open in browser') : ''), el('pre', 'curl', curl));
  // Elke vraag is ook een download: SPARQL geeft zelf CSV, de treffers van Elastic worden een tabel, en de kaartdienst
  // levert dezelfde objecten als CSV, Shapefile of GeoJSON.
  const dl = downloadsVoor(e);
  if (dl.length) det.append(downloadbalk('Dit antwoord bewaren:', dl));
  else if (e.soort === 'WFS' && e.method === 'GET') {
    det.append(el('p', 'downloads', 'Dit antwoord bewaren: ', link(wfsAls(new URL(e.url, location.href).href, 'csv'), 'CSV'), ' · ', link(wfsAls(new URL(e.url, location.href).href, 'SHAPE-ZIP'), 'Shapefile'), ' · ', link(e.url, 'GeoJSON')));
  }
  if (e.fout) det.append(el('h4', null, 'Fout'), el('pre', null, e.fout));
  if (e.response != null) {
    let r = e.response;
    try { r = JSON.stringify(JSON.parse(r.replace(/^﻿/, '')), null, 1); } catch { /* geen of ingekorte JSON */ }
    det.append(el('h4', null, 'Antwoord'), el('pre', null, r.length > 6000 ? `${r.slice(0, 6000)}\n…` : r));
  }
  d.append(det);
  li.append(d);
  return li;
}

// ---------------------------------------------------------------- zoeken

// Bij een zoekset: welke namen in de treffer gemarkeerd zijn, en welke daarvan een oude gemeentenaam is.
function naamChips(hit, set) {
  if (!set) return null;
  const woorden = new Set();
  for (const frags of Object.values(hit.highlight ?? {})) for (const f of frags) for (const m of f.matchAll(/\u0001(.*?)\u0002/g)) woorden.add(m[1].toLowerCase());
  const chips = [];
  for (const naam of set.namen) {
    if (!naam.toLowerCase().split(/\s+/).every(w => woorden.has(w))) continue;
    const o = set.oud.get(naam);
    chips.push(el('span', `chip${o ? ' oud' : ''}`, o ? `${naam}: gemeente tot ${o.tot}, nu ${set.nu.join(' / ')}` : `${naam} (nu)`));
  }
  return chips.length ? el('div', 'chips', chips) : null;
}

// Een kolom toont eerst zes treffers; "Toon meer" haalt er telkens MEER bij, tot de grens van de zoekdienst.
const MEER = 10, MAX_VENSTER = 10000;
function zoekBron(bron, q, kaartLaag, set, naamBijNummer = '', puntBijNummer = null, gebied = null) {
  const kolom = el('article', 'kolom');
  kolom.style.setProperty('--kleur', bron.kleur);
  const aantal = el('span', 'aantal', '…');
  kolom.append(el('header', null, el('h2', null, el('span', null, bron.naam, bron.nieuw ? el('span', 'label-nieuw', 'nieuw') : ''), aantal), el('p', null, `${bron.dienst} · ${bron.uitleg}`)));
  const ul = el('ul');
  kolom.append(ul);
  ul.append(el('li', 'laden', 'zoeken…'));
  // Zoeken in trappen (zoek.js): alle woorden; anders ook een andere spelling; anders op één na alle woorden.
  const vraag = set ? set.namen.map(n => `"${n}"`).join(' OR ') : q;
  (async () => {
    // Drie wegen: een gebied (wat ligt erin), een bron met een eigen zoekfunctie (bron.zoek; nu geen), of Elastic in trappen.
    const { d, trap, nr = 0, melding } = gebied ? await zoekInGebied(bron, gebied.g, gebied.mon, gebied.functie)
      : bron.zoek ? await bron.zoek(q, { namen: set?.namen, naamBijNummer })
      : await zoekSoepel(bron, vraag, { naamBijNummer, puntBijNummer });
    if (melding) kolom.querySelector('header').append(el('p', 'trap nummer', melding));
    aantal.textContent = nl(d.hits.total.value);
    if (nr > 0 && d.hits.total.value) kolom.querySelector('header').append(el('p', 'trap', `Geen treffer met alle woorden precies zo; wel met ${trap.label}.`));
    // Hetzelfde rapport staat soms twee keer in de AKB: een record uit de catalogus en een uit DANS (met de DOI).
    // Zelfde jaar en titel (zonder hoofdletters en leestekens) = één kaart, met de DANS-knop.
    const gezien = new Map();
    // Een reeks treffers als kaartjes in de kolom, op de kaart en in de download; ook voor "Toon meer".
    const toon = async hits => {
     // Rijkscollectie: makers en beelden zijn losse documenten; die in één aanroep erbij halen.
     const extra = bron.aanvullen && hits.length ? await bron.aanvullen(hits, elastic).catch(() => new Map()) : undefined;
     for (const h of hits) {
      const k = bron.kaart(h._source, extra);
      const dubbel = bron.key === 'akb' && k.titel ? `${eerste(h._source, 'https://linkeddata cultureelerfgoed nl/def/akb-elastic#jaar') ?? ''}|${k.titel.toLowerCase().replace(/[^a-z0-9]+/g, '')}` : null;
      if (dubbel && gezien.has(dubbel)) {
        const eerder = gezien.get(dubbel);
        if (k.doi && !eerder.doi) { eerder.doi = k.doi; const dk2 = dansKnop(k, set || gebied ? '' : q); if (dk2) eerder.li.append(dk2); }
        eerder.li.append(el('div', 'bronregel', 'Staat twee keer in de AKB (catalogus en DANS); samengevoegd.'));
        continue;
      }
      const li = el('li', 'kaartje');
      if (dubbel) gezien.set(dubbel, { li, doi: k.doi });
      if (k.beeld) { const img = el('img', 'duim'); img.src = k.beeld; img.alt = ''; img.loading = 'lazy'; li.append(img); }
      li.append(el('h3', null, link(k.link, kort(k.titel ?? h._id, 140))));
      if (k.sub) li.append(el('div', 'sub', k.sub));
      // Bibliotheek: een e-document, film of cd-rom staat in de catalogus als "boek" of "artikel"; hier staat wat het is.
      if (k.vorm?.length) li.append(el('div', 'chips', k.vorm.map(v => el('span', `chip vorm-${v.soort}`, v.label))));
      const frag = Object.entries(h.highlight ?? {}).find(([veld]) => !/#(titel|naam)$|schema org\/name$/.test(veld))?.[1]?.[0];
      if (frag) li.append(markeer(frag)); else if (k.tekst) li.append(el('p', 'tekst', kort(k.tekst, 220)));
      const chips = naamChips(h, set);
      if (chips) li.append(chips);
      // Naast het document in de LDV: bij een rijksmonument de handle, het monumentenregister en de kennisbank; bij een
      // complex, gezicht of werelderfgoed wat daarvan bestaat (verwijzingen.js).
      if (k.verwijzingen) li.append(el('div', 'bronregel verwijzingen', link(k.link, 'LDV'), verwijsLinks(k.verwijzingen).flatMap(([t, h]) => [' · ', link(h, t)])));
      const geom = bron.key === 'erfgoed' ? mapGeometryFor(h._source) : geometryFor(h._source);
      // Naar het objectscherm: van het monument als er een nummer is, anders van de plek (als de treffer een ligging heeft).
      if (k.rm) li.append(objectLink(k.rm)); else if (geom) li.append(plekLink(geom.point));
      // Een gezicht of werelderfgoed: de vraag "wat ligt erin" is één klik.
      const geb = bron.key === 'erfgoed' ? gebiedVanTreffer(h._source) : null;
      if (geb) { const a = el('a', 'naar-object', 'Toon wat erin ligt →'); a.href = `#zoek=${geb.code}`; li.append(a); }
      // Een onderzoeksgebied, terrein of vondstlocatie waar iets in ligt: één klik naar alles erin, in de doorzoeker.
      if (bron.key === 'erfgoed') li.append(erinLink(h._source));
      const dk = dansKnop(k, set || gebied ? '' : q);
      if (dk) li.append(dk);
      ul.append(li);
      zoekTreffers.push({ bron: bron.naam, titel: k.titel ?? h._id, toelichting: k.sub ?? '', rijksmonumentnummer: k.rm ?? '', link: k.link ?? '', id: h._id,
        breedte: geom ? r5(geom.point.lat) : '', lengte: geom ? r5(geom.point.lon) : '', geom });
      const doel = k.rm ? `#rm=${k.rm}` : geom ? plekHash(geom.point) : null;
      tekenGeometrie(kaartLaag, geom, bron.kleur, `<strong>${esc(bron.naam)}</strong><br>${esc(kort(k.titel ?? '', 120))}${doel ? `<br><a href="${doel}">Bekijk overzicht →</a>` : ''}`);
     }
    };
    // Eerst de vervolgvraag vastleggen: toon() haalt bij de Rijkscollectie zelf ook iets op.
    const v = vraagVan(d);
    ul.replaceChildren();
    await toon(d.hits.hits);
    if (!d.hits.hits.length) ul.append(el('li', 'leeg', 'geen treffers'));
    // Toon meer: dezelfde vraag, vanaf de volgende treffer (from). De nieuwe treffers komen onder de vorige, op de
    // kaart en in de download. De zoekdienst geeft hoogstens de eerste 10.000 treffers van een vraag.
    let gehaald = d.hits.hits.length, totaal = d.hits.total.value;
    if (!v || gehaald >= totaal) return;
    const knop = el('button', 'knop'), stand = el('span', 'bronregel'), voet = el('p', 'meer', knop, ' ', stand);
    knop.type = 'button';
    kolom.append(voet);
    const zet = () => {
      const rest = Math.min(MEER, totaal - gehaald);
      if (rest <= 0) return voet.replaceChildren(el('span', 'bronregel', `Alle ${nl(gehaald)} treffers staan hier.`));
      if (gehaald + rest > MAX_VENSTER) return voet.replaceChildren(el('span', 'bronregel', `${nl(gehaald)} van ${nl(totaal)} treffers; verder gaat de zoekdienst niet. Maak de vraag preciezer.`));
      knop.disabled = false; knop.textContent = `Toon de volgende ${rest}`;
      stand.textContent = `${nl(gehaald)} van ${nl(totaal)} treffers`;
    };
    knop.addEventListener('click', async () => {
      knop.disabled = true; knop.textContent = 'ophalen…';
      try {
        const rest = Math.min(MEER, totaal - gehaald);
        const meer = await elastic(`${bron.naam}: treffers ${nl(gehaald + 1)} tot ${nl(gehaald + rest)}`, v.pad, { ...v.body, from: gehaald, size: rest });
        // Geeft de dienst minder dan gevraagd, dan is dit het eind (de telling kan intussen veranderd zijn).
        if (meer.hits.hits.length < rest) totaal = gehaald + meer.hits.hits.length;
        gehaald += meer.hits.hits.length;
        await toon(meer.hits.hits);
        zet();
      } catch (e) { knop.disabled = false; knop.textContent = 'Probeer opnieuw'; stand.textContent = `Fout: ${e.message}`; }
    });
    zet();
  })().catch(e => { aantal.textContent = '—'; ul.replaceChildren(el('li', 'foutmelding', `Fout: ${e.message}`)); });
  return kolom;
}

// Een gebied kiezen. Werelderfgoed en gezichten apart, want ze worden anders gezocht:
//   werelderfgoed  twaalf knoppen, één per werelderfgoed (de bufferzone is een schakelaar op de pagina van het gebied);
//   gezicht        een typveld dat zoekt op naam, plaats, gemeente en provincie, met de treffers per gemeente.
// uitgesteld: de lijst pas ophalen als iemand de kiezer aanraakt (het lege scherm na Reset).
function gebiedskeuze(uitgesteld = false) {
  const we = $('kies-we'), veld = $('kies-gezicht'), keuze = $('gezicht-keuze'), form = $('gezichtform');
  if (!we || !veld) return { markeer() {} };
  let klaar = null, actief = null;
  const zetActief = () => we.querySelectorAll('a.chip').forEach(a => a.classList.toggle('aan', a.dataset.nummer === actief));
  const laad = () => (klaar ??= gebiedenLijst().then(lijst => {
    we.replaceChildren(...lijst.filter(g => g.soort === 'werelderfgoed').map(g => {
      const a = el('a', 'chip', g.naam); a.href = `#zoek=${g.code}`; a.dataset.nummer = g.nummer;
      a.title = [g.type, g.anderezone ? 'met bufferzone' : ''].filter(Boolean).join(', ');
      return a;
    }));
    zetActief();
    return lijst;
  }).catch(e => { klaar = null; we.replaceChildren(el('span', 'foutmelding', `De lijst is niet geladen: ${e.message}`)); throw e; }));
  $('toon-we')?.addEventListener('click', () => laad().catch(() => {}));
  if (!uitgesteld) laad().catch(() => {});

  const dicht = () => { keuze.hidden = true; veld.setAttribute('aria-expanded', 'false'); };
  const toon = async () => {
    const t = veld.value.trim();
    if (t.length < 2) return dicht();
    const lijst = await laad().catch(() => null);
    if (!lijst || veld.value.trim() !== t) return;
    const { niveau, treffers } = zoekGezichten(t, lijst, { begin: true });
    const MAX = 60, groepen = new Map();
    for (const g of treffers.slice(0, MAX)) { const k = g.gemeenten[0] ?? ''; if (!groepen.has(k)) groepen.set(k, []); groepen.get(k).push(g); }
    const rijen = [...groepen].sort(([a], [b]) => a.localeCompare(b, 'nl')).map(([gemeente, groep]) => {
      const code = samenCode(groep), alle = code ? el('a', 'samen', `alle ${groep.length} samen →`) : null;
      if (alle) alle.href = `#zoek=${code}`;
      return el('li', null,
        el('p', 'groep', el('strong', null, gemeente ? `Gemeente ${gemeente}` : 'Gemeente onbekend'), groep[0].provincie ? `, ${groep[0].provincie} ` : ' ', alle),
        el('ul', null, groep.map(g => { const a = el('a', null, g.naam); a.href = `#zoek=${g.code}`; return el('li', null, a, g.type ? el('span', 'bronregel', ` ${g.type.toLowerCase()}`) : ''); })));
    });
    const kop = !treffers.length ? `Geen gezicht gevonden met “${t}”. Typ een plaats, gemeente of provincie.`
      : `${nl(treffers.length)} ${treffers.length === 1 ? 'gezicht' : 'gezichten'} ${{ plaats: 'op naam of plaats', gemeente: 'in deze gemeente', provincie: 'in deze provincie', naam: 'op een deel van de naam' }[niveau]}${treffers.length > MAX ? `; de eerste ${MAX} staan hier, typ verder voor minder` : ''}`;
    vul(keuze, el('p', 'bronregel', kop), el('ul', 'groepen', rijen));
    keuze.hidden = false; veld.setAttribute('aria-expanded', 'true');
  };
  veld.addEventListener('input', toon);
  veld.addEventListener('focus', () => { laad().catch(() => {}); toon(); });
  veld.addEventListener('keydown', ev => { if (ev.key === 'Escape') dicht(); });
  form.addEventListener('focusout', ev => { if (!form.contains(ev.relatedTarget)) setTimeout(dicht, 200); });
  // Enter: wat de lijst onder het veld toont. Eén gezicht, of de gezichten van één plaats of gemeente samen; anders
  // gaat de vraag als "gezichten <tekst>" het zoekscherm in, en dat laat kiezen.
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const t = veld.value.trim();
    if (!t) return;
    const lijst = await laad().catch(() => null);
    const { treffers } = lijst ? zoekGezichten(t, lijst, { begin: true }) : { treffers: [] };
    const bijeen = treffers.length > 1 && treffers.length <= MAX_SAMEN ? samen(treffers) : null;
    location.hash = `zoek=${treffers.length === 1 ? treffers[0].code : bijeen?.plek ? bijeen.code : encodeURIComponent(`gezichten ${t}`)}`;
  });
  // Het gekozen werelderfgoed krijgt een gevulde knop.
  return { markeer(g) { actief = g.soort === 'gezicht' ? null : g.nummer; zetActief(); } };
}

// Zoeken op adres (adres.js): per adres de rijksmonumenten die er staan, of anders de weg naar het overzicht van de plek.
async function adresVak(q, vak) {
  let adressen;
  try { adressen = await zoekAdres(q); } catch { return; }
  if (!adressen.length) return;
  const rijen = await Promise.all(adressen.map(async a => ({ a, mon: await monumentenOpAdres(a.vbo).catch(() => []) })));
  if (!vak.isConnected) return;
  const een = adressen.length === 1;
  vak.replaceChildren(
    el('h2', null, een ? `Dit is ook een adres: ${adressen[0].naam}` : 'Dit kan ook een adres zijn'),
    el('ul', 'adressen', rijen.map(({ a, mon }) => {
      const plek = el('a', mon.length ? null : 'naar-object', mon.length ? 'alles rond dit adres →' : 'Bekijk wat er op deze plek speelt →'); plek.href = adresHash(a);
      return el('li', null, een ? '' : el('strong', null, `${a.naam}: `),
        mon.length ? `${een ? 'Op dit adres' : 'hier'} ${mon.length === 1 ? 'staat een rijksmonument' : `staan ${mon.length} rijksmonumenten`}. ` : `${een ? 'Op dit adres staat' : 'hier staat'} geen rijksmonument. `,
        mon.map(m => { const l = el('a', 'naar-object', `Rijksmonument ${m.rm}${m.functie ? `: ${m.functie}` : ''} →`); l.href = `#rm=${m.rm}`; return l; }), ' ', plek);
    })),
    el('p', 'bronregel', 'Het adres komt van de Locatieserver van PDOK (BAG). Of er een rijksmonument staat, volgt uit het BAG-verblijfsobject van het adres: dat staat ook in de kennisregistratie. De kolommen hieronder zoeken op de woorden.'));
  vak.hidden = false;
}

function toonZoek(q) {
  $('scherm').replaceChildren($('t-zoek').content.cloneNode(true));
  $('q').value = q;
  if (!/^gemeente\s/i.test(q)) laatsteVraag = q;
  $('zoekform').addEventListener('submit', ev => { ev.preventDefault(); const v = $('q').value.trim(); if (v) location.hash = `zoek=${encodeURIComponent(v)}`; });
  if (!q) {
    // Leeg scherm (na Reset): alleen de zoekbalk. Geen kaart, geen kolommen en geen vragen aan de bronnen;
    // de lijst met gebieden wordt pas opgehaald als iemand hem aanraakt, zodat het API-verkeer leeg blijft.
    $('zoekkaartvak').hidden = true;
    document.querySelectorAll('#scherm .stappenbalk li.nu')[1]?.classList.remove('nu');
    gebiedskeuze(true);
    $('q').focus();
    return;
  }
  const map = maakKaart('zoekkaart');
  const laag = L.featureGroup().addTo(map);
  let gezet = false;
  laag.on('layeradd', () => { if (!gezet || laag.getLayers().length < 40) { map.fitBounds(laag.getBounds(), { maxZoom: 14, padding: [20, 20] }); gezet = true; } });
  const kolommen = $('kolommen');
  // Downloads: wat de kolommen tonen als CSV (alle treffers) of GeoJSON (de treffers met een ligging).
  zoekTreffers = [];
  const treffers = zoekTreffers, zonderGeom = t => { const { geom, ...rest } = t; return rest; };
  const ogcLink = el('a', null, 'de kennisregistratie als kaartlaag (OGC-API)'); ogcLink.href = '#api';
  kolommen.before(downloadbalk('Download de treffers hieronder:', [
    ['CSV', () => { if (!treffers.length) return 'nog geen treffers'; bewaarCsv(`zoek ${q}`, treffers.map(zonderGeom)); return `${nl(treffers.length)} treffers uit ${new Set(treffers.map(t => t.bron)).size} bronnen`; }],
    ['GeoJSON', () => { const n = treffers.filter(t => t.geom).length; if (!n) return 'geen treffers met een ligging'; bewaarGeoJson(`zoek ${q}`, treffers.map(({ breedte, lengte, ...t }) => t)); return `${nl(n)} van ${nl(treffers.length)} treffers hebben een ligging`; }],
  ], el('span', 'bronregel', 'of open ', ogcLink)));
  const gv = leesGebiedsvraag(q);
  // Een adres (straat en huisnummer): de Locatieserver van PDOK geeft het punt en het BAG-verblijfsobject, en daarmee
  // het rijksmonument op dat adres. Het vak staat boven de treffers; de kolommen zoeken gewoon op de woorden.
  if (!gv && lijktAdres(q)) { const vak = el('section', 'zoekset adres'); vak.hidden = true; $('zoekkaartvak').before(vak); adresVak(q, vak); }
  if (!gv && !/^gemeente\s/i.test(q)) { const a = el('a', null, `Alles over “${q}” in één overzicht →`); a.href = `#dossier=${encodeURIComponent(q)}`; $('zoekform').after(el('p', 'naar-dossier', a, el('span', 'bronregel', ' of kies hieronder een treffer'))); }
  const zoek = (set, naamBijNummer = '', puntBijNummer = null, gebied = null) => {
    for (const bron of BRONNEN) kolommen.append(zoekBron(bron, q, laag, set, naamBijNummer, puntBijNummer, gebied));
    for (const n of NOG_NIET) kolommen.append(el('article', 'kolom grijs', el('header', null, el('h2', null, n.naam), el('p', null, n.reden))));
  };
  const kiezer = gebiedskeuze();
  // "stadsgezicht Dordrecht", "werelderfgoed Beemster", "gezicht:1496": een gebied. Dan is de vraag: wat ligt erin?
  if (gv) {
    const info = el('section', 'zoekset gebied', el('p', 'laden', 'Gebied opzoeken…'));
    kolommen.before(info);
    const tekst = el('a', null, `zoek “${q}” als gewone tekst`); tekst.href = `#zoek=${encodeURIComponent(`"${q.replace(/"/g, '')}"`)}`;
    const naar = (cls, label, vraag) => { const a = el('a', cls, label); a.href = `#zoek=${encodeURIComponent(vraag)}`; return a; };
    // Bij een gezicht alleen de naam; bij werelderfgoed staat erbij welke zone het is.
    const chip = g => naar('chip', g.soort === 'gezicht' ? g.naam : `${g.naam} (${g.label})`, g.code);
    (async () => {
      const lijst = await gebiedenLijst();
      const { gekozen, andere, functie } = kiesGebied(gv, lijst);
      if (!gekozen) {
        // Kiezen: werelderfgoed als knoppen; gezichten per gemeente, en bij heel veel eerst per provincie.
        const gezichten = andere.filter(g => g.soort === 'gezicht'), rest = andere.filter(g => g.soort !== 'gezicht');
        const groepeer = (rijen, sleutel) => { const m = new Map(); for (const g of rijen) { const k = sleutel(g) ?? 'onbekend'; if (!m.has(k)) m.set(k, []); m.get(k).push(g); } return [...m].sort(([x], [y]) => x.localeCompare(y, 'nl')); };
        const keuze = gezichten.length > 80
          ? el('p', 'functies', el('strong', null, 'Per provincie: '), groepeer(gezichten, g => g.provincie).map(([prov, groep]) => naar('chip', `${prov} ${groep.length}`, `gezichten provincie ${prov}`)))
          : groepeer(gezichten, g => g.gemeenten[0]).map(([gemeente, groep]) => {
            const code = samenCode(groep);
            return el('p', 'functies', el('strong', null, `${gemeente}: `), groep.map(chip), code ? naar('chip samen', `alle ${groep.length} samen →`, code) : '');
          });
        vul(info, el('h2', null, 'Welk gebied bedoel je?'),
          el('p', null, andere.length ? (gv.naam ? `“${gv.naam}” past op ${nl(andere.length)} gebieden. ` : 'Kies een gebied; dan zoekt de pagina wat erin ligt. ')
            : `Geen gezicht of werelderfgoed gevonden met “${gv.naam ?? gv.code}”. `, gv.code ? '' : tekst),
          rest.length ? el('p', 'functies', el('strong', null, 'Werelderfgoed: '), rest.map(chip)) : '', keuze);
        return;
      }
      const g = await laadGebied(gekozen);
      kiezer.markeer(g);
      const delen = g.delen ?? [g], wereld = g.soort !== 'gezicht';
      // Het gebied onder de monumenten, en niet klikbaar: anders vangt het vlak de klik op een monument af.
      if (!map.getPane('gebied')) map.createPane('gebied').style.zIndex = 350;
      const tekenVlak = (deel, stijl, metNaam) => {
        const vlak = geometryFor({ [WKT]: [deel.wkt] });
        if (!vlak) return;
        const laagje = L.polygon(vlak.polygons, { pane: 'gebied', interactive: false, color: '#39870c', weight: 2, fillOpacity: 0.08, ...stijl }).addTo(laag);
        if (metNaam) laagje.bindTooltip(deel.naam, { permanent: true, direction: 'center', className: 'gebiedlabel' });
      };
      for (const deel of delen) tekenVlak(deel, {}, g.samen);
      const [mon, verdeling] = await Promise.all([monumentenIn(g, functie), functiesIn(g).catch(() => ({ functies: [], gemeenten: [] }))]);
      const { functies, gemeenten } = verdeling;
      const totaal = functies.reduce((t, f) => t + f.n, 0);
      const metFunctie = code => (functie?.exact ? `${code} functie:${functie.label}` : code);
      // Wat voor monumenten: per hoofdfunctie een knop; de gekozen functie filtert alle bronnen.
      const fKnop = f => naar(`chip${functie?.exact && functie.label === f.label ? ' aan' : ''}`, `${f.label} ${nl(f.n)}`, `${g.code} functie:${f.label}`);
      const alle = naar(`chip${functie ? '' : ' aan'}`, `alle ${nl(functie ? totaal : mon.totaal)}`, g.code);
      const waar = g.samen ? `In deze ${delen.length} gezichten samen` : 'In dit gebied';
      const kop = el('p', null, el('strong', null, `${waar} ${mon.totaal === 1 ? 'ligt 1 rijksmonument' : `liggen ${nl(mon.totaal)} rijksmonumenten`}${functie ? ` met hoofdfunctie “${functie.label}”` : ''}. `),
        functie ? 'Alle bronnen tonen wat bij die monumenten hoort.'
          : !mon.totaal && !wereld ? 'Een beschermd gezicht beschermt het geheel: het stratenpatroon en de samenhang van de bebouwing. Er hoeft geen rijksmonument in te liggen. De bronnen met een ligging tonen wat er wel ligt; de andere zoeken op de naam.'
          : 'De pagina haalt het vlak van het gebied uit de kennisregistratie en vraagt elke bron wat erin ligt. Een bron zonder ligging zoekt via de rijksmonumentnummers in het gebied, en anders op de naam.');
      // Wat is het: nummer, type en waar het ligt.
      const ligging = g.gemeenten.length ? `gemeente ${g.gemeenten.join(' en ')}${g.provincie ? `, ${g.provincie}` : ''}` : '';
      const feiten = g.samen ? [ligging] : wereld ? [`werelderfgoednummer ${g.nummer}`, g.type, g.soort === 'bufferzone' ? 'bufferzone' : 'kernzone'] : [`gezichtsnummer ${g.nummer}`, g.type, ligging];
      // Werelderfgoed: kernzone en bufferzone zijn één werelderfgoed met een schakelaar.
      const zones = wereld && g.anderezone ? el('div', 'functies', el('strong', null, 'Zone: '),
        [g, g.anderezone].sort((x, y) => (x.soort === 'bufferzone') - (y.soort === 'bufferzone')).map(z => naar(`chip${z.code === g.code ? ' aan' : ''}`, z.soort === 'bufferzone' ? 'bufferzone' : 'kernzone', z.code)),
        el('span', 'bronregel', ' De bufferzone is de ring om de kern. Een monument op de grens telt bij de kern.')) : '';
      // Samengesteld: per gezicht het aantal, en een klik beperkt tot dat ene gezicht.
      const perDeel = g.samen ? el('div', 'functies', el('strong', null, 'Per gezicht: '), delen.map(d => naar('chip', d.naam, metFunctie(d.code)))) : '';
      if (g.samen) tellingPerDeel(g, functie).then(telling => vul(perDeel, el('strong', null, 'Per gezicht: '),
        telling.map(({ deel, n }) => naar('chip', `${deel.naam} ${nl(n)}`, metFunctie(deel.code))), el('span', 'bronregel', ' Klik voor één gezicht.'))).catch(() => {});
      // De andere gezichten in dezelfde plaats: ook als je via de lijst of een nummer komt. De vlakken als stippellijn.
      const buren = inDezelfdePlaats(g, lijst);
      const ookHier = !g.samen && buren.plaats.length ? el('div', 'functies', el('strong', null, `Ook in ${buren.plaatsnaam}: `), buren.plaats.map(chip),
        samenCode([gekozen, ...buren.plaats]) ? naar('chip samen', `alle ${buren.plaats.length + 1} samen →`, metFunctie(samenCode([gekozen, ...buren.plaats]))) : '') : '';
      if (ookHier && buren.plaats.length <= MAX_SAMEN) laadGebied(samen(buren.plaats)).then(a => { for (const deel of a.delen ?? [a]) tekenVlak(deel, { dashArray: '6 5', fillOpacity: 0, weight: 1.5 }, true); }).catch(() => {});
      const meerInGemeente = !wereld && buren.gemeente.length > buren.plaats.length
        ? el('p', 'bronregel', `In gemeente ${buren.gemeentenaam} liggen ${nl(buren.gemeente.length + delen.length)} gezichten: `, naar(null, 'toon ze allemaal', `gezichten gemeente ${buren.gemeentenaam}`)) : '';
      // Wat raakt het gebied nog meer: een gezicht in een werelderfgoed, gezichten die aan elkaar grenzen (één vraag).
      const raakt = el('div', 'functies');
      raaktAan(g, lijst).then(gevonden => {
        const al = new Set(buren.plaats.map(x => x.code)), nieuw = gevonden.filter(x => !al.has(x.code));
        if (!nieuw.length) return;
        const titel = wereld ? `Gezichten en werelderfgoed in of tegen deze zone (${nieuw.length}): ` : 'Raakt of overlapt: ';
        vul(raakt, el('strong', null, titel), nieuw.slice(0, 40).map(chip), nieuw.length > 40 ? el('span', 'bronregel', ` en nog ${nieuw.length - 40}`) : '');
      }).catch(() => {});
      // Ligt het gebied in meer gemeenten (de Hollandse Waterlinies: 31), dan de verdeling erbij.
      const perGemeente = gemeenten.length > 1 ? el('div', 'functies', el('strong', null, `In ${gemeenten.length} gemeenten: `), gemeenten.slice(0, 12).map(x => el('span', 'chip', `${x.label} ${nl(x.n)}`)),
        gemeenten.length > 12 ? el('span', 'bronregel', ` en nog ${gemeenten.length - 12} gemeenten`) : '') : '';
      const klein = el('p', 'ligt-in');
      vul(info,
        el('h2', null, g.samen ? `${g.naam}: ${g.label}` : `${g.label[0].toUpperCase()}${g.label.slice(1)}: ${g.naam}`),
        el('p', 'bronregel', feiten.filter(Boolean).join(' · ')),
        zones, kop, klein, perDeel,
        functies.length ? el('div', 'functies', el('strong', null, 'Wat voor monumenten (hoofdfunctie): '), alle, functies.slice(0, 14).map(fKnop),
          functies.length > 14 ? el('span', 'bronregel', ` en nog ${functies.length - 14} andere functies`) : '') : '',
        perGemeente, ookHier, meerInGemeente, raakt,
        andere.length ? el('p', 'chips', 'Past ook op: ', andere.slice(0, 8).map(chip)) : '',
        el('p', 'bronregel', 'Functie: de hoofdfunctie uit de kennisregistratie (formeel standpunt van de RCE). ',
          g.gemeenten.length && !wereld ? 'Gemeente en plaats: afgeleid uit de rijksmonumenten in het vlak (gebieden.json); het gezicht heeft ze zelf niet. ' : '',
          g.samen ? delen.flatMap((d, i) => [i ? ' · ' : '', link(d.uri, `${d.naam} in de LDV`)]) : [link(g.uri, 'Het gebied in de LDV'),
            ...verwijsLinks(verwijzingen({ klasse: wereld ? 'Werelderfgoed' : 'Gezicht', gezichtsnummer: g.nummer })).flatMap(([t, h]) => [' · ', link(h, t)]), ' · ', link(`${DOORZOEKER}?binnen=${g.code}`, `de lijst in de doorzoeker`)],
          gv.code ? '' : [' · ', tekst]));
      zoek(null, '', null, { g, mon, functie });
      // De rijksmonumenten in het gebied (met de gekozen functie) als punt op de kaart, tot 1.500.
      monumentenOpKaart(g, functie).then(d => {
        const canvas = L.canvas({ padding: 0.5 }), punten = L.layerGroup().addTo(map);
        const C = k => `https://linkeddata cultureelerfgoed nl/def/ceo-elastic#${k}`;
        const naamVan = s => eerste(s, C('naam')) ?? eerste(s, C('volledigAdres')) ?? `Rijksmonument ${eerste(s, C('rijksmonumentnummer'))}`;
        for (const h of d.hits.hits) {
          const pg = geometryFor(h._source); if (!pg) continue;
          const rm = eerste(h._source, C('rijksmonumentnummer'));
          L.circleMarker([pg.point.lat, pg.point.lon], { renderer: canvas, radius: 5, color: '#fff', weight: 1, fillColor: '#c0392b', fillOpacity: 0.9 })
            .bindPopup(`<strong>${esc(naamVan(h._source))}</strong><br>${esc(eerste(h._source, C('hoofdfunctie')) ?? '')} · rijksmonument ${esc(rm)}<br><a href="#rm=${esc(rm)}">Bekijk overzicht →</a>`).addTo(punten);
        }
        // Een werelderfgoed van één of een paar monumenten (het Woudagemaal, het Rietveld Schröderhuis): direct erheen.
        if (g.soort === 'werelderfgoed' && !functie && d.hits.hits.length && d.hits.total.value <= 3) vul(klein,
          el('strong', null, d.hits.total.value === 1 ? 'Dit werelderfgoed is een rijksmonument: ' : 'De rijksmonumenten van dit werelderfgoed: '),
          d.hits.hits.map(h => { const rm = eerste(h._source, C('rijksmonumentnummer')), a = el('a', 'naar-object', `${naamVan(h._source)} (rijksmonument ${rm}) →`); a.href = `#rm=${rm}`; return a; }));
        // De monumenten in het gebied (dezelfde als de punten op de kaart) als bestand.
        const rijen = d.hits.hits.map(h => { const s = h._source, pg = geometryFor(s); return {
          rijksmonumentnummer: eerste(s, C('rijksmonumentnummer')), naam: eerste(s, C('naam')) ?? '', adres: eerste(s, C('volledigAdres')) ?? '', gebied: g.naam,
          hoofdfunctie: eerste(s, C('hoofdfunctie')) ?? '', uri: s['@id'] ?? h._id, breedte: pg ? r5(pg.point.lat) : '', lengte: pg ? r5(pg.point.lon) : '', geom: pg }; });
        const deel = `${g.naam}${functie ? ` ${functie.label}` : ''}`;
        const nietAlles = d.hits.total.value > rijen.length ? ` (de eerste ${nl(rijen.length)} van de ${nl(d.hits.total.value)})` : '';
        if (rijen.length) info.append(downloadbalk(`Download ${rijen.length === 1 ? 'het monument' : `de ${nl(rijen.length)} monumenten`} op de kaart${nietAlles}:`, [
          ['CSV', () => { bewaarCsv(`monumenten in ${deel}`, rijen.map(zonderGeom)); return `${nl(rijen.length)} monumenten`; }],
          ['GeoJSON', () => `${nl(bewaarGeoJson(`monumenten in ${deel}`, rijen.map(({ breedte, lengte, ...t }) => t)))} monumenten met een ligging`],
        ]));
      }).catch(() => {});
    })().catch(e => { info.replaceChildren(el('p', 'foutmelding', `Gebied: ${e.message}`)); });
    return;
  }
  // "gemeente <naam>": eerst de zoekset uit rce/gemeentegeschiedenis, dan zoeken met alle namen.
  const gm = /^gemeente\s+(.+)$/i.exec(q.trim());
  // Alleen cijfers: een nummer. Eerst het rijksmonument met dat nummer opzoeken; met zijn naam en plaats zoeken de
  // bronnen verder die het nummer niet kennen (de Rijkscollectie heeft geen monumentnummers).
  const nummer = /^\d{2,}$/.test(q.trim()) ? q.trim() : null;
  if (nummer) {
    const info = el('p', 'uitleg nummer', el('strong', null, `${nummer} is gelezen als nummer. `), 'Het rijksmonument opzoeken…');
    kolommen.before(info);
    const E = k => `https://linkeddata cultureelerfgoed nl/def/ceo-elastic#${k}`;
    const tekst = el('a', null, `zoek “${nummer}” als tekst`); tekst.href = `#zoek=${encodeURIComponent(`"${nummer}"`)}`;
    Promise.all([
      elastic(`Welk rijksmonument is ${nummer}?`, BRONNEN.find(b => b.key === 'erfgoed').pad, { size: 1, query: { term: { [E('rijksmonumentnummer')]: nummer } } }),
      fetch('voorbeelden.json').then(r => r.json()).then(v => v.voorbeelden.find(x => x.object.rm === nummer)).catch(() => null),
    ]).then(([d, voorbeeld]) => {
      const s0 = d.hits.hits[0]?._source;
      if (!s0) {
        info.replaceChildren(el('strong', null, `${nummer} is gelezen als nummer. `), 'Er is geen rijksmonument met dit nummer; de bronnen zoeken in hun andere nummervelden (zaaknummer, catalogusnummer). ', tekst);
        return zoek(null);
      }
      // Alleen een echte naam telt (bij veel monumenten staat er alleen een adres; de plaatsnaam is geen naam).
      const eigen = eerste(s0, E('naam')), plaats = eerste(s0, E('woonplaatsnaam')) ?? '';
      const zoeknaam = eigen && eigen !== '-' && eigen.toLowerCase() !== plaats.toLowerCase() ? `${eigen} ${plaats}`.trim() : voorbeeld?.rk ?? '';
      const punt = mapGeometryFor(s0)?.point ?? null;
      const wat = zoeknaam || [eerste(s0, E('volledigAdres')), plaats].filter(Boolean).join(', ');
      const direct = el('a', 'naar-object', `Bekijk overzicht van rijksmonument ${nummer} →`); direct.href = `#rm=${nummer}`;
      info.replaceChildren(el('strong', null, `${nummer} is rijksmonument ${wat}. `),
        `Elke bron zoekt eerst op het nummer. Kent een bron het nummer niet, dan zoekt hij ${punt ? 'wat binnen 250 m ligt' : ''}${punt && zoeknaam ? ' of ' : ''}${zoeknaam ? `op de naam “${zoeknaam}”` : ''}${!punt && !zoeknaam ? 'niet verder: het monument heeft geen naam en geen ligging' : ''}. `, direct, ' ', tekst);
      zoek(null, zoeknaam, punt);
    }).catch(() => zoek(null));
    return;
  }
  if (!gm) return zoek(null);
  const vak = el('section', 'zoekset', el('p', 'laden', `Zoekset maken voor gemeente ${gm[1]}…`));
  kolommen.before(vak);
  zoekset(gm[1]).then(set => {
    if (!set) { vak.replaceChildren(el('p', 'foutmelding', `Geen gemeente “${gm[1]}” in rce/gemeentegeschiedenis. Gezocht op de naam zelf.`)); return zoek(null); }
    const regels = [];
    for (const r of set.keten) regels.push(el('li', null, `${r.vanNaam}: ${TYPE_LABEL[r.type] ?? r.type} ${r.naarNaam} (${(r.datum ?? '').slice(0, 10)})`));
    const andere = set.terug.filter(r => !set.keten.some(k => k.vanNaam === r.vanNaam));
    if (andere.length) regels.push(el('li', null, `${set.nu.join(' / ')} ontstond ook uit ${[...new Set(andere.map(r => r.vanNaam))].join(', ')}`));
    vak.replaceChildren(
      el('h2', null, 'Gemeente door de tijd'),
      regels.length ? el('ul', null, regels) : el('p', null, `${set.nu.join(' / ')}: geen herindelingen gevonden.`),
      el('p', null, el('strong', null, 'Zoekset: '), set.namen.join(' · ')),
      el('p', 'bronregel', 'Uit rce/gemeentegeschiedenis (gemeentegeschiedenis.nl 1812-2021 en TOOI), live via SPARQL. Elke treffer toont welke naam erin staat, met de naam van nu.'));
    zoek(set);
  }).catch(e => { vak.replaceChildren(el('p', 'foutmelding', `Zoekset: ${e.message}`)); zoek(null); });
}

// ---------------------------------------------------------------- objectscherm
function blok(titel, bronregel, breed) {
  const b = el('section', `blok${breed ? ' breed' : ''}`);
  const aantal = el('span', 'aantal');
  b.append(el('header', null, el('h2', null, el('span', null, titel), aantal), el('p', null, bronregel)));
  const inhoud = el('div', 'inhoud', el('p', 'laden', 'ophalen…'));
  b.append(inhoud);
  $('blokken').append(b);
  return { b, inhoud, zet: n => { aantal.textContent = n == null ? '' : nl(n); }, fout: e => inhoud.replaceChildren(el('p', 'foutmelding', `Fout: ${e.message}`)) };
}

const CEO = 'PREFIX ceo: <https://linkeddata.cultureelerfgoed.nl/def/ceo#>\nPREFIX geo: <http://www.opengis.net/ont/geosparql#>\n';
const SDO = 'PREFIX sdo: <https://schema.org/>\n';

async function toonObject(rm) {
  $('scherm').replaceChildren($('t-object').content.cloneNode(true));
  const kop = $('objectkop');
  const map = maakKaart('objectkaart');
  const laag = L.featureGroup().addTo(map);
  kiesbalk(map);
  map.eigenPercelen = () => percelenVan(rm); // voor de knop Percelen: pas ophalen als hij aangezet wordt

  const rijen = await sparql('Register (rce/cho)', 'rce/cho', `${CEO}SELECT DISTINCT ?rm ?naam ?adres ?plaats ?wkt ?omschrijving ?datum ?status WHERE {
  ?rm ceo:rijksmonumentnummer "${rm}" .
  OPTIONAL { GRAPH <https://linkeddata.cultureelerfgoed.nl/graph/instanties-rce> { ?rm ceo:heeftJuridischeStatus ?status } }
  OPTIONAL { ?rm ceo:heeftNaam/ceo:naam ?naam }
  OPTIONAL { ?rm ceo:heeftBasisregistratieRelatie/ceo:heeftBAGRelatie ?bag . ?bag ceo:volledigAdres ?adres . OPTIONAL { ?bag ceo:woonplaatsnaam ?plaats } }
  OPTIONAL { ?rm ceo:heeftGeometrie/geo:asWKT ?wkt }
  OPTIONAL { ?rm ceo:heeftOmschrijving ?om . ?om ceo:omschrijving ?omschrijving ; ceo:formeelStandpunt true }
  OPTIONAL { ?rm ceo:datumInschrijvingInMonumentenregister ?datum }
}`).catch(e => { kop.replaceChildren(el('p', 'foutmelding', `Register: ${e.message}`)); return []; });
  if (!rijen.length) { kop.replaceChildren(el('h1', null, `Rijksmonument ${rm}`), el('p', 'foutmelding', 'Niet gevonden in rce/cho.')); return; }
  const r0 = rijen[0];
  const uniek = k => [...new Set(rijen.map(r => r[k]).filter(Boolean))];
  const wkts = uniek('wkt');
  const vlak = geometryFor({ [WKT]: wkts.filter(w => /POLYGON/i.test(w)) });
  const punt = geometryFor({ [WKT]: wkts }) ?? vlak;
  // De juridische status bepaalt of dit een rijksmonument is; het nummer en de klasse zeggen dat niet.
  const statussen = uniek('status');
  const isRm = statussen.includes(STATUS_RM);
  const soort = isRm ? 'Rijksmonument' : statussen.length ? 'Geen rijksmonument, monumentnummer' : 'Monumentnummer';
  const titel = r0.naam || [uniek('adres')[0], uniek('plaats')[0]].filter(Boolean).join(', ') || `${soort} ${rm}`;
  // Vaste verwijzingen: de handle (van het objectnummer in de URI), het monumentenregister en de kennisbank.
  const verw = verwijsLinks(verwijzingen({ uri: r0.rm, rm, isRm }));
  const handleStatus = el('span', 'handlestatus');
  kop.replaceChildren(
    el('h1', null, titel),
    isRm ? '' : el('p', 'foutmelding', statussen.length
      ? 'Let op: dit object heeft niet de juridische status “rijksmonument” (het is afgevoerd, niet aangewezen of voorbeschermd). Het staat wel met dit nummer in de kennisregistratie.'
      : 'Let op: bij dit object staat geen juridische status in de kennisregistratie.'),
    el('p', 'sub', `${soort} ${rm}`, uniek('adres').length ? ` · ${uniek('adres').join('; ')}` : '', uniek('plaats').length ? `, ${uniek('plaats')[0]}` : '', r0.datum ? ` · ingeschreven ${r0.datum}` : '', ' · ', link(r0.rm, 'in de LDV')),
    verw.length ? el('p', 'verwijzingen', el('strong', null, 'Vaste verwijzingen: '), verw.flatMap(([t, h], i) => [i ? ' · ' : '', link(h, t), h.startsWith(HANDLE) ? handleStatus : ''])) : '',
    r0.omschrijving ? el('p', 'omschrijving', kort(r0.omschrijving, 700)) : '',
    el('p', 'bronregel', 'Omschrijving: formeel standpunt van de RCE (ceo:formeelStandpunt true). Bron: SPARQL op rce/cho.'),
    // Hetzelfde monument via het eigen OGC-adres van de demo: één GeoJSON-object, te openen in een GIS.
    isRm ? el('p', 'downloads', 'Dit monument als bestand: ', link(`${OGC_EIGEN}/collections/rijksmonumenten/items/${rm}`, 'GeoJSON (OGC-API)'), ' · ', link(r0.rm, 'linked data (LDV)'), ' · ', link(`${PLEK_API}?rm=${rm}`, 'het hele overzicht als JSON (API)')) : '');
  const handle = verw.find(([, h]) => h.startsWith(HANDLE))?.[1];
  if (handle) controleerHandle(handle, handleStatus);
  if (vlak) tekenGeometrie(laag, vlak, '#c0392b');
  if (punt) tekenGeometrie(laag, { kind: 'punt', point: punt.point }, '#c0392b', `Rijksmonument ${rm}`);
  if (laag.getLayers().length) map.fitBounds(laag.getBounds(), { maxZoom: 17, padding: [40, 40] });
  tijdschuif(map);

  const lat = punt?.point.lat, lon = punt?.point.lon;
  blokBeeldbank(rm, r0.naam, uniek('plaats')[0]);
  blokRijkscollectie(rm, r0.naam, uniek('plaats')[0]);
  // In welk beschermd gezicht of werelderfgoed ligt het monument? Eén klik naar alles wat daar nog meer in ligt.
  if (lat != null) ligtIn(lat, lon).then(gebieden => {
    if (!gebieden.length) return;
    kop.append(el('p', 'ligt-in', el('strong', null, 'Ligt in: '), gebieden.map(g => { const a = el('a', 'chip', `${g.label} ${g.naam}: wat ligt er nog meer in? →`); a.href = `#zoek=${g.code}`; return a; })));
  }).catch(() => {});
  // Rapporten, boeken en passages: via de sleutels van dit monument (dossier.js), op volgorde van tijd.
  const stappen = el('ol'), kernDeel = el('div', 'dossierkern-in'), lijstDeel = el('div', 'dossierlijst-in');
  const uitleg = el('details', 'dossierstappen ingebed', el('summary', null, 'Zo is dit gevonden: de stappen en de sleutels'), stappen, kernDeel);
  const sectie = el('section', 'blok breed', el('header', null, el('h2', null, el('span', null, 'Rapporten, boeken en passages over dit monument')),
    el('p', null, 'Gevonden via de sleutels van dit monument: monumentnummer, zaaknummers, naam en ligging. Bij elk onderdeel staat via welke sleutel.')),
    el('div', 'inhoud', lijstDeel, uitleg));
  $('blokken').append(sectie);
  toonDossier(null, `rm:${rm}`, { stappen, kern: kernDeel, lijst: lijstDeel });
  blokProjectie(rm, kop);
  blokComplex(r0.rm, map, kop, punt?.point);
  if (lat != null) omgeving(map, lat, lon);
}

// Hoort het monument bij een complex? De zoekdienst kent per complex zijn monumenten (heeftRijksmonument) en het
// hoofdobject, en per monument het complex (isOnderdeelVanComplex). Eén vraag per overzicht; alleen bij een complex
// komt er een regel onder de kop, een blok met de monumenten van het complex en een laag op de kaart (paars).
async function blokComplex(uri, map, kop, eigenPunt) {
  const E = k => `https://linkeddata cultureelerfgoed nl/def/ceo-elastic#${k}`, bron = BRONNEN.find(b => b.key === 'erfgoed');
  let complexen;
  try {
    complexen = (await elastic('Hoort dit monument bij een complex?', bron.pad, { size: 3, query: { bool: { filter: [
      { term: { [E('klasse')]: 'https://linkeddata.cultureelerfgoed.nl/def/ceo#Complex' } }, { term: { [E('heeftRijksmonument')]: uri } }] } } })).hits.hits;
  } catch { return; }
  for (const c of complexen) {
    const s = c._source, cUri = s['@id'] ?? c._id, nr = eerste(s, E('complexnummer')), hoofd = eerste(s, E('heeftHoofdobject'));
    const naam = eerste(s, E('naam')), titel = naam && naam !== '-' ? naam : `complex ${nr ?? ''}`.trim();
    const b = blok(`Complex: ${titel}`, 'de monumenten van dit complex, uit de zoekdienst Erfgoed-ceo (isOnderdeelVanComplex)');
    $('blokken').prepend(b.b);
    const spring = el('button', 'knop', 'Bekijk het complex ↓'); spring.type = 'button';
    spring.addEventListener('click', () => b.b.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    const hoeveel = el('span');
    kop.append(el('p', 'complexregel', el('strong', null, 'Hoort bij complex: '), titel, nr ? ` (complexnummer ${nr})` : '', uri === hoofd ? ', als hoofdobject' : '', hoeveel, ' · ', link(cUri, 'LDV'),
      verwijsLinks(verwijzingen({ klasse: 'Complex', complexnummer: nr })).flatMap(([t, h]) => [' · ', link(h, t)]), ' ', spring));
    try {
      const d = await elastic(`De monumenten van complex ${titel}`, bron.pad, { size: 300, track_total_hits: true, _source: { excludes: [E('omschrijving')] }, query: { term: { [E('isOnderdeelVanComplex')]: cUri } } });
      const leden = d.hits.hits.map(h => { const k = bron.kaart(h._source), id = h._source['@id'] ?? h._id;
        return { k, id, zelf: id === uri, hoofd: id === hoofd, functie: eerste(h._source, E('hoofdfunctie')), adres: eerste(h._source, E('volledigAdres')), plaats: eerste(h._source, E('woonplaatsnaam')), geom: mapGeometryFor(h._source) }; })
        .sort((x, y) => y.hoofd - x.hoofd || Number(x.k.rm) - Number(y.k.rm));
      b.zet(d.hits.total.value);
      hoeveel.textContent = `, ${nl(d.hits.total.value)} monumenten`;
      const regel = m => el('li', null, el('strong', null, kort(m.k.titel, 90)), m.hoofd ? el('span', 'chip', 'hoofdobject') : '', m.zelf ? el('span', 'chip k-rm', 'dit monument') : '',
        el('div', 'bronregel', [m.functie, `rijksmonument ${m.k.rm}`, m.k.status === 'rijksmonument' ? null : `status: ${m.k.status ?? 'onbekend'}`, m.adres !== m.k.titel ? m.adres : null, m.plaats].filter(Boolean).join(' · ')),
        m.zelf || !m.k.rm ? '' : objectLink(m.k.rm));
      // De andere monumenten op de kaart (paars), boven wat er in de buurt ligt.
      const laag = L.featureGroup().addTo(map);
      for (const m of leden) if (!m.zelf && m.geom) tekenGeometrie(laag, { kind: 'punt', point: m.geom.point }, '#6a1b9a',
        el('div', 'buurtpopup', el('strong', null, kort(m.k.titel, 100)), el('div', 'bronregel', `${m.functie ?? 'monument'} in complex ${titel}${m.hoofd ? ' (hoofdobject)' : ''}`), m.k.rm ? objectLink(m.k.rm) : ''));
      const opKaart = laag.getLayers().length;
      const toon = el('button', 'knop', 'Toon het hele complex op de kaart'); toon.type = 'button';
      // Staat de kaart links vast in beeld, dan hoeft de pagina er niet naartoe te schuiven.
      toon.addEventListener('click', () => { const vak = laag.getBounds(); if (eigenPunt) vak.extend([eigenPunt.lat, eigenPunt.lon]); map.fitBounds(vak.pad(0.15), { maxZoom: 18 }); laag.bringToFront(); if (!kaartStaatVast($('objectkaart'))) $('objectkaart').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
      b.inhoud.replaceChildren(
        opKaart ? el('p', null, toon, el('span', 'bronregel', ` ${nl(opKaart)} andere ${opKaart === 1 ? 'monument staat' : 'monumenten staan'} paars op de kaart.`)) : '',
        el('ul', 'objecten', leden.slice(0, 10).map(regel)),
        leden.length > 10 ? el('details', 'uitklap', el('summary', null, `En nog ${nl(leden.length - 10)} monumenten`), el('ul', 'objecten', leden.slice(10).map(regel))) : '',
        el('p', 'bronregel', 'Een complex heeft zelf geen ligging; de monumenten wel. Het hoofdobject staat bovenaan.'));
    } catch (e) { b.fout(e); }
  }
}

// Bestaat de handle al? Eén vraag aan de handle-dienst (hdl.handle.net staat aanroepen vanuit de browser toe). Het
// antwoord staat achter de handle: waar hij naartoe verwijst, of dat hij nog niet bestaat (de dienst geeft dan 404).
async function controleerHandle(handle, uit) {
  uit.textContent = ' (controleren…)';
  try {
    const d = await call({ bron: 'Bestaat de handle?', soort: 'Handle', url: `https://hdl.handle.net/api/handles/${handle.slice('https://hdl.handle.net/'.length)}`, accept: 'application/json', tel: j => j.values?.length, timeout: 10000 });
    const doel = d.values?.find(v => v.type === 'URL')?.data?.value;
    uit.className = 'handlestatus ok';
    uit.replaceChildren(doel ? ' (bestaat: verwijst naar ' : ' (bestaat', doel ? link(doel, kort(doel, 70)) : '', ')');
  } catch (e) {
    const bestaatNiet = /HTTP 404/.test(e.message);
    uit.className = `handlestatus${bestaatNiet ? ' niet' : ''}`;
    uit.textContent = bestaatNiet ? ' (bestaat nog niet bij hdl.handle.net)' : ' (nu niet te controleren)';
  }
}

// Van CEO naar één document (projectie.js): wat in rce/cho over knopen (op het scherm: onderdelen) verspreid staat, naast het ene document in de
// zoekprojectie. Voor de architecten in de zaal: waarom de zoekdienst niet rechtstreeks op rce/cho staat.
async function blokProjectie(rm, kop) {
  const b = blok('Van CEO naar één document', 'hoe dit monument doorzoekbaar wordt: de kennisregistratie (rce/cho, gemodelleerd naar CEO) naast de zoekprojectie (Erfgoed-ceo)', true);
  b.b.id = 'blok-projectie';
  // Bovenaan het overzicht een sprong naar dit blok (geen #-link: de hash is de route van de pagina).
  const spring = el('button', 'knop', 'Hoe wordt dit monument doorzoekbaar? ↓'); spring.type = 'button';
  spring.addEventListener('click', () => b.b.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  kop.append(el('p', 'naar-projectie', spring));
  try {
    const r = await vanCeoNaarDocument(rm);
    if (!r.uri) { b.inhoud.replaceChildren(el('p', 'leeg', 'Dit monument staat niet in de zoekprojectie (Erfgoed-ceo is een oudere lading dan rce/cho).')); return; }
    const tegel = (getal, tekst, cls) => el('div', `tegel${cls ? ` ${cls}` : ''}`, el('strong', null, getal), el('span', null, tekst));
    const metPad = r.velden.filter(v => v.pad);
    const ver = metPad.filter(v => v.stappen >= 2).length;
    const tegels = el('div', 'tegels',
      // Op het scherm heet een knoop van de graaf een "onderdeel"; de eerste keer staat "knopen" er tussen haken achter.
      tegel(nl(r.aantalKnopen), `losse onderdelen (knopen) in rce/cho: het monument en ${nl(r.aantalKnopen - 1)} eromheen`, 'letop'),
      tegel(`tot ${r.maxStappen}`, `stappen naar een waarde; ${nl(ver)} van de ${nl(r.velden.length)} velden komen van een ander onderdeel`, 'letop'),
      tegel(`1 document`, `in de zoekprojectie, met ${nl(r.velden.length)} velden`),
      r.sdoVelden ? tegel(nl(r.sdoVelden.length), 'velden voor hetzelfde monument in de schema.org-index (Erfgoed-sdo-nl5)') : '');
    // Het voorbeeld in gewone woorden, met de waarden van dit monument.
    const vb = n => r.velden.find(v => v.naam === n && v.pad);
    const f = vb('functie') ?? vb('hoofdfunctie'), w = vb('woonplaatsnaam');
    const voorbeeld = f && w
      ? `Voor dit monument: “${f.waarden[0]}” staat bij een begrip (${padTekst(f.pad)}${f.viaLabel ? ' → label' : ''}) en “${w.waarden[0]}” bij een adres (${padTekst(w.pad)}). Een zoekdienst rechtstreeks op rce/cho heeft die twee woorden in twee verschillende documenten, en geen van beide is het monument zelf. In de projectie staan ze samen in één document, dus “${f.waarden[0].toLowerCase()} ${w.waarden[0]}” vindt het monument.`
      : '';
    const uitleg = el('p', null, 'In rce/cho staat wat de RCE over een monument weet niet in één record, maar in losse onderdelen met elk een eigen URI: zoals de omschrijving, de functie, de geometrie en de koppeling met BAG en BRK. Een zoekdienst in de LDV maakt van elk onderdeel één document en legt geen verbanden tussen documenten. Wat niet in hetzelfde document staat, vind je niet samen. Daarom maakt een CONSTRUCT-vraag op rce/cho per erfgoedobject één plat document; daarop staat de zoekdienst. ', voorbeeld);
    const waarde = v => { const t = v.waarden.map(x => kort(x, 70)).join('; '); return /^https?:/.test(v.waarden[0]) ? el('code', null, t) : t; };
    const veldTabel = el('table', 'lagen projectie',
      el('thead', null, el('tr', null, el('th', null, 'Veld in het document'), el('th', null, 'Waarde'), el('th', null, 'Waar het in CEO staat'), el('th', null, 'Stappen'))),
      el('tbody', null, [...r.velden].sort((a, c) => (c.stappen ?? -1) - (a.stappen ?? -1) || a.naam.localeCompare(c.naam)).map(v => el('tr', null,
        el('td', null, el('code', null, v.naam)), el('td', null, waarde(v)),
        el('td', v.pad ? 'pad' : 'afgeleid', v.pad ? `${padTekst(v.pad)}${v.viaLabel ? ' → label van het begrip' : v.jaar ? ' (het jaar)' : ''}` : v.afgeleid),
        el('td', 'stappen', v.stappen ?? '–')))));
    const wegTabel = el('table', 'lagen projectie',
      el('thead', null, el('tr', null, el('th', null, 'Waar het in CEO staat'), el('th', null, 'Waarde'), el('th', null, 'Stappen'))),
      el('tbody', null, r.weggelaten.map(p => el('tr', null, el('td', 'pad', padTekst(p)), el('td', null, p.labels[0] ?? kort(p.waarde, 70)), el('td', 'stappen', p.stappen)))));
    const zaken = r.weggelaten.filter(p => p.laatste === 'zaakidentificatie').length;
    b.zet(r.velden.length);
    // De relaties tussen erfgoedobjecten zijn velden van het document (docs/schema.md van elastic-ceo): heeftRijksmonument,
    // heeftHoofdobject, isOnderdeelVanComplex, ligtInObject, bevatObject en onderzoeksgebied. Zaken gaan niet mee.
    const relaties = el('p', null, el('strong', null, 'Ook de relaties tussen erfgoedobjecten zijn doorzoekbaar. '), 'Ze gaan als veld mee in het document: bij welk complex een monument hoort, in welk onderzoeksgebied een vondstlocatie ligt, wat er in een terrein gevonden is. Daardoor is “wat ligt hierin?” één zoekvraag, van onderzoek tot vondst.');
    b.inhoud.replaceChildren(tegels, uitleg, relaties,
      el('details', 'uitklap', el('summary', null, `De ${nl(r.velden.length)} velden van het document, en waar elk in CEO vandaan komt`), veldTabel,
        el('p', 'bronregel', `De onderdelen om het monument: ${r.soortenKnopen.join(', ')}. Stappen: het aantal eigenschappen van het monument naar de waarde, gemeten tot ${DIEPTE}. Het label van een begrip (functie, gemeente, status) staat in een thesaurus, één stap verder. De koppeling tussen veld en pad legt deze pagina zelf, op naam en waarde.`)),
      el('details', 'uitklap', el('summary', null, `Wat niet meegaat: ${nl(r.weggelaten.length)} waarden blijven alleen in rce/cho`), wegTabel,
        el('p', 'bronregel', 'De projectie is een zoeksleutel, geen tweede bron: het document heeft de URI van het object, en wie doorklikt komt bij het volledige object in rce/cho. ',
          zaken ? `Ook de ${zaken === 1 ? 'zaak' : `${nl(zaken)} zaken`} bij dit monument ${zaken === 1 ? 'staat' : 'staan'} niet in het document; de demo haalt zaaknummers daarom met SPARQL op (zie “Rapporten, boeken en passages”).` : '')),
      r.sdoVelden ? el('details', 'uitklap', el('summary', null, `Ter vergelijking: de ${nl(r.sdoVelden.length)} velden in schema.org`),
        el('p', null, r.sdoVelden.map((n, i) => [i ? ', ' : '', el('code', null, n)])),
        el('p', 'bronregel', 'De schema.org-index gebruikt een paar algemene eigenschappen. Juridische status, gemeente naast kadastrale gemeente, hoofdfunctie en de URI’s van de begrippen passen daar niet in.')) : '',
      el('p', 'bronregel', 'Bron: links SPARQL op rce/cho, rechts de zoekdiensten Erfgoed-ceo en Erfgoed-sdo-nl5; de drie vragen staan in het paneel API-verkeer. Achtergrond: ', link('https://github.com/jolietjakeblues/elastic-ceo/blob/main/docs/achtergrond.md', 'waarom een zoekprojectie'), ' en ', link(r.uri, 'het object in de LDV'), '.'));
  } catch (e) { b.fout(e); }
}

// Rijkscollectie: kunst en objecten van het Rijk. Die hangt niet aan het monument (geen monumentnummer, geen zaak),
// dus dit is zoeken op naam: de zoekvraag van het voorbeeld, anders de naam en plaats van het monument, anders de
// laatste zoekvraag. De vraag staat erbij en is aan te passen.
async function blokRijkscollectie(rm, naam, plaats) {
  const b = blok('Rijkscollectie', 'kunst en objecten van het Rijk (intern, via de proxy). Geen koppeling met het monument: gezocht op naam');
  const rk = BRONNEN.find(x => x.key === 'rk');
  const voorbeeld = await fetch('voorbeelden.json').then(r => r.json()).then(d => d.voorbeelden.find(v => v.object.rm === String(rm))).catch(() => null);
  const start = voorbeeld?.rk ?? (naam ? [naam, plaats].filter(Boolean).join(' ') : laatsteVraag || plaats || '');
  const invoer = el('input'); invoer.type = 'search'; invoer.value = start; invoer.setAttribute('aria-label', 'Zoekvraag voor de Rijkscollectie');
  const knop = el('button', 'knop', 'Zoek'); knop.type = 'submit';
  const form = el('form', 'rkform', el('label', null, 'Gezocht op '), invoer, knop), uit = el('div');
  b.inhoud.replaceChildren(form, uit);
  const zoek = async q => {
    if (!q) { uit.replaceChildren(el('p', 'leeg', 'Typ een naam om in de Rijkscollectie te zoeken.')); return; }
    uit.replaceChildren(el('p', 'laden', 'zoeken…'));
    try {
      const { d, trap, nr } = await zoekSoepel(rk, q, { size: 8, naam: 'Rijkscollectie bij dit monument' });
      b.zet(d.hits.total.value);
      const extra = d.hits.hits.length ? await rk.aanvullen(d.hits.hits, elastic).catch(() => new Map()) : new Map();
      const fotos = el('div', 'fotos');
      for (const h of d.hits.hits) {
        const k = rk.kaart(h._source, extra);
        const img = el('img'); img.src = k.beeld ?? ''; img.alt = ''; img.loading = 'lazy';
        fotos.append(el('figure', null, k.beeld ? link(k.link, img) : '', el('figcaption', null, link(k.link, kort(k.titel && k.titel !== '-' ? k.titel : k.tekst ?? 'zonder titel', 70)), k.sub ? el('div', null, k.sub) : '')));
      }
      uit.replaceChildren(nr > 0 && d.hits.hits.length ? el('p', 'bronregel', `Geen treffer met alle woorden; wel met ${trap.label}.`) : '', d.hits.hits.length ? fotos : el('p', 'leeg', `Niets in de Rijkscollectie voor “${q}”.`));
    } catch (e) { b.fout(e); }
  };
  form.addEventListener('submit', ev => { ev.preventDefault(); zoek(invoer.value.trim()); });
  zoek(start);
}

// Een plek zonder eigen object (een klik op de kaart, of een treffer met alleen een ligging): alles rond dat punt.
async function toonPlek(lat, lon, naam = '') {
  $('scherm').replaceChildren($('t-object').content.cloneNode(true));
  const kop = $('objectkop');
  const map = maakKaart('objectkaart');
  kiesbalk(map);
  const laag = L.featureGroup().addTo(map);
  tekenGeometrie(laag, { kind: 'punt', point: { lat, lon } }, '#154273', naam || `Plek ${r5(lat)}, ${r5(lon)}`);
  map.fitBounds(buurtVak(lat, lon));
  kop.replaceChildren(
    el('h1', null, naam || `Plek ${r5(lat)}, ${r5(lon)}`),
    el('p', 'sub', naam ? `Een adres uit de Locatieserver van PDOK (${r5(lat)}, ${r5(lon)}). ` : '', naam ? 'Hieronder' : 'Geen eigen object: hieronder', ' alles wat de bronnen rond dit punt weten. Op de kaart staat wat binnen ± 250 m ligt: rijksmonumenten, archeologisch onderzoek, vondsten, dier- en plantenresten. Klik erop voor de naam en het overzicht.'),
    el('p', 'downloads', 'Deze plek als bestand: ', link(`${PLEK_API}?lat=${r5(lat)}&lon=${r5(lon)}`, 'wat ligt hier, en wat is erover bekend? JSON (API)')));
  // In welk beschermd gezicht of werelderfgoed ligt de plek?
  ligtIn(lat, lon).then(gebieden => {
    if (!gebieden.length) return;
    kop.append(el('p', 'ligt-in', el('strong', null, 'Ligt in: '), gebieden.map(g => { const a = el('a', 'chip', `${g.label} ${g.naam}: wat ligt er nog meer in? →`); a.href = `#zoek=${g.code}`; return a; })));
  }).catch(() => {});
  tijdschuif(map);
  omgeving(map, lat, lon);
}

// Alles wat op een punt hangt: oude kaarten, gemeente door de tijd, OGC API, in de buurt, kaartlagen.
function omgeving(map, lat, lon) {
  oudeKaarten(map, lat, lon);
  blokTijd(lat, lon, map);
  blokOgc(lat, lon);
  blokBuurt(lat, lon, map);
  blokLagen(lat, lon, map);
  blokAlleLagen(lat, lon);
}

// Archeologische vindplaats zonder monument: vondstlocatie uit CHO (via de Elastic-service Erfgoed-ceo), en RADAR en
// BoneInfo via het waarnemingsnummer uit Archis. Ligging: de geleende geometrie uit CHO, anders het punt uit RADAR of BoneInfo
// (de vondstlocatie zelf heeft in CHO vaak geen geometrie).
async function toonVondst(id, wn) {
  $('scherm').replaceChildren($('t-object').content.cloneNode(true));
  const kop = $('objectkop');
  const map = maakKaart('objectkaart');
  kiesbalk(map);
  const laag = L.featureGroup().addTo(map);
  const erfgoed = BRONNEN.find(b => b.key === 'erfgoed'), radar = BRONNEN.find(b => b.key === 'radar'), bone = BRONNEN.find(b => b.key === 'bone');
  const uri = `https://linkeddata.cultureelerfgoed.nl/cho-kennis/id/vondstlocatie/${id}`;
  const p = 'https://linkeddata cultureelerfgoed nl/def/ceo-elastic#';
  const term = (bron, def) => ({ size: 20, track_total_hits: true, query: { term: { [`https://linkeddata cultureelerfgoed nl/def/${def}#waarnemingsnummer`]: String(wn) } } });
  const [cho, rad, bon] = await Promise.all([
    elastic('Kennisregistratie: vondstlocatie', erfgoed.pad, { size: 1, query: { ids: { values: [uri] } } }).catch(() => null),
    wn ? elastic(`Plantenresten: waarnemingsnummer ${wn}`, radar.pad, term(radar, 'radar-elastic')).catch(() => null) : null,
    wn ? elastic(`Dierresten: waarnemingsnummer ${wn}`, bone.pad, term(bone, 'boneinfo-elastic')).catch(() => null) : null,
  ]);
  const src = cho?.hits.hits[0]?._source ?? {};
  const v = k => list(src[`${p}${k}`])[0];
  const naam = [v('locatienaam'), v('woonplaatsnaam')].filter(x => x && x !== '-').join(', ') || `Vondstlocatie ${id}`;
  let geom = mapGeometryFor(src), herkomst = geom ? (geom.geleend ? 'geleende geometrie uit CHO (onderzoeksgebied)' : 'geometrie uit CHO') : null;
  for (const [r, wat] of [[rad, 'punt uit RADAR'], [bon, 'punt uit BoneInfo']]) {
    if (geom) break;
    const h = r?.hits.hits.find(x => geometryFor(x._source));
    if (h) { geom = geometryFor(h._source); herkomst = `${wat} (waarnemingsnummer ${wn})`; }
  }
  kop.replaceChildren(
    el('h1', null, naam),
    el('p', 'sub', `Vondstlocatie ${id}`, wn ? ` · waarnemingsnummer ${wn}` : '', v('gemeente') ? ` · gemeente ${v('gemeente')}` : '', ' · ', link(uri, 'in de LDV')),
    el('p', 'bronregel', herkomst ? `Ligging: ${herkomst}.` : 'Geen ligging gevonden.'),
    erinLink(src));
  if (!geom) return;
  tekenGeometrie(laag, geom, '#d35400', naam);
  if (geom.kind === 'vlak') tekenGeometrie(laag, { kind: 'punt', point: geom.point }, '#d35400', naam);
  map.fitBounds(laag.getBounds(), { maxZoom: 16, padding: [40, 40] });
  tijdschuif(map);
  // RADAR en BoneInfo op het waarnemingsnummer
  for (const [r, bron, titel] of [[rad, radar, 'Plantenresten (RADAR)'], [bon, bone, 'Dierresten (BoneInfo)']]) {
    const b = blok(titel, `Elastic-service ${bron.dienst}, op waarnemingsnummer ${wn} (Archis)`);
    if (!r) { b.inhoud.replaceChildren(el('p', 'leeg', 'niet opgevraagd')); continue; }
    b.zet(r.hits.total.value);
    const ul = el('ul');
    for (const h of r.hits.hits.slice(0, 8)) { const k = bron.kaart(h._source); ul.append(el('li', null, link(k.link, kort(k.titel, 120)), k.sub ? el('div', 'bronregel', k.sub) : '', k.tekst ? el('div', 'bronregel', kort(k.tekst, 160)) : '')); }
    b.inhoud.replaceChildren(r.hits.hits.length ? ul : el('p', 'leeg', 'geen records met dit waarnemingsnummer'));
  }
  omgeving(map, geom.point.lat, geom.point.lon);
}

async function blokBeeldbank(rm, naam, plaats) {
  const b = blok('Beeldbank', 'SPARQL op rce/afbeeldingen, via het rijksmonumentnummer (foto’s, tekeningen, prenten)');
  // Daarnaast: beelden met de naam van het monument in dezelfde plaats, maar zonder dit monumentnummer (zoekdienst Afbeeldingen).
  const zonder = el('div', 'zonder-nummer');
  b.b.append(zonder);
  if (naam && plaats && naam.toLowerCase() !== plaats.toLowerCase()) {
    const F = k => `https://linkeddata cultureelerfgoed nl/def/afbeeldingen-elastic#${k}`;
    const beeld = BRONNEN.find(x => x.key === 'beeld');
    elastic(`Beeldbank: “${naam}” in ${plaats}, zonder monumentnummer ${rm}`, beeld.pad, {
      size: 8, track_total_hits: true,
      query: { bool: {
        must: [{ multi_match: { query: naam, type: 'phrase', fields: [F('titel'), F('omschrijving')] } }],
        filter: [{ bool: { should: [F('woonplaats'), F('plaats')].map(f => ({ match_phrase: { [f]: plaats } })), minimum_should_match: 1 } }],
        must_not: [{ term: { [F('rijksmonumentnummer')]: String(rm) } }],
      } },
    }).then(d => {
      if (!d.hits.total.value) return;
      const fotos = el('div', 'fotos');
      for (const h of d.hits.hits) {
        const k = beeld.kaart(h._source);
        if (!k.beeld) continue;
        const img = el('img'); img.src = k.beeld; img.alt = k.titel ?? ''; img.loading = 'lazy';
        fotos.append(el('figure', null, link(k.link, img), el('figcaption', null, kort(k.sub, 80))));
      }
      zonder.replaceChildren(el('h3', null, `Ook in de beeldbank, zonder dit monumentnummer: ${nl(d.hits.total.value)}`),
        el('p', 'bronregel', `Beelden met “${naam}” in titel of omschrijving, in ${plaats}, die niet aan rijksmonument ${rm} hangen (zoekdienst Afbeeldingen). Controleer zelf of ze over dit monument gaan.`), fotos);
    }).catch(() => {});
  }
  const pad = `?id sdo:propertyID "rijksmonumentnummer" ; sdo:value "${rm}" . ?m sdo:identifier ?id . ?w sdo:about ?m .`;
  try {
    const [[telling], rijen] = await Promise.all([
      sparql('Beeldbank: aantal', 'rce/afbeeldingen', `${SDO}SELECT (COUNT(DISTINCT ?w) AS ?n) WHERE { ${pad} }`),
      // Eerst 24 beelden kiezen (subquery), dan pas de details: sorteren over alle beelden met hun details duurde
      // bij Dordrecht (1.170 beelden) 20 s, zo 0,2 s. Op jaar sorteren doet de pagina zelf.
      sparql('Beeldbank: beelden', 'rce/afbeeldingen', `${SDO}SELECT ?w ?naam ?thumb ?datum ?maker ?licentie ?url WHERE {
  { SELECT DISTINCT ?w ?thumb WHERE { ${pad} ?w sdo:image/sdo:thumbnailUrl ?thumb . } LIMIT 24 }
  OPTIONAL { ?w sdo:name ?naam } OPTIONAL { ?w sdo:dateCreated ?datum } OPTIONAL { ?w sdo:creator/sdo:name ?maker }
  OPTIONAL { ?w sdo:license ?licentie } OPTIONAL { ?w sdo:url ?url }
}`),
    ]);
    b.zet(telling?.n);
    const per = new Map();
    for (const r of rijen) if (!per.has(r.w)) per.set(r.w, r);
    const jaarVan = r => (/^(1[5-9]\d\d|20\d\d)/.exec(r.datum ?? '') ?? [])[1];
    const fotos = el('div', 'fotos');
    for (const r of [...per.values()].sort((a, c) => (jaarVan(a) ?? '9999').localeCompare(jaarVan(c) ?? '9999')).slice(0, 12)) {
      if (!jaarVan(r)) r.datum = null;
      const img = el('img'); img.src = r.thumb; img.alt = r.naam ?? ''; img.loading = 'lazy';
      const lic = /by-sa/.test(r.licentie ?? '') ? 'CC BY-SA' : r.licentie ? 'licentie' : 'geen licentie';
      fotos.append(el('figure', null, link(r.url, img), el('figcaption', null, `${r.datum ?? 'z.d.'}${r.maker ? `, ${r.maker}` : ''}; RCE, ${lic}`)));
    }
    b.inhoud.replaceChildren(per.size ? fotos : el('p', 'leeg', 'geen beelden'));
  } catch (e) { b.fout(e); }
}

async function blokTerm(titel, regel, bron, def, rm, breed) {
  const b = blok(titel, regel, breed);
  try {
    const d = await elastic(`${titel}: RM ${rm}`, bron.pad, { size: 8, track_total_hits: true, query: { term: { [`https://linkeddata cultureelerfgoed nl/def/${def}#rijksmonumentnummer`]: String(rm) } } });
    b.zet(d.hits.total.value);
    const ul = el('ul');
    for (const h of d.hits.hits) {
      const k = bron.kaart(h._source);
      ul.append(el('li', null, link(k.link, kort(k.titel, 140)), k.sub ? el('div', 'bronregel', k.sub) : '', breed && k.tekst ? el('p', 'tekst', kort(k.tekst, 400)) : ''));
    }
    b.inhoud.replaceChildren(d.hits.hits.length ? ul : el('p', 'leeg', 'niets gevonden'));
  } catch (e) { b.fout(e); }
}

// ---------------------------------------------------------------- oude kaarten
// Twee bronnen: Allmaps (gegeorefereerde scans uit collecties: Bonnebladen, Waterstaatskaart; index oude-kaarten.json,
// tegels van de Allmaps Tile Server) en de historische rasterkaarten op de RCE-GeoServer (WMS). Of een GeoServer-kaart
// op deze plek iets toont, test de pagina live met een klein proefbeeld (de omvang in de capabilities is te grof).
const AllmapsLaag = L.TileLayer.extend({
  createTile(coords, done) {
    const img = document.createElement('img'); img.alt = '';
    fetch(this.getTileUrl(coords)).then(res => {
      if (res.headers.get('X-Allmaps-Error')) throw new Error(res.headers.get('X-Allmaps-Error-Message') ?? 'fout');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.blob();
    }).then(blob => {
      const url = URL.createObjectURL(blob);
      img.onload = () => { URL.revokeObjectURL(url); done(null, img); };
      img.onerror = () => { URL.revokeObjectURL(url); done(new Error('geen beeld'), img); };
      img.src = url;
    }).catch(e => done(e, img));
    return img;
  },
});

async function dekkingVan(blob) {
  const bmp = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bmp.width, bmp.height), ctx = c.getContext('2d');
  ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
  let vol = 0;
  const kleuren = new Set();
  for (let i = 3; i < d.length; i += 4) if (d[i] > 0) { vol++; if (kleuren.size < 4) kleuren.add(`${d[i - 3]},${d[i - 2]},${d[i - 1]}`); }
  // Eén egale kleur is geen kaartbeeld maar "geen gegevens" (de bathymetrie van Zeeland kleurde zo ook Delft in).
  return kleuren.size < 2 ? 0 : vol / (d.length / 4);
}

async function geoServerKaarten(lat, lon) {
  const lagen = await call({ bron: 'Kaartlagen van de RCE (lagen.json)', soort: 'Index', url: 'lagen.json', tel: d => d.length });
  // De zeekaarten (machu_historic) geven een te ruime omvang op: alleen tonen in hun eigen gebied.
  const inGebied = l => !l.n.startsWith('machu_historic:') || (/zeeland/i.test(l.n) ? lat < 51.8 && lon < 4.4 : lat > 52.85 && lon < 5.7);
  const kandidaten = lagen.filter(l => !l.w && !l.b && l.bb && ['door de tijd', 'erfgoed en structuren'].includes(l.g)
    && !l.n.startsWith('paleogeografischekaarten:') && inGebied(l) && l.bb[0] <= lon && lon <= l.bb[2] && l.bb[1] <= lat && lat <= l.bb[3]);
  const d = 0.004, goed = [];
  await Promise.all(kandidaten.map(async l => {
    const ws = l.n.split(':')[0];
    const q = new URLSearchParams({ service: 'WMS', version: '1.3.0', request: 'GetMap', layers: l.n, styles: '', crs: 'EPSG:4326',
      bbox: `${lat - d},${lon - d * 1.6},${lat + d},${lon + d * 1.6}`, width: '128', height: '128', format: 'image/png', transparent: 'true' });
    try {
      const blob = await call({ bron: `${l.t} (proefbeeld)`, soort: 'WMS', url: `${GEO}/${ws}/ows?${q}`, binair: true, stil: true, timeout: 20000 });
      if (await dekkingVan(blob) > 0.02) goed.push({ soort: 'geoserver', laag: l.n, ws, titel: l.t.replace(/_/g, ' ').replace(/ kaart relict.*$/, ''), jaar: /(1[5-9]\d\d|20\d\d)/.exec(l.t)?.[1], collectie: 'RCE-GeoServer (WMS)' });
    } catch { /* staat in het paneel */ }
  }));
  return goed;
}

async function oudeKaarten(map, lat, lon) {
  const vak = $('oudekaart');
  let laag = null, dekking = 0.85;
  try {
    const [index, geo] = await Promise.all([
      call({ bron: 'Allmaps-index (oude-kaarten.json)', soort: 'Index', url: 'oude-kaarten.json', tel: d => d.kaarten.length }),
      geoServerKaarten(lat, lon),
    ]);
    const allmaps = kaartenOp(index, lat, lon).map(k => ({ ...k, soort: 'allmaps' }));
    const lijst = [...allmaps, ...geo].sort((a, b) => (a.jaar ?? 9999) - (b.jaar ?? 9999));
    if (!lijst.length) { vak.replaceChildren(el('p', 'leeg', 'Geen oude kaarten op deze plek (Allmaps en RCE-GeoServer).')); return; }
    const knoppen = el('div', 'knoppen'), bron = el('span', 'bronregel');
    const schuif = el('input'); Object.assign(schuif, { type: 'range', min: 0, max: 100, value: dekking * 100 });
    schuif.addEventListener('input', () => { dekking = schuif.value / 100; laag?.setOpacity(dekking); });
    map.on('demo:landschap', () => { if (laag) { map.removeLayer(laag); laag = null; } knoppen.querySelectorAll('button').forEach(b => b.classList.remove('gekozen')); bron.textContent = ''; });
    const kies = async (k, knop) => {
      knoppen.querySelectorAll('button').forEach(b => b.classList.toggle('gekozen', b === knop && !b.classList.contains('gekozen')));
      if (laag) { map.removeLayer(laag); laag = null; }
      if (!knop.classList.contains('gekozen')) { bron.textContent = ''; return; }
      map.fire('demo:oudekaart');
      if (map.getZoom() < 14 || map.getZoom() > 16) map.setView([lat, lon], 15);
      if (k.soort === 'allmaps') {
        const [x0, y0, x1, y1] = k.bbox;
        laag = new AllmapsLaag(tegels(k.id), { maxNativeZoom: 18, maxZoom: 19, zIndex: 3, opacity: dekking, bounds: [[y0, x0], [y1, x1]] }).addTo(map);
        bron.replaceChildren(`${k.collectie} via Allmaps · `, link(viewerUrl(k.id), 'hele kaart in Allmaps'));
        // Eén tegel ook via het paneel, zodat de aanroep naar de Allmaps Tile Server zichtbaar is.
        call({ bron: `Allmaps: ${k.titel}${k.jaar ? ` (${k.jaar})` : ''}`, soort: 'Allmaps', url: tegelOp(k.id, lat, lon), binair: true }).catch(() => {});
      } else {
        laag = L.tileLayer.wms(`${GEO}/${k.ws}/wms`, { layers: k.laag, styles: '', format: 'image/png', transparent: true, opacity: dekking, zIndex: 3 }).addTo(map);
        bron.replaceChildren(`${k.laag}, RCE-GeoServer (WMS)`);
      }
    };
    for (const k of lijst) {
      const knop = el('button', null, `${k.jaar ?? 'z.j.'} ${k.titel}`, el('small', null, k.collectie));
      knop.type = 'button';
      knop.addEventListener('click', () => kies(k, knop));
      knoppen.append(knop);
    }
    vak.replaceChildren(
      el('div', 'regel', el('strong', null, `Oude kaart (${lijst.length})`), el('label', null, 'dekking ', schuif), bron),
      knoppen,
      el('span', 'bronregel', `${allmaps.length} uit Allmaps (gegeorefereerde scans), ${geo.length} van de RCE-GeoServer; klik nogmaals om uit te zetten.`));
  } catch (e) { vak.replaceChildren(el('p', 'foutmelding', `Oude kaarten: ${e.message}`)); }
}

// OGC API Features bij PDOK: de beschermde gebieden van de RCE (rijksmonumenten, gezichten, werelderfgoed; INSPIRE).
const OGC = 'https://api.pdok.nl/rce/beschermde-gebieden-cultuurhistorie/ogc/v1';
async function blokOgc(lat, lon) {
  const b = blok('Beschermd (OGC API, PDOK)', 'api.pdok.nl/rce/beschermde-gebieden-cultuurhistorie: OGC API Features, collecties met vlakken en punten (INSPIRE)');
  const d = 0.0005, bbox = `${lon - d},${lat - d},${lon + d},${lat + d}`;
  try {
    const delen = await Promise.all(['rce_inspire_polygons', 'rce_inspire_points'].map(c =>
      call({ bron: `OGC API: ${c}`, soort: 'OGC', url: `${OGC}/collections/${c}/items?f=json&limit=20&bbox=${bbox}`, accept: 'application/geo+json', tel: j => j.numberReturned ?? j.features?.length })));
    const per = new Map();
    for (const f of delen.flatMap(j => j.features ?? [])) {
      const p = f.properties, sleutel = p.ci_citation ?? p.localid;
      if (!per.has(sleutel)) per.set(sleutel, p);
    }
    b.zet(per.size);
    const soort = ns => ({ 'nlps-rijksmonumenten': 'rijksmonument', 'nlps-werelderfgoed': 'werelderfgoed', 'nlps-gezichten': 'stads- of dorpsgezicht' }[ns] ?? ns);
    const ul = el('ul');
    for (const p of per.values()) {
      const rm = /monumenten\/(\d+)$/.exec(p.ci_citation ?? '')?.[1];
      ul.append(el('li', null, link(p.ci_citation, `${soort(p.namespace)}${rm ? ` ${rm}` : ''}${p.text ? `: ${p.text}` : ''}`),
        el('div', 'bronregel', `aangewezen ${p.legalfoundationdate ?? '?'} · stand ${(p.versionid ?? '').slice(0, 10)}`), rm ? objectLink(rm) : ''));
    }
    b.inhoud.replaceChildren(per.size ? ul : el('p', 'leeg', 'niets op dit punt'), el('p', 'bronregel', 'Let op: elk object bij PDOK heeft een eigen versiedatum (“stand”); die kan jaren oud zijn.'));
  } catch (e) { b.fout(e); }
}

// In welke gemeente lag dit punt? Grenzen 1812-2021 (Virtuoso, geof:sfIntersects), daarna de herindelingen.
async function blokTijd(lat, lon, map) {
  const b = blok('Gemeente door de tijd', 'rce/gemeentegeschiedenis: punt-in-grens op de Virtuoso-service, herindelingen via SPARQL; klik een jaar om die grens te tekenen');
  let getekend = null;
  try {
    const { grenzen, keten } = await puntDoorDeTijd(lat, lon);
    if (!grenzen.length) { b.inhoud.replaceChildren(el('p', 'leeg', 'Het punt valt in geen enkele grens (vereenvoudigde grenzen; kust of rivier).')); return; }
    // Opeenvolgende grenzen van dezelfde gemeente samen
    const groepen = [];
    for (const g of grenzen) { const laatst = groepen.at(-1); if (laatst?.naam === g.naam) laatst.grenzen.push(g); else groepen.push({ naam: g.naam, gem: g.gem, grenzen: [g] }); }
    b.zet(groepen.length + keten.filter(r => !groepen.some(g => g.naam === r.naarNaam)).length);
    const ul = el('ul');
    for (const gr of groepen) {
      const jaren = gr.grenzen.map(g => {
        const knop = el('button', 'jaar', g.jaar);
        knop.type = 'button';
        knop.title = `Grens van ${gr.naam} vanaf ${g.jaar} tekenen`;
        knop.addEventListener('click', async () => {
          knop.disabled = true;
          try {
            const wkt = await grens(g.a);
            const geom = geometryFor({ [WKT]: [wkt] });
            if (getekend) map.removeLayer(getekend);
            getekend = L.featureGroup().addTo(map);
            tekenGeometrie(getekend, geom, '#154273', `Gemeente ${gr.naam}, grens vanaf ${g.jaar}`);
            map.fitBounds(getekend.getBounds(), { padding: [20, 20] });
          } finally { knop.disabled = false; }
        });
        return knop;
      });
      const zoek = el('a', 'naar-object', `→ zoek alles onder gemeente ${gr.naam}, door de tijd`);
      zoek.href = `#zoek=${encodeURIComponent(`gemeente ${gr.naam}`)}`;
      ul.append(el('li', null, el('strong', null, gr.naam), ' grenzen ', jaren, el('div', null, zoek)));
    }
    for (const r of keten) ul.append(el('li', null, `${(r.datum ?? '').slice(0, 10)}: ${r.vanNaam} ${TYPE_LABEL[r.type] ?? r.type} `, el('strong', null, r.naarNaam)));
    b.inhoud.replaceChildren(ul, el('p', 'bronregel', 'Het jaartal is het jaar waarin een grens inging; hij geldt tot de volgende. Na 2021 alleen herindelingen (TOOI), geen grenzen.'));
  } catch (e) { b.fout(e); }
}

// "In de buurt": een vak van ± 250 m rond het punt (breder dan hoog, zodat het op de kaart ongeveer vierkant is).
const BUURT_D = 0.0036;
const buurtVak = (lat, lon) => L.latLngBounds([lat - BUURT_D, lon - BUURT_D * 1.6], [lat + BUURT_D, lon + BUURT_D * 1.6]);
// Op de kaart krijgt elke soort een eigen kleur. Kennisregistratie per klasse; de andere bronnen als geheel.
// achter: groot vlak (gezicht, werelderfgoed), alleen de omtrek en niet klikbaar.
const BUURT_SOORT = {
  Rijksmonument: { naam: 'Rijksmonumenten', kort: 'rijksmonumenten', kleur: '#c0392b' },
  // Klasse Rijksmonument zonder de juridische status "rijksmonument": afgevoerd, niet aangewezen of voorbeschermd.
  GeenRijksmonument: { naam: 'Geen rijksmonument (juridische status)', kort: 'zonder de status rijksmonument', kleur: '#95a5a6' },
  ArcheologischTerrein: { naam: 'Archeologische terreinen', kort: 'archeologische terreinen', kleur: '#6e2c00' },
  ArcheologischComplex: { naam: 'Archeologische terreinen', kort: 'archeologische complexen', kleur: '#6e2c00' },
  ArcheologischOnderzoeksgebied: { naam: 'Archeologisch onderzoek (kennisregistratie)', kort: 'onderzoeksgebieden', kleur: '#f39c12' },
  Vondstlocatie: { naam: 'Vondsten en grondsporen', kort: 'vondstlocaties', kleur: '#8e44ad' },
  Vondsten: { naam: 'Vondsten en grondsporen', kort: 'vondsten', kleur: '#8e44ad' },
  Grondsporen: { naam: 'Vondsten en grondsporen', kort: 'grondsporen', kleur: '#8e44ad' },
  Gezicht: { naam: 'Beschermd gezicht', kort: 'gezichten', kleur: '#2471a3', achter: true },
  Werelderfgoed: { naam: 'Werelderfgoed', kort: 'werelderfgoed', kleur: '#2471a3', achter: true },
  akb: { naam: 'Archeologische rapporten (AKB)' }, bone: { naam: 'Dierresten (BoneInfo)' }, radar: { naam: 'Plantenresten (RADAR)' },
};

async function blokBuurt(lat, lon, map) {
  const b = blok('In de buurt (± 250 m)', 'Elastic-services, geo_shape-zoekvraag op een vak rond het punt; alles staat ook op de kaart');
  const vb = buurtVak(lat, lon);
  const vak = { geo_shape: { [WKT]: { shape: { type: 'envelope', coordinates: [[vb.getWest(), vb.getNorth()], [vb.getEast(), vb.getSouth()]] }, relation: 'intersects' } } };
  const lijst = el('div');
  b.inhoud.replaceChildren(map ? el('p', 'bronregel', 'Alles staat op de kaart, binnen het gestippelde vak. Rechtsboven op de kaart zet je een soort aan of uit; klik op een punt of vlak voor de naam en de link.') : '', lijst);
  let totaal = 0;
  const lagen = new Map(); // naam op de kaart → { kleur, achter, items }
  await Promise.all(['erfgoed', 'akb', 'bone', 'radar'].map(async key => {
    const bron = BRONNEN.find(x => x.key === key);
    const vak2 = el('div', null, el('strong', null, bron.naam), ' ', el('span', 'bronregel', 'zoeken…'));
    lijst.append(vak2);
    try {
      const K = `https://linkeddata cultureelerfgoed nl/def/ceo-elastic#klasse`;
      // Kennisregistratie: rijksmonumenten eerst in de lijst, en een telling per soort.
      const body = key === 'erfgoed'
        ? { size: 1500, track_total_hits: true, query: { bool: { filter: [vak], should: [{ constant_score: { filter: bron.voorkeur, boost: 6 } }] } }, aggs: { soort: { terms: { field: K, size: 20 } }, rm: { filter: IS_RM } } }
        : { size: 500, track_total_hits: true, query: vak };
      const r = await elastic(`${bron.naam}: in de buurt`, bron.pad, body);
      totaal += r.hits.total.value; b.zet(totaal);
      for (const h of r.hits.hits) {
        const geom = geometryFor(h._source);
        if (!geom) continue;
        let soort = key === 'erfgoed' ? (eerste(h._source, K) ?? '').split('#').pop() : key;
        if (soort === 'Rijksmonument' && statusVan(h._source) !== 'rijksmonument') soort = 'GeenRijksmonument';
        const s = BUURT_SOORT[soort] ?? { naam: bron.naam };
        if (!lagen.has(s.naam)) lagen.set(s.naam, { kleur: s.kleur ?? bron.kleur, achter: s.achter, items: [] });
        lagen.get(s.naam).items.push({ geom, bron, h });
      }
      const ul = el('ul');
      for (const h of r.hits.hits.slice(0, 4)) { const k = bron.kaart(h._source); ul.append(el('li', null, link(k.link, kort(k.titel ?? h._id, 120)), k.sub ? el('div', 'bronregel', k.sub) : '', k.rm ? objectLink(k.rm) : '', dansKnop(k))); }
      const telling = r.aggregations?.soort.buckets.length
        ? r.aggregations.soort.buckets.flatMap(x => {
          const s = x.key.split('#').pop();
          if (s !== 'Rijksmonument') return [`${nl(x.doc_count)} ${BUURT_SOORT[s]?.kort ?? s}`];
          // Alleen wat de juridische status "rijksmonument" heeft, telt als rijksmonument; de rest apart.
          const echt = r.aggregations.rm.doc_count, rest = x.doc_count - echt;
          return [`${nl(echt)} rijksmonumenten`, ...(rest ? [`${nl(rest)} ${BUURT_SOORT.GeenRijksmonument.kort}`] : [])];
        }).join(', ')
        : `${nl(r.hits.total.value)} treffers`;
      // Van onderzoek tot vondst: de onderzoeksgebieden, terreinen en vondstlocaties in het vak waar iets in ligt, met
      // de link naar alles erin. Wat het meest bevat eerst; de rest staat op de kaart, met dezelfde link in de popup.
      const MAX_ERIN = 6;
      const metInhoud = key === 'erfgoed' ? r.hits.hits.map(h => ({ h, e: erin(h._source) })).filter(x => x.e).sort((a, c) => c.e.aantal - a.e.aantal) : [];
      const keten = metInhoud.length ? el('div', 'erin',
        el('p', null, el('strong', null, 'Van onderzoek tot vondst: '), `in ${nl(metInhoud.length)} ${metInhoud.length === 1 ? 'onderzoeksgebied, terrein of vondstlocatie' : 'onderzoeksgebieden, terreinen en vondstlocaties'} hier ligt iets.`),
        el('ul', null, metInhoud.slice(0, MAX_ERIN).map(({ h, e }) => { const k = bron.kaart(h._source);
          // Zonder naam staan soort en nummer al in de titel: dan alleen de rest van de regel (de plaats).
          const rest = k.titel && k.titel !== 'zonder naam' ? k.sub : (k.sub ?? '').split(' · ').slice(2).join(' · ');
          return el('li', null, link(k.link, kort(titelOfSoort(k, h._id), 120)), el('div', 'bronregel', [rest, `bevat ${nl(e.aantal)} ${e.aantal === 1 ? 'object' : 'objecten'} direct`].filter(Boolean).join(' · ')), erinLink(h._source)); })),
        metInhoud.length > MAX_ERIN ? el('p', 'bronregel', `De andere ${nl(metInhoud.length - MAX_ERIN)} staan op de kaart: klik op een vlak of punt.`) : '') : '';
      vak2.replaceChildren(el('strong', null, bron.naam), ' ', el('span', 'bronregel', telling), ul, keten);
    } catch (e) { vak2.replaceChildren(el('strong', null, bron.naam), el('p', 'foutmelding', e.message)); }
  }));
  if (map) tekenBuurt(map, vb, lagen);
}

// Wat in de buurt ligt op de kaart: per soort een laag, aan en uit te zetten. Eerst alle vlakken, dan alle punten:
// bij een klik wint wat het laatst getekend is, dus een punt in een onderzoeksgebied blijft aanklikbaar. Alles ligt
// onder het eigen object van het scherm (pane 390, onder de gewone overlay-pane 400).
function tekenBuurt(map, vb, lagen) {
  if (!map.getPane('gebied')) map.createPane('gebied').style.zIndex = 350;
  if (!map.getPane('buurt')) map.createPane('buurt').style.zIndex = 390;
  L.rectangle(vb, { pane: 'gebied', interactive: false, color: '#154273', weight: 1.5, dashArray: '5 5', fill: false }).addTo(map);
  const canvas = L.canvas({ pane: 'buurt', padding: 0.5 });
  // Vaste volgorde in de lagenknop (de antwoorden komen in willekeurige volgorde binnen).
  const volgorde = ['Rijksmonument', 'GeenRijksmonument', 'ArcheologischTerrein', 'ArcheologischOnderzoeksgebied', 'akb', 'Vondstlocatie', 'bone', 'radar', 'Gezicht', 'Werelderfgoed'].map(s => BUURT_SOORT[s].naam);
  const plaats = naam => (volgorde.indexOf(naam) + 1) || 99;
  const groepen = [...lagen].sort(([a], [b]) => plaats(a) - plaats(b)).map(([naam, l]) => [naam, l, L.layerGroup().addTo(map)]);
  const popup = (bron, h) => () => {
    const k = bron.kaart(h._source);
    return el('div', 'buurtpopup', el('strong', null, link(k.link, kort(titelOfSoort(k, h._id), 100))), k.sub ? el('div', 'bronregel', k.sub) : '', k.rm ? objectLink(k.rm) : '', bron.key === 'erfgoed' ? erinLink(h._source) : '', dansKnop(k));
  };
  for (const [, l, g] of groepen) for (const { geom, bron, h } of l.items) {
    if (geom.kind !== 'vlak') continue;
    if (l.achter) L.polygon(geom.polygons, { pane: 'gebied', interactive: false, color: l.kleur, weight: 2, fillOpacity: 0.04 }).addTo(g);
    else L.polygon(geom.polygons, { renderer: canvas, color: l.kleur, weight: 1.5, fillOpacity: l.naam === 'Rijksmonumenten' ? 0.35 : 0.07, bubblingMouseEvents: false }).bindPopup(popup(bron, h)).addTo(g);
  }
  for (const [, l, g] of groepen) for (const { geom, bron, h } of l.items) {
    if (geom.kind === 'vlak') continue;
    L.circleMarker([geom.point.lat, geom.point.lon], { renderer: canvas, radius: 5, color: '#fff', weight: 1, fillColor: l.kleur, fillOpacity: 0.95, bubblingMouseEvents: false }).bindPopup(popup(bron, h)).addTo(g);
  }
  if (!groepen.length) return;
  // Inklapbaar: de lijst klapt in tot een knopje bij een klik op de kaart of als de muis de lijst verlaat, en weer
  // uit als de muis eroverheen gaat. Op een brede kaart staat hij bij het openen uit, zodat de kleuren te zien zijn.
  // Een klik op een vlak of punt bereikt de kaart niet (bubblingMouseEvents: false); daarom ook inklappen bij een popup.
  const breed = map.getSize().x >= 560;
  const ctl = L.control.layers(null, null, { collapsed: true, position: 'topright' }).addTo(map);
  for (const [naam, l, g] of groepen) ctl.addOverlay(g, `<span class="laagkleur" style="border-color:${l.kleur};background:${l.achter ? 'transparent' : l.kleur}"></span>${esc(naam)} (${nl(l.items.length)})`);
  if (breed) ctl.expand();
  map.on('popupopen', ctl.collapse, ctl);
}

async function blokLagen(lat, lon, map) {
  const b = blok('Kaartlagen op dit punt', `RCE-geodiensten (WFS, ${SELECTIE.length} gekozen lagen), met punt-in-vlaktoets in de browser`, true);
  const tabel = el('table', 'lagen');
  b.inhoud.replaceChildren(tabel);
  const groepen = new Map();
  for (const s of SELECTIE) {
    if (!groepen.has(s.groep)) { const kop = el('tr', 'groep', el('th', null, s.groep)); kop.firstChild.colSpan = 2; tabel.append(kop); groepen.set(s.groep, kop); }
  }
  let gevonden = 0;
  const rijen = SELECTIE.map(s => {
    // Bij elke laag: de hele laag als bestand, rechtstreeks uit de kaartdienst van de RCE (WFS).
    const tr = el('tr', null, el('td', null, s.label, el('div', 'bronregel laagdownload', 'hele laag: ', link(laagAls(GEO, s.laag, 'csv'), 'CSV'), ' · ', link(laagAls(GEO, s.laag, 'SHAPE-ZIP'), 'Shapefile'), ' · ', link(laagAls(GEO, s.laag, 'application/json'), 'GeoJSON'))), el('td', 'bronregel', '…'));
    // na de laatste rij van de groep invoegen
    let na = groepen.get(s.groep);
    while (na.nextSibling && !na.nextSibling.classList.contains('groep')) na = na.nextSibling;
    na.after(tr);
    return [s, tr];
  });
  await Promise.all(rijen.map(async ([s, tr]) => {
    const cel = tr.lastChild;
    try {
      const props = await wfsOpPunt(s.laag, lat, lon, { bron: s.label });
      if (!props.length) { cel.textContent = '—'; return; }
      gevonden++; b.zet(gevonden);
      cel.className = '';
      // dubbele regels (aangrenzende vlakken met dezelfde legenda) één keer tonen
      const uniek = [...new Map(props.map(p => [s.tekst(p) || generiek(p), p])).entries()].slice(0, 2);
      cel.replaceChildren(...uniek.flatMap(([tekst, p], i) => [i ? '; ' : '', s.link?.(p) ? link(s.link(p), tekst) : tekst]));
      if (s.minuutplan) {
        minuutplanKeten(props[0].CODE, cel);
        // het blad van het minuutplan als omtrek op de kaart
        if (props[0].__geom && map) L.geoJSON(props[0].__geom, { style: { color: '#7a4b00', weight: 2, dashArray: '6 4', fill: false } })
          .bindTooltip(`minuutplan ${props[0].CODE} (1811-1832)`).addTo(map);
      }
    } catch (e) { cel.textContent = `fout: ${e.message}`; }
  }));
}

// Minuutplan-keten: WFS geeft het inventarisnummer, rce/afbeeldingen geeft het beeld.
async function minuutplanKeten(code, cel) {
  try {
    const [r] = await sparql(`Minuutplan ${code} in de beeldbank`, 'rce/afbeeldingen', `${SDO}SELECT ?w ?naam ?thumb ?url WHERE {
  GRAPH <https://linkeddata.cultureelerfgoed.nl/rce/afbeeldingen/graphs/minuutplans> {
    ?id sdo:propertyID "inventarisnummer" ; sdo:value "${code}" . ?w sdo:identifier ?id .
    OPTIONAL { ?w sdo:image/sdo:thumbnailUrl ?thumb } OPTIONAL { ?w sdo:url ?url } OPTIONAL { ?w sdo:name ?naam } }
} LIMIT 1`);
    if (!r) return;
    const img = el('img'); img.src = r.thumb; img.alt = `minuutplan ${code}`; img.style.cssText = 'height:90px;display:block;margin-top:4px;border-radius:3px';
    cel.append(el('div', null, link(r.url, r.thumb ? img : 'in de beeldbank'), el('span', 'bronregel', `via rce/afbeeldingen (${code})`)));
  } catch { /* zichtbaar in het paneel */ }
}

// Het blok erboven toont de lagen die voor de demo gekozen zijn; dit blok vraagt alle lagen van de RCE-geodiensten
// en toont wat daar nog niet staat. De uitkomst is lang (tientallen lagen), dus alleen de telling per groep staat
// open; de lijst zelf zit onder een vouw.
function blokAlleLagen(lat, lon) {
  const b = blok('Alle kaartlagen van de RCE op dit punt', 'services.rce.geovoorziening.nl: 341 lagen via WFS, de andere 148 via WMS GetFeatureInfo; 8 afgeschermde lagen overgeslagen', true);
  const knop = el('button', 'knop', 'Doorzoek alle 497 kaartlagen op dit punt');
  knop.type = 'button';
  const stand = el('span', 'voortgang');
  const tabel = el('table', 'lagen'), samenvatting = el('summary'), telling = el('p', 'bronregel');
  const vouw = el('details', 'uitklap', samenvatting, tabel);
  vouw.hidden = true;
  b.inhoud.replaceChildren(
    el('p', null, `Hierboven staan de ${SELECTIE.length} kaartlagen die voor deze pagina met de hand gekozen zijn, met per laag een leesbare regel. De RCE heeft er 497. De knop vraagt ze allemaal wat er op dit punt ligt, en toont de lagen met een antwoord die hierboven nog niet staan, met de velden zoals de laag ze geeft en de hele laag als bestand waar de kaartdienst dat toelaat: wat de RCE over deze plek verder op de kaart heeft. `,
      link('#hulp=kaartlagen', 'Meer uitleg (Hulp, bijlage)')), // in een nieuw tabblad: de uitkomst blijft staan
    el('p', null, knop, ' ', stand), telling, vouw);
  const gekozen = new Set(SELECTIE.map(s => s.laag));
  knop.addEventListener('click', async () => {
    knop.disabled = true;
    let n = 0, met = 0, al = 0, fouten = 0;
    const perGroep = new Map(); // groep → { kop, aantal }
    const t0 = performance.now();
    const mislukt = [];
    const info = await alleLagen(lat, lon, (l, props, fout) => {
      n++; if (fout) { fouten++; mislukt.push(`${l.n}: ${fout.message}`); }
      if (props.length && gekozen.has(l.n)) al++;
      else if (props.length) {
        met++; b.zet(met);
        if (!perGroep.has(l.g)) { const kop = el('tr', 'groep', el('th', null, l.g)); kop.firstChild.colSpan = 2; tabel.append(kop); perGroep.set(l.g, { kop, aantal: 0 }); }
        const groep = perGroep.get(l.g);
        groep.aantal++;
        let na = groep.kop;
        while (na.nextSibling && !na.nextSibling.classList.contains('groep')) na = na.nextSibling;
        // Dezelfde links als bij de gekozen lagen: de hele laag als bestand, rechtstreeks uit de kaartdienst (WFS). Een
        // laag zonder WFS bestaat alleen als kaartbeeld; daar staat dat bij, zodat duidelijk is waarom er geen link is.
        const halen = l.w
          ? el('div', 'bronregel laagdownload', 'hele laag: ', link(laagAls(GEO, l.n, 'csv'), 'CSV'), ' · ', link(laagAls(GEO, l.n, 'SHAPE-ZIP'), 'Shapefile'), ' · ', link(laagAls(GEO, l.n, 'application/json'), 'GeoJSON'))
          : el('div', 'bronregel laagdownload', 'alleen als kaartbeeld (WMS): geen download');
        na.after(el('tr', null, el('td', null, l.t || l.n, el('div', 'bronregel', `${l.n} · ${l.via}`), halen), el('td', null, kort(generiek(props[0]), 220))));
        vouw.hidden = false;
        samenvatting.textContent = `Toon de ${nl(met)} ${met === 1 ? 'laag' : 'lagen'} met iets op dit punt`;
        telling.textContent = `Per groep: ${[...perGroep].map(([g, x]) => `${g} ${nl(x.aantal)}`).join(' · ')}.`;
      }
      stand.textContent = `${n} gevraagd, ${met} met iets op het punt${fouten ? `, ${fouten} fouten` : ''}`;
    });
    stand.textContent = `${info.gevraagd} lagen gevraagd in ${(Math.round((performance.now() - t0) / 100) / 10).toLocaleString('nl-NL')} s: ${met} met iets op het punt dat hierboven niet staat${al ? `, ${al} van de ${SELECTIE.length} gekozen lagen ${al === 1 ? 'staat' : 'staan'} hierboven al` : ''}${fouten ? `, ${fouten} fouten` : ''}; ${info.afgeschermd} afgeschermd.`;
    if (!met) telling.textContent = 'Geen andere kaartlaag heeft iets op dit punt.';
    if (mislukt.length) b.inhoud.append(el('details', null, el('summary', 'bronregel', `${mislukt.length} lagen gaven een fout`), el('pre', 'bronregel', mislukt.sort().join('\n'))));
  });
}

function tijdschuif(map) {
  let overlay = null;
  const schuif = $('tijd'), label = $('tijd-label');
  schuif.max = TIJDLAGEN.length;
  // Kiest iemand een oude kaart, dan gaat het landschap terug naar nu.
  map.on('demo:oudekaart', () => { if (overlay) { map.removeLayer(overlay); overlay = null; } schuif.value = TIJDLAGEN.length; label.textContent = 'nu'; });
  schuif.value = TIJDLAGEN.length;
  schuif.addEventListener('input', () => {
    const i = Number(schuif.value);
    if (overlay) { map.removeLayer(overlay); overlay = null; }
    if (i >= TIJDLAGEN.length) { label.textContent = 'nu'; return; }
    map.fire('demo:landschap'); // een gekozen oude kaart gaat uit: twee kaarten over elkaar leest niemand
    const t = TIJDLAGEN[i];
    label.textContent = t.label;
    // Het landschap is pas op regioschaal leesbaar (en de WMS tekent op straatniveau niets).
    if (map.getZoom() > 12) map.setZoom(12);
    overlay = L.tileLayer.wms(`${GEO}/${t.ws}/wms`, { layers: t.laag, styles: '', format: 'image/png', transparent: true, opacity: 0.65, attribution: 'RCE, paleogeografische kaarten' }).addTo(map);
  });
}

// ---------------------------------------------------------------- schaal
async function toonSchaal() {
  $('scherm').replaceChildren($('t-schaal').content.cloneNode(true));
  const vak = $('tellingen');
  const telling = (wat, waar, belofte) => {
    const getal = el('div', 'getal', '…');
    vak.append(el('div', 'telling', getal, el('div', 'wat', wat), el('div', 'waar', waar)));
    belofte.then(n => { getal.textContent = nl(n); }).catch(() => { getal.textContent = '—'; });
  };
  for (const bron of BRONNEN.filter(b => b.pad)) telling(`${bron.naam}`, `Elastic ${bron.dienst}`, elastic(`${bron.naam}: totaal`, bron.pad, { size: 0, track_total_hits: true, ...(bron.filter ? { query: bron.filter } : {}) }).then(d => d.hits.total.value));
  // Een rijksmonument is wat de juridische status "rijksmonument" heeft, niet alles van de klasse ceo:Rijksmonument
  // (daarin zitten ook ruim 4.000 objecten met de status "geen rijksmonument").
  telling('rijksmonumenten (juridische status “rijksmonument”)', 'SPARQL rce/cho, graph instanties-rce', sparql('Telling rijksmonumenten (juridische status)', 'rce/cho', `${CEO}SELECT (COUNT(DISTINCT ?s) AS ?n) WHERE { ${SPARQL_IS_RM('?s')} }`).then(r => r[0].n));
  telling('zaakkoppelingen (ceo:heeftZaak)', 'SPARQL rce/cho', sparql('Telling zaakkoppelingen', 'rce/cho', `${CEO}SELECT (COUNT(*) AS ?n) WHERE { ?s ceo:heeftZaak ?z }`).then(r => r[0].n));
  telling('kaartlagen bij de RCE-geodiensten, zonder test- en bewerkingslagen', 'inventaris van 23 november (lagen.json)', fetch('lagen.json').then(r => r.json()).then(l => l.length));
}

// ---------------------------------------------------------------- voorbeelden
// De vijftien voorbeelden als vaste links (voorbeelden.json, uit het voorbeeldendoc van 20 november). De inhoud komt
// pas bij het openen live uit de bronnen; hier staat alleen waar je heen gaat en wat je laat zien.
async function toonVoorbeelden() {
  $('scherm').replaceChildren($('t-voorbeelden').content.cloneNode(true));
  const vak = $('voorbeeldlijst');
  const { voorbeelden } = await fetch('voorbeelden.json').then(r => r.json());
  const href = (a, h, t) => { a.href = h; a.textContent = t; return a; };
  const soortLabel = { hoofdvoorbeeld: 'hoofdvoorbeeld', monument: 'monument en kunst', archeologie: 'archeologie' };
  for (const v of voorbeelden) {
    const links = el('p', 'links');
    const obj = v.object.rm ? href(el('a'), `#rm=${v.object.rm}`, `overzicht (rijksmonument ${v.object.rm})`)
      : href(el('a'), `#vondst=${v.object.vondst},${v.object.wn}`, `overzicht (vondstlocatie ${v.object.vondst})`);
    links.append(obj);
    for (const z of v.zoek) links.append(' · ', href(el('a'), `#zoek=${encodeURIComponent(z)}`, `zoek “${z}”`));
    if (v.tijd) links.append(' · ', href(el('a'), `#zoek=${encodeURIComponent(`gemeente ${v.tijd}`)}`, `gemeente ${v.tijd} door de tijd`));
    vak.append(el('article', `voorbeeld ${v.soort}`,
      el('h2', null, el('span', 'nr', v.nr || '★'), ' ', v.titel, ' ', el('span', 'label-soort', soortLabel[v.soort] ?? v.soort)),
      el('p', null, v.zin), el('p', 'demo', el('strong', null, 'Demomoment: '), v.demo), links));
  }
}

// ---------------------------------------------------------------- API: de data zonder deze pagina
// De lagen komen live uit het eigen OGC-adres (ogc.js); per laag één vraag om het aantal objecten. Alles staat in
// het paneel API-verkeer, met de curl erbij: wat de pagina hier doet, kan een GIS of een script ook.
async function toonApi() {
  $('scherm').replaceChildren($('t-api').content.cloneNode(true));
  $('api-adres').textContent = OGC_EIGEN;
  $('api-openapi').href = `${OGC_EIGEN}/api`;
  $('api-kopieer').addEventListener('click', () => navigator.clipboard?.writeText(OGC_EIGEN).then(() => { $('api-kopieer').textContent = 'gekopieerd'; }));
  const vb = [
    ['Rijksmonument 14948 (de kerk van Elst), één object', '/collections/rijksmonumenten/items/14948'],
    ['Alles in een kaartvak rond Elst', '/collections/rijksmonumenten/items?bbox=5.83,51.91,5.86,51.93'],
    ['Kerken in de gemeente Overbetuwe', '/collections/rijksmonumenten/items?gemeente=Overbetuwe&hoofdfunctie=Kerk'],
    ['Gezichten met “Dordrecht” in de tekst', '/collections/gezichten/items?q=Dordrecht'],
    ['Archeologische onderzoeksgebieden rond Elst', '/collections/onderzoeksgebieden/items?bbox=5.83,51.91,5.86,51.93&limit=20'],
  ];
  $('api-voorbeelden').replaceChildren(...vb.map(([tekst, pad]) => el('li', null, link(`${OGC_EIGEN}${pad}`, tekst), el('div', 'bronregel', el('code', null, `/ogc${pad}`)))));
  // Wat speelt er op deze plek: het adres, voorbeelden, en een proef die het antwoord samenvat.
  $('plek-adres').textContent = `${PLEK_API}?rm=14948`;
  const pv = [
    ['Een rijksmonument: de kerk van Elst', '?rm=14948'],
    ['Een naam: Huis de Groote Scheere', `?q=${encodeURIComponent('Huis de Groote Scheere')}`],
    ['Een punt: alles binnen 50 m (hier ook de Romeinse limes, werelderfgoed)', '?lat=51.9199&lon=5.8494&straal=50'],
    ['Een adres: Grote Molenstraat 2 in Elst (via het BAG-verblijfsobject naar de kerk en de toren)', `?adres=${encodeURIComponent('Grote Molenstraat 2 Elst')}`],
    ['Uitleg van de parameters', ''],
  ];
  $('plek-voorbeelden').replaceChildren(...pv.map(([tekst, v]) => el('li', null, link(`${PLEK_API}${v}`, tekst), el('div', 'bronregel', el('code', null, `/api/plek${decodeURIComponent(v)}`)))));
  $('plekform').addEventListener('submit', async ev => {
    ev.preventDefault();
    const v = $('plek-q').value.trim(), uit = $('plek-uit');
    if (!v) return;
    const url = `${PLEK_API}?${/^\d+$/.test(v) ? `rm=${v}` : `${lijktAdres(v) ? 'adres' : 'q'}=${encodeURIComponent(v)}`}`;
    uit.replaceChildren(el('p', 'laden', 'Het overzicht wordt samengesteld…'));
    try {
      const d = await call({ bron: 'API: wat speelt er op deze plek?', soort: 'API', url, accept: 'application/json', tel: j => j.aantallen?.onderdelen });
      const a = d.aantallen;
      uit.replaceChildren(
        el('h3', null, d.titel, d.plek?.plaats ? `, ${d.plek.plaats}` : ''),
        el('p', null, `${nl(a.objecten)} objecten in de kennisregistratie, ${nl(a.onderdelen)} onderdelen uit ${a.bronnen} bronnen. Samengesteld in ${nl(d.over.ms)} ms met ${d.over.aanroepen} aanroepen van de LDV. `, link(url, 'Open het hele antwoord (JSON)')),
        el('div', 'dossierstappen', el('ol', null, d.stappen.map(s => el('li', s.status, el('strong', null, s.stap), ' ', el('span', 'uitkomst', `${s.uitkomst} (${nl(s.ms)} ms)`))))),
        el('p', 'bronregel', 'De eerste onderdelen uit het antwoord:'),
        el('pre', null, JSON.stringify(d.onderdelen.slice(0, 3), null, 1)));
    } catch (e) { uit.replaceChildren(el('p', 'foutmelding', /404/.test(e.message) ? 'Niets gevonden in de kennisregistratie. Probeer een andere naam of een rijksmonumentnummer.' : `De API antwoordt niet: ${e.message}`)); }
  });
  const tabel = $('api-lagen');
  try {
    const { collections } = await call({ bron: 'OGC-API: de lagen', soort: 'OGC', url: `${OGC_EIGEN}/collections`, accept: 'application/json', tel: d => d.collections?.length });
    tabel.replaceChildren(el('tr', null, el('th', null, 'Laag'), el('th', null, 'Objecten'), el('th', null, 'Wat erin zit'), el('th', null, 'Openen')));
    await Promise.all(collections.map(async c => {
      const aantal = el('td', null, '…');
      tabel.append(el('tr', null, el('td', null, el('strong', null, c.title), el('div', 'bronregel', el('code', null, c.id))), aantal, el('td', 'bronregel', c.description),
        el('td', null, link(`${OGC_EIGEN}/collections/${c.id}/items?limit=10`, 'eerste 10 (GeoJSON)'))));
      try {
        const d = await call({ bron: `OGC-API: ${c.id}, hoeveel?`, soort: 'OGC', url: `${OGC_EIGEN}/collections/${c.id}/items?limit=1`, accept: 'application/geo+json', tel: j => j.numberMatched });
        aantal.textContent = nl(d.numberMatched);
      } catch { aantal.textContent = '—'; }
    }));
  } catch (e) { tabel.replaceChildren(el('tr', null, el('td', 'foutmelding', `De OGC-API antwoordt niet: ${e.message}`))); }
}

// ---------------------------------------------------------------- routering
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  const [scherm, waarde] = h.includes('=') ? [h.slice(0, h.indexOf('=')), h.slice(h.indexOf('=') + 1)] : [h, ''];
  const objectscherm = ['rm', 'vondst', 'plek'].includes(scherm);
  const controle = ['controle', 'status', 'kwaliteit', 'aanwas', 'velden'].includes(scherm);
  window.scrollTo(0, 0); $('scherm').scrollTo(0, 0); // elk scherm begint bovenaan (op een breed scherm schuift het resultaat zelf)
  document.querySelectorAll('.kop nav a').forEach(a => a.classList.toggle('actief', a.dataset.scherm === (objectscherm ? 'object' : controle ? 'controle' : scherm || 'zoek')));
  if (objectscherm) onthoudObject(`#${scherm}=${waarde}`);
  if (scherm === 'rm' && /^\d+$/.test(waarde)) return toonObject(waarde);
  if (scherm === 'vondst' && /^\d+(,\d+)?$/.test(waarde)) { const [id, wn] = waarde.split(','); return toonVondst(id, wn); }
  if (scherm === 'plek' && /^-?[\d.]+,-?[\d.]+(,.+)?$/.test(waarde)) { const [lat, lon, ...naam] = waarde.split(','); return toonPlek(Number(lat), Number(lon), naam.join(',')); }
  if (scherm === 'voorbeelden') return toonVoorbeelden();
  if (scherm === 'dossier') return toonDossier($('scherm'), waarde);
  // #hulp=kaartlagen springt naar het onderdeel met id "hulp-kaartlagen" (de bijlage over de kaartlagen).
  if (scherm === 'hulp') { $('scherm').replaceChildren($('t-hulp').content.cloneNode(true)); if (/^[a-z]+$/.test(waarde)) setTimeout(() => $(`hulp-${waarde}`)?.scrollIntoView({ block: 'start' }), 60); return; } // even wachten: bij het laden zet de browser eerst zelf de schuifstand
  if (scherm === 'api') return toonApi();
  // Vragen aan de kennisgraaf: vijf klare SPARQL-vragen die de zoekdienst niet kan beantwoorden (vragen.js).
  if (scherm === 'sparql') return toonSparql($('scherm'), waarde);
  // Datacontrole (menu): de ingang, diensten, datakwaliteit, data-aanwas en de datadictionary (status.js, aanwas.js, velden.js).
  if (scherm === 'controle') return toonControle($('scherm'));
  if (scherm === 'status') return toonStatus($('scherm'));
  if (scherm === 'kwaliteit') return toonKwaliteit($('scherm'));
  if (scherm === 'aanwas') return toonAanwas($('scherm'));
  if (scherm === 'velden') return toonVelden($('scherm'), waarde);
  if (scherm === 'schaal') return toonSchaal();
  // "#zoek=" zonder vraag is het lege scherm (na Reset); zonder hash begint de demo met Elst.
  return toonZoek(scherm === 'zoek' && waarde ? waarde : h === 'zoek=' ? '' : 'tempels Elst');
}

// Reset: scherm, zoekbalken en API-verkeer leeg, en het onthouden object vergeten. De pagina laadt opnieuw, zodat
// ook vragen die nog onderweg zijn stoppen en niets van het vorige scherm blijft hangen.
$('reset').addEventListener('click', () => {
  try { sessionStorage.removeItem(OBJECT_SLEUTEL); } catch { /* privémodus */ }
  history.replaceState(null, '', '#zoek=');
  location.reload();
});

// De versie in de kopregel (versie.js): zo is op het scherm te zien welke versie online staat.
$('versie').textContent = `v${VERSIE}`;
$('versie').title = `Versie ${VERSIE} van ${new Date(`${VERSIE_DATUM}T12:00:00`).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })}`;
$('toon-verkeer').addEventListener('change',e => document.body.classList.toggle('zonder-verkeer', !e.target.checked));
$('verkeer-wis').addEventListener('click', clearLog);
onLog(tekenVerkeer);
window.addEventListener('hashchange', route);
route();

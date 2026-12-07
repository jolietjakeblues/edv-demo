// Dossier: één plek of object, alles wat de bronnen erover weten bij elkaar, met bij elk onderdeel HOE het gevonden is.
// De pagina toont de stappen los ("Zo is dit dossier gemaakt"), naast het paneel API-verkeer:
//   1. de vraag zoeken in de kennisregistratie (alle soorten objecten) en de objecten op dezelfde plek bij elkaar nemen;
//   2. sleutels verzamelen: rijksmonumentnummers, zaaknummers (SPARQL op rce/cho), de naam en de ligging;
//   3. met elke sleutel de andere bronnen bevragen; wat via meer sleutels of in meer bronnen gevonden wordt, is één regel;
//   4. alles op volgorde van tijd.
import { kort, verwijsLinks } from './bronnen.js';
import { maakOverzicht } from './plek.js';
import { openDans } from './dans.js';
import { bewaarCsv, bewaarGeoJson, downloadbalk } from './download.js';

function el(tag, cls, ...kids) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return n;
}
const link = (href, tekst) => { if (!href) return el('span', null, tekst); const a = el('a', null, tekst); a.href = href; if (!href.startsWith('#')) { a.target = '_blank'; a.rel = 'noopener'; } return a; };
const nl = n => Number(n).toLocaleString('nl-NL');

// ingebed = { stappen, kern, lijst }: het dossier als onderdeel van het overzicht van een rijksmonument (vraag 'rm:<nummer>').
// De gegevens komen uit maakOverzicht (plek.js); dezelfde functie zit achter de API /api/plek. Hier alleen het tekenen.
export async function toonDossier(scherm, vraag, ingebed = null) {
  const $ = id => document.getElementById(id);
  if (!ingebed) {
    scherm.replaceChildren(document.getElementById('t-dossier').content.cloneNode(true));
    $('dossier-q').value = vraag;
    $('dossierform').addEventListener('submit', ev => { ev.preventDefault(); const v = $('dossier-q').value.trim(); if (v) location.hash = `dossier=${encodeURIComponent(v)}`; });
    if (!vraag) return;
  }
  const { stappen, kern, lijst } = ingebed ?? { stappen: $('dossier-stappen'), kern: $('dossier-kern'), lijst: $('dossier-lijst') };

  // Een stap in "Zo is dit dossier gemaakt": titel, wat er gevraagd wordt, en na afloop de uitkomst en de duur.
  function stap(titel, wat) {
    const uit = el('span', 'uitkomst', 'bezig…');
    const li = el('li', 'bezig', el('strong', null, titel), ' ', el('span', 'wat', wat), el('br'), uit);
    stappen.append(li);
    const t0 = performance.now();
    const klaar = (tekst, soort = 'ok') => { li.className = soort; uit.textContent = `${tekst} (${nl(Math.round(performance.now() - t0))} ms)`; };
    return { klaar, fout: e => klaar(`mislukt: ${e.message}`, 'fout'), niets: tekst => klaar(tekst, 'niets') };
  }

  // De kern: de objecten en de sleutels. Getekend zodra ze bekend zijn, vóór de andere bronnen bevraagd worden.
  function tekenKern({ anker, benoemd, naam, plaats, groep, rms, zaken }) {
    const chips = el('p', 'sleutels', el('strong', null, 'Sleutels: '),
      rms.map(n => el('span', 'chip k-rm', `rijksmonument ${n}`)), zaken.map(z => el('span', 'chip k-zaak', `zaak ${z}`)),
      naam ? el('span', 'chip k-naam', `naam “${naam}”`) : '', anker.punt ? el('span', 'chip k-plek', `ligging ${anker.punt.lat.toFixed(4)}, ${anker.punt.lon.toFixed(4)}`) : '');
    const ol = el('ul', 'objecten');
    for (const o of groep.slice(0, 12)) {
      ol.append(el('li', null, el('strong', null, o.naam && o.naam !== '-' ? o.naam : o.klasse), ` · ${o.klasse} ${o.rm ?? o.nummer ?? ''}${o.plaats ? ` · ${o.plaats}` : ''} · `, link(o.uri, 'LDV'),
        verwijsLinks(o.verwijzingen).flatMap(([t, h]) => [' · ', link(h, t)]),
        o.rm ? [' · ', link(`#rm=${o.rm}`, 'objectscherm')] : o.punt ? [' · ', link(`#plek=${o.punt.lat.toFixed(5)},${o.punt.lon.toFixed(5)}`, 'kaart en kaartlagen')] : '',
        (o.zaken ?? []).map(z => el('span', 'chip k-zaak', `zaak ${z}`)), o.tekst ? el('div', 'bronregel', kort(o.tekst.replace(/\s+/g, ' '), 260)) : ''));
    }
    kern.append(el('h2', null, ingebed ? 'Wat hoort erbij' : benoemd?.naam ?? vraag), el('p', 'bronregel', `${groep.length} objecten in de kennisregistratie${plaats ? `, ${plaats}` : ''}${groep.find(o => o.gemeente) ? ` (gemeente ${groep.find(o => o.gemeente).gemeente})` : ''}. `, link(`#zoek=${encodeURIComponent(vraag)}`, 'Dezelfde vraag per bron →')), chips, ol);
  }

  const uit = await maakOverzicht(vraag, {
    stap,
    // Het objectscherm heeft eigen blokken voor Rijkscollectie, beeldbank en gemeente door de tijd.
    zonder: ingebed ? ['rk', 'beeld', 'gemeente'] : [],
    // Is de beste treffer een rijksmonument, dan is het overzicht van dat monument de plek om te zijn (met kaart).
    naStap1: anker => { if (!ingebed && anker.rm) { location.replace(`#rm=${anker.rm}`); return true; } return false; },
    opKern: tekenKern,
  });
  if (uit.gestopt || uit.fout) return;
  if (!uit.gevonden) { kern.append(el('p', null, link(`#zoek=${encodeURIComponent(vraag)}`, 'Zoek deze vraag per bron →'))); return; }
  const { rmAnker, naam, groep, alle, metJaar, zonder } = uit;

  const regel = d => {
    const li = el('li', 'deel');
    li.style.setProperty('--kleur', d.kleur);
    if (d.beeld) { const img = el('img', 'duim'); img.src = d.beeld; img.alt = ''; img.loading = 'lazy'; li.append(img); }
    li.append(el('span', 'jaar', d.jaar ?? ''), el('span', 'bronlabel', d.bron), ' ', link(d.link, kort(d.titel ?? '(zonder titel)', 150)),
      d.sub ? el('div', 'bronregel', d.sub) : '', d.vorm?.length ? el('div', 'chips', d.vorm.map(v => el('span', `chip vorm-${v.soort}`, v.label))) : '', d.tekst ? el('div', 'bronregel', kort(d.tekst, 240)) : '',
      el('div', 'via', 'gevonden via: ', [...d.via].map(v => el('span', `chip ${/zaak/.test(v) ? 'k-zaak' : /monument/.test(v) ? 'k-rm' : /naam/.test(v) ? 'k-naam' : 'k-plek'}`, v)), [...d.bronnen].filter(b => b !== d.bron).map(b => el('span', 'chip k-ook', `staat ook in: ${b}${b === 'Bibliotheek' && d.catalogus ? ` (catalogusnummer ${d.catalogus})` : ''}`))));
    if (d.doi) { const k = el('button', 'dansknop', 'open het rapport (DANS)'); k.type = 'button'; k.addEventListener('click', () => openDans(d.doi, naam, d.titel)); li.append(k); }
    return li;
  };
  // Downloads: de onderdelen als tabel (CSV), en de objecten uit stap 1 met hun ligging (GeoJSON).
  const deel = `overzicht ${rmAnker ? `rijksmonument ${rmAnker}` : vraag}`;
  if (alle.length || groep.some(o => o.geom)) lijst.append(downloadbalk('Download dit overzicht:', [
    alle.length ? ['CSV (rapporten, boeken en passages)', () => {
      bewaarCsv(deel, [...metJaar, ...zonder].map(d => ({ jaar: d.jaar ?? '', bron: d.bron, soort: d.soort ?? '', titel: d.titel ?? '', toelichting: d.sub ?? '', link: d.link?.startsWith('#') ? '' : d.link ?? '',
        gevondenVia: [...d.via].join(' | '), staatOokIn: [...d.bronnen].filter(b => b !== d.bron).join(' | '), doi: d.doi ?? '' })));
      return `${nl(alle.length)} onderdelen`;
    }] : null,
    groep.some(o => o.geom) ? ['GeoJSON (de objecten op de plek)', () => `${nl(bewaarGeoJson(deel, groep.map(o => ({ geom: o.geom, soort: o.klasse, naam: o.naam ?? '', nummer: o.nummer ?? '', rijksmonumentnummer: o.rm ?? '', plaats: o.plaats ?? '', gemeente: o.gemeente ?? '', uri: o.uri }))))} objecten met een ligging`] : null,
  ].filter(Boolean)));
  if (metJaar.length) lijst.append(el('h2', null, `Door de tijd (${metJaar.length})`), el('ul', 'delen', metJaar.map(regel)));
  if (!alle.length) lijst.append(el('p', 'leeg', 'Niets gevonden in de andere bronnen.'));
  if (zonder.length) lijst.append(el('h2', null, `Zonder jaartal (${zonder.length})`), el('ul', 'delen', zonder.map(regel)));
}

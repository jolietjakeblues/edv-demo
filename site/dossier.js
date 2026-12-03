// Dossier: één plek of object, alles wat de bronnen erover weten bij elkaar, met bij elk onderdeel HOE het gevonden is.
// De pagina toont de stappen los ("Zo is dit dossier gemaakt"), naast het paneel API-verkeer:
//   1. de vraag zoeken in de kennisregistratie (alle soorten objecten) en de objecten op dezelfde plek bij elkaar nemen;
//   2. sleutels verzamelen: rijksmonumentnummers, zaaknummers (SPARQL op rce/cho), de naam en de ligging;
//   3. met elke sleutel de andere bronnen bevragen; wat via meer sleutels of in meer bronnen gevonden wordt, is één regel;
//   4. alles op volgorde van tijd.
import { elastic, sparql } from './api.js';
import { BRONNEN, WKT, kort, eerste, get } from './bronnen.js';
import { zoekSoepel, ontleed } from './zoek.js';
import { mapGeometryFor } from './geo.js';
import { puntDoorDeTijd } from './tijd.js';
import { openDans } from './dans.js';

function el(tag, cls, ...kids) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return n;
}
const link = (href, tekst) => { if (!href) return el('span', null, tekst); const a = el('a', null, tekst); a.href = href; if (!href.startsWith('#')) { a.target = '_blank'; a.rel = 'noopener'; } return a; };
const nl = n => Number(n).toLocaleString('nl-NL');
const bron = key => BRONNEN.find(b => b.key === key);
const veld = (def, k) => `https://linkeddata cultureelerfgoed nl/def/${def}#${k}`;
const KLASSE = { Rijksmonument: 'rijksmonument', ArcheologischOnderzoeksgebied: 'onderzoeksgebied', Vondstlocatie: 'vondstlocatie', Vondsten: 'vondsten', Grondsporen: 'grondsporen', ArcheologischTerrein: 'archeologisch terrein', ArcheologischComplex: 'archeologisch complex', Gezicht: 'gezicht', Werelderfgoed: 'werelderfgoed', Complex: 'complex' };
const afstand = (a, b) => { const k = Math.cos(a.lat * Math.PI / 180); return Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * k); };
const vak = (p, m) => { const dy = m / 111320, dx = dy / Math.cos(p.lat * Math.PI / 180); return { geo_shape: { [WKT]: { shape: { type: 'envelope', coordinates: [[p.lon - dx, p.lat + dy], [p.lon + dx, p.lat - dy]] }, relation: 'intersects' } } }; };

// ingebed = { stappen, kern, lijst }: het dossier als onderdeel van het overzicht van een rijksmonument (vraag 'rm:<nummer>').
export async function toonDossier(scherm, vraag, ingebed = null) {
  const $ = id => document.getElementById(id);
  const rmAnker = /^rm:(\d+)$/.exec(vraag)?.[1];
  if (!ingebed) {
    scherm.replaceChildren(document.getElementById('t-dossier').content.cloneNode(true));
    $('dossier-q').value = vraag;
    $('dossierform').addEventListener('submit', ev => { ev.preventDefault(); const v = $('dossier-q').value.trim(); if (v) location.hash = `dossier=${encodeURIComponent(v)}`; });
    if (!vraag) return;
  }
  const { stappen, kern, lijst } = ingebed ?? { stappen: $('dossier-stappen'), kern: $('dossier-kern'), lijst: $('dossier-lijst') };
  const E = k => veld('ceo-elastic', k);

  // Een stap in "Zo is dit dossier gemaakt": titel, wat er gevraagd wordt, en na afloop de uitkomst en de duur.
  function stap(titel, wat) {
    const uit = el('span', 'uitkomst', 'bezig…');
    const li = el('li', 'bezig', el('strong', null, titel), ' ', el('span', 'wat', wat), el('br'), uit);
    stappen.append(li);
    const t0 = performance.now();
    const klaar = (tekst, soort = 'ok') => { li.className = soort; uit.textContent = `${tekst} (${nl(Math.round(performance.now() - t0))} ms)`; };
    return { klaar, fout: e => klaar(`mislukt: ${e.message}`, 'fout'), niets: tekst => klaar(tekst, 'niets') };
  }

  // ---- stap 1: wat is het? De vraag in de kennisregistratie, en wat op dezelfde plek ligt hoort bij elkaar.
  const s1 = stap('1. Wat is het?', rmAnker ? `rijksmonument ${rmAnker} opzoeken in de kennisregistratie (Elastic Erfgoed-ceo)` : `“${vraag}” zoeken in de kennisregistratie (Elastic Erfgoed-ceo, alle soorten objecten)`);
  let r1;
  try {
    r1 = rmAnker ? { d: await elastic('Overzicht 1: het monument in de kennisregistratie', bron('erfgoed').pad, { size: 5, track_total_hits: true, query: { term: { [E('rijksmonumentnummer')]: rmAnker } } }), trap: { label: 'op rijksmonumentnummer' } }
      : await zoekSoepel(bron('erfgoed'), vraag, { size: 40, naam: 'Dossier 1: kennisregistratie' });
  } catch (e) { s1.fout(e); return; }
  const naarObject = h => {
    const s = h._source, k = bron('erfgoed').kaart(s), g = mapGeometryFor(s);
    // Klasse Rijksmonument zonder de juridische status "rijksmonument" is geen rijksmonument (zie IS_RM in bronnen.js).
    const kl = (eerste(s, E('klasse')) ?? '').split('#').pop();
    const klasse = kl === 'Rijksmonument' && k.status !== 'rijksmonument' ? `geen rijksmonument (status: ${k.status ?? 'onbekend'})` : KLASSE[kl] ?? 'object';
    return { uri: s['@id'], klasse, nummer: eerste(s, E('cultuurhistorischObjectnummer')), rm: k.rm,
      naam: eerste(s, E('naam')) ?? eerste(s, E('locatienaam')), plaats: eerste(s, E('woonplaatsnaam')), gemeente: eerste(s, E('gemeente')),
      tekst: eerste(s, E('omschrijving')) ?? eerste(s, E('overigeOmschrijving')), punt: g?.point, geom: g };
  };
  const objecten = r1.d.hits.hits.map(naarObject).filter(o => o.naam !== '-' || o.tekst);
  if (!objecten.length) { s1.niets('niets gevonden in de kennisregistratie; probeer een andere naam, of kijk per bron'); kern.append(el('p', null, link(`#zoek=${encodeURIComponent(vraag)}`, 'Zoek deze vraag per bron →'))); return; }
  const anker = objecten.find(o => o.punt) ?? objecten[0];
  const benoemd = objecten.find(o => o.naam && o.naam !== '-') ?? anker;
  // Is de beste treffer een rijksmonument, dan is het overzicht van dat monument de plek om te zijn (met kaart).
  if (!ingebed && anker.rm) { location.replace(`#rm=${anker.rm}`); return; }
  const naam = ontleed(benoemd?.naam ?? (rmAnker ? '' : vraag)).woorden.filter(w => !/^huis$/i.test(w)).join(' ');
  s1.klaar(`${r1.d.hits.total.value} treffers (${r1.trap.label}); beste treffer: ${benoemd.naam ?? anker.klasse} (${anker.klasse})`);

  // ---- stap 1b: wat hoort erbij? Dezelfde naam in de buurt, en archeologisch onderzoek op de plek zelf.
  const s1b = stap('1b. Wat hoort erbij?', `de naam “${naam}” binnen 1 km, en archeologie op de plek zelf (binnen 150 m)`);
  const groep = [anker];
  try {
    const pad = bron('erfgoed').pad;
    const [opNaamE, opPlekE] = await Promise.all([
      naam ? elastic('Dossier 1b: kennisregistratie op naam', pad, { size: 40, track_total_hits: true, query: { query_string: { query: `"${naam}"` } } }) : { hits: { hits: [] } },
      anker.punt ? elastic('Dossier 1b: kennisregistratie op de plek', pad, { size: 40, track_total_hits: true, query: vak(anker.punt, 150) }) : { hits: { hits: [] } },
    ]);
    // Zelfde naam telt alleen als het object ook dichtbij ligt; een object zonder ligging kan overal zijn
    // (een "Grote Kerk" in Haarlem kwam anders in het overzicht van Elst).
    const dichtbij = o => (anker.punt ? !!o.punt && afstand(o.punt, anker.punt) <= 1000 : true);
    const erbij = o => { if (!groep.some(x => x.uri === o.uri)) groep.push(o); };
    objecten.filter(o => o.punt && anker.punt && afstand(o.punt, anker.punt) <= 1000).forEach(erbij);
    opNaamE.hits.hits.map(naarObject).filter(dichtbij).forEach(erbij);
    // Op de plek zelf alleen archeologie; andere monumenten in de buurt zijn een eigen dossier.
    opPlekE.hits.hits.map(naarObject).filter(o => /onderzoeksgebied|vondst|grondsporen|archeologisch/.test(o.klasse)).forEach(erbij);
    const tel = {}; for (const o of groep) tel[o.klasse] = (tel[o.klasse] ?? 0) + 1;
    s1b.klaar(`${groep.length} objecten: ${Object.entries(tel).map(([k, n]) => `${n} ${k}`).join(', ')}`);
  } catch (e) { s1b.fout(e); }

  // ---- stap 2: sleutels
  const s2 = stap('2. Sleutels verzamelen', 'rijksmonumentnummers en naam uit stap 1; zaaknummers via SPARQL op rce/cho (ceo:heeftZaak)');
  const rms = [...new Set(groep.map(o => o.rm).filter(Boolean))];
  const plaats = groep.map(o => o.plaats).find(Boolean);
  let zaken = [];
  try {
    const rijen = await sparql('Dossier 2: zaaknummers', 'rce/cho', `PREFIX ceo: <https://linkeddata.cultureelerfgoed.nl/def/ceo#>
SELECT DISTINCT ?obj ?zaak WHERE { VALUES ?obj { ${groep.slice(0, 40).map(o => `<${o.uri}>`).join(' ')} }
  ?obj ?p ?kennis . ?kennis ceo:heeftZaak ?z . ?z ?q ?zaak . FILTER(isLiteral(?zaak)) }`);
    zaken = [...new Set(rijen.map(r => r.zaak).filter(z => /^\d{10}$/.test(z)))];
    for (const r of rijen) { const o = groep.find(x => x.uri === r.obj); if (o && /^\d{10}$/.test(r.zaak)) (o.zaken ??= []).push(r.zaak); }
    s2.klaar(`${rms.length} rijksmonumentnummer(s), ${zaken.length} zaaknummer(s), naam “${naam}”${plaats ? `, plaats ${plaats}` : ''}${anker.punt ? ', ligging' : ', geen ligging'}`);
  } catch (e) { s2.fout(e); }

  // ---- kern: de objecten en de sleutels
  const chips = el('p', 'sleutels', el('strong', null, 'Sleutels: '),
    rms.map(n => el('span', 'chip k-rm', `rijksmonument ${n}`)), zaken.map(z => el('span', 'chip k-zaak', `zaak ${z}`)),
    naam ? el('span', 'chip k-naam', `naam “${naam}”`) : '', anker.punt ? el('span', 'chip k-plek', `ligging ${anker.punt.lat.toFixed(4)}, ${anker.punt.lon.toFixed(4)}`) : '');
  const ol = el('ul', 'objecten');
  for (const o of groep.slice(0, 12)) {
    ol.append(el('li', null, el('strong', null, o.naam && o.naam !== '-' ? o.naam : o.klasse), ` · ${o.klasse} ${o.rm ?? o.nummer ?? ''}${o.plaats ? ` · ${o.plaats}` : ''} · `, link(o.uri, 'LDV'),
      o.rm ? [' · ', link(`#rm=${o.rm}`, 'objectscherm')] : o.punt ? [' · ', link(`#plek=${o.punt.lat.toFixed(5)},${o.punt.lon.toFixed(5)}`, 'kaart en kaartlagen')] : '',
      (o.zaken ?? []).map(z => el('span', 'chip k-zaak', `zaak ${z}`)), o.tekst ? el('div', 'bronregel', kort(o.tekst.replace(/\s+/g, ' '), 260)) : ''));
  }
  kern.append(el('h2', null, ingebed ? 'Wat hoort erbij' : benoemd?.naam ?? vraag), el('p', 'bronregel', `${groep.length} objecten in de kennisregistratie${plaats ? `, ${plaats}` : ''}${groep.find(o => o.gemeente) ? ` (gemeente ${groep.find(o => o.gemeente).gemeente})` : ''}. `, link(`#zoek=${encodeURIComponent(vraag)}`, 'Dezelfde vraag per bron →')), chips, ol);

  // ---- stap 3: met elke sleutel de bronnen bevragen. Eén onderdeel per document; "via" zegt met welke sleutel(s).
  const delen = new Map();
  // Zelfde document = zelfde id (catalogusnummer), of dezelfde titel en hetzelfde jaar (de catalogus heeft soms twee
  // records voor één rapport).
  const opTitel = new Map();
  const voegToe = (id, basis, via) => {
    const sleutel = basis.jaar && basis.titel ? `${basis.jaar}|${basis.titel.toLowerCase().replace(/[^a-z0-9]+/g, '')}` : null;
    if (!delen.has(id) && sleutel && opTitel.has(sleutel)) id = opTitel.get(sleutel);
    const d = delen.get(id) ?? { ...basis, via: new Set(), ook: new Set(), bronnen: new Set() };
    d.via.add(via); d.bronnen.add(basis.bron); delen.set(id, d);
    // Staat een rapport in AKB én bibliotheek, dan is de AKB de hoofdregel (die heeft de DANS-DOI).
    if (basis.doi) d.doi = basis.doi;
    if (basis.bron === 'AKB' && d.bron !== 'AKB') Object.assign(d, { bron: 'AKB', kleur: basis.kleur, link: basis.link, sub: basis.sub, soort: 'rapport' });
    if (sleutel && !opTitel.has(sleutel)) opTitel.set(sleutel, id);
    return d;
  };
  const frase = `"${naam}"`;
  // Zoeken op de naam als hele zin, en altijd met een plaats of gemeente van het object erbij: namen als
  // "St. Hubertuskerk" of "Grote Kerk" komen in het hele land voor. Zonder bekende plaats alleen de naam.
  const plaatsen = [...new Set(groep.flatMap(o => [o.plaats, o.gemeente]).filter(Boolean))].slice(0, 6);
  const waar = plaatsen.length ? ` AND (${plaatsen.map(x => `"${x}"`).join(' OR ')})` : '';
  // De plaats telt alleen in het plaatsveld van de bron: "Elst" is ook een achternaam (een boek over de Grote Kerk in
  // Haarlem van een auteur Van der Elst kwam anders mee).
  const PLAATSVELD = {
    akb: [veld('akb-elastic', 'plaats')], bib: [veld('bibliotheek-elastic', 'plaats')],
    mon: ['gemeente', 'kern', 'gemeenteInBoek'].map(k => veld('monumenten-in-nederland', k)),
    bone: ['plaats', 'gemeente'].map(k => veld('boneinfo-elastic', k)), radar: [veld('radar-elastic', 'plaats')],
    beeld: ['plaats', 'woonplaats'].map(k => veld('afbeeldingen-elastic', k)),
  };
  async function opNaam(b, label) {
    if (!naam) return { hits: [], hoe: '', totaal: 0 }; // een monument zonder naam (alleen een adres): niet op naam zoeken
    const velden = PLAATSVELD[b.key];
    const must = [{ query_string: { query: velden || !plaatsen.length ? frase : `${frase}${waar}` } }];
    if (velden && plaatsen.length) must.push({ bool: { should: velden.flatMap(f => plaatsen.map(x => ({ match_phrase: { [f]: x } }))), minimum_should_match: 1 } });
    const d = await elastic(`${label}: naam${plaatsen.length ? ' en plaats' : ''}`, b.pad, { size: 25, track_total_hits: true, query: { bool: { must, filter: b.filter ? [b.filter] : [] } } });
    return { hits: d.hits.hits, hoe: `naam “${naam}”${plaatsen.length ? ` in ${plaatsen.slice(0, 2).join(' of ')}` : ''}`, totaal: d.hits.total.value };
  }
  const opTerm = async (b, label, f, waarden) => (waarden.length ? (await elastic(label, b.pad, { size: 50, track_total_hits: true, query: { terms: { [f]: waarden } } })).hits.hits : []);
  const opPlek = async (b, label, m) => (anker.punt ? (await elastic(label, b.pad, { size: 25, track_total_hits: true, query: vak(anker.punt, m) })).hits.hits : []);
  const jaarVan = (s, def) => Number(String(eerste(s, veld(def, 'jaar')) ?? eerste(s, veld(def, 'publicatiejaar')) ?? '').slice(0, 4)) || null;

  async function bronStap(titel, wat, werk) {
    const s = stap(titel, wat);
    try { const n = await werk(); n ? s.klaar(typeof n === 'string' ? n : `${n} gevonden`) : s.niets('niets gevonden'); } catch (e) { s.fout(e); }
  }

  await Promise.all([
    bronStap('3a. Archeologische rapporten (AKB)', 'via zaaknummer, via naam, en binnen 500 m', async () => {
      const b = bron('akb'), A = k => veld('akb-elastic', k);
      const zet = (h, via) => { const k = b.kaart(h._source); voegToe(`akb:${eerste(h._source, A('akbNummer')) ?? h._id}`, { soort: 'rapport', bron: 'AKB', kleur: b.kleur, jaar: jaarVan(h._source, 'akb-elastic'), titel: k.titel, sub: k.sub, link: k.link, doi: k.doi }, via); };
      const [z, n, p] = await Promise.all([opTerm(b, 'Dossier 3a: AKB op zaaknummer', A('zaakidentificatie'), zaken), opNaam(b, 'Dossier 3a: AKB'), opPlek(b, 'Dossier 3a: AKB binnen 500 m', 500)]);
      for (const h of z) zet(h, `zaaknummer ${get(h._source, A('zaakidentificatie')).find(x => zaken.includes(x)) ?? ''}`);
      for (const h of n.hits) zet(h, n.hoe);
      for (const h of p) zet(h, 'binnen 500 m');
      return `${z.length} via zaaknummer, ${n.hits.length} via naam, ${p.length} binnen 500 m`;
    }),
    bronStap('3b. Bibliotheek', 'via rijksmonumentnummer en via naam; een rapport dat ook in de AKB staat (zelfde catalogusnummer) wordt één regel', async () => {
      const b = bron('bib'), B = k => veld('bibliotheek-elastic', k);
      const [r, n] = await Promise.all([opTerm(b, 'Dossier 3b: bibliotheek op monumentnummer', B('rijksmonumentnummer'), rms), opNaam(b, 'Dossier 3b: bibliotheek')]);
      const zet = (h, via) => { const k = b.kaart(h._source), nr = eerste(h._source, B('catalogusnummer')); const d = voegToe(`akb:${nr}`, { soort: eerste(h._source, B('soort')) ?? 'boek', bron: 'Bibliotheek', kleur: b.kleur, jaar: jaarVan(h._source, 'bibliotheek-elastic'), titel: k.titel, sub: k.sub, link: k.link }, via); d.catalogus = nr; };
      for (const h of r) zet(h, `rijksmonumentnummer ${get(h._source, B('rijksmonumentnummer')).find(x => rms.includes(x)) ?? ''}`);
      for (const h of n.hits) zet(h, n.hoe);
      return `${r.length} via monumentnummer, ${n.hits.length} via naam`;
    }),
    bronStap('3c. Monumenten in Nederland', 'via rijksmonumentnummer en via naam', async () => {
      const b = bron('mon'), M = k => veld('monumenten-in-nederland', k);
      const [r, n] = await Promise.all([opTerm(b, 'Dossier 3c: MiN op monumentnummer', M('rijksmonumentnummer'), rms), opNaam(b, 'Dossier 3c: MiN')]);
      const zet = (h, via) => { const k = b.kaart(h._source); voegToe(`mon:${h._id}`, { soort: 'boekpassage', bron: 'Monumenten in Nederland', kleur: b.kleur, jaar: null, titel: k.titel, sub: k.sub, tekst: k.tekst, link: k.link }, via); };
      for (const h of r) zet(h, 'rijksmonumentnummer'); for (const h of n.hits) zet(h, n.hoe);
      return r.length + n.hits.length;
    }),
    bronStap('3d. Dier- en plantenresten', 'BoneInfo en RADAR: binnen 500 m, en via naam', async () => {
      let tel = 0;
      for (const key of ['bone', 'radar']) {
        const b = bron(key); const [p, n] = await Promise.all([opPlek(b, `Dossier 3d: ${b.naam} binnen 500 m`, 500), opNaam(b, `Dossier 3d: ${b.naam}`)]);
        const zet = (h, via) => { const k = b.kaart(h._source); voegToe(`${key}:${h._id}`, { soort: b.naam.toLowerCase(), bron: b.dienst, kleur: b.kleur, jaar: jaarVan(h._source, `${b.dienst.toLowerCase()}-elastic`), titel: k.titel, sub: k.sub, tekst: k.tekst, link: k.link }, via); tel++; };
        for (const h of p) zet(h, 'binnen 500 m'); for (const h of n.hits) zet(h, n.hoe);
      }
      return tel;
    }),
    ingebed ? null : bronStap('3e. Rijkscollectie', 'via naam (de Rijkscollectie hangt niet aan de kennisregistratie; het is een eigen zoekbron)', async () => {
      const b = bron('rk'); const n = await opNaam(b, 'Dossier 3e: Rijkscollectie');
      const extra = n.hits.length ? await b.aanvullen(n.hits, elastic).catch(() => new Map()) : new Map();
      for (const h of n.hits) { const k = b.kaart(h._source, extra); voegToe(`rk:${h._id}`, { soort: 'kunstwerk', bron: 'Rijkscollectie', kleur: b.kleur, jaar: Number(String(eerste(h._source, 'https://schema org/temporal') ?? '').slice(0, 4)) || null, titel: k.titel, sub: k.sub, link: k.link, beeld: k.beeld }, n.hoe); }
      return n.hits.length;
    }),
    ingebed ? null : bronStap('3f. Beeldbank', 'via rijksmonumentnummer (SPARQL op rce/afbeeldingen)', async () => {
      if (!rms.length) {
        // Geen rijksmonument: op naam en plaats via de zoekdienst Afbeeldingen.
        const b = bron('beeld'); const n = await opNaam(b, 'Dossier 3f: beeldbank');
        for (const h of n.hits) { const k = b.kaart(h._source); voegToe(`foto:${h._id}`, { soort: 'beeld', bron: 'Beeldbank', kleur: b.kleur, jaar: Number(eerste(h._source, veld('afbeeldingen-elastic', 'jaar'))) || null, titel: k.titel, link: k.link, beeld: k.beeld }, n.hoe); }
        return n.hits.length ? `${n.totaal} op ${n.hoe}` : 'geen rijksmonument in dit dossier, en niets op naam';
      }
      const pad = `VALUES ?nr { ${rms.map(n => `"${n}"`).join(' ')} } ?id sdo:propertyID "rijksmonumentnummer" ; sdo:value ?nr . ?m sdo:identifier ?id . ?w sdo:about ?m .`;
      const [[t], rijen] = await Promise.all([
        sparql('Dossier 3f: beeldbank, aantal', 'rce/afbeeldingen', `PREFIX sdo: <https://schema.org/>\nSELECT (COUNT(DISTINCT ?w) AS ?n) WHERE { ${pad} }`),
        sparql('Dossier 3f: beeldbank, beelden', 'rce/afbeeldingen', `PREFIX sdo: <https://schema.org/>\nSELECT ?w ?nr ?naam ?thumb ?datum ?url WHERE { { SELECT DISTINCT ?w ?nr ?thumb WHERE { ${pad} ?w sdo:image/sdo:thumbnailUrl ?thumb } LIMIT 30 } OPTIONAL { ?w sdo:name ?naam } OPTIONAL { ?w sdo:dateCreated ?datum } OPTIONAL { ?w sdo:url ?url } }`)]);
      for (const r of rijen) voegToe(`foto:${r.w}`, { soort: 'beeld', bron: 'Beeldbank', kleur: '#2c3e50', jaar: Number((/^(1[5-9]\d\d|20\d\d)/.exec(r.datum ?? '') ?? [])[1]) || null, titel: r.naam ?? 'beeld', link: r.url, beeld: r.thumb }, `rijksmonumentnummer ${r.nr}`);
      return `${nl(t?.n ?? 0)} beelden bij ${rms.length} monument(en); ${new Set(rijen.map(r => r.w)).size} getoond`;
    }),
    ingebed ? null : bronStap('3g. Gemeente door de tijd', 'de ligging in de gemeentegrenzen van 1812 tot nu (Virtuoso, rce/gemeentegeschiedenis)', async () => {
      if (!anker.punt) return 'geen ligging bekend';
      const { grenzen, keten } = await puntDoorDeTijd(anker.punt.lat, anker.punt.lon);
      const schoon = n => String(n).replace(/\s*\[[^\]]+\]$/, '');
      const eerstePer = new Map(); for (const g of grenzen) if (!eerstePer.has(schoon(g.naam))) eerstePer.set(schoon(g.naam), g.jaar);
      for (const [gem, j] of eerstePer) voegToe(`gem:${gem}`, { soort: 'gemeente', bron: 'Gemeentegeschiedenis', kleur: '#154273', jaar: Number(j), titel: `Ligt in gemeente ${gem}`, sub: `grens vanaf ${j}`, link: `#zoek=${encodeURIComponent(`gemeente ${gem}`)}` }, 'ligging');
      for (const r of keten.filter(x => !eerstePer.has(schoon(x.naarNaam)))) voegToe(`gem:${schoon(r.naarNaam)}`, { soort: 'gemeente', bron: 'Gemeentegeschiedenis', kleur: '#154273', jaar: Number((r.datum ?? '').slice(0, 4)) || null, titel: `Gemeente ${schoon(r.vanNaam)} gaat op in ${schoon(r.naarNaam)}`, link: `#zoek=${encodeURIComponent(`gemeente ${schoon(r.naarNaam)}`)}` }, 'ligging');
      return [...eerstePer.keys()].join(' → ') || 'het punt valt in geen grens';
    }),
  ]);

  // ---- stap 4: op volgorde van tijd
  const s4 = stap('4. Samenvoegen', 'dubbelen worden één regel; alles op volgorde van tijd');
  const alle = [...delen.values()];
  const metJaar = alle.filter(d => d.jaar).sort((a, b) => a.jaar - b.jaar), zonder = alle.filter(d => !d.jaar);
  const meerBronnen = alle.filter(d => d.bronnen.size > 1).length, meerSleutels = alle.filter(d => d.via.size > 1).length;
  s4.klaar(`${alle.length} onderdelen uit ${new Set(alle.map(d => d.bron)).size} bronnen; ${meerBronnen} in AKB én bibliotheek, ${meerSleutels} via meer dan één sleutel gevonden`);

  const regel = d => {
    const li = el('li', 'deel');
    li.style.setProperty('--kleur', d.kleur);
    if (d.beeld) { const img = el('img', 'duim'); img.src = d.beeld; img.alt = ''; img.loading = 'lazy'; li.append(img); }
    li.append(el('span', 'jaar', d.jaar ?? ''), el('span', 'bronlabel', d.bron), ' ', link(d.link, kort(d.titel ?? '(zonder titel)', 150)),
      d.sub ? el('div', 'bronregel', d.sub) : '', d.tekst ? el('div', 'bronregel', kort(d.tekst, 240)) : '',
      el('div', 'via', 'gevonden via: ', [...d.via].map(v => el('span', `chip ${/zaak/.test(v) ? 'k-zaak' : /monument/.test(v) ? 'k-rm' : /naam/.test(v) ? 'k-naam' : 'k-plek'}`, v)), [...d.bronnen].filter(b => b !== d.bron).map(b => el('span', 'chip k-ook', `staat ook in: ${b}${b === 'Bibliotheek' && d.catalogus ? ` (catalogusnummer ${d.catalogus})` : ''}`))));
    if (d.doi) { const k = el('button', 'dansknop', 'open het rapport (DANS)'); k.type = 'button'; k.addEventListener('click', () => openDans(d.doi, naam, d.titel)); li.append(k); }
    return li;
  };
  if (metJaar.length) lijst.append(el('h2', null, `Door de tijd (${metJaar.length})`), el('ul', 'delen', metJaar.map(regel)));
  if (!alle.length) lijst.append(el('p', 'leeg', 'Niets gevonden in de andere bronnen.'));
  if (zonder.length) lijst.append(el('h2', null, `Zonder jaartal (${zonder.length})`), el('ul', 'delen', zonder.map(regel)));
}

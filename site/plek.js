// Het overzicht van één plek of object: alles wat de bronnen erover weten, met bij elk onderdeel HOE het gevonden is.
// Dit is de logica, zonder pagina (geen DOM): de website (dossier.js) en de API (/api/plek, plek-api.js) gebruiken
// dezelfde functie. De stappen:
//   1. de vraag zoeken in de kennisregistratie (alle soorten objecten) en de objecten op dezelfde plek bij elkaar nemen;
//   2. sleutels verzamelen: rijksmonumentnummers, zaaknummers (SPARQL op rce/cho), de naam en de ligging;
//   3. met elke sleutel de andere bronnen bevragen; wat via meer sleutels of in meer bronnen gevonden wordt, is één regel;
//      van een rapport met een zaaknummer ook de vondsten en grondsporen van dat onderzoek (stap 3h);
//   4. alles op volgorde van tijd.
import { elastic, sparql } from './api.js';
import { BRONNEN, WKT, eerste, get } from './bronnen.js';
import { zoekSoepel, ontleed } from './zoek.js';
import { mapGeometryFor } from './geo.js';
import { puntDoorDeTijd } from './tijd.js';

const nl = n => Number(n).toLocaleString('nl-NL');
const bron = key => BRONNEN.find(b => b.key === key);
const veld = (def, k) => `https://linkeddata cultureelerfgoed nl/def/${def}#${k}`;
const KLASSE = { Rijksmonument: 'rijksmonument', ArcheologischOnderzoeksgebied: 'onderzoeksgebied', Vondstlocatie: 'vondstlocatie', Vondsten: 'vondsten', Grondsporen: 'grondsporen', ArcheologischTerrein: 'archeologisch terrein', ArcheologischComplex: 'archeologisch complex', Gezicht: 'gezicht', Werelderfgoed: 'werelderfgoed', Complex: 'complex' };
const afstand = (a, b) => { const k = Math.cos(a.lat * Math.PI / 180); return Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * k); };
const vak = (p, m) => { const dy = m / 111320, dx = dy / Math.cos(p.lat * Math.PI / 180); return { geo_shape: { [WKT]: { shape: { type: 'envelope', coordinates: [[p.lon - dx, p.lat + dy], [p.lon + dx, p.lat - dy]] }, relation: 'intersects' } } }; };

// vraag: een naam ("Huis de Groote Scheere"), 'rm:<rijksmonumentnummer>', of 'punt:<breedte>,<lengte>[,<straal in m>]'
// (alles wat binnen die straal ligt; standaard 50 m).
// opties:
//   zonder    bronnen die worden overgeslagen: 'rk' (Rijkscollectie), 'beeld' (beeldbank), 'gemeente' (gemeente door de
//             tijd). Het objectscherm heeft daar eigen blokken voor; de API zonder inlog slaat de interne Rijkscollectie over.
//   stap      (titel, wat) => { klaar(tekst, soort), fout(e), niets(tekst) }: de pagina toont zo de voortgang.
//   naStap1   (anker) => true om te stoppen: de pagina springt bij een rijksmonument naar het objectscherm.
//   opKern    (kern) => ...: aangeroepen zodra de objecten en de sleutels bekend zijn (vóór stap 3).
// Geeft { gevonden, gestopt, stappen, ... } terug; zie het einde van de functie.
export async function maakOverzicht(vraag, opties = {}) {
  const sla = new Set(opties.zonder ?? []);
  const rmAnker = /^rm:(\d+)$/.exec(vraag)?.[1];
  const pm = /^punt:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+))?$/.exec(vraag);
  const opPunt = pm ? { lat: Number(pm[1]), lon: Number(pm[2]), straal: Math.max(1, Math.min(Number(pm[3]) || 50, 500)) } : null;
  const E = k => veld('ceo-elastic', k);
  const stappen = [];
  // Een stap: titel, wat er gevraagd wordt, en na afloop de uitkomst en de duur. De pagina krijgt elke stap ook te zien.
  function stap(titel, wat) {
    const ui = opties.stap?.(titel, wat), t0 = performance.now();
    const rec = { stap: titel, vraag: wat, status: 'bezig', uitkomst: null, ms: null };
    stappen.push(rec);
    const zet = (status, tekst) => { rec.status = status; rec.uitkomst = tekst; rec.ms = Math.round(performance.now() - t0); };
    return {
      klaar: (tekst, soort = 'ok') => { zet(soort, tekst); ui?.klaar(tekst, soort); },
      fout: e => { zet('fout', `mislukt: ${e.message}`); ui?.fout(e); },
      niets: tekst => { zet('niets', tekst); ui?.niets(tekst); },
    };
  }

  // ---- stap 1: wat is het? De vraag in de kennisregistratie, en wat op dezelfde plek ligt hoort bij elkaar.
  const s1 = stap('1. Wat is het?', rmAnker ? `rijksmonument ${rmAnker} opzoeken in de kennisregistratie (Elastic Erfgoed-ceo)` : opPunt ? `alles binnen ${opPunt.straal} m van ${opPunt.lat}, ${opPunt.lon} in de kennisregistratie (Elastic Erfgoed-ceo, alle soorten objecten)` : `“${vraag}” zoeken in de kennisregistratie (Elastic Erfgoed-ceo, alle soorten objecten)`);
  let r1;
  try {
    r1 = rmAnker ? { d: await elastic('Overzicht 1: het monument in de kennisregistratie', bron('erfgoed').pad, { size: 5, track_total_hits: true, query: { term: { [E('rijksmonumentnummer')]: rmAnker } } }), trap: { label: 'op rijksmonumentnummer' } }
      : opPunt ? { d: await elastic('Overzicht 1: kennisregistratie op het punt', bron('erfgoed').pad, { size: 40, track_total_hits: true, query: vak(opPunt, opPunt.straal) }), trap: { label: `binnen ${opPunt.straal} m van het punt` } }
      : await zoekSoepel(bron('erfgoed'), vraag, { size: 40, naam: 'Dossier 1: kennisregistratie' });
  } catch (e) { s1.fout(e); return { gevonden: false, fout: e.message, stappen }; }
  const naarObject = h => {
    const s = h._source, k = bron('erfgoed').kaart(s), g = mapGeometryFor(s);
    // Klasse Rijksmonument zonder de juridische status "rijksmonument" is geen rijksmonument (zie IS_RM in bronnen.js).
    const kl = (eerste(s, E('klasse')) ?? '').split('#').pop();
    const klasse = kl === 'Rijksmonument' && k.status !== 'rijksmonument' ? `geen rijksmonument (status: ${k.status ?? 'onbekend'})` : KLASSE[kl] ?? 'object';
    return { uri: s['@id'], klasse, nummer: eerste(s, E('cultuurhistorischObjectnummer')), rm: k.rm, verwijzingen: k.verwijzingen,
      naam: eerste(s, E('naam')) ?? eerste(s, E('locatienaam')), plaats: eerste(s, E('woonplaatsnaam')), gemeente: eerste(s, E('gemeente')),
      tekst: eerste(s, E('omschrijving')) ?? eerste(s, E('overigeOmschrijving')), punt: g?.point, geom: g };
  };
  const objecten = r1.d.hits.hits.map(naarObject).filter(o => o.naam !== '-' || o.tekst);
  // Bij een punt: het dichtstbijzijnde object eerst (een object zonder eigen ligging achteraan).
  if (opPunt) { const ver = o => (o.punt ? afstand(o.punt, opPunt) : Infinity); objecten.sort((a, b) => ver(a) - ver(b)); }
  if (!objecten.length) { s1.niets('niets gevonden in de kennisregistratie; probeer een andere naam, of kijk per bron'); return { gevonden: false, stappen }; }
  const anker = objecten.find(o => o.punt) ?? objecten[0];
  const benoemd = objecten.find(o => o.naam && o.naam !== '-') ?? anker;
  // Is de beste treffer een rijksmonument, dan is het overzicht van dat monument de plek om te zijn (met kaart).
  if (opties.naStap1?.(anker)) return { gevonden: true, gestopt: true, anker, stappen };
  const naam = ontleed(benoemd?.naam ?? (rmAnker || opPunt ? '' : vraag)).woorden.filter(w => !/^huis$/i.test(w)).join(' ');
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
    // Bij een punt hoort alles erbij wat op het punt ligt (ook een groot gebied waarvan het midden ver weg is).
    objecten.filter(o => opPunt || (o.punt && anker.punt && afstand(o.punt, anker.punt) <= 1000)).forEach(erbij);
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

  // Zoeken op de naam als hele zin, en altijd met een plaats of gemeente van het object erbij: namen als
  // "St. Hubertuskerk" of "Grote Kerk" komen in het hele land voor. Zonder bekende plaats alleen de naam.
  const plaatsen = [...new Set(groep.flatMap(o => [o.plaats, o.gemeente]).filter(Boolean))].slice(0, 6);
  opties.opKern?.({ vraag, rmAnker, opPunt, anker, benoemd, naam, plaats, plaatsen, groep, rms, zaken });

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

  // ---- stap 3h: de vondsten bij het onderzoek. Een rapport met een zaaknummer hoort bij het onderzoeksgebied met
  // datzelfde zaaknummer in de kennisregistratie (ceo:heeftZaak); daaraan hangen de vondstlocaties, en daaraan de
  // vondsten en grondsporen (uit Archis). Het zaaknummer is de enige harde sleutel tussen rapport en vondst: gemeten op
  // 7 december hebben 10.645 van de 46.449 rapporten er een, 6.624 delen het met een onderzoeksgebied, 2.578 met een
  // onderzoeksgebied dat vondstlocaties heeft. Loopt na stap 3a (de rapporten), naast de andere bronnen.
  const onderzoeken = [];
  async function vondstenBijOnderzoek() {
    const s = stap('3h. Vondsten bij het onderzoek', 'rapport → zaaknummer → onderzoeksgebied → vondstlocatie → vondsten en grondsporen (SPARQL op rce/cho)');
    const rapporten = [...delen.values()].filter(d => d.zaken?.size);
    const nummers = [...new Set(rapporten.flatMap(d => [...d.zaken]))].slice(0, 40);
    if (!nummers.length) { s.niets('geen rapport met een zaaknummer'); return; }
    try {
      const rijen = await sparql('Dossier 3h: vondsten bij het onderzoek', 'rce/cho', `PREFIX ceo: <https://linkeddata.cultureelerfgoed.nl/def/ceo#>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
SELECT ?zaak ?og ?vl ?ding ?soort ?aantal ?type ?materiaal ?van ?tot WHERE {
  VALUES ?zaak { ${nummers.map(n => `"${n}"`).join(' ')} }
  ?z ?q ?zaak . ?k ceo:heeftZaak ?z . ?og ceo:heeftKennisregistratie ?k ; a ceo:ArcheologischOnderzoeksgebied .
  OPTIONAL { ?og ceo:bevatObject ?vl . ?vl a ceo:Vondstlocatie .
    OPTIONAL { ?vl ceo:bevatObject ?ding . ?ding a ?soort . FILTER(?soort IN (ceo:Vondsten, ceo:Grondsporen))
      OPTIONAL { ?ding ceo:aantalVondsten|ceo:aantalGrondsporen ?aantal }
      OPTIONAL { ?ding ceo:heeftType/ceo:heeftTypeNaam/skos:prefLabel ?type FILTER(LANG(?type) = "nl") }
      OPTIONAL { ?ding ceo:heeftMateriaal/ceo:heeftMateriaalNaam/skos:prefLabel ?materiaal FILTER(LANG(?materiaal) = "nl") }
      OPTIONAL { ?ding ceo:heeftGebeurtenis/ceo:heeftDatering ?d .
        OPTIONAL { ?d ceo:heeftBeginDatering/ceo:heeftPeriode/skos:prefLabel ?van FILTER(LANG(?van) = "nl") }
        OPTIONAL { ?d ceo:heeftEindDatering/ceo:heeftPeriode/skos:prefLabel ?tot FILTER(LANG(?tot) = "nl") } }
    } }
} LIMIT 3000`);
      // Eén onderzoek per zaaknummer en onderzoeksgebied; een vondst of grondspoor telt één keer (een begrip met twee
      // labels geeft twee rijen).
      const per = new Map();
      for (const r of rijen) {
        const sleutel = `${r.zaak}|${r.og}`;
        if (!per.has(sleutel)) per.set(sleutel, { zaak: r.zaak, onderzoeksgebied: { uri: r.og, nummer: r.og.split('/').pop() }, locaties: new Set(), dingen: new Map() });
        const o = per.get(sleutel);
        if (r.vl) o.locaties.add(r.vl);
        if (r.ding && !o.dingen.has(r.ding)) o.dingen.set(r.ding, { soort: /Vondsten$/.test(r.soort) ? 'vondst' : 'grondspoor', uri: r.ding, type: r.type ?? null, materiaal: r.materiaal ?? null,
          aantal: r.aantal == null ? null : Number(r.aantal), periode: r.van && r.tot && r.van !== r.tot ? `${r.van} tot ${r.tot}` : r.van ?? r.tot ?? null });
      }
      for (const o of per.values()) {
        const dingen = [...o.dingen.values()];
        onderzoeken.push({ zaak: o.zaak, onderzoeksgebied: o.onderzoeksgebied, vondstlocaties: [...o.locaties],
          rapporten: rapporten.filter(d => d.zaken.has(o.zaak)).map(d => ({ titel: d.titel, jaar: d.jaar, link: d.link, doi: d.doi })),
          vondsten: dingen.filter(x => x.soort === 'vondst'), grondsporen: dingen.filter(x => x.soort === 'grondspoor') });
      }
      // Met vondstlocaties eerst, daarbinnen het nieuwste rapport eerst.
      onderzoeken.sort((a, b) => (b.vondstlocaties.length > 0) - (a.vondstlocaties.length > 0) || (b.rapporten[0]?.jaar ?? 0) - (a.rapporten[0]?.jaar ?? 0));
      const met = onderzoeken.filter(o => o.vondstlocaties.length);
      const tel = k => met.reduce((n, o) => n + o[k].length, 0);
      if (!onderzoeken.length) s.niets(`${nummers.length} zaaknummer(s) bij de rapporten; geen daarvan hoort bij een onderzoeksgebied in de kennisregistratie`);
      else if (!met.length) s.niets(`${onderzoeken.length} onderzoeksgebied(en) via ${nummers.length} zaaknummer(s); geen daarvan heeft vondstlocaties`);
      else s.klaar(`${nummers.length} zaaknummer(s) bij de rapporten → ${onderzoeken.length} onderzoeksgebied(en), ${met.length} met vondsten: ${tel('vondstlocaties')} vondstlocatie(s), ${tel('vondsten')} soorten vondsten, ${tel('grondsporen')} soorten grondsporen`);
    } catch (e) { s.fout(e); }
  }

  await Promise.all([
    bronStap('3a. Archeologische rapporten (AKB)', 'via zaaknummer, via naam, en binnen 500 m', async () => {
      const b = bron('akb'), A = k => veld('akb-elastic', k);
      // De zaaknummers van het rapport zelf gaan mee: daarmee zoekt stap 3h het onderzoek en de vondsten erbij.
      const zet = (h, via) => {
        const k = b.kaart(h._source);
        const d = voegToe(`akb:${eerste(h._source, A('akbNummer')) ?? h._id}`, { soort: 'rapport', bron: 'AKB', kleur: b.kleur, jaar: jaarVan(h._source, 'akb-elastic'), titel: k.titel, sub: k.sub, link: k.link, doi: k.doi }, via);
        for (const z of get(h._source, A('zaakidentificatie'))) if (/^\d{10}$/.test(z)) (d.zaken ??= new Set()).add(z);
      };
      const [z, n, p] = await Promise.all([opTerm(b, 'Dossier 3a: AKB op zaaknummer', A('zaakidentificatie'), zaken), opNaam(b, 'Dossier 3a: AKB'), opPlek(b, 'Dossier 3a: AKB binnen 500 m', 500)]);
      for (const h of z) zet(h, `zaaknummer ${get(h._source, A('zaakidentificatie')).find(x => zaken.includes(x)) ?? ''}`);
      for (const h of n.hits) zet(h, n.hoe);
      for (const h of p) zet(h, 'binnen 500 m');
      return `${z.length} via zaaknummer, ${n.hits.length} via naam, ${p.length} binnen 500 m`;
    }).then(vondstenBijOnderzoek),
    bronStap('3b. Bibliotheek', 'via rijksmonumentnummer en via naam; een rapport dat ook in de AKB staat (zelfde catalogusnummer) wordt één regel', async () => {
      const b = bron('bib'), B = k => veld('bibliotheek-elastic', k);
      const [r, n] = await Promise.all([opTerm(b, 'Dossier 3b: bibliotheek op monumentnummer', B('rijksmonumentnummer'), rms), opNaam(b, 'Dossier 3b: bibliotheek')]);
      const zet = (h, via) => { const k = b.kaart(h._source), nr = eerste(h._source, B('catalogusnummer')); const d = voegToe(`akb:${nr}`, { soort: eerste(h._source, B('soort')) ?? 'boek', bron: 'Bibliotheek', kleur: b.kleur, jaar: jaarVan(h._source, 'bibliotheek-elastic'), titel: k.titel, sub: k.sub, link: k.link, vorm: k.vorm }, via); d.catalogus = nr; if (k.vorm?.length && !d.vorm?.length) d.vorm = k.vorm; };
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
    sla.has('rk') ? null : bronStap('3e. Rijkscollectie', 'via naam (de Rijkscollectie hangt niet aan de kennisregistratie; het is een eigen zoekbron)', async () => {
      const b = bron('rk'); const n = await opNaam(b, 'Dossier 3e: Rijkscollectie');
      const extra = n.hits.length ? await b.aanvullen(n.hits, elastic).catch(() => new Map()) : new Map();
      for (const h of n.hits) { const k = b.kaart(h._source, extra); voegToe(`rk:${h._id}`, { soort: 'kunstwerk', bron: 'Rijkscollectie', kleur: b.kleur, jaar: Number(String(eerste(h._source, 'https://schema org/temporal') ?? '').slice(0, 4)) || null, titel: k.titel, sub: k.sub, link: k.link, beeld: k.beeld }, n.hoe); }
      return n.hits.length;
    }),
    sla.has('beeld') ? null : bronStap('3f. Beeldbank', 'via rijksmonumentnummer (SPARQL op rce/afbeeldingen)', async () => {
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
    sla.has('gemeente') ? null : bronStap('3g. Gemeente door de tijd', 'de ligging in de gemeentegrenzen van 1812 tot nu (Virtuoso, rce/gemeentegeschiedenis)', async () => {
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

  return { gevonden: true, vraag, rmAnker, opPunt, anker, benoemd, naam, plaats, plaatsen, groep, rms, zaken, alle, metJaar, zonder, onderzoeken, stappen };
}

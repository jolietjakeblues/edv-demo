// Gebieden: beschermde stads- en dorpsgezichten en werelderfgoed (kern- en bufferzones). Ze staan als object met een
// vlak in de kennisregistratie (Elastic-service Erfgoed-ceo). "Welke monumenten liggen erin" is één ruimtelijke vraag
// met dat vlak. De andere bronnen volgen dezelfde regel als bij zoeken op nummer:
//   bron met een ligging            -> wat in het vlak ligt (geo_shape)
//   bron met rijksmonumentnummers   -> wat hoort bij de rijksmonumenten in het vlak
//   anders                          -> op de naam van het gebied
import { elastic } from './api.js';
import { BRONNEN, eerste, IS_RM } from './bronnen.js';
import { zoekSoepel } from './zoek.js';

const P = 'https://linkeddata cultureelerfgoed nl/def/ceo-elastic#';
const CEO = 'https://linkeddata.cultureelerfgoed.nl/def/ceo#';
const WKT = 'http://www opengis net/ont/geosparql#asWKT', GELEEND = `${P}geleendeGeometrie`;
const KLASSEN = { terms: { [`${P}klasse`]: [`${CEO}Gezicht`, `${CEO}Werelderfgoed`] } };
const erfgoed = () => BRONNEN.find(b => b.key === 'erfgoed');
const nl = n => Number(n).toLocaleString('nl-NL');

function vanBron(src, id) {
  const wereld = eerste(src, `${P}klasse`) === `${CEO}Werelderfgoed`;
  const soort = !wereld ? 'gezicht' : eerste(src, `${P}zone`) === 'bufferzone' ? 'bufferzone' : 'werelderfgoed';
  const nummer = eerste(src, wereld ? `${P}werelderfgoednummer` : `${P}gezichtsnummer`);
  return {
    soort, nummer, naam: eerste(src, `${P}naam`) ?? `zonder naam (${nummer})`, uri: src['@id'] ?? id, code: `${soort}:${nummer}`,
    label: soort === 'gezicht' ? 'beschermd gezicht' : soort === 'bufferzone' ? 'werelderfgoed, bufferzone' : 'werelderfgoed',
  };
}
export const gebiedVanTreffer = src => (/#(Gezicht|Werelderfgoed)$/.test(eerste(src, `${P}klasse`) ?? '') ? vanBron(src) : null);

// Alle gezichten en werelderfgoedzones, zonder hun vlak (490 stuks): voor de keuzelijst en om een naam te herkennen.
let lijst = null;
export function gebiedenLijst() {
  lijst ??= elastic('Lijst van gezichten en werelderfgoed', erfgoed().pad, {
    size: 600, _source: ['@id', `${P}naam`, `${P}klasse`, `${P}gezichtsnummer`, `${P}werelderfgoednummer`, `${P}zone`], query: KLASSEN,
  }).then(d => d.hits.hits.map(h => vanBron(h._source, h._id)).filter(g => g.nummer).sort((a, b) => a.naam.localeCompare(b.naam, 'nl')))
    .catch(e => { lijst = null; throw e; });
  return lijst;
}

// Is de zoekvraag een vraag naar een gebied? "gezicht:1496", "monumenten in stadsgezicht Dordrecht", "werelderfgoed Beemster".
// Een los woord "gezicht" telt alleen vooraan of na "in"/"beschermd" ("Gezicht op Delft" is een schilderij).
const CODE = /^(gezicht|werelderfgoed|bufferzone):(\d{1,9})(?:\s+functie:(.+))?$/i;
const WOORD = /\b(stads-?\s*(?:en|of)\s*-?\s*dorpsgezicht(?:en)?|stadsgezicht(?:en)?|dorpsgezicht(?:en)?|werelderfgoed(?:eren)?|unesco|bufferzone|gezicht(?:en)?)\b/gi;
const STERK = /stadsgezicht|dorpsgezicht|werelderfgoed|unesco/i;
const LOS = /(^|\bin\s+(het\s+)?|\bbeschermde?\s+)gezicht(en)?\b(?!\s+op\b)/i;
const STOP = new Set('welke wat alle alles rijksmonumenten rijksmonument monumenten monument liggen ligt er in het de een binnen beschermd beschermde van kernzone is zijn staan staat toon'.split(' '));
export function leesGebiedsvraag(q) {
  const t = q.trim();
  const c = CODE.exec(t);
  if (c) return { code: `${c[1].toLowerCase()}:${c[2]}`, functie: c[3] ? { label: c[3].trim(), exact: true } : null };
  if (/^["“]/.test(t) || !(STERK.test(t) || LOS.test(t))) return null;
  const soort = /werelderfgoed|unesco|bufferzone/i.test(t) ? 'werelderfgoed' : 'gezicht';
  const naam = t.replace(WOORD, ' ').replace(/[?"“”.,:]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w.toLowerCase())).join(' ');
  return { soort, buffer: /bufferzone/i.test(t), naam };
}

const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// Het gebied bij de vraag: de naam die het best past (precies gelijk eerst, kernzone voor bufferzone, kortste naam).
export function kiesGebied(v, alle) {
  if (v.code) return { gekozen: alle.find(g => g.code === v.code) ?? null, andere: [], functie: v.functie };
  const soorten = v.soort === 'gezicht' ? ['gezicht'] : v.buffer ? ['bufferzone'] : ['werelderfgoed', 'bufferzone'];
  const eigen = alle.filter(g => soorten.includes(g.soort));
  const woorden = norm(v.naam).split(' ').filter(Boolean);
  if (!woorden.length) return { gekozen: null, andere: eigen };
  const past = groep => groep.filter(g => woorden.every(w => norm(g.naam).includes(w)));
  let raak = past(eigen), functie = null, over = woorden;
  if (!raak.length) raak = past(alle);
  // Past de naam niet met alle woorden, dan is een woord misschien een functie: "kerken in stadsgezicht Dordrecht".
  if (!raak.length && woorden.length > 1) {
    for (const w of woorden) {
      const rest = woorden.filter(x => x !== w);
      const r = past(eigen).length ? [] : eigen.filter(g => rest.every(x => norm(g.naam).includes(x)));
      if (r.length) { raak = r; functie = { label: w, exact: false }; over = rest; break; }
    }
  }
  const rang = g => (norm(g.naam) === over.join(' ') ? 0 : 1) * 1000 + (g.soort === 'bufferzone' ? 500 : 0) + g.naam.length;
  raak.sort((a, b) => rang(a) - rang(b));
  return { gekozen: raak[0] ?? null, andere: raak.slice(1), functie };
}

// Het vlak van het gebied ophalen.
export async function laadGebied(g) {
  const d = await elastic(`Het vlak van ${g.label} ${g.naam}`, erfgoed().pad, { size: 1, _source: ['@id', WKT], query: { ids: { values: [g.uri] } } });
  const wkt = eerste(d.hits.hits[0]?._source ?? {}, WKT);
  if (!wkt) throw new Error(`geen vlak gevonden voor ${g.naam}`);
  return { ...g, wkt };
}

const vorm = (g, veld, relation) => ({ geo_shape: { [veld]: { shape: g.wkt, relation } } });
const binnen = g => ({ bool: { should: [vorm(g, WKT, 'within'), vorm(g, GELEEND, 'within')], minimum_should_match: 1 } });
// Rijksmonument = klasse Rijksmonument én juridische status "rijksmonument" (zie IS_RM in bronnen.js). Zonder de
// status tel je ook wat geen rijksmonument (meer) is: stadsgezicht Dordrecht 806 in plaats van het echte aantal.
const RM = IS_RM;
// De hoofdfunctie van een rijksmonument (in de kennisregistratie altijd formeel standpunt). Een gekozen functie
// precies; een getypt woord via de Nederlandse analyse ("kerken" vindt "Kerk").
const HF = `${P}hoofdfunctie`;
const metFunctie = f => (!f ? [] : f.exact ? [{ term: { [`${HF}.keyword`]: f.label } }] : [{ match: { [HF]: { query: f.label, operator: 'and' } } }]);
const rmFilter = (g, f) => [RM, binnen(g), ...metFunctie(f)];

// Hoeveel rijksmonumenten per hoofdfunctie in het gebied (één vraag met een aggregatie).
export async function functiesIn(g) {
  const d = await elastic(`Welke functies hebben de monumenten in ${g.naam}?`, erfgoed().pad, {
    size: 0, query: { bool: { filter: [RM, binnen(g)] } }, aggs: { f: { terms: { field: `${HF}.keyword`, size: 40 } } },
  });
  return d.aggregations.f.buckets.map(b => ({ label: b.key, n: b.doc_count }));
}

// De rijksmonumenten in het gebied: het aantal en de nummers (de sleutel voor bronnen zonder ligging).
export async function monumentenIn(g, f = null) {
  const d = await elastic(`Welke rijksmonumenten${f ? ` (${f.label})` : ''} liggen in ${g.naam}?`, erfgoed().pad, {
    size: 10000, track_total_hits: true, _source: [`${P}rijksmonumentnummer`], query: { bool: { filter: rmFilter(g, f) } },
  });
  return { totaal: d.hits.total.value, nummers: [...new Set(d.hits.hits.map(h => eerste(h._source, `${P}rijksmonumentnummer`)).filter(Boolean))] };
}

// Dezelfde monumenten voor op de kaart (met hun vlak; de pagina tekent er een punt van).
export const monumentenOpKaart = (g, f = null, max = 1500) => elastic(`Kaart: de rijksmonumenten in ${g.naam}`, erfgoed().pad, {
  size: max, _source: [`${P}rijksmonumentnummer`, `${P}naam`, `${P}volledigAdres`, HF, WKT], query: { bool: { filter: rmFilter(g, f) } },
});

// Wat ligt er in het gebied, volgens deze bron?
export async function zoekInGebied(bron, g, mon, f = null, size = 6) {
  const label = `${bron.naam}: in ${g.naam}${f ? ` (${f.label})` : ''}`;
  const leeg = { hits: { total: { value: 0 }, hits: [] } };
  if (f) {
    // Met een functie: alleen de rijksmonumenten met die functie, en wat aan hun nummers hangt.
    if (bron.key === 'erfgoed') {
      const d = await elastic(label, bron.pad, { size, track_total_hits: true, query: { bool: { filter: rmFilter(g, f) } } });
      return { d, melding: `Rijksmonumenten in het gebied met hoofdfunctie “${f.label}”.` };
    }
    if (bron.zoek) return bron.zoek('', { rms: mon.nummers, size, label });
    const veld = (bron.nummers ?? []).find(x => x.endsWith('#rijksmonumentnummer'));
    if (veld) {
      const d = mon.nummers.length ? await elastic(label, bron.pad, { size, track_total_hits: true, query: { terms: { [veld]: mon.nummers } } }) : leeg;
      return { d, melding: `Via de ${nl(mon.nummers.length)} rijksmonumentnummers met deze functie.` };
    }
    if (bron.geo) return { d: leeg, melding: 'Deze bron kent geen functies en geen monumentnummers; zonder functie zie je wat er in het gebied ligt.' };
    const r = await zoekSoepel(bron, `${f.label} ${g.naam}`, { size, naam: `${bron.naam}: op functie en naam` });
    return { ...r, melding: `Deze bron heeft geen ligging en geen monumentnummers. Gezocht op “${f.label} ${g.naam}”.` };
  }
  if (bron.key === 'erfgoed') {
    const d = await elastic(label, bron.pad, { size, track_total_hits: true, query: { bool: {
      filter: [binnen(g)], must_not: [{ ids: { values: [g.uri] } }], should: [{ constant_score: { filter: bron.voorkeur, boost: 6 } }] } } });
    return { d, melding: `Alles wat binnen het vlak ligt (geo_shape within). Daarvan zijn ${nl(mon.totaal)} rijksmonumenten; die staan vooraan.` };
  }
  if (bron.geo) {
    const d = await elastic(label, bron.pad, { size, track_total_hits: true, query: vorm(g, WKT, 'intersects') });
    return { d, melding: 'Wat in het vlak ligt of het raakt (geo_shape intersects).' };
  }
  if (bron.zoek) return bron.zoek('', { rms: mon.nummers, size, label });
  const veld = (bron.nummers ?? []).find(f => f.endsWith('#rijksmonumentnummer'));
  if (veld) {
    const d = mon.nummers.length ? await elastic(label, bron.pad, { size, track_total_hits: true, query: { terms: { [veld]: mon.nummers } } }) : leeg;
    return { d, melding: `Deze bron heeft geen ligging. Gezocht via de ${nl(mon.nummers.length)} rijksmonumentnummers in het gebied.` };
  }
  const r = await zoekSoepel(bron, g.naam, { size, naam: `${bron.naam}: op de naam van het gebied` });
  return { ...r, melding: `Deze bron heeft geen ligging en geen monumentnummers. Gezocht op de naam “${g.naam}”.` };
}

// In welk gezicht of werelderfgoed ligt dit punt?
export async function ligtIn(lat, lon) {
  const d = await elastic('In welk gezicht of werelderfgoed ligt dit?', erfgoed().pad, {
    size: 10, _source: ['@id', `${P}naam`, `${P}klasse`, `${P}gezichtsnummer`, `${P}werelderfgoednummer`, `${P}zone`],
    query: { bool: { filter: [KLASSEN, { geo_shape: { [WKT]: { shape: { type: 'point', coordinates: [lon, lat] }, relation: 'intersects' } } }] } },
  });
  return d.hits.hits.map(h => vanBron(h._source, h._id)).filter(g => g.nummer);
}

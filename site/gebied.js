// Gebieden: beschermde stads- en dorpsgezichten en werelderfgoed (kern- en bufferzones). Ze staan als object met een
// vlak in de kennisregistratie (Elastic-service Erfgoed-ceo). "Welke monumenten liggen erin" is één ruimtelijke vraag
// met dat vlak. De andere bronnen volgen dezelfde regel als bij zoeken op nummer:
//   bron met een ligging            -> wat in het vlak ligt (geo_shape)
//   bron met rijksmonumentnummers   -> wat hoort bij de rijksmonumenten in het vlak
//   anders                          -> op de naam van het gebied
//
// Werelderfgoed en gezichten zijn verschillende dingen en worden verschillend gekozen:
//   werelderfgoed  twaalf stuks, bij naam bekend. Eén keuze per werelderfgoed; kernzone of bufferzone is een schakelaar.
//   gezicht        472 stuks, bekend bij hun plaats. Een plaats heeft er vaak meer dan één (Dordrecht 2, Den Haag 15),
//                  en de namen zeggen niet altijd waar het is ("19e-eeuwse Schil Dordrecht", "Stationsgebied Sneek").
//                  Daarom eerst de plaats en dan het gebied: de gezichten van één plaats of gemeente gaan samen op de
//                  kaart (een samengesteld gebied, code gezicht:1496+1309) en zijn daarna één voor één te kiezen.
// Een gezicht heeft in de kennisregistratie geen gemeente, plaats of provincie. Die komen uit gebieden.json, gemaakt
// met scripts/maak_gebieden.py uit de rijksmonumenten in het vlak. Aantallen staan daar niet in: die zijn altijd live.
import { call, elastic } from './api.js';
import { BRONNEN, eerste, IS_RM } from './bronnen.js';
import { zoekSoepel } from './zoek.js';

const P = 'https://linkeddata cultureelerfgoed nl/def/ceo-elastic#';
const CEO = 'https://linkeddata.cultureelerfgoed.nl/def/ceo#';
const WKT = 'http://www opengis net/ont/geosparql#asWKT', GELEEND = `${P}geleendeGeometrie`;
const KLASSEN = { terms: { [`${P}klasse`]: [`${CEO}Gezicht`, `${CEO}Werelderfgoed`] } };
const VELDEN = ['@id', ...['naam', 'klasse', 'gezichtsnummer', 'werelderfgoednummer', 'zone', 'type', 'werelderfgoedType'].map(k => `${P}${k}`)];
const erfgoed = () => BRONNEN.find(b => b.key === 'erfgoed');
const nl = n => Number(n).toLocaleString('nl-NL');
// Meer dan zoveel gezichten gaan niet samen in één vraag (een provincie): dan kiest de bezoeker eerst.
export const MAX_SAMEN = 25;

function vanBron(src, id) {
  const wereld = eerste(src, `${P}klasse`) === `${CEO}Werelderfgoed`;
  const soort = !wereld ? 'gezicht' : eerste(src, `${P}zone`) === 'bufferzone' ? 'bufferzone' : 'werelderfgoed';
  const nummer = eerste(src, wereld ? `${P}werelderfgoednummer` : `${P}gezichtsnummer`);
  return {
    soort, nummer, naam: eerste(src, `${P}naam`) ?? `zonder naam (${nummer})`, uri: src['@id'] ?? id, code: `${soort}:${nummer}`,
    label: soort === 'gezicht' ? 'beschermd gezicht' : soort === 'bufferzone' ? 'werelderfgoed, bufferzone' : 'werelderfgoed',
    // Het type: bij een gezicht de stedenbouwkundige aanduiding zonder het volgnummer ("I. De dichte stad"), bij
    // werelderfgoed cultuurlandschap, gebouwd erfgoed, archeologie of natuur.
    type: (eerste(src, wereld ? `${P}werelderfgoedType` : `${P}type`) ?? '').replace(/^[IV]+\.[ab]?\s*/, ''),
    gemeenten: [], plaatsen: [], provincie: null,
  };
}
export const gebiedVanTreffer = src => (/#(Gezicht|Werelderfgoed)$/.test(eerste(src, `${P}klasse`) ?? '') ? vanBron(src) : null);

// Alle gezichten en werelderfgoedzones, zonder hun vlak (490 stuks). De namen, nummers en typen komen live uit de
// kennisregistratie; waar een gezicht ligt komt uit gebieden.json. Ontbreekt dat bestand, dan werkt alles op naam.
let lijst = null;
export function gebiedenLijst() {
  lijst ??= Promise.all([
    elastic('Lijst van gezichten en werelderfgoed', erfgoed().pad, { size: 600, _source: VELDEN, query: KLASSEN }),
    call({ bron: 'Waar ligt elk gezicht (gebieden.json)', soort: 'Index', url: 'gebieden.json', tel: d => Object.keys(d.gezichten).length }).catch(() => ({ gezichten: {} })),
  ]).then(([d, hulp]) => {
    const alle = d.hits.hits.map(h => vanBron(h._source, h._id)).filter(g => g.nummer).sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
    for (const g of alle) {
      const waar = g.soort === 'gezicht' ? hulp.gezichten[g.nummer] : null;
      if (waar) Object.assign(g, { gemeenten: waar.gemeenten ?? [], plaatsen: waar.plaatsen ?? [], provincie: waar.provincie ?? null });
      // Kernzone en bufferzone van hetzelfde werelderfgoed kennen elkaar: de schakelaar op de pagina.
      if (g.soort !== 'gezicht') g.anderezone = alle.find(x => x !== g && x.soort !== 'gezicht' && x.nummer === g.nummer) ?? null;
    }
    return alle;
  }).catch(e => { lijst = null; throw e; });
  return lijst;
}

// Is de zoekvraag een vraag naar een gebied? "gezicht:1496", "monumenten in stadsgezicht Dordrecht", "werelderfgoed Beemster".
// Een los woord "gezicht" telt alleen vooraan of na "in"/"beschermd" ("Gezicht op Delft" is een schilderij).
// "gezicht:1496+1309" is een samengesteld gebied: de gezichten samen.
const CODE = /^(gezicht|werelderfgoed|bufferzone):(\d{1,9}(?:\+\d{1,9})*)(?:\s+functie:(.+))?$/i;
const WOORD = /\b(stads-?\s*(?:en|of)\s*-?\s*dorpsgezicht(?:en)?|stadsgezicht(?:en)?|dorpsgezicht(?:en)?|werelderfgoed(?:eren)?|unesco|bufferzone|gezicht(?:en)?)\b/gi;
const STERK = /stadsgezicht|dorpsgezicht|werelderfgoed|unesco|bufferzone/i;
const LOS = /(^|\bin\s+(het\s+)?|\bbeschermde?\s+)gezicht(en)?\b(?!\s+op\b)/i;
const STOP = new Set('welke wat alle alles rijksmonumenten rijksmonument monumenten monument liggen ligt er in het de een binnen beschermd beschermde van kernzone is zijn staan staat toon gemeente provincie plaats'.split(' '));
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
// Namen die mensen typen naast de naam in de registratie.
const ANDERS = [['den haag', 's gravenhage'], ['den bosch', 's hertogenbosch'], ['friesland', 'fryslan']];
const zoeknorm = s => ANDERS.reduce((t, [van, naar]) => t.replace(new RegExp(`\\b${van}\\b`, 'g'), naar), norm(s));

// Welke gezichten horen bij deze woorden? In deze volgorde, de eerste die iets geeft:
//   plaats     elk woord is een heel woord uit de naam ("Dordrecht" past op "19e-eeuwse Schil Dordrecht", "Ee" niet op
//              "Eenrum"), of de woorden zijn samen de plaats waar het gezicht ligt
//   gemeente   de woorden zijn de gemeente ("Súdwest-Fryslân": twintig gezichten in twintig dorpen)
//   provincie  de woorden zijn de provincie
//   naam       elk woord is een stuk van de naam ("Beemster" past op "Middenbeemster")
// begin: bij het typen telt ook het begin van een woord ("dord").
export function zoekGezichten(tekst, alle, { begin = false } = {}) {
  const t = zoeknorm(tekst), woorden = t.split(' ').filter(Boolean);
  const gez = alle.filter(g => g.soort === 'gezicht');
  if (!woorden.length) return { niveau: null, treffers: [] };
  const inNaam = g => { const nw = norm(g.naam).split(' '); return woorden.every(w => nw.some(x => (begin ? x.startsWith(w) : x === w))); };
  const is = (waarde) => (begin ? norm(waarde).startsWith(t) : norm(waarde) === t);
  const proef = [
    ['plaats', g => inNaam(g) || g.plaatsen.some(is)],
    ['gemeente', g => g.gemeenten.some(is)],
    ['provincie', g => g.provincie && is(g.provincie)],
    ['naam', g => woorden.every(w => norm(g.naam).includes(w))],
  ];
  // Een provincie die geen plaats of gemeente is, gaat voor op een woord uit een naam ("Fryslân" staat ook in
  // "Oosterend (Fryslân)"). "Utrecht" en "Groningen" zijn eerst de stad.
  const alsProvincie = gez.filter(proef[2][1]);
  if (alsProvincie.length && !gez.some(g => g.plaatsen.some(is) || g.gemeenten.some(is))) return { niveau: 'provincie', treffers: alsProvincie };
  for (const [niveau, past] of proef) { const treffers = gez.filter(past); if (treffers.length) return { niveau, treffers }; }
  return { niveau: null, treffers: [] };
}

// Wat alle delen gemeen hebben: de plaats, anders de gemeente.
const gedeeld = (delen, veld) => (delen[0]?.[veld] ?? []).find(x => delen.every(d => d[veld].includes(x))) ?? null;
// Meer gezichten als één gebied. De naam is de plaats of gemeente die ze delen.
export function samen(delen) {
  if (delen.length === 1) return delen[0];
  const plek = gedeeld(delen, 'plaatsen') ?? gedeeld(delen, 'gemeenten');
  return {
    soort: 'gezicht', samen: true, delen, nummer: delen.map(d => d.nummer).join('+'), code: `gezicht:${delen.map(d => d.nummer).join('+')}`,
    naam: plek ?? delen.map(d => d.naam).join(', '), plek, uri: null, label: `${delen.length} beschermde gezichten`, type: '',
    gemeenten: [...new Set(delen.flatMap(d => d.gemeenten))], plaatsen: [...new Set(delen.flatMap(d => d.plaatsen))], provincie: delen[0].provincie,
  };
}
// De code om gezichten samen te tonen (voor een link), of niets als het er te veel zijn.
export const samenCode = delen => (delen.length > 1 && delen.length <= MAX_SAMEN ? samen(delen).code : null);

// Het gebied bij de vraag.
//   gekozen  het gebied (ook een samengesteld gebied), of niets
//   andere   wat er ook op past: bij een keuze de lijst om uit te kiezen
//   functie  een woord uit de vraag dat geen gebied is maar een functie ("kerken in stadsgezicht Dordrecht")
export function kiesGebied(v, alle) {
  if (v.code) {
    const [soort, nummers] = v.code.split(':');
    const delen = nummers.split('+').map(n => alle.find(g => g.code === `${soort}:${n}`)).filter(Boolean);
    return { gekozen: delen.length ? samen(delen) : null, andere: [], functie: v.functie };
  }
  if (v.soort === 'gezicht') {
    const woorden = zoeknorm(v.naam).split(' ').filter(Boolean);
    if (!woorden.length) return { gekozen: null, andere: alle.filter(g => g.soort === 'gezicht') };
    // Past de naam niet met alle woorden, dan is een woord misschien een functie.
    let { niveau, treffers } = zoekGezichten(v.naam, alle), functie = null;
    if (!treffers.length && woorden.length > 1) {
      for (const w of woorden) {
        const r = zoekGezichten(woorden.filter(x => x !== w).join(' '), alle);
        if (r.treffers.length) { ({ niveau, treffers } = r); functie = { label: w, exact: false }; break; }
      }
    }
    if (treffers.length) {
      // De naam die precies past eerst, dan op naam.
      const t = woorden.filter(w => w !== functie?.label).join(' ');
      // Op een stuk van de naam wint de kortste naam ("dord": Dordrecht voor de 19e-eeuwse Schil).
      treffers.sort((a, b) => (norm(a.naam) === t ? 0 : 1) - (norm(b.naam) === t ? 0 : 1) || (niveau === 'naam' ? a.naam.length - b.naam.length : 0) || a.naam.localeCompare(b.naam, 'nl'));
      if (treffers.length === 1) return { gekozen: treffers[0], andere: [], functie };
      // Op een stuk van de naam: de best passende, de rest als keuze (zoals het was).
      if (niveau === 'naam') return { gekozen: treffers[0], andere: treffers.slice(1), functie };
      // Eén plaats of gemeente: alle gezichten samen. Anders (een provincie, of "Bergen" in twee provincies) kiezen.
      const eenPlek = gedeeld(treffers, 'plaatsen') ?? gedeeld(treffers, 'gemeenten');
      if (niveau !== 'provincie' && eenPlek && treffers.length <= MAX_SAMEN) return { gekozen: samen(treffers), andere: [], functie };
      return { gekozen: null, andere: treffers, functie };
    }
  }
  // Werelderfgoed (en een gezichtsvraag die alleen op werelderfgoed past): op een stuk van de naam, kernzone eerst.
  const soorten = v.soort === 'gezicht' ? ['gezicht'] : v.buffer ? ['bufferzone'] : ['werelderfgoed', 'bufferzone'];
  const eigen = alle.filter(g => soorten.includes(g.soort));
  const woorden = norm(v.naam).split(' ').filter(Boolean);
  if (!woorden.length) return { gekozen: null, andere: eigen.filter(g => g.soort !== 'bufferzone' || v.buffer) };
  const past = groep => groep.filter(g => woorden.every(w => norm(g.naam).includes(w)));
  let raak = past(eigen), functie = null, over = woorden;
  if (!raak.length) raak = past(alle);
  if (!raak.length && woorden.length > 1) {
    for (const w of woorden) {
      const rest = woorden.filter(x => x !== w);
      const r = eigen.filter(g => rest.every(x => norm(g.naam).includes(x)));
      if (r.length) { raak = r; functie = { label: w, exact: false }; over = rest; break; }
    }
  }
  const rang = g => (norm(g.naam) === over.join(' ') ? 0 : 1) * 1000 + (g.soort === 'bufferzone' ? 500 : 0) + g.naam.length;
  raak.sort((a, b) => rang(a) - rang(b));
  // De bufferzone van het gekozen werelderfgoed is geen ander gebied: die zit achter de schakelaar.
  return { gekozen: raak[0] ?? null, andere: raak.slice(1).filter(g => g !== raak[0]?.anderezone), functie };
}

// De andere gezichten in dezelfde plaats (voor "Ook in Dordrecht"), en hoeveel er in dezelfde gemeente liggen.
export function inDezelfdePlaats(g, alle) {
  const eigen = new Set((g.delen ?? [g]).map(d => d.code));
  const gez = alle.filter(x => x.soort === 'gezicht' && !eigen.has(x.code));
  const deelt = veld => x => x[veld].some(p => g[veld].includes(p));
  const plaats = g.soort === 'gezicht' ? gez.filter(deelt('plaatsen')) : [];
  const gemeente = g.soort === 'gezicht' ? gez.filter(deelt('gemeenten')) : [];
  return { plaats, plaatsnaam: g.plaatsen[0] ?? null, gemeente, gemeentenaam: g.gemeenten[0] ?? null };
}

// Een groot vlak kleiner maken voordat het een vraag in gaat. De Hollandse Waterlinies zijn als tekst 0,8 MB (kernzone)
// en 2,6 MB (bufferzone); de monumentenvraag stuurt het vlak twee keer mee en de dienst weigert meer dan een paar MB.
// Alleen vlakken boven de grens worden aangeraakt: punten die minder dan ongeveer twee meter van de lijn afwijken
// vervallen (Douglas-Peucker) en de coördinaten krijgen zes decimalen. Getekend wordt altijd het echte vlak.
const GROOT = 300000, TOLERANTIE = 0.00002;
function dunUit(ring) {
  const houd = new Uint8Array(ring.length); houd[0] = houd[ring.length - 1] = 1;
  const stapel = [[0, ring.length - 1]];
  while (stapel.length) {
    const [a, b] = stapel.pop();
    if (b <= a + 1) continue;
    const [ax, ay] = ring[a], dx = ring[b][0] - ax, dy = ring[b][1] - ay, lengte = dx * dx + dy * dy;
    let ver = -1, waar = -1;
    for (let i = a + 1; i < b; i++) {
      const px = ring[i][0] - ax, py = ring[i][1] - ay;
      const t = lengte ? Math.max(0, Math.min(1, (px * dx + py * dy) / lengte)) : 0;
      const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (d > ver) { ver = d; waar = i; }
    }
    if (ver > TOLERANTIE * TOLERANTIE) { houd[waar] = 1; stapel.push([a, waar], [waar, b]); }
  }
  return ring.filter((_, i) => houd[i]);
}
export function versimpel(wkt) {
  if (wkt.length <= GROOT) return wkt;
  const m = /^\s*(MULTI)?POLYGON\s*(\(.*\))\s*$/is.exec(wkt);
  if (!m) return wkt;
  try {
    const json = JSON.parse(m[2].replace(/(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)(\s+-?[\d.eE+-]+)?/g, '[$1,$2]').replace(/\(/g, '[').replace(/\)/g, ']'));
    const vlakken = (m[1] ? json : [json]).map(ringen => {
      const uit = [];
      for (const [i, ring] of ringen.entries()) {
        const r = dunUit(ring).map(([x, y]) => `${+x.toFixed(6)} ${+y.toFixed(6)}`).filter((p, j, a) => j === 0 || p !== a[j - 1]);
        if (r.length >= 4) uit.push(`(${r.join(',')})`);
        else if (i === 0) return null; // de buitenring is weg: het hele vlak vervalt
      }
      return `(${uit.join(',')})`;
    }).filter(Boolean);
    return vlakken.length ? `MULTIPOLYGON(${vlakken.join(',')})` : wkt;
  } catch { return wkt; }
}

// Het vlak van het gebied ophalen; bij een samengesteld gebied de vlakken van alle delen in één vraag.
export async function laadGebied(g) {
  const delen = g.delen ?? [g];
  const d = await elastic(g.samen ? `De vlakken van de ${delen.length} gezichten in ${g.naam}` : `Het vlak van ${g.label} ${g.naam}`, erfgoed().pad,
    { size: delen.length, _source: ['@id', WKT], query: { ids: { values: delen.map(x => x.uri) } } });
  const wktVan = new Map(d.hits.hits.map(h => [h._source['@id'] ?? h._id, eerste(h._source, WKT)]));
  const geladen = delen.map(x => ({ ...x, wkt: wktVan.get(x.uri) })).filter(x => x.wkt).map(x => ({ ...x, vormen: [versimpel(x.wkt)], uris: [x.uri] }));
  if (!geladen.length) throw new Error(`geen vlak gevonden voor ${g.naam}`);
  if (!g.samen) return geladen[0];
  return { ...g, delen: geladen, vormen: geladen.flatMap(x => x.vormen), uris: geladen.map(x => x.uri) };
}

const eenVorm = (wkt, veld, relation) => ({ geo_shape: { [veld]: { shape: wkt, relation } } });
const eenVan = lijst => (lijst.length === 1 ? lijst[0] : { bool: { should: lijst, minimum_should_match: 1 } });
const vorm = (g, veld, relation) => eenVan(g.vormen.map(w => eenVorm(w, veld, relation)));
// Wanneer ligt iets in het gebied?
//   gezicht, bufferzone      helemaal binnen het vlak (within)
//   werelderfgoed, kernzone  het raakt het vlak (intersects). Een werelderfgoed is soms het monument zelf: het vlak van
//                            het Woudagemaal en het Eisinga Planetarium valt samen met het gebouw, en "helemaal binnen"
//                            geeft dan 0. Zo telt een monument op de grens bij de kern en niet bij de bufferzone.
export const relatie = g => (g.soort === 'werelderfgoed' ? 'intersects' : 'within');
const binnen = g => eenVan(g.vormen.flatMap(w => [eenVorm(w, WKT, relatie(g)), eenVorm(w, GELEEND, relatie(g))]));
// Rijksmonument = klasse Rijksmonument én juridische status "rijksmonument" (zie IS_RM in bronnen.js). Zonder de
// status tel je ook wat geen rijksmonument (meer) is: stadsgezicht Dordrecht 806 in plaats van het echte aantal.
const RM = IS_RM;
// De hoofdfunctie van een rijksmonument (in de kennisregistratie altijd formeel standpunt). Een gekozen functie
// precies; een getypt woord via de Nederlandse analyse ("kerken" vindt "Kerk").
const HF = `${P}hoofdfunctie`;
const metFunctie = f => (!f ? [] : f.exact ? [{ term: { [`${HF}.keyword`]: f.label } }] : [{ match: { [HF]: { query: f.label, operator: 'and' } } }]);
const rmFilter = (g, f) => [RM, binnen(g), ...metFunctie(f)];

// Hoeveel rijksmonumenten per hoofdfunctie en per gemeente in het gebied (één vraag met twee aggregaties).
export async function functiesIn(g) {
  const d = await elastic(`Welke functies hebben de monumenten in ${g.naam}, en in welke gemeenten?`, erfgoed().pad, {
    size: 0, query: { bool: { filter: [RM, binnen(g)] } },
    aggs: { f: { terms: { field: `${HF}.keyword`, size: 300 } }, g: { terms: { field: `${P}gemeente.keyword`, size: 100 } } },
  });
  const rij = b => ({ label: b.key, n: b.doc_count });
  return { functies: d.aggregations.f.buckets.map(rij), gemeenten: d.aggregations.g.buckets.map(rij) };
}

// De rijksmonumenten in het gebied: het aantal en de nummers (de sleutel voor bronnen zonder ligging).
export async function monumentenIn(g, f = null) {
  const d = await elastic(`Welke rijksmonumenten${f ? ` (${f.label})` : ''} liggen in ${g.naam}?`, erfgoed().pad, {
    size: 10000, track_total_hits: true, _source: [`${P}rijksmonumentnummer`], query: { bool: { filter: rmFilter(g, f) } },
  });
  return { totaal: d.hits.total.value, nummers: [...new Set(d.hits.hits.map(h => eerste(h._source, `${P}rijksmonumentnummer`)).filter(Boolean))] };
}

// Bij een samengesteld gebied: het aantal rijksmonumenten per gezicht (één korte vraag per gezicht).
export const tellingPerDeel = (g, f = null) => Promise.all(g.delen.map(async deel => {
  const d = await elastic(`Hoeveel rijksmonumenten${f ? ` (${f.label})` : ''} liggen in ${deel.naam}?`, erfgoed().pad, { size: 0, track_total_hits: true, query: { bool: { filter: rmFilter(deel, f) } } });
  return { deel, n: d.hits.total.value };
}));

// Dezelfde monumenten voor op de kaart (met hun vlak; de pagina tekent er een punt van).
export const monumentenOpKaart = (g, f = null, max = 1500) => elastic(`Kaart: de rijksmonumenten in ${g.naam}`, erfgoed().pad, {
  size: max, track_total_hits: true, _source: [`${P}rijksmonumentnummer`, `${P}naam`, `${P}volledigAdres`, HF, WKT], query: { bool: { filter: rmFilter(g, f) } },
});

// Welke andere gezichten en werelderfgoederen raken dit gebied? Eén vraag met het vlak. Zo blijkt dat een gezicht in
// een werelderfgoed ligt (Naarden in de Hollandse Waterlinies), en welke gezichten aan elkaar grenzen.
export async function raaktAan(g, alle) {
  const d = await elastic(`Welke gezichten en werelderfgoederen raken ${g.naam}?`, erfgoed().pad, {
    size: 100, _source: VELDEN, query: { bool: { filter: [KLASSEN, vorm(g, WKT, 'intersects')], must_not: [{ ids: { values: g.uris } }] } },
  });
  const eigen = new Set([g.code, g.anderezone?.code, ...(g.delen ?? []).map(x => x.code)]);
  return d.hits.hits.map(h => vanBron(h._source, h._id)).filter(x => x.nummer && !eigen.has(x.code)).map(x => alle.find(a => a.code === x.code) ?? x)
    .sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
}

// De naam van het gebied als zoekvraag: zonder streepjes, schuine strepen en "e.o." ("Eindhoven - Philipsdorp").
const zoeknaam = g => g.naam.replace(/\be\.o\./gi, ' ').replace(/\s-\s/g, ' ').replace(/[^\p{L}\p{N}'-]+/gu, ' ').trim();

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
      filter: [binnen(g)], must_not: [{ ids: { values: g.uris } }], should: [{ constant_score: { filter: bron.voorkeur, boost: 6 } }] } } });
    const hoe = relatie(g) === 'within' ? 'Alles wat binnen het vlak ligt (geo_shape within)' : 'Alles wat het vlak raakt (geo_shape intersects)';
    return { d, melding: `${hoe}. Daarvan zijn ${nl(mon.totaal)} rijksmonumenten; die staan vooraan.` };
  }
  if (bron.geo) {
    const d = await elastic(label, bron.pad, { size, track_total_hits: true, query: vorm(g, WKT, 'intersects') });
    return { d, melding: 'Wat in het vlak ligt of het raakt (geo_shape intersects).' };
  }
  if (bron.zoek) return bron.zoek('', { rms: mon.nummers, size, label });
  const veld = (bron.nummers ?? []).find(x => x.endsWith('#rijksmonumentnummer'));
  // Via de rijksmonumentnummers, als die er zijn. Een gezicht zonder rijksmonument (Philipsdorp) zoekt op zijn naam.
  if (veld && mon.nummers.length) {
    const d = await elastic(label, bron.pad, { size, track_total_hits: true, query: { terms: { [veld]: mon.nummers } } });
    return { d, melding: `Deze bron heeft geen ligging. Gezocht via de ${nl(mon.nummers.length)} rijksmonumentnummers in het gebied.` };
  }
  const naam = zoeknaam(g);
  const r = await zoekSoepel(bron, naam, { size, naam: `${bron.naam}: op de naam van het gebied` });
  return { ...r, melding: `${veld ? 'Deze bron heeft geen ligging en er liggen geen rijksmonumenten in het gebied' : 'Deze bron heeft geen ligging en geen monumentnummers'}. Gezocht op de naam “${naam}”.` };
}

// In welk gezicht of werelderfgoed ligt dit punt?
export async function ligtIn(lat, lon) {
  const d = await elastic('In welk gezicht of werelderfgoed ligt dit?', erfgoed().pad, {
    size: 10, _source: VELDEN,
    query: { bool: { filter: [KLASSEN, { geo_shape: { [WKT]: { shape: { type: 'point', coordinates: [lon, lat] }, relation: 'intersects' } } }] } },
  });
  return d.hits.hits.map(h => vanBron(h._source, h._id)).filter(g => g.nummer);
}

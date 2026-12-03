// Zoeken dat tegen een stootje kan. Per bron in trappen, en de pagina zegt welke trap de treffers gaf:
//   1. alle woorden (lidwoorden en voorzetsels tellen niet mee), elk ook in oude of nieuwe spelling (zie spelling());
//      een soortwoord voor een naam ("Huis", "Kasteel") hoeft niet, bij drie of meer woorden (zie NAAMVOORVOEGSEL);
// Geeft dat in een bron niets, dan telt die bron eerst per woord hoe vaak het voorkomt (één extra aanroep), en dan:
//   2. een woord dat de bron helemaal niet kent, mag één letter afwijken ("Doorwert" vindt Doorwerth);
//   3. het zeldzaamste woord blijft precies, de andere mogen één letter afwijken ("Grote Scheere" vindt Groote Scheere);
//   4. bij drie of meer woorden: zonder het eerste of laatste woord, het meest algemene van die twee ("Huis de Groote
//      Scheere" zonder "huis").
// Zo geeft een bron die echt niets heeft ook niets, in plaats van ruis. De hele zin weegt het zwaarst.
// In elke trap geldt: een woord moet staan in wat het record beschrijft, niet alleen bij wie het maakte of uitgaf
// (onderzoeker, uitgever, plaats van uitgave; "bijzaak" in bronnen.js). Alleen bij één los woord mag dat als laatste wel.
// Een vraag met AND, OR, NOT, "…" of * gaat ongewijzigd door (voor wie precies wil zoeken).
// Per woord een eigen deelvraag: zo mag "tempel" in de samenvatting staan en "Elst" in de plaats. Met één
// query_string en default_operator AND moeten alle woorden in hetzelfde veld staan zodra velden verschillende
// analyzers hebben (bibliotheek: 0 in plaats van 15 treffers).
import { elastic } from './api.js';

const STOP = new Set(['de', 'het', 'een', 'van', 'te', 'ter', 'ten', 'der', 'den', 'in', 'op', 'bij', 'aan', 'en', 'of', 'voor', 'naar', 'met', 'om', 'uit', 'tot', "'t", 't']);
const HIGHLIGHT = { fields: { '*': {} }, pre_tags: ['\u0001'], post_tags: ['\u0002'], fragment_size: 200, number_of_fragments: 1, require_field_match: false };
const esc = w => w.replace(/[+\-=&|><!(){}[\]^"~*?:\\/]/g, '\\$&');

// Oude en nieuwe spelling: in de bronnen staat "Groote Scheere" naast "Grote Scheere", "Nymegen" naast "Nijmegen".
// De Elastic-services in de LDV kennen dat verschil niet, dus elk woord gaat met zijn spellingvarianten de vraag in
// (alle woorden blijven verplicht). Alleen vaste regels, geen vrije afwijking: dat geeft geen ruis.
//   oo/ee voor één medeklinker en een klinker <-> o/e ("groote" - "grote", "steenen" - "stenen"; e -> ee alleen
//   in de eerste lettergreep, anders wordt "Nijmegen" ook "Nijmeegen");
//   y <-> ij; ae -> aa ("Haerlem"); ck -> k ("kerck").
const MK = 'bcdfghjklmnpqrstvwxz';
export function spelling(woord) {
  const w = woord.toLowerCase();
  if (w.length < 4 || /\d/.test(w)) return [];
  const uit = new Set([
    w.replace(new RegExp(`(oo|ee)(?=[${MK}][aeiouy])`, 'g'), m => m[0]),
    w.replace(new RegExp(`(?<=[${MK}])o(?=[${MK}][aeiou])`, 'g'), 'oo'),
    w.replace(new RegExp(`^([${MK}]+)e(?=[${MK}][aeiou])`), '$1ee'), // e -> ee alleen in de eerste lettergreep
    w.includes('ij') ? w.replaceAll('ij', 'y') : w.replace(/y/g, 'ij'),
    w.replaceAll('ae', 'aa'),
    w.replaceAll('ck', 'k'),
  ]);
  uit.delete(w);
  return [...uit].slice(0, 4);
}
// bijzaak: de velden van een bron die zeggen wie het record maakte of uitgaf (zie bronnen.js). Een woord dat alleen
// daar staat, telt niet: in BoneInfo staat "Delft" 461 keer, waarvan 436 keer alleen als vestigingsplaats van de
// onderzoeker. Die velden wegen 0 (^0), en min_score laat een record vallen dat alleen daarop scoort.
const qs = (w, vaag, bijzaak) => {
  const v = vaag && w.length >= 5 ? null : spelling(w);
  const q = v ? { query: v.length ? `(${[w, ...v].map(esc).join(' OR ')})` : esc(w) } : { query: `${esc(w)}~1`, fuzzy_prefix_length: 2 };
  if (!bijzaak?.length) return { query_string: q };
  return { function_score: { query: { query_string: { ...q, fields: ['*', ...bijzaak.map(f => `${f}*^0`)], lenient: true } }, min_score: 1e-9 } };
};

export function ontleed(q) {
  const ruw = String(q ?? '').trim();
  if (/\b(AND|OR|NOT)\b|["()*:~]/.test(ruw)) return { expert: true, ruw, woorden: [] };
  const alle = ruw.split(/\s+/).filter(Boolean);
  const woorden = alle.filter(w => !STOP.has(w.toLowerCase()));
  return { expert: false, ruw, woorden: woorden.length ? woorden : alle };
}

// Een naam begint vaak met een soortwoord dat er in de bron niet altijd bij staat: "Huis de Groote Scheere" heet ook
// gewoon "Groote Scheere". Bij drie of meer woorden telt zo'n eerste woord mee, maar hoeft het niet voor te komen.
// (Bij twee woorden niet: dan zou "Kasteel Doorwerth" alles in Doorwerth vinden.)
const NAAMVOORVOEGSEL = new Set(['huis', 'kasteel', 'slot', 'havezate', 'borg', 'stins', 'buitenplaats', 'landgoed', 'hofstede', 'villa']);

// delen: [{ w, vaag, optioneel }]; alle delen moeten voorkomen, behalve een optioneel deel (dat telt alleen mee in de
// volgorde). De hele zin en de zin zonder weggelaten of optioneel woord wegen extra.
function vraag(o, delen, bijzaak) {
  const verplicht = delen.filter(d => !d.optioneel);
  const zinnen = [...new Set([o.woorden, verplicht.map(d => d.w)].filter(z => z.length > 1).map(z => `"${z.map(esc).join(' ')}"`))];
  return { bool: {
    must: verplicht.map(d => qs(d.w, d.vaag, bijzaak)),
    should: [...zinnen.map(z => ({ query_string: { query: z, boost: 4 } })), ...delen.filter(d => d.optioneel).map(d => ({ query_string: { ...qs(d.w).query_string, boost: 2 } }))],
  } };
}

// Geeft { d, trap, nr, o }: het antwoord, de trap die treffers gaf (of de laatste), het volgnummer en de ontlede vraag.
export async function zoekSoepel(bron, q, { size = 6, naam = bron.naam, alleenStreng = false, naamBijNummer = '', puntBijNummer = null } = {}) {
  const o = ontleed(q);
  // Alleen cijfers: dat is een nummer (rijksmonumentnummer, zaaknummer, catalogusnummer), geen tekst. Dan alleen in de
  // nummervelden van de bron zoeken, precies. Anders vindt "1234" elk huisnummer en perceel 1234.
  if (/^\d{2,}$/.test(o.ruw)) {
    const velden = (bron.nummers ?? []).map(f => f.split('#').pop().replace('zaakidentificatie', 'zaaknummer').replace('akbNummer', 'AKB-nummer'));
    let d = { hits: { total: { value: 0 }, hits: [] } };
    if (bron.nummers) {
      const kern = { bool: { should: bron.nummers.map(f => ({ term: { [f]: o.ruw } })), minimum_should_match: 1 } };
      d = await elastic(`${naam}: op nummer ${o.ruw}`, bron.pad, { size, track_total_hits: true, query: bron.filter ? { bool: { must: [kern], filter: [bron.filter] } } : kern });
      if (d.hits.total.value > 0) return { d, trap: { label: 'op nummer' }, nr: 0, o, melding: `Gevonden op nummer (${velden.join(', ')}).` };
    }
    // Niets op nummer, of de bron kent geen monumentnummers. Dan verder met wat we van het monument weten:
    // eerst de ligging (bronnen met een punt of vlak: binnen 250 m), anders de naam.
    const waarom = bron.nummers ? `Niets op nummer ${o.ruw}` : 'Deze bron kent geen monumentnummers';
    if (bron.geo && puntBijNummer) {
      const dy = 250 / 111320, dx = dy / Math.cos(puntBijNummer.lat * Math.PI / 180);
      const vak = { geo_shape: { 'http://www opengis net/ont/geosparql#asWKT': { shape: { type: 'envelope', coordinates: [[puntBijNummer.lon - dx, puntBijNummer.lat + dy], [puntBijNummer.lon + dx, puntBijNummer.lat - dy]] }, relation: 'intersects' } } };
      const bij = await elastic(`${naam}: in de buurt van het monument`, bron.pad, { size, track_total_hits: true, query: vak });
      if (bij.hits.total.value > 0) return { d: bij, trap: { label: 'in de buurt' }, nr: 0, o, melding: `${waarom}; wel binnen 250 m van het monument.` };
    }
    if (!naamBijNummer) return { d, trap: { label: 'op nummer' }, nr: 0, o, melding: `${waarom}${bron.geo ? ', niets binnen 250 m' : ''}, en het monument heeft geen eigen naam om op te zoeken.` };
    const opNaam = await zoekSoepel(bron, naamBijNummer, { size, naam: `${naam}: op naam` });
    return { ...opNaam, nr: 0, melding: `${waarom}${bron.geo ? ', niets binnen 250 m' : ''}; gezocht op de naam: “${naamBijNummer}”${opNaam.nr > 0 && opNaam.d.hits.total.value ? ` (${opNaam.trap.label})` : ''}.` };
  }
  const stuur = async (kern, label) => {
    // Een bron kan een voorkeur hebben (kennisregistratie: rijksmonumenten eerst).
    // Ook bij een vraag die geen bool is (expert-modus, "gemeente …" met OR): dan eromheen.
    if (bron.voorkeur) {
      const voor = { constant_score: { filter: bron.voorkeur, boost: 6 } };
      if (kern.bool) kern.bool.should = [...(kern.bool.should ?? []), voor];
      else kern = { bool: { must: [kern], should: [voor] } };
    }
    const body = { size, track_total_hits: true, query: bron.filter ? { bool: { must: [kern], filter: [bron.filter] } } : kern };
    try { return await elastic(label, bron.pad, { ...body, highlight: HIGHLIGHT }); }
    catch { return elastic(`${label}, zonder markering`, bron.pad, body); }
  };
  if (o.expert) return { d: await stuur({ query_string: { query: o.ruw } }, naam), trap: { label: 'precies zoals getypt' }, nr: 0, o };
  const n = o.woorden.length, B = bron.bijzaak;
  const voorvoegsel = n >= 3 && NAAMVOORVOEGSEL.has(o.woorden[0].toLowerCase());
  const streng = { d: await stuur(vraag(o, o.woorden.map((w, i) => ({ w, optioneel: voorvoegsel && i === 0 })), B), naam), trap: { label: n > 1 ? 'alle woorden' : 'het woord' }, nr: 0, o };
  if (voorvoegsel && streng.d.hits.total.value > 0) streng.melding = `“${o.woorden[0]}” hoort bij de naam maar staat er niet altijd bij: het telt mee, maar hoeft niet.`;
  if (streng.d.hits.total.value > 0 || alleenStreng) return streng;
  // Eén woord dat alleen bij de onderzoeker of uitgever staat ("RAAP"): dan is dat kennelijk wat de vraag bedoelt.
  if (B?.length && n === 1) {
    const d = await stuur(vraag(o, [{ w: o.woorden[0] }]), `${naam}: ook bij onderzoeker en uitgever`);
    if (d.hits.total.value > 0) return { d, trap: { label: 'alleen als onderzoeker, uitgever of plaats van uitgave' }, nr: 1, o };
  }

  // Hoe vaak komt elk woord in deze bron voor?
  const telling = await elastic(`${naam}: hoe vaak komt elk woord voor?`, bron.pad, {
    size: 0, track_total_hits: true, ...(bron.filter ? { query: bron.filter } : {}),
    aggs: Object.fromEntries(o.woorden.flatMap((w, i) => [[`w${i}`, { filter: qs(w, false, B) }], [`v${i}`, { filter: qs(w, true, B) }]])),
  }, { tel: d => o.woorden.filter((w, i) => d.aggregations?.[`w${i}`]?.doc_count).length }).catch(() => null);
  const df = o.woorden.map((w, i) => telling?.aggregations?.[`w${i}`]?.doc_count ?? 1);
  // Een onbekend woord alleen herstellen als de variant zeldzaam is (een naam): hoogstens 5% van de bron. Een variant
  // die vaker voorkomt is een ander, gewoon woord en geeft ruis (RADAR: "scheere~1" raakte 16% van de records).
  const grens = Math.max(20, 0.05 * (telling?.hits?.total?.value ?? 0));
  const onbekend = o.woorden.filter((w, i) => { const v = telling?.aggregations?.[`v${i}`]?.doc_count ?? 0; return df[i] === 0 && w.length >= 5 && v > 0 && v <= grens; });
  const allesBekend = df.every(x => x > 0);
  const metDf = o.woorden.map((w, i) => ({ w, df: df[i] }));
  const zeldzaamst = [...metDf].filter(x => x.df > 0).sort((a, b) => a.df - b.df)[0]?.w;
  const herstel = w => ({ w, vaag: onbekend.includes(w) });

  const trappen = [];
  if (onbekend.length) trappen.push({ delen: o.woorden.map(herstel), label: `een andere spelling van “${onbekend.join('”, “')}” (dat woord kent deze bron niet)` });
  if (n >= 2 && allesBekend && o.woorden.some(w => w !== zeldzaamst && w.length >= 5)) trappen.push({ delen: o.woorden.map(w => ({ w, vaag: w !== zeldzaamst })), label: `een iets andere spelling (alleen “${zeldzaamst ?? o.woorden[0]}” precies zo)` });
  // Bij drie of meer woorden: het eerste of het laatste woord weglaten, het meest algemene van die twee. Een naam staat
  // aaneen ("Huis de Groote Scheere": "huis" eraf, niet "groote" uit het midden, ook al komt "grote" in de beeldbank
  // vaker voor). Nooit het zeldzaamste woord en nooit een woord dat de bron niet kent: dan heeft de bron het niet.
  if (n >= 3) {
    const rand = [metDf[0], metDf[n - 1]].filter(x => x.df > 0 && x.w !== zeldzaamst).sort((a, b) => b.df - a.df)[0];
    if (rand) trappen.push({ weg: rand.w, delen: o.woorden.filter(x => x !== rand.w).map(herstel), label: `de woorden zonder “${rand.w}” (het meest algemene woord aan de rand, in deze bron)` });
  }

  let uit = streng;
  for (const [i, trap] of trappen.entries()) {
    const kortweg = trap.weg ? `zonder “${trap.weg}”` : 'andere spelling';
    const d = await stuur(vraag(o, trap.delen, B), `${naam}: opnieuw, ${kortweg}`);
    uit = { d, trap, nr: i + 1, o };
    if (d.hits.total.value > 0) break;
  }
  return uit;
}

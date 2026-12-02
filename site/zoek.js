// Zoeken dat tegen een stootje kan. Per bron in trappen, en de pagina zegt welke trap de treffers gaf:
//   1. alle woorden (lidwoorden en voorzetsels tellen niet mee);
// Geeft dat in een bron niets, dan telt die bron eerst per woord hoe vaak het voorkomt (één extra aanroep), en dan:
//   2. een woord dat de bron helemaal niet kent, mag één letter afwijken ("Doorwert" vindt Doorwerth);
//   3. het zeldzaamste woord blijft precies, de andere mogen één letter afwijken ("Grote Scheere" vindt Groote Scheere);
//   4. bij drie of meer woorden: zonder het meest algemene woord ("Huis de Groote Scheere" zonder "huis").
// Zo geeft een bron die echt niets heeft ook niets, in plaats van ruis. De hele zin weegt het zwaarst.
// Een vraag met AND, OR, NOT, "…" of * gaat ongewijzigd door (voor wie precies wil zoeken).
// Per woord een eigen deelvraag: zo mag "tempel" in de samenvatting staan en "Elst" in de plaats. Met één
// query_string en default_operator AND moeten alle woorden in hetzelfde veld staan zodra velden verschillende
// analyzers hebben (bibliotheek: 0 in plaats van 15 treffers).
import { elastic } from './api.js';

const STOP = new Set(['de', 'het', 'een', 'van', 'te', 'ter', 'ten', 'der', 'den', 'in', 'op', 'bij', 'aan', 'en', 'of', 'voor', 'naar', 'met', 'om', 'uit', 'tot', "'t", 't']);
const HIGHLIGHT = { fields: { '*': {} }, pre_tags: ['\u0001'], post_tags: ['\u0002'], fragment_size: 200, number_of_fragments: 1, require_field_match: false };
const esc = w => w.replace(/[+\-=&|><!(){}[\]^"~*?:\\/]/g, '\\$&');
const qs = (w, vaag) => ({ query_string: { query: vaag && w.length >= 5 ? `${esc(w)}~1` : esc(w), fuzzy_prefix_length: 2 } });

export function ontleed(q) {
  const ruw = String(q ?? '').trim();
  if (/\b(AND|OR|NOT)\b|["()*:~]/.test(ruw)) return { expert: true, ruw, woorden: [] };
  const alle = ruw.split(/\s+/).filter(Boolean);
  const woorden = alle.filter(w => !STOP.has(w.toLowerCase()));
  return { expert: false, ruw, woorden: woorden.length ? woorden : alle };
}

// delen: [{ w, vaag }]; alle delen moeten voorkomen. De hele zin en de zin zonder weggelaten woord wegen extra.
function vraag(o, delen) {
  const zinnen = [...new Set([o.woorden, delen.map(d => d.w)].filter(z => z.length > 1).map(z => `"${z.map(esc).join(' ')}"`))];
  return { bool: { must: delen.map(d => qs(d.w, d.vaag)), should: zinnen.map(z => ({ query_string: { query: z, boost: 4 } })) } };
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
  const n = o.woorden.length;
  const streng = { d: await stuur(vraag(o, o.woorden.map(w => ({ w }))), naam), trap: { label: n > 1 ? 'alle woorden' : 'het woord' }, nr: 0, o };
  if (streng.d.hits.total.value > 0 || alleenStreng) return streng;

  // Hoe vaak komt elk woord in deze bron voor?
  const telling = await elastic(`${naam}: hoe vaak komt elk woord voor?`, bron.pad, {
    size: 0, track_total_hits: true, ...(bron.filter ? { query: bron.filter } : {}),
    aggs: Object.fromEntries(o.woorden.flatMap((w, i) => [[`w${i}`, { filter: qs(w) }], [`v${i}`, { filter: qs(w, true) }]])),
  }, { tel: d => o.woorden.filter((w, i) => d.aggregations?.[`w${i}`]?.doc_count).length }).catch(() => null);
  const df = o.woorden.map((w, i) => telling?.aggregations?.[`w${i}`]?.doc_count ?? 1);
  // Een onbekend woord alleen herstellen als de variant zeldzaam is (een naam): hoogstens 5% van de bron. Een variant
  // die vaker voorkomt is een ander, gewoon woord en geeft ruis (RADAR: "scheere~1" raakte 16% van de records).
  const grens = Math.max(20, 0.05 * (telling?.hits?.total?.value ?? 0));
  const onbekend = o.woorden.filter((w, i) => { const v = telling?.aggregations?.[`v${i}`]?.doc_count ?? 0; return df[i] === 0 && w.length >= 5 && v > 0 && v <= grens; });
  const allesBekend = df.every(x => x > 0);
  const metDf = o.woorden.map((w, i) => ({ w, df: df[i] }));
  const zeldzaamst = [...metDf].filter(x => x.df > 0).sort((a, b) => a.df - b.df)[0]?.w;
  const algemeenst = [...metDf].sort((a, b) => b.df - a.df)[0].w;
  const herstel = w => ({ w, vaag: onbekend.includes(w) });

  const trappen = [];
  if (onbekend.length) trappen.push({ delen: o.woorden.map(herstel), label: `een andere spelling van “${onbekend.join('”, “')}” (dat woord kent deze bron niet)` });
  if (n >= 2 && allesBekend && o.woorden.some(w => w !== zeldzaamst && w.length >= 5)) trappen.push({ delen: o.woorden.map(w => ({ w, vaag: w !== zeldzaamst })), label: `een iets andere spelling (alleen “${zeldzaamst ?? o.woorden[0]}” precies zo)` });
  if (n >= 3) trappen.push({ delen: o.woorden.filter(w => w !== algemeenst).map(herstel), label: `de woorden zonder “${algemeenst}” (het meest algemene woord in deze bron)` });

  let uit = streng;
  for (const [i, trap] of trappen.entries()) {
    const kortweg = trap.delen.length < n ? `zonder “${algemeenst}”` : 'andere spelling';
    const d = await stuur(vraag(o, trap.delen), `${naam}: opnieuw, ${kortweg}`);
    uit = { d, trap, nr: i + 1, o };
    if (d.hits.total.value > 0) break;
  }
  return uit;
}

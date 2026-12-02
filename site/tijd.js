// Gemeente door de tijd, live uit rce/gemeentegeschiedenis (PLATO-model) op de Virtuoso-service van de dataset.
// - zoekset(naam): de gemeente, haar opvolgers tot nu, en de gemeenten die samen in die opvolger(s) zijn opgegaan
// - puntDoorDeTijd(lat, lon): in welke gemeente een punt lag, per grens (1812-2021), en waarin die gemeente daarna opging
import { sparql } from './api.js';

// Standaard de SPARQL-ingang van de dataset (Speedy); alleen de punt-in-grensquery (geof:sfIntersects) gaat naar Virtuoso.
const EP = 'rce/gemeentegeschiedenis';
const VIRTUOSO = 'https://api.linkeddata.cultureelerfgoed.nl/datasets/rce/gemeentegeschiedenis/services/gemeentegeschiedenis/sparql';
const G = 'https://linkeddata.cultureelerfgoed.nl/erfgeo/gemeentegeschiedenis/graphs/';
const P = 'PREFIX plato: <https://w3id.org/plato#>\nPREFIX geo: <http://www.opengis.net/ont/geosparql#>\nPREFIX geof: <http://www.opengis.net/def/function/geosparql/>\n';
// Herindelingen; niet ContainedIn (provincie) en niet TransferredTo (alleen een stuk grondgebied).
const TYPEN = 'plato:MergedInto, plato:AbsorbedBy, plato:SucceededBy, plato:SplitInto';
export const TYPE_LABEL = { MergedInto: 'samengevoegd tot', AbsorbedBy: 'opgenomen in', SucceededBy: 'opgevolgd door', SplitInto: 'verdeeld over' };

const vals = uris => uris.map(u => `<${u}>`).join(' ');
const naamUit = uri => decodeURIComponent(uri.split('/').pop()).replace(/_/g, ' ');
const jaar = d => (d ?? '').slice(0, 4);

// Relaties vanaf (richting 'van') of naar (richting 'naar') een set gemeenten, in graph gemeentegeschiedenis én tooi
// (tooi heeft de herindelingen na 2021; graph identiteit koppelt de twee).
// De gemeente staat direct in het patroon (VALUES ?x): met een FILTER achteraf doorloopt Virtuoso alle relaties
// en loopt de service vast (503, gemeten op 1 december).
async function relaties(uris, richting, bron) {
  const rel = richting === 'van'
    ? t => `?a plato:attests_about ${t} ; plato:has_relation_type ?type ; plato:relates_to ?naar . BIND(${t} AS ?van)`
    : t => `?a plato:relates_to ${t} ; plato:has_relation_type ?type ; plato:attests_about ?van . BIND(${t} AS ?naar)`;
  const rest = `OPTIONAL { ?a plato:related_label ?label } OPTIONAL { ?a plato:attests_timespan/plato:start_earliest ?datum }
      OPTIONAL { ?van plato:entity_identifier ?vanId }
      OPTIONAL { ?h plato:attests_about ?van ; plato:form_status plato:Headword ; plato:attests_name/plato:toponym ?vanNaam }
      FILTER(?type IN (${TYPEN}))`;
  return sparql(bron, EP, `${P}SELECT DISTINCT ?van ?vanId ?vanNaam ?type ?naar ?label ?datum WHERE {
  VALUES ?x { ${vals(uris)} }
  { GRAPH <${G}gemeentegeschiedenis> { ${rel('?x')} ${rest} } }
  UNION { GRAPH <${G}tooi> { ${rel('?x')} ${rest} } }
  UNION { GRAPH <${G}identiteit> { ?i plato:identity_subject ?x ; plato:identity_object ?t }
          GRAPH <${G}tooi> { ${rel('?t')} ${rest} } }
} ORDER BY ?datum`).then(rijen => rijen.map(r => ({ ...r, type: r.type.split('#').pop(), vanNaam: r.vanNaam ?? r.vanId?.replace(/_/g, ' ') ?? naamUit(r.van), naarNaam: r.label ?? naamUit(r.naar) })));
}

// Opvolgers tot nu (hoogstens zes stappen); geeft de keten en de eindpunten.
async function opvolgers(start) {
  const keten = [];
  let rand = start, gezien = new Set(start);
  for (let stap = 0; stap < 6 && rand.length; stap++) {
    const r = await relaties(rand, 'van', stap ? `Gemeentegeschiedenis: opvolgers (stap ${stap + 1})` : 'Gemeentegeschiedenis: opvolgers');
    keten.push(...r);
    rand = [...new Set(r.map(x => x.naar))].filter(u => !gezien.has(u));
    rand.forEach(u => gezien.add(u));
  }
  const heeftOpvolger = new Set(keten.map(r => r.van));
  // Eindpunten op naam samenvoegen (dezelfde gemeente kan een URI uit gemeentegeschiedenis én uit tooi hebben).
  const eind = keten.filter(r => !heeftOpvolger.has(r.naar));
  return { keten, eind };
}

export async function zoekset(naam) {
  // Exacte identifier, in een paar schrijfwijzen (een FILTER op LCASE doorloopt alle 1.703 gemeenten en is traag).
  const schoon = naam.trim().replace(/["\\]/g, '');
  const hoofd = s => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  const zonderAccent = s => s.normalize('NFD').replace(/\p{M}/gu, '');
  const varianten = [...new Set([schoon, hoofd(schoon), zonderAccent(hoofd(schoon))].flatMap(v => [v, v.replace(/ /g, '_')]))];
  const gevonden = await sparql('Gemeentegeschiedenis: gemeente op naam', EP, `${P}SELECT ?gem ?id ?naam ?eind WHERE {
  GRAPH <${G}gemeentegeschiedenis> { VALUES ?id { ${varianten.map(v => `"${v}"`).join(' ')} } ?gem plato:entity_identifier ?id .
    OPTIONAL { ?h plato:attests_about ?gem ; plato:form_status plato:Headword .
               OPTIONAL { ?h plato:attests_timespan/plato:end_latest ?eind } OPTIONAL { ?h plato:attests_name/plato:toponym ?naam } } } } LIMIT 10`);
  if (!gevonden.length) return null;
  const start = gevonden.map(g => g.gem);
  const startNamen = gevonden.map(g => schoonNaam(g.naam ?? g.id.replace(/_/g, ' ')));
  const { keten, eind } = await opvolgers(start);
  let nu, terug = [];
  if (keten.length) {
    // Bestaat niet meer: de lijn naar nu (de buurgemeenten die mee opgingen horen niet bij de geschiedenis van deze plek).
    nu = [...new Set(eind.map(r => r.naarNaam))];
  } else {
    // Bestaat nog: alles waaruit zij is ontstaan, tot drie stappen terug.
    nu = startNamen;
    let rand = start;
    const gezien = new Set(start);
    for (let stap = 0; stap < 3 && rand.length && terug.length < 60; stap++) {
      const r = await relaties(rand, 'naar', stap ? `Gemeentegeschiedenis: voorgangers (stap ${stap + 1})` : 'Gemeentegeschiedenis: voorgangers');
      terug.push(...r);
      rand = [...new Set(r.map(x => x.van))].filter(u => !gezien.has(u));
      rand.forEach(u => gezien.add(u));
    }
  }
  const namen = [...new Set([...startNamen, ...keten.map(r => r.naarNaam), ...terug.map(r => r.vanNaam)].map(schoonNaam))].filter(Boolean);
  // Per oude naam: tot wanneer, en wat het werd
  const oud = new Map();
  for (const r of [...keten, ...terug]) { const n = schoonNaam(r.vanNaam); if (!nu.includes(n)) oud.set(n, { tot: jaar(r.datum), werd: r.naarNaam, type: r.type }); }
  return { gevonden, keten: uniekeRelaties(keten), nu, terug: uniekeRelaties(terug), namen, oud };
}

// "Heel [2]" en "Bergen (NH.)" zijn varianten in de bron; voor het zoeken telt de naam zelf.
const schoonNaam = n => String(n ?? '').replace(/\s*\[[^\]]+\]$/, '').replace(/\s*\((NH|ZH|L|Li|N\.?H\.?|Z\.?H\.?)\.?\)$/i, '').trim();

// gemeentegeschiedenis en tooi geven dezelfde herindeling soms allebei
export const uniekeRelaties = rijen => [...new Map(rijen.map(r => [`${r.vanNaam}|${r.type}|${r.naarNaam}|${(r.datum ?? '').slice(0, 10)}`, r])).values()];

export async function puntDoorDeTijd(lat, lon) {
  // De naam staat op de grens zelf (plato:attests_name). gemeentegeschiedenis.nl hangt de eerste grens van een nieuwe
  // gemeente aan het document van een voorganger, met de naam van de nieuwe: "Elst, 2001" heet Overbetuwe,
  // "Graafstroom, 2013" heet Molenwaard. De identifier van ?gem zou dan de verkeerde naam geven.
  const grenzen = await sparql('Gemeentegeschiedenis: punt door de tijd (Virtuoso)', VIRTUOSO, `${P}SELECT ?gem ?id ?grensNaam ?jaar ?a WHERE {
  GRAPH <${G}gemeentegeschiedenis> {
    ?a plato:attests_about ?gem ; plato:attests_geometry ?g ; plato:attests_timespan/plato:start_earliest ?jaar .
    ?g geo:asWKT ?wkt . FILTER(geof:sfIntersects(?wkt, "POINT(${lon} ${lat})"^^geo:wktLiteral))
    ?gem plato:entity_identifier ?id .
    OPTIONAL { ?a plato:attests_name/plato:toponym ?grensNaam } } } ORDER BY ?jaar`)
    .then(rijen => rijen.map(r => ({ ...r, naam: (r.grensNaam ?? r.id).trim() })));
  if (!grenzen.length) return { grenzen, keten: [] };
  // Herindelingen vanaf de gemeente van de eerste grens (niet de laatste: die hangt soms aan een voorganger, zie boven).
  const { keten } = await opvolgers([grenzen[0].gem]);
  return { grenzen: grenzen.map(g => ({ ...g, naam: g.naam.replace(/_/g, ' '), jaar: jaar(g.jaar) })), keten: uniekeRelaties(keten) };
}

// Eén grens als WKT (om op de kaart te tekenen)
export async function grens(attestatie) {
  const [r] = await sparql('Gemeentegeschiedenis: grens', EP, `${P}SELECT ?wkt WHERE { GRAPH <${G}gemeentegeschiedenis> {
  <${attestatie}> plato:attests_geometry ?g . ?g geo:asWKT ?wkt } } LIMIT 1`);
  return r?.wkt;
}
export { jaar };

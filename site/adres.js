// Zoeken op adres (7 december). Twee stappen, zonder DOM, voor de pagina en voor /api/plek:
//   1. het adres naar een punt en een BAG-verblijfsobject: de Locatieserver van PDOK (staat aanroepen vanuit de browser toe);
//   2. staat er op dat adres een rijksmonument? De kennisregistratie heeft per monument het BAG-verblijfsobject
//      (verblijfsobjectIdentificatie in de zoekdienst Erfgoed-ceo); 58.162 van de 63.098 rijksmonumenten hebben er een.
// Staat er geen monument, dan is het punt van het adres het uitgangspunt (het overzicht van een plek).
import { call, elastic } from './api.js';
import { BRONNEN, IS_RM, eerste } from './bronnen.js';

const PDOK = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/free';
const VELDEN = 'id,weergavenaam,straatnaam,huisnummer,huis_nlt,postcode,woonplaatsnaam,gemeentenaam,centroide_ll,adresseerbaarobject_id';
const VBO = 'https://linkeddata cultureelerfgoed nl/def/ceo-elastic#verblijfsobjectIdentificatie';
const FUNCTIE = 'https://linkeddata cultureelerfgoed nl/def/ceo-elastic#hoofdfunctie';
const plat = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Lijkt de vraag op een adres? Een straat met een huisnummer ("Grote Molenstraat 2 Elst") of een postcode met een
// huisnummer ("6661DJ 2"). Alleen een vermoeden: zoekAdres beslist (de straat en het huisnummer moeten kloppen).
export function lijktAdres(q) {
  const t = String(q ?? '').trim();
  if (!t || t.length > 120 || /[:"*]|\b(AND|OR)\b/.test(t) || /^(gemeente|gezicht|stadsgezicht|dorpsgezicht|werelderfgoed|bufferzone)\b/i.test(t)) return false;
  return /^\d{4}\s?[a-z]{2}[\s,]+\d+/i.test(t) || /[a-zà-ÿ]{3,}\.?\s+\d{1,5}\s?[a-z]?(?:[\s,-]|$)/i.test(t);
}

// De adressen bij een vraag, beste eerst. Een adres telt alleen als de straat (of de postcode) en het huisnummer in
// de vraag staan: de Locatieserver geeft anders altijd iets terug. Staat de plaats in de vraag, dan alleen die plaats.
export async function zoekAdres(q, max = 3) {
  const d = await call({
    bron: 'Is dit een adres? (PDOK Locatieserver)', soort: 'PDOK', accept: 'application/json', timeout: 10000,
    url: `${PDOK}?q=${encodeURIComponent(q)}&rows=10&fq=type:adres&fl=${VELDEN}`, tel: j => j.response?.docs?.length,
  });
  const vraag = ` ${plat(q)} `, zonderSpaties = vraag.replace(/ /g, ''), getallen = vraag.match(/\d+/g) ?? [];
  const past = a => getallen.includes(String(a.huisnummer))
    && (vraag.includes(` ${plat(a.straatnaam)} `) || (a.postcode && zonderSpaties.includes(plat(a.postcode))));
  const goed = (d.response?.docs ?? []).filter(past);
  const inPlaats = goed.filter(a => vraag.includes(` ${plat(a.woonplaatsnaam)} `) || (a.postcode && zonderSpaties.includes(plat(a.postcode))));
  // Staat het huisnummer precies zo in de vraag ("10", niet "10a"), dan alleen dat adres.
  const kandidaten = inPlaats.length ? inPlaats : goed, precies = kandidaten.filter(a => vraag.includes(` ${plat(a.huis_nlt)} `));
  const gezien = new Set();
  return (precies.length ? precies : kandidaten).map(a => {
    const m = /POINT\(([-\d.]+) ([-\d.]+)\)/.exec(a.centroide_ll ?? '');
    return m && { naam: a.weergavenaam, lat: Number(m[2]), lon: Number(m[1]), vbo: a.adresseerbaarobject_id ?? null, plaats: a.woonplaatsnaam, gemeente: a.gemeentenaam };
  }).filter(a => a && !gezien.has(a.naam) && gezien.add(a.naam)).slice(0, max);
}

// De rijksmonumenten op een adres: de objecten met dit BAG-verblijfsobject en de juridische status "rijksmonument".
// Eén adres kan meer monumenten hebben (Grote Molenstraat 2 in Elst: de kerk en de toren).
export async function monumentenOpAdres(vbo) {
  if (!vbo) return [];
  const bron = BRONNEN.find(b => b.key === 'erfgoed');
  const d = await elastic('Staat op dit adres een rijksmonument? (BAG-verblijfsobject)', bron.pad, { size: 8, query: { bool: { filter: [{ term: { [VBO]: String(vbo) } }, IS_RM] } } });
  return d.hits.hits.map(h => { const k = bron.kaart(h._source); return { rm: k.rm, titel: k.titel, sub: k.sub, functie: eerste(h._source, FUNCTIE), uri: h._source['@id'] ?? h._id }; }).filter(m => m.rm);
}

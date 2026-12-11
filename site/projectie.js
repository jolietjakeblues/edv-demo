// Van CEO naar één document: hoe een rijksmonument doorzoekbaar wordt.
// In rce/cho (CEO) staat wat je wilt vinden verspreid over knopen, één tot vier stappen van het object af. Een
// Elastic-service in TriplyDB maakt van elke knoop één document en doet geen joins. Daarom is er een zoekprojectie:
// een CONSTRUCT-vraag maakt per erfgoedobject één plat document (dataset rce/erfgoed, service Erfgoed-ceo).
// Dit bestand haalt beide kanten live op en legt ze naast elkaar; de uitleg staat in C:\AI\elastic-ceo\docs
// (achtergrond.md en voorbeeld-rm14948.md, hetzelfde monument als het hoofdvoorbeeld van de demo).
import { sparql, elastic } from './api.js';

const KENNIS = 'https://linkeddata.cultureelerfgoed.nl/cho-kennis/id/';
const GRAPH = 'https://linkeddata.cultureelerfgoed.nl/graph/instanties-rce';
const CE = 'https://linkeddata cultureelerfgoed nl/def/ceo-elastic#';
const CEO = 'https://linkeddata.cultureelerfgoed.nl/def/ceo#';
export const DIEPTE = 4;
// Een ander erfgoedobject (het complex waar het monument bij hoort, een terrein) is een verwijzing, geen tussenstap:
// daar loopt een pad niet doorheen, anders tellen de andere monumenten van het complex mee.
const OBJECT = '/id/(rijksmonument|complex|gezicht|werelderfgoed|archeologischterrein|archeologischonderzoeksgebied|vondstlocatie|archeologischcomplex|grondsporen|vondsten)/';
const tussen = v => `(STRSTARTS(STR(${v}), "${KENNIS}") && !REGEX(STR(${v}), "${OBJECT}"))`;

// Het laatste stuk van een IRI of veldnaam: ceo:volledigAdres -> volledigAdres.
export const lokaal = s => String(s).split(/[#/]/).pop();

// Alle paden van het monument naar een waarde, tot vier stappen. Een tussenstap is een knoop van de kennisregistratie
// (…/cho-kennis/id/…); een waarde is tekst, een getal, een begrip uit een thesaurus of een ander erfgoedobject. Alleen binnen de graph met de
// objecten zelf: de graphs met beelden kennen hetzelfde monumentnummer. Het label van een begrip staat in een andere
// graph, dus dat komt er buiten de GRAPH-clause bij (één stap extra).
const stap = n => {
  const regels = [`BIND(${n} AS ?stap)`];
  let van = '?rm';
  for (let i = 1; i < n; i++) {
    const anders = ['?rm', ...Array.from({ length: i - 1 }, (_, j) => `?n${j + 1}`)].map(k => `?n${i} != ${k}`).join(' && ');
    regels.push(`${van} ?p${i} ?n${i} . FILTER(${tussen(`?n${i}`)} && ${anders})`);
    van = `?n${i}`;
  }
  regels.push(`${van} ?p${n} ?o . FILTER(!${tussen('?o')})`);
  return `{ ${regels.join('\n      ')} }`;
};
export const padenQuery = rm => `PREFIX ceo: <${CEO}>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT DISTINCT ?stap ?p1 ?n1 ?p2 ?n2 ?p3 ?n3 ?p4 (SUBSTR(STR(?o), 1, 160) AS ?waarde) (isIRI(?o) AS ?iri) (STR(?l) AS ?label) WHERE {
  { SELECT DISTINCT ?stap ?p1 ?n1 ?p2 ?n2 ?p3 ?n3 ?p4 ?o WHERE { GRAPH <${GRAPH}> {
    ?rm a ceo:Rijksmonument ; ceo:rijksmonumentnummer "${rm}" .
    ${Array.from({ length: DIEPTE }, (_, i) => stap(i + 1)).join(' UNION\n    ')}
  } } }
  OPTIONAL { FILTER(isIRI(?o)) ?o skos:prefLabel|rdfs:label ?l }
} ORDER BY ?stap ?p1 ?n1 ?p2 ?n2 ?p3 ?n3 ?p4 LIMIT 3000`;

// Een rij uit SPARQL als pad: de eigenschappen, de knopen ertussen, en de knoop waar de waarde aan hangt.
function alsPad(r) {
  const preds = [r.p1, r.p2, r.p3, r.p4].filter(Boolean);
  const knopen = [r.n1, r.n2, r.n3].filter(Boolean);
  return {
    stappen: Number(r.stap), preds, knopen, laatste: lokaal(preds.at(-1)), waarde: r.waarde, iri: r.iri === 'true', labels: r.label ? [r.label] : [],
    sleutel: `${knopen.at(-1) ?? ''}|${preds.at(-1)}`,
  };
}
export const padTekst = p => p.preds.map(lokaal).join(' → ');

// Velden die in de projectie een andere naam hebben dan de laatste CEO-eigenschap van hun pad.
// (Zo staat het in de CONSTRUCT van de projectie, C:\AI\elastic-ceo\construct\alles.rq.)
const ANDERE_NAAM = { kadastraleGemeente: 'gemeentenaam', klasse: 'type', actor: 'heeftActor', rol: 'heeftRol', overigeOmschrijving: 'omschrijving' };
// Een jaartal is het jaar van een datum, aan het begin of het eind van een datering.
const JAAR = { beginjaar: 'heeftBeginDatering', eindjaar: 'heeftEindDatering' };
// Velden die de projectie zelf afleidt; daar hoort geen pad in de graph met de objecten bij.
const AFGELEID = {
  aantalBeelden: 'geteld: de beelden bij dit monument (graph met beelden)',
  afbeelding: 'één beeld uit de beeldbank (graph met beelden)',
  seeAlso: 'gemaakt van het monumentnummer: de link naar het register',
};

const jaarVan = d => String(Number((/^(-?\d{1,4})-\d\d-\d\d/.exec(d) ?? [])[1] ?? NaN));
const zelfdeKnoop = (a, b) => (a.knopen.at(-1) ?? '') === (b.knopen.at(-1) ?? '');
const zelfde = (waarde, v) => v === waarde || (waarde.length >= 160 && String(v).startsWith(waarde));

// Per veld van het document: uit welk pad in CEO komt het, en hoeveel stappen is dat?
// Eerst op naam (ceo:volledigAdres -> ceo-elastic:volledigAdres) met dezelfde waarde; anders op het label van een
// begrip (functie "Kerk" is het label van het begrip achter heeftFunctieNaam, dus één stap verder).
export function koppel(paden, doc) {
  const velden = [], gebruikt = new Set();
  for (const [sleutel, ruw] of Object.entries(doc)) {
    if (sleutel === '@id') continue;
    const naam = lokaal(sleutel), waarden = [].concat(ruw).map(String);
    const zoek = ANDERE_NAAM[naam] ?? naam;
    const kort = (a, b) => a.stappen - b.stappen;
    let passend = paden.filter(p => p.laatste === zoek && waarden.some(v => zelfde(p.waarde, v))), viaLabel = false, jaar = false;
    if (!passend.length && JAAR[naam]) {
      passend = paden.filter(p => p.laatste === 'datum' && p.preds.some(x => lokaal(x) === JAAR[naam]) && waarden.some(v => jaarVan(p.waarde) === v));
      jaar = passend.length > 0;
    }
    let pad = passend.sort(kort)[0];
    // Een veld met meer waarden (twee adressen, drie bouwjaren) komt uit meer knopen: die gaan allemaal mee.
    for (const p of passend) gebruikt.add(p.sleutel);
    if (!pad && !AFGELEID[naam]) {
      const metLabel = paden.filter(p => p.iri && p.labels.some(l => waarden.includes(l))).sort(kort);
      // "oorspronkelijkeFunctie" hoort bij het pad via heeftOorspronkelijkeFunctie, en "hoofdfunctie" bij de functie
      // die zelf "hoofdfunctie true" heeft; niet bij het eerste het beste begrip met dat label.
      pad = metLabel.find(p => p.preds.some(x => lokaal(x).toLowerCase().includes(naam.toLowerCase())))
        ?? metLabel.find(p => paden.some(q => q.laatste === naam && zelfdeKnoop(q, p))) ?? metLabel[0];
      viaLabel = !!pad;
      if (pad) for (const p of metLabel) if (padTekst(p) === padTekst(pad)) gebruikt.add(p.sleutel);
    }
    // Het kenmerk waar het veld op kiest (ceo:hoofdfunctie true) gaat zo ook mee, al staat het niet letterlijk in het document.
    if (viaLabel) for (const q of paden) if (q.laatste === naam && zelfdeKnoop(q, pad)) gebruikt.add(q.sleutel);
    velden.push({
      naam, eigen: sleutel.startsWith(CE), waarden, pad: pad ?? null, viaLabel, jaar,
      stappen: pad ? pad.stappen + (viaLabel ? 1 : 0) : null, afgeleid: pad ? null : (AFGELEID[naam] ?? 'niet gevonden binnen vier stappen'),
    });
  }
  // Wat in CEO staat en niet in het document: per knoop en eigenschap één regel, het kortste pad. De klasse van een
  // tussenknoop (rdf:type) telt niet: die zegt alleen wat voor knoop het is.
  const weg = new Map();
  for (const p of paden) {
    if (gebruikt.has(p.sleutel) || p.laatste === 'type') continue;
    const al = weg.get(p.sleutel);
    if (!al || p.stappen < al.stappen) weg.set(p.sleutel, p);
  }
  return { velden, weggelaten: [...weg.values()].sort((a, b) => a.stappen - b.stappen || padTekst(a).localeCompare(padTekst(b))) };
}

// Beide kanten van één rijksmonument: de paden in rce/cho, het document in de zoekprojectie, en ter vergelijking
// hetzelfde object in de schema.org-index.
export async function vanCeoNaarDocument(rm) {
  if (!/^\d+$/.test(String(rm))) throw new Error('geen rijksmonumentnummer');
  const [rijen, ceo] = await Promise.all([
    sparql('Van CEO naar document: de onderdelen (knopen) in rce/cho', 'rce/cho', padenQuery(rm)),
    elastic('Van CEO naar document: het document in Erfgoed-ceo', 'rce/erfgoed/services/Erfgoed-ceo', {
      size: 1, query: { bool: { filter: [{ term: { [`${CE}rijksmonumentnummer`]: String(rm) } }, { term: { [`${CE}klasse`]: `${CEO}Rijksmonument` } }] } },
    }),
  ]);
  // Hetzelfde pad met meer labels (per taal, per graph) is één pad met al die labels.
  const gezien = new Map();
  for (const r of rijen) {
    const p = alsPad(r), k = `${p.preds.join('|')}|${p.knopen.join('|')}|${p.waarde}`, al = gezien.get(k);
    if (!al) gezien.set(k, p); else for (const l of p.labels) if (!al.labels.includes(l)) al.labels.push(l);
  }
  const paden = [...gezien.values()];
  const treffer = ceo.hits.hits[0] ?? null;
  const knopen = new Set(paden.flatMap(p => p.knopen));
  // De schema.org-index heeft hetzelfde object onder dezelfde URI. Lukt die vraag niet, dan valt alleen de vergelijking weg.
  const sdo = treffer ? await elastic('Van CEO naar document: hetzelfde object in schema.org', 'rce/erfgoed-sdo/services/Erfgoed-sdo-nl5', {
    size: 1, query: { ids: { values: [treffer._id] } },
  }).then(d => d.hits.hits[0]?._source ?? null).catch(() => null) : null;
  const { velden, weggelaten } = treffer ? koppel(paden, treffer._source) : { velden: [], weggelaten: [] };
  return {
    uri: treffer?._id ?? null, paden, aantalKnopen: knopen.size + 1, soortenKnopen: [...new Set([...knopen].map(k => k.slice(KENNIS.length).split('/')[0]))],
    velden, weggelaten, maxStappen: Math.max(0, ...velden.map(v => v.stappen ?? 0)),
    sdoVelden: sdo ? Object.keys(sdo).filter(k => k !== '@id').map(lokaal) : null,
  };
}

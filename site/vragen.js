// Vragen aan de kennisgraaf (#sparql): vijf klare vragen die de zoekdienst niet kan beantwoorden, elk met één klik.
// De zoekdienst zoekt in één document per monument; verbanden uit de kennisregistratie zijn daarin weggevallen. Het
// voorbeeld hier is de architect: die hangt in rce/cho niet aan het monument, maar aan een gebeurtenis met een actor
// in een rol (monument -> ceo:heeftGebeurtenis -> ceo:heeftActorEnRol -> ceo:heeftActor). In het zoekdocument staat
// hij niet; daar is een architect alleen een woord in de omschrijving.
// De vragen gaan live naar de SPARQL-ingang van rce/cho, via call(): ze staan dus in het paneel API-verkeer, met de
// curl-opdracht en de CSV-knop. Bij de demo hoeft niemand een query te typen; aanpassen kan wel (uitklap).
// Nagemeten op 7 december 2026: 63.133 rijksmonumenten, 5.591 met een architect, 6.443 koppelingen; Dudok 64
// monumenten in 0,4 s; Cuypers 81 monumenten onder 14 schrijfwijzen, tegen 366 als woord in de zoekdienst.
import { call, elastic, LDV } from './api.js';
import { el, link, nl } from './status.js';
import { BRONNEN, IS_RM, STATUS_RM } from './bronnen.js';
import { geometryFor, WKT_FIELD } from './geo.js';
import { bewaarCsv, bewaarGeoJson, downloadbalk } from './download.js';

const DATASET = 'rce/cho';
const ENDPOINT = `${LDV}/${DATASET}/sparql`;
const ZOEKDIENST = BRONNEN.find(b => b.key === 'erfgoed');
const PDOK = 'https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/standaard/EPSG:3857/{z}/{x}/{y}.png';
const MAX_RIJEN = 500;

// De rol "architect / bouwkundige / constructeur" in de thesaurus van de RCE.
const ROL_ARCHITECT = 'https://data.cultureelerfgoed.nl/term/id/rn/ba2c63aa-496d-4762-8538-2ac1492b6f1c';
const PRE = `PREFIX ceo: <https://linkeddata.cultureelerfgoed.nl/def/ceo#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>`;
// De objecten en hun kennis staan in de graph instanties-rce; wie de actor is en in welke rol, staat (als verwijzing
// naar een begrip) in de graph actorenrol. In instanties-rce staan actor en rol alleen als tekst.
const INST = 'GRAPH <https://linkeddata.cultureelerfgoed.nl/graph/instanties-rce>';
const ACTOR = 'GRAPH <https://linkeddata.cultureelerfgoed.nl/graph/actorenrol>';
// Een rijksmonument: de klasse én de juridische status "rijksmonument" (zelfde regel als SPARQL_IS_RM in bronnen.js).
const RM = `?rm a ceo:Rijksmonument ;
        ceo:heeftJuridischeStatus <${STATUS_RM}>`;
// Van het monument naar de koppeling met een actor, alleen formeel standpunt.
const NAAR_ACTOR = `ceo:heeftGebeurtenis ?gebeurtenis .
    ?gebeurtenis ceo:formeelStandpunt true ;
        ceo:heeftActorEnRol ?actorEnRol .`;

// De naam uit het invulveld als filter: elk woord moet in de naam van de actor staan ("Metzelaar, J.F." -> metzelaar
// en j.f.). Aanhalingstekens en backslashes gaan eruit, zodat de naam niet uit de tekst van de query kan breken.
const woorden = naam => naam.toLowerCase().replace(/["\\<>{}]/g, ' ').split(/[\s,;]+/).filter(Boolean).slice(0, 6);
const naamFilter = (v, naam) => `FILTER(${woorden(naam).map(w => `CONTAINS(LCASE(STR(${v})), "${w}")`).join(' && ')})`;
// Dezelfde naam als zoekvraag voor de zoekdienst: alleen de echte woorden (geen voorletters), allemaal verplicht.
const zoekvraag = naam => { const w = woorden(naam); const echt = w.filter(x => /^[\p{L}-]{3,}$/u.test(x)); return (echt.length ? echt : w).map(x => `"${x}"`).join(' AND '); };

const hashVan = (v, naam) => `#sparql=${v.id}${v.naam ? `:${encodeURIComponent(naam || v.naam)}` : ''}`;
const titelVan = (v, naam) => (typeof v.titel === 'function' ? v.titel(naam || v.naam) : v.titel);
const intern = (href, tekst) => { const a = el('a', null, tekst); a.href = href; return a; };
const tegel = (getal, tekst, cls = '') => el('div', `tegel ${cls}`, el('strong', null, getal), el('span', null, tekst));
const procent = (deel, geheel) => `${(100 * deel / geheel).toLocaleString('nl-NL', { maximumFractionDigits: 1 })}%`;
// Tel per waarde van een kolom, meeste eerst.
function telPer(rijen, kolom) {
  const m = new Map();
  for (const r of rijen) if (r[kolom]) m.set(r[kolom], (m.get(r[kolom]) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}

// ---------------------------------------------------------------- de vijf vragen
// titel: wat op de knop staat; uitleg: waarom dit een vraag voor de graaf is; query(naam): de SPARQL;
// naam: de naam die klaarstaat (alleen bij vragen over één architect); toon(rijen, ctx): wat boven de tabel komt;
// tabel: false als de uitkomst alleen uit getallen bestaat; extra(naam): een tweede vraag, aan de zoekdienst.
const VRAGEN = [
  {
    id: 'dekking',
    titel: 'Bij hoeveel rijksmonumenten staat de architect als gegeven?',
    uitleg: 'In de kennisregistratie hangt de architect niet aan het monument zelf, maar aan een gebeurtenis (de bouw) met een actor in de rol “architect / bouwkundige / constructeur”. Deze vraag telt hoe vaak dat is vastgelegd.',
    tabel: false,
    query: () => `${PRE}
# Hoeveel rijksmonumenten zijn er, en bij hoeveel is een architect vastgelegd (formeel standpunt)?
SELECT ?rijksmonumenten ?metArchitect ?koppelingen WHERE {
  { SELECT (COUNT(DISTINCT ?rm) AS ?rijksmonumenten) WHERE {
      ${INST} { ${RM} }
  } }
  { SELECT (COUNT(DISTINCT ?rm) AS ?metArchitect) (COUNT(DISTINCT ?actorEnRol) AS ?koppelingen) WHERE {
      ${INST} {
        ${RM} ;
        ${NAAR_ACTOR}
      }
      ${ACTOR} { ?actorEnRol ceo:heeftRol <${ROL_ARCHITECT}> }
  } }
}`,
    toon([r]) {
      if (!r) return [];
      const totaal = Number(r.rijksmonumenten), met = Number(r.metArchitect);
      return [
        el('div', 'tegels',
          tegel(nl(totaal), 'rijksmonumenten (juridische status “rijksmonument”)'),
          tegel(nl(met), `met een architect als gegeven: ${procent(met, totaal)}`, 'letop'),
          tegel(nl(r.koppelingen), 'koppelingen tussen een monument en een architect')),
        el('p', null, `Bij ongeveer één op de ${Math.round(totaal / met)} rijksmonumenten is de architect vastgelegd als gegeven. Bij de andere staat hij hooguit in de tekst van de omschrijving. Elk antwoord op dit scherm gaat dus over wat is vastgelegd, niet over alles wat een architect heeft gebouwd.`),
      ];
    },
  },
  {
    id: 'meeste',
    titel: 'Welke architect heeft de meeste rijksmonumenten op zijn naam?',
    uitleg: 'Tellen over alle rijksmonumenten, langs een verband van drie stappen: monument, gebeurtenis, architect. De zoekdienst kent dat verband niet en kan deze lijst dus niet maken.',
    query: () => `${PRE}
# De 25 architecten met de meeste rijksmonumenten (formeel standpunt)
SELECT ?architect (COUNT(DISTINCT ?rm) AS ?rijksmonumenten) WHERE {
  ${INST} {
    ${RM} ;
        ${NAAR_ACTOR}
  }
  ${ACTOR} {
    ?actorEnRol ceo:heeftRol <${ROL_ARCHITECT}> ;
        ceo:heeftActor ?actor .
    ?actor rdfs:label ?architect .
  }
}
GROUP BY ?architect
ORDER BY DESC(?rijksmonumenten) ?architect
LIMIT 25`,
    toon: rijen => (rijen.length ? [el('p', null, 'Klik op een naam voor de monumenten van die architect. De namen staan zoals ze zijn geregistreerd: een bureau of een dienst (Publieke Werken) telt ook als architect.')] : []),
  },
  {
    id: 'oeuvre',
    naam: 'Dudok',
    titel: naam => `Welke rijksmonumenten zijn van ${naam}?`,
    uitleg: 'Alle rijksmonumenten waar deze naam als architect is vastgelegd, met de oorspronkelijke functie, de plaats en de ligging. In de zoekdienst is de architect alleen een woord in de omschrijving.',
    query: naam => `${PRE}
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
# De rijksmonumenten van één architect, met functie, woonplaats, gemeente en ligging (formeel standpunt)
SELECT ?rijksmonumentnummer (SAMPLE(?nm) AS ?naam) (SAMPLE(?functienaam) AS ?functie)
       (SAMPLE(?plaats) AS ?woonplaats) (SAMPLE(?gemeentenaam) AS ?gemeente)
       (SAMPLE(?architect) AS ?geregistreerdAls) (SAMPLE(?ligging) AS ?wkt) WHERE {
  ${ACTOR} {
    ?actor rdfs:label ?architect .
    ${naamFilter('?architect', naam)}
    ?actorEnRol ceo:heeftActor ?actor ;
        ceo:heeftRol <${ROL_ARCHITECT}> .
  }
  ${INST} {
    ${RM} ;
        ceo:rijksmonumentnummer ?rijksmonumentnummer ;
        ${NAAR_ACTOR}
    OPTIONAL { ?rm ceo:heeftNaam ?n . ?n ceo:formeelStandpunt true ; ceo:naam ?nm }
    OPTIONAL { ?rm ceo:heeftOorspronkelijkeFunctie ?f . ?f ceo:formeelStandpunt true ; ceo:heeftFunctieNaam ?functie_ }
    OPTIONAL { ?rm ceo:heeftBasisregistratieRelatie/ceo:heeftBAGRelatie/ceo:woonplaatsnaam ?plaats }
    OPTIONAL { ?rm ceo:heeftBasisregistratieRelatie/ceo:heeftGemeente ?gemeente_ }
    OPTIONAL { ?rm ceo:heeftGeometrie/geo:asWKT ?ligging }
  }
  OPTIONAL { ?functie_ skos:prefLabel ?functienaam . FILTER(lang(?functienaam) = "nl") }
  OPTIONAL { ?gemeente_ skos:prefLabel ?gemeentenaam }
}
GROUP BY ?rijksmonumentnummer
ORDER BY ?woonplaats ?rijksmonumentnummer
LIMIT ${MAX_RIJEN}`,
    toon(rijen, { naam }) {
      if (!rijen.length) return [el('p', null, `Bij geen enkel rijksmonument is “${naam}” als architect vastgelegd. Probeer alleen de achternaam, of `, intern(hashVan(VRAAG.woord, naam), 'kijk of de naam als woord in de zoekdienst voorkomt'), '.')];
      const als = telPer(rijen, 'geregistreerdAls'), plaatsen = telPer(rijen, 'woonplaats');
      return [
        el('p', null, el('strong', null, `${nl(rijen.length)} rijksmonumenten`), ` met “${naam}” als architect${rijen.length === MAX_RIJEN ? ` (de eerste ${MAX_RIJEN})` : ''}.`,
          plaatsen.length ? ` De meeste staan in ${plaatsen.slice(0, 3).map(([p, n]) => `${p} (${nl(n)})`).join(', ')}.` : ''),
        el('p', 'bronregel', 'Geregistreerd als: ', als.slice(0, 8).map(([a, n]) => `${a} (${nl(n)})`).join(' · '), als.length > 8 ? ` · en ${als.length - 8} andere` : '', '. ',
          intern(hashVan(VRAAG.schrijfwijzen, naam), 'Alle schrijfwijzen'), ' · ', intern(hashVan(VRAAG.woord, naam), 'vergelijk met de zoekdienst')),
      ];
    },
  },
  {
    id: 'schrijfwijzen',
    naam: 'Cuypers',
    titel: naam => `Onder welke schrijfwijzen staat ${naam} geregistreerd?`,
    uitleg: 'Een vraag over de kwaliteit van de data: dezelfde architect staat vaak onder meer schrijfwijzen in de lijst van actoren.',
    query: naam => `${PRE}
# Onder welke schrijfwijzen staat deze naam als architect geregistreerd, en bij hoeveel rijksmonumenten?
SELECT ?geregistreerdAls (COUNT(DISTINCT ?rm) AS ?rijksmonumenten) WHERE {
  ${ACTOR} {
    ?actor rdfs:label ?geregistreerdAls .
    ${naamFilter('?geregistreerdAls', naam)}
    ?actorEnRol ceo:heeftActor ?actor ;
        ceo:heeftRol <${ROL_ARCHITECT}> .
  }
  ${INST} {
    ${RM} ;
        ${NAAR_ACTOR}
  }
}
GROUP BY ?geregistreerdAls
ORDER BY DESC(?rijksmonumenten) ?geregistreerdAls`,
    toon(rijen, { naam }) {
      if (!rijen.length) return [el('p', null, `“${naam}” staat bij geen enkel rijksmonument als architect geregistreerd. Probeer alleen de achternaam.`)];
      return [
        el('p', null, el('strong', null, `${nl(rijen.length)} ${rijen.length === 1 ? 'schrijfwijze' : 'schrijfwijzen'}`), ` van “${naam}” als architect van een rijksmonument.`),
        el('p', 'bronregel', 'Elke schrijfwijze is een eigen begrip in de lijst van actoren: de kennisregistratie weet niet dat ze over dezelfde persoon gaan. Een achternaam kan ook van meer personen zijn. Klik op een schrijfwijze voor de monumenten. ',
          intern(hashVan(VRAAG.oeuvre, naam), 'Alle monumenten bij deze naam'), ' · ', intern(hashVan(VRAAG.woord, naam), 'vergelijk met de zoekdienst')),
      ];
    },
  },
  {
    id: 'woord',
    naam: 'Cuypers',
    titel: naam => `${naam} als gegeven of als woord: wat vindt de zoekdienst?`,
    uitleg: 'Dezelfde naam op twee manieren gevraagd: als architect in de kennisregistratie (SPARQL) en als woord in de zoekdienst (Elastic).',
    tabel: false,
    query: naam => `${PRE}
# Bij hoeveel rijksmonumenten is deze naam als architect vastgelegd, en onder hoeveel schrijfwijzen?
SELECT (COUNT(DISTINCT ?rm) AS ?rijksmonumenten) (COUNT(DISTINCT ?architect) AS ?schrijfwijzen) WHERE {
  ${ACTOR} {
    ?actor rdfs:label ?architect .
    ${naamFilter('?architect', naam)}
    ?actorEnRol ceo:heeftActor ?actor ;
        ceo:heeftRol <${ROL_ARCHITECT}> .
  }
  ${INST} {
    ${RM} ;
        ${NAAR_ACTOR}
  }
}`,
    // Dezelfde naam als woord in het zoekdocument van een rijksmonument (alle velden: omschrijving, naam, adres).
    extra: naam => elastic(`Zoekdienst: het woord “${naam}” bij rijksmonumenten`, ZOEKDIENST.pad,
      { size: 0, track_total_hits: true, query: { bool: { must: [{ query_string: { query: zoekvraag(naam) } }], filter: IS_RM.bool.filter } } }).then(d => d.hits.total.value),
    toon([r], { naam, extra }) {
      if (!r) return [];
      const woord = typeof extra === 'number' ? nl(extra) : '—';
      return [
        el('div', 'tegels',
          tegel(nl(r.rijksmonumenten), `rijksmonumenten met “${naam}” als architect: een gegeven in de kennisregistratie (SPARQL), onder ${nl(r.schrijfwijzen)} ${Number(r.schrijfwijzen) === 1 ? 'schrijfwijze' : 'schrijfwijzen'}`),
          tegel(woord, `rijksmonumenten met het woord “${naam}” ergens in het zoekdocument (Elastic ${ZOEKDIENST.dienst})`, 'letop')),
        typeof extra === 'number' ? null : el('p', 'foutmelding', `De zoekdienst antwoordde niet: ${extra?.fout ?? 'onbekende fout'}.`),
        el('p', null, 'De zoekdienst vindt het woord, maar weet niet wat het daar doet: de architect, een straatnaam, of een vergelijking in de omschrijving. De kennisregistratie weet dat wel, maar alleen bij de monumenten waar de architect is vastgelegd. De twee getallen tellen dus iets anders, en het verschil laat zien hoeveel kennis nog alleen in tekst staat.'),
        el('p', null, intern(hashVan(VRAAG.oeuvre, naam), 'Bekijk de monumenten (gegeven)'), ' · ', intern(`#zoek=${encodeURIComponent(naam)}`, 'bekijk de treffers in de zoekdienst (woord)'), ' · ', intern(hashVan(VRAAG.schrijfwijzen, naam), 'de schrijfwijzen')),
      ];
    },
  },
];
const VRAAG = Object.fromEntries(VRAGEN.map(v => [v.id, v]));
// Namen die klaarstaan onder het invulveld.
const NAMEN = ['Dudok', 'Kropholler', 'Cuypers', 'Berlage', 'Metzelaar'];

// ---------------------------------------------------------------- de uitkomst tekenen
const GETAL = /#(integer|decimal|double|float|long|int|nonNegativeInteger)$/;
const kortIri = iri => iri.replace(/^https?:\/\/(linkeddata|data)\.cultureelerfgoed\.nl\//, '').replace(/^https?:\/\//, '');
// Eén cel: een rijksmonumentnummer en de naam van een architect zijn een link binnen de demo, een IRI een link naar buiten.
function cel(kolom, v) {
  if (!v) return el('td', null, '');
  if (kolom === 'rijksmonumentnummer') return el('td', null, intern(`#rm=${v.value}`, v.value));
  if (kolom === 'architect' || kolom === 'geregistreerdAls') return el('td', null, intern(hashVan(VRAAG.oeuvre, v.value), v.value));
  if (v.type === 'uri') return el('td', null, link(v.value, kortIri(v.value)));
  if (GETAL.test(v.datatype ?? '')) return el('td', 'getal', nl(v.value));
  return el('td', null, v.value.length > 300 ? `${v.value.slice(0, 300)}…` : v.value);
}
function tabel(kolommen, bindings) {
  // In een eigen vak: een brede tabel schuift dan zelf, niet de hele pagina.
  return el('div', 'tabelvak', el('table', 'status uitkomst',
    el('thead', null, el('tr', null, kolommen.map(k => el('th', null, k)))),
    el('tbody', null, bindings.slice(0, MAX_RIJEN).map(b => el('tr', null, kolommen.map(k => cel(k, b[k])))))));
}
// De kolom wkt gaat niet in de tabel maar op de kaart. Een vlak krijgt ook een punt: op de schaal van het land is het
// vlak van één gebouw niet te zien.
function opKaart(bindings) {
  const items = bindings.map(b => ({ b, geom: b.wkt ? geometryFor({ [WKT_FIELD]: b.wkt.value }) : null })).filter(i => i.geom);
  if (!items.length || typeof L === 'undefined') return null;
  const node = el('div', 'kaart');
  const teken = () => {
    const map = L.map(node, { scrollWheelZoom: false });
    L.tileLayer(PDOK, { minZoom: 6, maxZoom: 19, attribution: 'Kaart: PDOK / Kadaster' }).addTo(map);
    const groep = L.featureGroup().addTo(map);
    for (const { b, geom } of items) {
      const rm = b.rijksmonumentnummer?.value;
      const popup = el('div', null, el('strong', null, b.naam?.value ?? b.functie?.value ?? (rm ? `Rijksmonument ${rm}` : 'Object')),
        el('div', null, [b.naam && b.functie?.value, b.woonplaats?.value ?? b.gemeente?.value, rm && `rijksmonument ${rm}`].filter(Boolean).join(' · ')),
        rm ? intern(`#rm=${rm}`, 'Bekijk overzicht →') : null);
      if (geom.kind === 'vlak') L.polygon(geom.polygons, { color: '#c0392b', weight: 2, fillOpacity: 0.15 }).addTo(groep);
      L.circleMarker([geom.point.lat, geom.point.lon], { radius: 6, color: '#fff', weight: 1.5, fillColor: '#c0392b', fillOpacity: 0.95 }).bindPopup(popup).addTo(groep);
    }
    map.fitBounds(groep.getBounds().pad(0.1), { maxZoom: 15 });
  };
  return { node, teken, items };
}

// ---------------------------------------------------------------- het scherm
// waarde: wat achter "#sparql=" staat: de vraag, en bij een vraag over één architect de naam ("oeuvre:Dudok").
export function toonSparql(scherm, waarde = '') {
  const [id, ...rest] = waarde.split(':');
  const vraag = VRAAG[id] ?? VRAGEN[0];
  const naam = vraag.naam ? (woorden(rest.join(':')).length ? rest.join(':').trim() : vraag.naam) : '';
  const titel = titelVan(vraag, naam);
  const klaar = vraag.query(naam);

  const knoppen = el('ol', 'vraagknoppen', VRAGEN.map((v, i) => {
    const a = intern(hashVan(v, v === vraag ? naam : v.naam), '');
    a.append(el('span', 'nr', i + 1), ' ', titelVan(v, v === vraag ? naam : v.naam));
    if (v === vraag) { a.className = 'nu'; a.setAttribute('aria-current', 'true'); }
    return el('li', null, a);
  }));

  const uit = el('div', 'uitkomst-vak'); uit.setAttribute('aria-live', 'polite');
  // Het formulier: bij een vraag over één architect de naam, en altijd de knop om de vraag (opnieuw) te stellen.
  const invoer = vraag.naam ? el('input') : null;
  if (invoer) { invoer.type = 'search'; invoer.value = naam; invoer.autocomplete = 'off'; invoer.setAttribute('aria-label', 'Naam van de architect'); invoer.placeholder = `bv. ${vraag.naam}`; }
  const stel = el('button', 'knop vol', vraag.naam ? 'Vraag' : 'Vraag opnieuw'); stel.type = 'submit';
  const form = el('form', 'plekform', invoer ? el('label', null, 'Architect: ', invoer) : null, stel);
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const n = invoer?.value.trim() || vraag.naam || '';
    // Een andere naam is een ander adres (zo werkt ook de knop Terug); dezelfde naam stelt de vraag opnieuw.
    if (invoer && n !== naam) location.hash = hashVan(vraag, n).slice(1); else voer(klaar, false);
  });
  const probeer = vraag.naam ? el('p', 'voorbeelden', 'Probeer: ', NAMEN.flatMap((n, i) => [i ? ' · ' : '', intern(hashVan(vraag, n), n)])) : null;

  // De query: te lezen en aan te passen, maar dat hoeft niet.
  const veld = el('textarea', 'query'); veld.value = klaar; veld.rows = klaar.split('\n').length + 1; veld.spellcheck = false;
  veld.setAttribute('aria-label', 'De SPARQL-vraag');
  const draai = el('button', 'knop', 'Voer deze query uit'); draai.type = 'button';
  const terug = el('button', 'knop', 'Zet de klare vraag terug'); terug.type = 'button';
  draai.addEventListener('click', () => voer(veld.value, veld.value.trim() !== klaar.trim()));
  terug.addEventListener('click', () => { veld.value = klaar; });
  const kopieer = el('button', 'knop', 'kopieer het adres'); kopieer.type = 'button';
  kopieer.addEventListener('click', () => navigator.clipboard?.writeText(ENDPOINT).then(() => { kopieer.textContent = 'gekopieerd'; }));
  const details = el('details', 'uitklap', el('summary', null, 'Bekijk de SPARQL-vraag (aanpassen kan, hoeft niet)'), veld,
    el('p', null, draai, ' ', terug),
    el('p', 'bronregel', 'De vraag gaat naar ', el('code', null, ENDPOINT), ' ', kopieer, ' Dat is de SPARQL-ingang van de kennisregistratie in de Linked Data Voorziening: openbaar, alleen lezen. Alleen SELECT en ASK geven hier een tabel.'));

  scherm.replaceChildren(el('section', 'hulp sparql',
    el('h1', null, 'Vragen aan de kennisgraaf'),
    el('p', null, 'De zoekdienst zoekt in één document per monument. Verbanden uit de kennisregistratie zijn daarin weggevallen: wie de architect was, staat er alleen als woord in een omschrijving. Hier gaat de vraag rechtstreeks naar de linked data (', el('code', null, DATASET), '), met SPARQL. De vragen staan klaar: klik er een aan en het antwoord komt live uit de bron.'),
    knoppen,
    el('h2', null, titel),
    el('p', null, vraag.uitleg, ' Alleen kennis die formeel standpunt van de RCE is.'),
    form, probeer, details, uit));

  // Stel de vraag. eigen: de query is aangepast; dan alleen de tabel en de kaart, zonder de uitleg van de klare vraag.
  async function voer(query, eigen) {
    uit.replaceChildren(el('p', 'laden', 'De vraag gaat naar de kennisregistratie (rce/cho)…'));
    const t0 = performance.now();
    let d, extra = null;
    try {
      [d, extra] = await Promise.all([
        call({ bron: `SPARQL-vraag: ${eigen ? 'eigen query' : titel}`, soort: 'SPARQL', url: ENDPOINT, form: { query }, accept: 'application/sparql-results+json', timeout: 30000,
          tel: j => j.results?.bindings?.length ?? (j.boolean == null ? null : 1) }),
        eigen || !vraag.extra ? null : vraag.extra(naam).catch(e => ({ fout: e.message })),
      ]);
    } catch (e) {
      const waarom = /time-out|geen antwoord/.test(e.message) ? 'De vraag duurde langer dan 30 seconden. Maak hem kleiner, bijvoorbeeld met een LIMIT of binnen één graph.'
        : /400/.test(e.message) ? 'De query klopt niet (HTTP 400). De melding van de dienst staat rechts in het paneel API-verkeer.'
          : /JSON|Unexpected/.test(e.message) ? 'Het antwoord is geen tabel. Alleen SELECT en ASK geven hier een uitkomst.' : `De dienst antwoordde niet: ${e.message}.`;
      uit.replaceChildren(el('p', 'foutmelding', waarom), eigen ? el('p', null, 'Met “Zet de klare vraag terug” staat de oorspronkelijke vraag er weer.') : el('p', null, 'De vraag opnieuw stellen kan met de knop hierboven.'));
      return;
    }
    const ms = Math.round(performance.now() - t0);
    const voet = el('p', 'bronregel', `Live uit ${DATASET} in ${nl(ms)} ms. De vraag staat rechts in het paneel API-verkeer, met de curl-opdracht.`);
    if (d.boolean != null) { uit.replaceChildren(el('div', 'tegels', tegel(d.boolean ? 'ja' : 'nee', 'het antwoord op de ASK-vraag')), voet); return; }
    const kolommen = d.head?.vars ?? [], bindings = d.results?.bindings ?? [];
    const rijen = bindings.map(b => Object.fromEntries(kolommen.map(k => [k, b[k]?.value ?? ''])));
    const boven = eigen ? [el('p', null, el('strong', null, `${nl(rijen.length)} ${rijen.length === 1 ? 'rij' : 'rijen'}`), ' op de aangepaste query.')] : vraag.toon(rijen, { naam, extra }).filter(Boolean);
    const kaart = opKaart(bindings);
    const zichtbaar = kolommen.filter(k => k !== 'wkt');
    const toonTabel = (eigen || vraag.tabel !== false) && rijen.length > 0;
    const deel = eigen ? 'sparql-eigen-query' : `sparql-${vraag.id}${naam ? `-${naam}` : ''}`;
    const downloads = rijen.length ? downloadbalk('Download:', [
      ['CSV', () => { bewaarCsv(deel, rijen, kolommen); return `${nl(rijen.length)} rijen`; }],
      ...(kaart ? [['GeoJSON', () => `${nl(bewaarGeoJson(deel, kaart.items.map(({ b, geom }) => ({ geom, ...Object.fromEntries(zichtbaar.map(k => [k, b[k]?.value ?? null])) }))))} objecten met een ligging`]] : []),
    ]) : null;
    uit.replaceChildren(...boven, kaart?.node ?? '', downloads ?? '',
      toonTabel ? tabel(zichtbaar, bindings) : '',
      toonTabel && bindings.length > MAX_RIJEN ? el('p', 'bronregel', `De tabel toont de eerste ${MAX_RIJEN} van ${nl(bindings.length)} rijen; de download heeft ze allemaal.`) : '',
      kaart && kaart.items.length < rijen.length ? el('p', 'bronregel', `${nl(kaart.items.length)} van de ${nl(rijen.length)} staan op de kaart; de andere hebben geen ligging in het antwoord.`) : '',
      voet);
    kaart?.teken(); // pas tekenen als de kaart in de pagina staat (Leaflet meet dan de breedte)
  }
  voer(klaar, false);
}

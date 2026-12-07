// Datadictionary (#velden, #velden=<account/dataset>, #velden=<account/dataset>|<klasse-IRI>): welke soorten objecten
// (klassen) heeft een dataset, en welke velden (eigenschappen) heeft elke klasse? Niets is vastgelegd: de pagina vraagt
// het live aan de SPARQL-ingang (Speedy) van de dataset, per named graph. Per veld: bij hoeveel objecten het gevuld is,
// wat voor waarde erin staat en één voorbeeld. Staat er in de dataset zelf een label of definitie bij de eigenschap
// (zoals de CEO-ontologie in rce/cho), dan staat die erbij. Voor de muurschilderingen komen de veldnamen en de
// invoerinstructies uit de templates van het bronsysteem (velden-muur.json, zie scripts/maak_velden_muur.py).
// Aanleiding: de vraag van Huib van Alphen (7 december) of er per dataset een datadictionary is.
import { call, LDV } from './api.js';
import { el, kop, controleTabs, link, nl } from './status.js';

const SITE = 'https://linkeddata.cultureelerfgoed.nl';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const XSD = 'http://www.w3.org/2001/XMLSchema#';
// Tot zoveel objecten telt de pagina alle objecten van een klasse; daarboven een steekproef (een telling over
// 3,3 miljoen kennisregistraties geeft na een minuut een time-out). De steekproef is BLOKKEN keer BLOK objecten,
// gelijk gespreid over de klasse: de eerste 5.000 kennisregistraties zijn allemaal van één soort en tonen 6 van de
// 15 velden. Een zoekprojectie heeft geen klassen en dus geen omvang vooraf: daar de eerste STEEKPROEF documenten.
const EXACT_TOT = 100000, BLOKKEN = 5, BLOK = 1000, STEEKPROEF = BLOKKEN * BLOK;
const MUUR = 'rce/Muurschilderingen';

// [dataset, naam, wat het is]. De Rijkscollectie ontbreekt: die dataset is intern en heeft geen open SPARQL-ingang.
const BRONNEN = [
  ['rce/cho', 'Kennisregistratie', 'rijksmonumenten, archeologie, gezichten; de lijst met klassen duurt hier ongeveer een halve minuut'],
  ['rce/afbeeldingen', 'Beeldbank', 'foto’s, tekeningen, prenten en kadasterkaarten'],
  ['rce/bibliotheek', 'Bibliotheek', 'boeken en artikelen'],
  ['akb/akb', 'Archeologische rapporten', 'AKB'],
  ['rce/monumenten-in-nederland', 'Monumenten in Nederland', 'de twaalf provinciedelen, per passage'],
  ['rce/Muurschilderingen', 'Muurschilderingen', 'met de veldnamen uit de invoer'],
  ['archeozoologie/boneinfo', 'Dierresten', 'BoneInfo'],
  ['archeobotanie/radar', 'Plantenresten', 'RADAR'],
  ['rce/gemeentegeschiedenis', 'Gemeentegeschiedenis', 'gemeenten en grenzen vanaf 1812'],
];
const PROJECTIES = [
  ['rce/erfgoed', 'Kennisregistratie'], ['rce/afbeeldingen-elastic', 'Beeldbank'], ['rce/bibliotheek-elastic', 'Bibliotheek'],
  ['akb/akb-elastic', 'Archeologische rapporten'], ['archeozoologie/boneinfo-elastic', 'Dierresten'], ['archeobotanie/radar-elastic', 'Plantenresten'],
];

const PREFIX = [
  ['https://schema.org/', 'sdo:'], ['http://schema.org/', 'sdo-http:'], ['http://purl.org/dc/terms/', 'dct:'], ['http://purl.org/dc/dcmitype/', 'dctype:'],
  ['http://www.w3.org/2004/02/skos/core#', 'skos:'], ['http://www.w3.org/2000/01/rdf-schema#', 'rdfs:'], ['http://www.w3.org/1999/02/22-rdf-syntax-ns#', 'rdf:'],
  ['http://www.w3.org/2002/07/owl#', 'owl:'], ['http://www.opengis.net/ont/geosparql#', 'geo:'], ['http://www.w3.org/ns/prov#', 'prov:'],
  ['http://xmlns.com/foaf/0.1/', 'foaf:'], ['https://w3id.org/plato#', 'plato:'], ['https://w3id.org/pnv#', 'pnv:'], ['http://rs.tdwg.org/dwc/terms/', 'dwc:'],
  ['http://semanticweb.cs.vu.nl/2009/11/sem/', 'sem:'], ['http://www.cidoc-crm.org/cidoc-crm/', 'crm:'], ['http://omeka.org/s/vocabs/o#', 'o:'],
  ['http://omeka.org/s/vocabs/module/mapping#', 'o-mapping:'], ['https://omeka.phpetra.nl/ns/mural#', 'mural:'],
  ['https://muurschilderingendatabase.nl/ns/con/', 'con:'], ['https://www.goudatijdmachine.nl/def#', 'gtm:'],
];
// Een IRI kort: met een bekende prefix, voor de eigen definities (…/def/ceo#x) de naam van de definitie, anders het
// laatste stuk. De volledige IRI staat altijd in de link en in de title.
function kort(iri) {
  for (const [ns, p] of PREFIX) if (iri.startsWith(ns)) return p + iri.slice(ns.length);
  const eigen = /^https:\/\/linkeddata\.cultureelerfgoed\.nl\/def\/([\w-]+)[#/](.+)$/.exec(iri);
  if (eigen) return `${eigen[1]}:${eigen[2]}`;
  return iri.split(/[#/]/).filter(Boolean).pop() ?? iri;
}
const iriLink = (iri, tekst = kort(iri)) => { const a = link(iri, tekst); a.title = iri; return a; };
const inkort = (s, n = 90) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const graphNaam = g => (g.startsWith(SITE) ? g.slice(SITE.length + 1) : g.replace(/^https?:\/\//, ''));

const GETAL = { string: 'tekst', integer: 'geheel getal', int: 'geheel getal', long: 'geheel getal', nonNegativeInteger: 'geheel getal', decimal: 'getal', double: 'getal', float: 'getal',
  boolean: 'ja of nee', date: 'datum', dateTime: 'datum en tijd', gYear: 'jaar', gYearMonth: 'jaar en maand', anyURI: 'webadres' };
// Wat voor waarde staat er in een veld? Afgeleid uit het ene voorbeeld dat de telling meegeeft.
function soortWaarde(b) {
  if (!b) return '';
  if (b.type === 'uri') return 'verwijzing (IRI)';
  if (b.type === 'bnode') return 'samengesteld (zonder eigen IRI)';
  if (b['xml:lang']) return `tekst (${b['xml:lang']})`;
  const dt = b.datatype;
  if (!dt) return 'tekst';
  if (dt.startsWith(XSD)) return GETAL[dt.slice(XSD.length)] ?? `xsd:${dt.slice(XSD.length)}`;
  if (dt.endsWith('wktLiteral')) return 'geometrie (WKT)';
  return kort(dt);
}
const voorbeeld = b => (!b ? '' : b.type === 'uri' ? iriLink(b.value, inkort(b.value)) : b.type === 'bnode' ? '' : inkort(b.value));

// Speedy geeft na ongeveer een minuut zelf een time-out; de pagina wacht iets korter.
const vraag = (bron, ds, query) => call({
  bron, soort: 'SPARQL', url: `${LDV}/${ds}/sparql`, form: { query }, accept: 'application/sparql-results+json',
  tel: d => d.results?.bindings?.length, timeout: 58000,
}).then(d => d.results.bindings);

// Het label en de definitie die de dataset zelf bij een eigenschap heeft; Nederlands gaat voor.
async function labels(ds, naam, eigenschappen) {
  if (!eigenschappen.length) return new Map();
  const rijen = await vraag(`Datadictionary: labels bij ${naam}`, ds, `PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
SELECT ?p ?l ?d WHERE {
  VALUES ?p { ${eigenschappen.map(p => `<${p}>`).join(' ')} }
  { ?p rdfs:label|skos:prefLabel ?l } UNION { ?p skos:definition|rdfs:comment ?d }
}`);
  const rang = b => (b['xml:lang'] === 'nl' ? 0 : b['xml:lang'] ? 2 : 1);
  const uit = new Map();
  for (const r of rijen) {
    const x = uit.get(r.p.value) ?? uit.set(r.p.value, {}).get(r.p.value);
    for (const [k, veld] of [['l', 'naam'], ['d', 'uitleg']]) if (r[k] && (!x[veld] || rang(r[k]) < x[`${veld}Rang`])) { x[veld] = r[k].value; x[`${veld}Rang`] = rang(r[k]); }
  }
  return uit;
}

// De velden van één klasse in één graph (of, zonder klasse, van alle documenten van een zoekprojectie).
async function velden(ds, { g, c, n, naam }, muur) {
  const steekproef = !c || n > EXACT_TOT;
  const blokken = c
    ? Array.from({ length: BLOKKEN }, (_, i) => `{ SELECT ?s WHERE { GRAPH <${g}> { ?s a <${c}> } } OFFSET ${i * Math.floor(n / BLOKKEN)} LIMIT ${BLOK} }`).join('\n  UNION ')
    : `{ SELECT DISTINCT ?s WHERE { ?s ?p0 ?o0 } LIMIT ${STEEKPROEF} }`;
  const query = steekproef
    ? `SELECT ?p (COUNT(DISTINCT ?s) AS ?n) (COUNT(?o) AS ?w) (SAMPLE(?o) AS ?vb) WHERE {
  ${blokken}
  ${c ? `GRAPH <${g}> { ?s ?p ?o }` : '?s ?p ?o'}
} GROUP BY ?p ORDER BY DESC(?n)`
    : `SELECT ?p (COUNT(DISTINCT ?s) AS ?n) (COUNT(?o) AS ?w) (SAMPLE(?o) AS ?vb) WHERE {
  GRAPH <${g}> { ?s a <${c}> ; ?p ?o }
} GROUP BY ?p ORDER BY DESC(?n)`;
  const alle = await vraag(`Datadictionary: velden van ${naam}`, ds, query);
  const rijen = alle.filter(r => r.p.value !== RDF_TYPE);
  // De omvang van de steekproef: het vaakst gevulde veld (bij een klasse is dat rdf:type, dus precies het aantal objecten).
  const basis = steekproef ? Math.max(1, ...alle.map(r => Number(r.n.value))) : n;
  const eigen = await labels(ds, naam, rijen.map(r => r.p.value)).catch(() => new Map());
  const invoer = muur?.klassen?.[c]?.velden ?? {};

  const body = el('tbody', null, rijen.map(r => {
    const p = r.p.value, aantal = Number(r.n.value), waarden = Number(r.w.value);
    const info = invoer[p] ?? eigen.get(p) ?? {};
    // Afgerond, maar nooit 100% als er één object ontbreekt en nooit 0% als er één gevuld is.
    const deel = aantal >= basis ? 100 : Math.min(99, Math.max(1, Math.round((100 * aantal) / basis)));
    const balk = el('span', 'vulbalk', el('span')); balk.firstChild.style.width = `${deel}%`;
    return el('tr', null,
      el('td', null, info.naam ? el('strong', null, info.naam, info.verplicht ? ' *' : '') : '', info.naam ? el('br') : '', iriLink(p),
        info.uitleg ? el('div', 'bronregel', inkort(info.uitleg, 260)) : ''),
      el('td', 'getal', `${nl(aantal)} (${deel}%)`, el('br'), balk, waarden / aantal >= 1.05 ? el('div', 'bronregel', `gemiddeld ${(waarden / aantal).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} waarden`) : ''),
      el('td', null, soortWaarde(r.vb)),
      el('td', 'vb', voorbeeld(r.vb)));
  }));
  const leeg = Object.entries(invoer).filter(([p]) => !rijen.some(r => r.p.value === p)).map(([, v]) => v.naam);
  return el('div', null,
    el('p', 'bronregel', `${nl(rijen.length)} velden. `, steekproef
      ? `Geteld in een steekproef: ${c ? `${nl(basis)} van de ${nl(n)} objecten, in ${BLOKKEN} blokken gespreid over de klasse` : `de eerste ${nl(basis)} documenten`}; een veld dat zelden gevuld is, kan daarin ontbreken.`
      : `Geteld over alle ${nl(n)} objecten.`,
      c ? [' ', link(`${SITE}/${ds}/table?${new URLSearchParams({ predicate: RDF_TYPE, object: c, graph: g })}`, 'de objecten in de LDV')] : ''),
    el('table', 'status velden', el('thead', null, el('tr', null, ['Veld', 'Gevuld bij', 'Soort waarde', 'Voorbeeld'].map(t => el('th', null, t)))), body),
    leeg.length ? el('p', 'bronregel', `Wel in de invoer, bij geen enkel object gevuld: ${leeg.join(', ')}.`) : '',
    Object.keys(invoer).length ? el('p', 'bronregel', '* verplicht in de invoer. Veldnamen en toelichting: de invoertemplates van ', link('https://muurschilderingendatabase.nl', 'muurschilderingendatabase.nl'), `, vastgelegd op ${muur.gemaakt}.`) : '');
}

// De keuze: de bronnen van de demo, hun zoekprojecties, of een andere dataset van de LDV.
function keuze(actief) {
  const chip = ([ds, naam, wat]) => { const a = el('a', ds === actief ? 'aan' : null, naam, ' ', el('code', null, ds)); a.href = `#velden=${ds}`; if (wat) a.title = wat; return a; };
  const invoer = el('input'); invoer.type = 'text'; invoer.placeholder = 'account/dataset, bijvoorbeeld rce/Rijksmonumenten-sdo';
  if (actief && ![...BRONNEN, ...PROJECTIES].some(([ds]) => ds === actief)) invoer.value = actief;
  const knop = el('button', 'knop', 'toon'); knop.type = 'submit';
  const form = el('form', 'plekform', el('label', null, 'Een andere dataset van de LDV: ', invoer), knop);
  form.addEventListener('submit', e => { e.preventDefault(); if (invoer.value.trim()) location.hash = `velden=${invoer.value.trim()}`; });
  return el('section', 'statusblok',
    el('h2', null, 'Kies een dataset'),
    el('p', 'bronregel', 'De bronnen van de demo:'), el('div', 'setkeuze', BRONNEN.map(chip)),
    el('p', 'bronregel', 'De zoekprojecties (de velden waarin de zoekdienst zoekt):'), el('div', 'setkeuze', PROJECTIES.map(chip)),
    form);
}

export async function toonVelden(scherm, waarde) {
  const [ds, open] = waarde.split('|');
  const k = kop('Datadictionary', 'Welke soorten objecten heeft een dataset, en welke velden heeft elke soort? Live gevraagd aan de dataset zelf: per veld bij hoeveel objecten het gevuld is, wat voor waarde erin staat en een voorbeeld. Elke klasse, elk veld en elk voorbeeld is een link.');
  const inhoud = el('div');
  scherm.replaceChildren(controleTabs('velden'), k.node, keuze(ds), inhoud);
  if (!ds) { k.stand.textContent = 'Nog geen dataset gekozen.'; return; }
  if (!/^[\w-]+\/[\w.-]+$/.test(ds)) { inhoud.replaceChildren(el('p', 'foutmelding', `“${ds}” is geen naam van een dataset (account/dataset).`)); return; }

  const t0 = performance.now();
  inhoud.replaceChildren(el('p', 'laden', `Klassen tellen in ${ds}…`));
  let rijen, muur = null;
  try {
    [rijen, muur] = await Promise.all([
      vraag(`Datadictionary: klassen in ${ds}`, ds, 'SELECT ?g ?c (COUNT(?s) AS ?n) WHERE { GRAPH ?g { ?s a ?c } } GROUP BY ?g ?c ORDER BY DESC(?n) LIMIT 5000'),
      ds === MUUR ? fetch('velden-muur.json').then(r => (r.ok ? r.json() : null)).catch(() => null) : null,
    ]);
  } catch (e) {
    inhoud.replaceChildren(el('p', 'foutmelding', `De klassen van ${ds} zijn niet op te vragen: ${e.message}. Bestaat de dataset, en is hij openbaar?`));
    return;
  }
  const klaar = () => { k.stand.textContent = `Gemeten op ${new Date().toLocaleString('nl-NL')} in ${nl(Math.round(performance.now() - t0))} ms.`; };
  const bronlink = el('p', 'bronregel', 'De dataset in de LDV: ', link(`${SITE}/${ds}`, ds), ' · ', link(`${SITE}/${ds}/sparql`, 'zelf vragen met SPARQL'), '. De query’s van deze pagina staan rechts in het API-verkeer.');

  // Een zoekprojectie heeft geen klassen: elk document is één platte lijst velden.
  if (!rijen.length) {
    const blok = el('section', 'statusblok', el('h2', null, 'Velden'), el('p', 'bronregel', 'Deze dataset heeft geen klassen (rdf:type): elk document is één lijst velden, zoals een zoekprojectie.'), el('p', 'laden', 'Velden tellen…'));
    inhoud.replaceChildren(bronlink, blok);
    try { blok.lastChild.replaceWith(await velden(ds, { naam: ds }, null)); } catch (e) { blok.lastChild.replaceWith(el('p', 'foutmelding', `De velden zijn niet op te vragen: ${e.message}`)); }
    return klaar();
  }

  // Per graph de klassen; een klik op een klasse haalt de velden.
  const perGraph = new Map();
  for (const r of rijen) (perGraph.get(r.g.value) ?? perGraph.set(r.g.value, []).get(r.g.value)).push({ g: r.g.value, c: r.c.value, n: Number(r.n.value), naam: kort(r.c.value) });
  const graphs = [...perGraph].map(([g, klassen]) => ({ g, klassen, totaal: klassen.reduce((s, x) => s + x.n, 0) })).sort((a, b) => b.totaal - a.totaal);
  let geopend = false;
  const blokken = graphs.map(({ g, klassen, totaal }, i) => {
    const body = el('tbody');
    for (const klasse of klassen) {
      const invoernaam = muur?.klassen?.[klasse.c]?.naam;
      const knop = el('button', 'klasseknop', invoernaam ? `${invoernaam} (${klasse.naam})` : klasse.naam); knop.type = 'button'; knop.title = `Toon de velden van ${klasse.c}`;
      const rij = el('tr', null, el('td', null, knop), el('td', 'getal', nl(klasse.n)), el('td', null, iriLink(klasse.c, 'definitie')));
      let detail = null;
      const wissel = async () => {
        if (detail) { detail.remove(); detail = null; knop.classList.remove('open'); return; }
        const cel = el('td', null, el('p', 'laden', `Velden van ${klasse.naam} tellen…`)); cel.colSpan = 3;
        detail = el('tr', 'veldenrij', cel); rij.after(detail); knop.classList.add('open');
        history.replaceState(null, '', `#velden=${ds}|${klasse.c}`);
        try { cel.replaceChildren(await velden(ds, klasse, muur)); } catch (e) { cel.replaceChildren(el('p', 'foutmelding', `De velden zijn niet op te vragen: ${e.message}`)); }
      };
      knop.addEventListener('click', wissel);
      body.append(rij);
      // Een link met een klasse erin (#velden=dataset|klasse) opent die klasse meteen, in de grootste graph waar hij voorkomt.
      if (open && klasse.c === open && !geopend) { geopend = true; rij.dataset.open = '1'; wissel(); }
    }
    const blok = el('details', 'statusblok', el('summary', null, graphNaam(g), el('span', 'bronregel', ` · ${nl(klassen.length)} ${klassen.length === 1 ? 'klasse' : 'klassen'}, ${nl(totaal)} objecten`)),
      el('table', 'status velden', el('thead', null, el('tr', null, ['Klasse (klik voor de velden)', 'Objecten', ''].map(t => el('th', null, t)))), body));
    blok.open = i === 0 || !!body.querySelector('[data-open]');
    return blok;
  });
  inhoud.replaceChildren(bronlink,
    el('p', null, `${nl(graphs.length)} ${graphs.length === 1 ? 'graph' : 'graphs'} met samen ${nl(new Set(rijen.map(r => r.c.value)).size)} klassen. `, 'De velden zijn geteld binnen de graph van de klasse; een object kan meer dan één klasse hebben en telt dan bij elk mee.'),
    ...blokken);
  klaar();
  const doel = inhoud.querySelector('[data-open]');
  if (doel) doel.scrollIntoView({ block: 'start' });
}

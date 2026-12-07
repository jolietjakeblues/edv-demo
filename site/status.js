// Datacontrole (menu): #controle (de ingang), #status (diensten: werken de API's en de pipelines?), #kwaliteit (bekende
// fouten in de data, de datasets en de catalogus, live geteld), #aanwas (aanwas.js: wat komt erbij in rce/cho, uit de
// CHO Diff Monitor) en #velden (velden.js: de datadictionary, welke klassen en velden heeft een dataset). Zelfde opzet als de Databeheer Cockpit LDV (C:\AI\projects\databeheer-cockpit-ldv): per regel een
// meting, een oordeel en een toelichting. Elke meting loopt via call() en staat dus ook in het paneel API-verkeer.
import { call, elastic, sparql, LDV, GEO } from './api.js';
import { BRONNEN } from './bronnen.js';

export function el(tag, cls, ...kids) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return n;
}
export const link = (href, tekst) => { const a = el('a', null, tekst); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
export const nl = n => Number(n).toLocaleString('nl-NL');
const dag = iso => (iso ? new Date(iso).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }) : '?');
const TRAAG = 3000;
// In kalenderdagen: vandaag, gisteren, 3 dagen geleden.
const geleden = iso => { const t = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }; const n = Math.round((t(Date.now()) - t(iso)) / 864e5); return n <= 0 ? 'vandaag' : n === 1 ? 'gisteren' : `${n} dagen geleden`; };
const OORDEEL = { ok: 'in orde', traag: 'traag', fout: 'fout', letop: 'let op', info: 'info' };

// Een tabel met regels; elke regel is een async functie die {oordeel, meting, toelichting} geeft.
function tabel(titel, uitleg, regels) {
  const body = el('tbody');
  const sectie = el('section', 'statusblok', el('h2', null, titel), uitleg ? el('p', 'bronregel', uitleg) : '',
    el('table', 'status', el('thead', null, el('tr', null, el('th', null, ''), el('th', null, 'Wat'), el('th', null, 'Meting'), el('th', null, 'Toelichting'))), body));
  const runs = regels.map(async ([wat, waar, meet]) => {
    const lamp = el('span', 'lamp bezig', '…');
    const meting = el('td', 'meting', 'meten…'), toel = el('td', 'toel', '');
    body.append(el('tr', null, el('td', null, lamp), el('td', null, wat, waar ? el('div', 'bronregel', waar) : ''), meting, toel));
    const t0 = performance.now();
    try {
      const r = await meet();
      lamp.className = `lamp ${r.oordeel}`; lamp.textContent = OORDEEL[r.oordeel] ?? r.oordeel;
      meting.replaceChildren(...[r.meting].flat().filter(x => x != null));
      toel.replaceChildren(...[r.toelichting ?? ''].flat());
    } catch (e) {
      lamp.className = 'lamp fout'; lamp.textContent = 'fout';
      meting.textContent = `${Math.round(performance.now() - t0)} ms`;
      toel.textContent = e.message;
    }
  });
  return { sectie, klaar: Promise.all(runs) };
}

// De vier pagina's van de datacontrole, als tabbladen boven elke pagina.
const CONTROLE = [
  ['status', 'Diensten', 'Werken alle API’s, zoekdiensten, geodiensten en de pipelines die de data vullen?'],
  ['kwaliteit', 'Datakwaliteit', 'Bekende fouten in de bronnen, de datasets in de LDV en de catalogus naast het NDE Datasetregister.'],
  ['aanwas', 'Data-aanwas', 'Wat komt erbij in de kennisregistratie, en wat gaat eraf? Dag voor dag, uit de CHO Diff Monitor.'],
  ['velden', 'Datadictionary', 'Welke soorten objecten en welke velden heeft elke dataset? Live uit de linked data: per veld hoe vaak het gevuld is, met een voorbeeld.'],
];
export function controleTabs(actief) {
  return el('nav', 'controletabs', (() => { const a = el('a', actief ? null : 'aan', 'Datacontrole'); a.href = '#controle'; return a; })(), CONTROLE.map(([k, naam]) => {
    const a = el('a', k === actief ? 'aan' : null, naam); a.href = `#${k}`; return a;
  }));
}

// De ingang: wat er te controleren is, in gewone woorden.
export function toonControle(scherm) {
  const kaarten = CONTROLE.map(([k, naam, tekst]) => { const a = el('a', 'controlekaart', el('h2', null, naam), el('p', null, tekst), el('span', 'naar-object', 'Meten →')); a.href = `#${k}`; return a; });
  scherm.replaceChildren(controleTabs(null), el('section', 'statuskop', el('h1', null, 'Datacontrole'),
    el('p', null, 'Achter de demo: werken de diensten, klopt de data, en groeit hij zoals verwacht? Elke pagina meet live vanuit deze browser; elke meting staat rechts in het API-verkeer, met de curl-opdracht erbij.'),
    el('p', 'bronregel', 'Naar het voorbeeld van de Databeheer Cockpit LDV (diensten, pipelines, datasets, catalogus) en de CHO Diff Monitor (dagelijkse tellingen van rce/cho).')),
    el('div', 'controlekaarten', kaarten));
}

export function kop(titel, tekst) {
  const stand = el('span', 'bronregel', '');
  const opnieuw = el('button', 'knop', 'opnieuw meten');
  opnieuw.type = 'button';
  opnieuw.addEventListener('click', () => window.dispatchEvent(new HashChangeEvent('hashchange')));
  return { node: el('section', 'statuskop', el('h1', null, titel), el('p', null, tekst), el('p', null, opnieuw, ' ', stand)), stand };
}

async function getJson(bron, soort, url, tel) { return call({ bron, soort, url, tel }); }
const tijd = async fn => { const t0 = performance.now(); const r = await fn(); return [r, Math.round(performance.now() - t0)]; };
const snel = ms => (ms > TRAAG ? 'traag' : 'ok');

// ---------------------------------------------------------------- pipelines (GitHub Actions)
// Een selectie uit config/sources.yaml van de Databeheer Cockpit: de workflows achter de data van deze demo.
// ritme: hoe vaak de workflow hoort te draaien (dagen); te laat = langer geleden dan ritme + 1 dag.
const PIPELINES = [
  ['cultureelerfgoed/cho-diff-monitor', 'daily.yml', 'CHO Diff Monitor, dagelijks', 1, 'telt rce/cho en vult rce/diff-cho (de pagina Data-aanwas)'],
  ['cultureelerfgoed/cho-diff-monitor', 'weekly.yml', 'CHO Diff Monitor, weekoverzicht', 7, 'weekmail met de verschillen'],
  ['cultureelerfgoed/rce-thesauri-backup', 'ldv-cho-count.yml', 'Dagelijkse triple-telling LDV CHO', 1, ''],
  ['cultureelerfgoed/datacatalog-etl', 'push_latest_datacatalog.yml', 'Datacatalogus, dagelijkse ETL', 1, 'rce/datacatalog, de bron voor het NDE Datasetregister'],
  ['cultureelerfgoed/muurschilderingendatabase-etl', 'muurschilderingendatabase-etl.yml', 'Muurschilderingen, wekelijkse ETL', 7, 'rce/Muurschilderingen'],
  ['cultureelerfgoed/thesauri-poolparty-ldv', 'deploy.yml', 'Thesauri van PoolParty naar de LDV', 1, 'CHT, ABR en andere thesauri'],
  ['cultureelerfgoed/workflow-rijksmonumenten-sdo-termennetwerk', 'schemaorg-pipeline.yml', 'Rijksmonumenten in schema.org', 1, 'rce/Rijksmonumenten-sdo, voor het Termennetwerk'],
  // Geen ritme (null): draait alleen met de hand, dus alleen de uitkomst van de laatste run telt.
  ['cultureelerfgoed/kunstcollecties-etl', 'stateful_harvest_kunstcollecties.yml', 'Kunstcollecties (Rijkscollectie), oogst uit Adlib', null, 'rce/rijkscollectie-rce; start met de hand'],
];
const pipelineRegel = ([repo, wf, naam, ritme, wat]) => [naam, el('span', null, link(`https://github.com/${repo}/actions/workflows/${wf}`, `${repo.split('/')[1]} · ${wf}`), wat ? ` · ${wat}` : ''), async () => {
  let r;
  try { r = await getJson(`Pipeline: ${naam}`, 'GitHub', `https://api.github.com/repos/${repo}/actions/workflows/${wf}/runs?per_page=1`, x => x.total_count); }
  catch (e) { return { oordeel: 'info', meting: 'onbekend', toelichting: `kon GitHub niet vragen (${e.message}); zegt niets over de pipeline zelf` }; }
  const run = r.workflow_runs?.[0];
  if (!run) return { oordeel: 'letop', meting: 'nog nooit gedraaid' };
  const dagen = (Date.now() - new Date(run.created_at)) / 864e5;
  const telaat = ritme != null && dagen > ritme + 1;
  const mis = run.status === 'completed' && run.conclusion !== 'success';
  return {
    oordeel: mis ? 'fout' : telaat ? 'letop' : 'ok',
    meting: `${run.status === 'completed' ? (run.conclusion === 'success' ? 'gelukt' : run.conclusion) : run.status}, ${dag(run.created_at)}`,
    toelichting: [`${geleden(run.created_at)}; ${ritme == null ? 'draait alleen als iemand hem start' : `hoort elke ${ritme === 1 ? 'dag' : `${ritme} dagen`} te draaien`}${telaat ? ' — te lang geleden: staat de workflow nog aan?' : ''}. `, mis ? 'De data van de vorige run staat nog in de LDV; de demo werkt ermee door. ' : '', link(run.html_url, 'de run')],
  };
}];

// ---------------------------------------------------------------- API-status
// [dataset, naam, maximale ouderdom in dagen (alleen waar een pipeline een ritme belooft, zoals in de cockpit)]
const DATASETS = [
  ['rce/cho', 'Kennisregistratie (CHO)', 3], ['rce/afbeeldingen', 'Beeldbank'], ['rce/bibliotheek', 'Bibliotheek'],
  ['akb/akb', 'Archeologische rapporten (AKB)'], ['rce/gemeentegeschiedenis', 'Gemeentegeschiedenis'],
  ['rce/monumenten-in-nederland', 'Monumenten in Nederland'], ['rce/bibliotheek-elastic', 'Zoekprojectie bibliotheek'],
  ['akb/akb-elastic', 'Zoekprojectie AKB'], ['rce/afbeeldingen-elastic', 'Zoekprojectie beeldbank'],
  ['rce/Muurschilderingen', 'Muurschilderingen', 8], ['rce/datacatalog', 'Datacatalogus', 3],
  ['rce/Rijksmonumenten-sdo', 'Rijksmonumenten in schema.org', 3], ['rce/diff-cho', 'CHO Diff Monitor (dagtellingen)', 2],
];

export async function toonStatus(scherm) {
  const k = kop('Diensten: werkt alles?', 'Elke dienst die de demo gebruikt, nu gemeten vanuit deze browser, en de pipelines die de data in de LDV vullen. Traag = meer dan 3 seconden.');
  scherm.replaceChildren(controleTabs('status'), k.node);

  // Alleen de bronnen met een Elastic-service (de muurschilderingen gaan via SPARQL, zie hieronder).
  const elasticRegels = BRONNEN.filter(b => b.pad).map(b => b.pad.startsWith('/') ? [`${b.naam} (${b.dienst})`, `Elastic via de proxy ${b.pad} van deze server (interne dataset)`, async () => {
    // De services-API van een interne dataset is zonder token niet op te vragen; alleen de telling via de proxy.
    const [d, ms] = await tijd(() => elastic(`${b.naam}: telling`, b.pad, { size: 0, track_total_hits: true, query: b.filter ?? { match_all: {} } }));
    return { oordeel: snel(ms), meting: `${nl(d.hits.total.value)} werken, ${nl(ms)} ms`, toelichting: 'proxy werkt; het token blijft op de server' };
  }] : [`${b.naam} (${b.dienst})`, `Elastic, ${b.pad.split('/services/')[0]}`, async () => {
    const [ds, dienst] = b.pad.split('/services/');
    const [[lijst, d], ms] = await tijd(() => Promise.all([
      getJson(`Services van ${ds}`, 'Index', `${LDV}/${ds}/services`, x => x.length),
      elastic(`${b.naam}: telling`, b.pad, { size: 0, track_total_hits: true }),
    ]));
    const s = lijst.find(x => x.name === dienst) ?? {};
    const oordeel = s.status !== 'running' ? 'fout' : s.outOfSync ? 'letop' : snel(ms);
    return {
      oordeel, meting: `${nl(d.hits.total.value)} documenten, ${nl(ms)} ms`,
      toelichting: `${s.status ?? 'onbekend'}${s.outOfSync ? ', loopt achter op de dataset (bijwerken)' : ''}; geladen ${dag(s.loadedAt)}${s.version ? `; versie ${s.version}` : ''}`,
    };
  }]);
  const ask = (ds, naam, url) => [naam, url ?? `SPARQL, ${ds}`, async () => {
    const [r, ms] = await tijd(() => call({ bron: `${naam}: ASK`, soort: 'SPARQL', url: url ?? `${LDV}/${ds}/sparql`, form: { query: 'ASK { ?s ?p ?o }' }, accept: 'application/sparql-results+json', tel: x => (x.boolean ? 1 : 0) }));
    return { oordeel: r.boolean ? snel(ms) : 'letop', meting: `${nl(ms)} ms`, toelichting: r.boolean ? '' : 'antwoord false: lege dataset?' };
  }];
  const sparqlRegels = [
    ask('rce/cho', 'Kennisregistratie (rce/cho)'), ask('rce/afbeeldingen', 'Beeldbank (rce/afbeeldingen)'),
    ask('rce/bibliotheek', 'Bibliotheek (rce/bibliotheek)'), ask('akb/akb', 'AKB (akb/akb)'),
    ask('rce/gemeentegeschiedenis', 'Gemeentegeschiedenis (Speedy)'),
    ask('rce/Muurschilderingen', 'Muurschilderingen (rce/Muurschilderingen)'),
    ask('rce/gemeentegeschiedenis', 'Gemeentegeschiedenis (Virtuoso, voor punt-in-grens)', `${LDV}/rce/gemeentegeschiedenis/services/gemeentegeschiedenis/sparql`),
  ];
  const lat = 51.91986, lon = 5.84952, d = 0.0004;
  const geoRegels = [
    ['RCE-GeoServer, WFS', 'misc:Minuutplanbegrenzingen bij de kerk van Elst', async () => {
      const q = new URLSearchParams({ service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'misc:Minuutplanbegrenzingen', outputFormat: 'application/json', srsName: 'EPSG:4326', count: '5', bbox: `${lon - d},${lat - d},${lon + d},${lat + d},EPSG:4326` });
      const [r, ms] = await tijd(() => call({ bron: 'Status: WFS minuutplan', soort: 'WFS', url: `${GEO}/misc/ows?${q}`, tel: x => x.features?.length }));
      return { oordeel: r.features?.length ? snel(ms) : 'letop', meting: `${r.features?.length ?? 0} bladen, ${nl(ms)} ms`, toelichting: r.features?.[0]?.properties?.CODE ?? '' };
    }],
    ['RCE-GeoServer, WMS', 'paleogeografie 100 n.Chr., kaartbeeld 128 × 128', async () => {
      const q = new URLSearchParams({ service: 'WMS', version: '1.3.0', request: 'GetMap', layers: 'paleogeografischekaarten:paleogeografie100nc', styles: '', crs: 'EPSG:4326', bbox: `${lat - 0.02},${lon - 0.03},${lat + 0.02},${lon + 0.03}`, width: '128', height: '128', format: 'image/png' });
      const [blob, ms] = await tijd(() => call({ bron: 'Status: WMS kaartbeeld', soort: 'WMS', url: `${GEO}/paleogeografischekaarten/ows?${q}`, binair: true }));
      // Een egaal kaartbeeld is een kleine PNG; een fout komt als XML. Het type beslist, niet de grootte.
      return { oordeel: blob.type.startsWith('image/') ? snel(ms) : 'fout', meting: `${blob.type || '?'}, ${nl(blob.size)} bytes, ${nl(ms)} ms` };
    }],
    ['OGC API Features (PDOK)', 'api.pdok.nl/rce/beschermde-gebieden-cultuurhistorie', async () => {
      const [r, ms] = await tijd(() => call({ bron: 'Status: OGC API collecties', soort: 'OGC', url: 'https://api.pdok.nl/rce/beschermde-gebieden-cultuurhistorie/ogc/v1/collections?f=json', tel: x => x.collections?.length }));
      return { oordeel: snel(ms), meting: `${r.collections?.length ?? 0} collecties, ${nl(ms)} ms`, toelichting: (r.collections ?? []).map(c => c.id).join(', ') };
    }],
    ['Allmaps Tile Server', 'Bonneblad 511 Elst (1871), één tegel', async () => {
      const [blob, ms] = await tijd(() => call({ bron: 'Status: Allmaps-tegel', soort: 'Allmaps', url: 'https://allmaps.xyz/maps/f92684dd327ec054/15/16916/10835.png', binair: true }));
      return { oordeel: snel(ms), meting: `${nl(blob.size)} bytes, ${nl(ms)} ms` };
    }],
    ['DANS, via de proxy van deze server', 'Data Station Archaeology: bestandslijst en één stuk van de PDF (Elst, DANS-ZRP-6RNN)', async () => {
      const [r, ms] = await tijd(() => call({ bron: 'Status: DANS-bestanden', soort: 'DANS', url: '/api/dans/files?doi=10.17026/dans-zrp-6rnn', tel: x => x.bestanden?.length }));
      const grootste = [...(r.bestanden ?? [])].sort((a, b) => b.grootte - a.grootte)[0];
      if (!grootste) return { oordeel: 'letop', meting: `0 PDF's, ${nl(ms)} ms` };
      const [, ms2] = await tijd(() => call({ bron: 'Status: DANS-PDF (kop)', soort: 'DANS', url: `/api/dans/pdf/${grootste.id}`, method: 'HEAD', binair: true }));
      return { oordeel: snel(ms + ms2), meting: `${r.bestanden.length} PDF's, ${nl(ms + ms2)} ms`, toelichting: `${grootste.naam}, ${nl(Math.round(grootste.grootte / 1048576))} MB; DANS levert als download zonder CORS, de proxy geeft hem inline door` };
    }],
    ['Beeldbank-thumbnails (images.memorix.nl)', 'één thumbnail van de kerk van Elst', async () => {
      // Beelden laden als <img> (geen CORS nodig); daarom niet in het paneel.
      const t0 = performance.now();
      // Zonder query-parameter: met ?t=… weigert images.memorix.nl het beeld.
      await new Promise((ok, nee) => { const i = new Image(); i.onload = ok; i.onerror = () => nee(new Error('beeld laadt niet')); i.src = 'https://images.memorix.nl/rce/thumb/350x350/33e18da4-3309-58c4-d2ce-9566ca944b6d.jpg'; });
      const ms = Math.round(performance.now() - t0);
      return { oordeel: snel(ms), meting: `${nl(ms)} ms`, toelichting: 'was op 21 oktober een tijd offline' };
    }],
  ];
  const delen = [
    tabel('Elastic-services', 'De zoekdiensten: draait de service, loopt hij achter op zijn dataset, en hoe snel is een telling.', elasticRegels),
    tabel('SPARQL-ingangen', 'Een ASK-vraag op elke ingang die de demo gebruikt.', sparqlRegels),
    tabel('Geodiensten en kaarten', 'Een kleine echte aanroep per dienst, bij de kerk van Elst.', geoRegels),
    tabel('Pipelines die de LDV vullen', 'GitHub Actions, zoals in de Databeheer Cockpit: is de laatste run gelukt, en niet te lang geleden voor zijn ritme? Zonder token mag GitHub 60 vragen per uur; daarboven staat er “onbekend”.', PIPELINES.map(pipelineRegel)),
  ];
  scherm.append(...delen.map(x => x.sectie));
  const t0 = performance.now();
  await Promise.all(delen.map(x => x.klaar));
  k.stand.textContent = `Gemeten op ${new Date().toLocaleString('nl-NL')} in ${nl(Math.round(performance.now() - t0))} ms.`;
}

// ---------------------------------------------------------------- datakwaliteit
const DOC_BEELDBANK = 'https://claude.ai/artifact/1LrinvJr2X28FR3s1PAD8X';
const DOC_ADLIB = 'https://claude.ai/artifact/HREfn2871ESA6aWsGYbG7n';
const GG = 'https://linkeddata.cultureelerfgoed.nl/erfgeo/gemeentegeschiedenis/graphs/gemeentegeschiedenis';

export async function toonKwaliteit(scherm) {
  const k = kop('Datakwaliteit', 'De datasets in de LDV en de catalogus, en bekende fouten in de bronnen, live geteld. Elke fout hoort hersteld te worden in de bron of de ETL, niet alleen voor de demo. Waar een meting niet live kan, staat de datum van de laatste meting erbij.');
  scherm.replaceChildren(controleTabs('kwaliteit'), k.node);

  // Zoals de Databeheer Cockpit: per dataset omvang, laatste update (te oud?) en TriplyDB's eigen vlag voor datakwaliteit.
  const datasets = DATASETS.map(([ds, naam, maxDagen]) => [naam, ds, async () => {
    const r = await getJson(`Dataset ${ds}`, 'Index', `${LDV}/${ds}`, x => x.statements);
    const bijgewerkt = r.lastGraphsUpdateTime ?? r.updatedAt;
    const dagen = bijgewerkt ? (Date.now() - new Date(bijgewerkt)) / 864e5 : null;
    const oud = maxDagen && dagen != null && dagen > maxDagen;
    return {
      oordeel: r.hasDataQualityIssues ? 'fout' : oud ? 'letop' : 'ok',
      meting: `${nl(r.statements ?? 0)} triples, ${nl(r.graphCount ?? 0)} graphs`,
      toelichting: `bijgewerkt ${dag(bijgewerkt)}${dagen != null ? ` (${geleden(bijgewerkt)})` : ''}${oud ? ` — ouder dan ${maxDagen} dagen: ververst de pipeline nog?` : ''}${r.hasDataQualityIssues ? '; TriplyDB meldt problemen met de datakwaliteit' : ''}`,
    };
  }]);
  // De eigen datacatalogus naast het NDE Datasetregister: ziet het register alle RCE-datasets (de afgelopen twee dagen)?
  const catalogus = [['Datacatalogus RCE naast het NDE Datasetregister', 'rce/datacatalog en datasetregister.netwerkdigitaalerfgoed.nl', async () => {
    const sinds = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
    const [nde, rce] = await Promise.all([
      sparql('Kwaliteit: RCE-datasets in het NDE Datasetregister', 'https://datasetregister.netwerkdigitaalerfgoed.nl/sparql', `PREFIX dct: <http://purl.org/dc/terms/>
PREFIX schema: <https://schema.org/>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>
SELECT (COUNT(DISTINCT ?dataset) AS ?n) WHERE { ?dataset dct:publisher <https://www.cultureelerfgoed.nl> ; schema:dateRead ?d . FILTER(?d > "${sinds}T00:00:00+00:00"^^xsd:dateTime) }`),
      sparql('Kwaliteit: datasets in de eigen catalogus', `${LDV}/rce/datacatalog/services/datacatalog/sparql`, `PREFIX schema: <https://schema.org/>
SELECT (COUNT(DISTINCT ?dataset) AS ?n) WHERE { ?dataset schema:publisher <https://www.cultureelerfgoed.nl> }`),
    ]);
    const a = Number(nde[0]?.n ?? 0), b = Number(rce[0]?.n ?? 0);
    return { oordeel: a === b ? 'ok' : 'letop', meting: `${nl(a)} van ${nl(b)}`,
      toelichting: a === b ? 'het register heeft alle datasets uit de catalogus de afgelopen twee dagen gelezen' : 'niet alle datasets uit de catalogus zijn de afgelopen twee dagen door het NDE Datasetregister gelezen' };
  }]];
  const sdo = 'PREFIX sdo: <https://schema.org/>\n';

  const beeldbank = [
    ['Kaarten: plaatsen met meer dan één provincie', 'rce/afbeeldingen, minuutplans, verzamelplans en tafels', async () => {
      const r = await sparql('Kwaliteit: plaatsen met twee provincies', 'rce/afbeeldingen', `${sdo}SELECT (COUNT(*) AS ?n) WHERE { SELECT ?p WHERE {
  VALUES ?g { <https://linkeddata.cultureelerfgoed.nl/rce/afbeeldingen/graphs/minuutplans> <https://linkeddata.cultureelerfgoed.nl/rce/afbeeldingen/graphs/verzamelplans> <https://linkeddata.cultureelerfgoed.nl/rce/afbeeldingen/graphs/oat> }
  GRAPH ?g { ?w sdo:contentLocation ?p . ?p sdo:containedInPlace ?prov } } GROUP BY ?p HAVING (COUNT(DISTINCT ?prov) > 1) }`);
      const n = Number(r[0]?.n ?? 0);
      return { oordeel: n ? 'letop' : 'ok', meting: `${nl(n)} plaatsen`,
        toelichting: [n ? 'Verwacht 0 na de volgende beeldbankoogst: de ETL haalt de gemeentecode uit het inventarisnummer (sinds 1 december). Oorzaak bij de bron: verkeerde code in het plaatsveld van 5 verzamelplans. ' : 'Opgelost met de oogst van 1 december: de ETL haalt de gemeentecode nu uit het inventarisnummer. In de bron staat de verkeerde code nog in het plaatsveld van 5 verzamelplans. ', link(DOC_BEELDBANK, 'foutenoverzicht beeldbank, punt 9')] };
    }],
    ['Monumentnummers die niet bestaan of complexnummers zijn', 'beeldbank naast rce/cho', async () => ({
      oordeel: 'info', meting: '41 nummers, 371 objecten',
      toelichting: ['Gemeten op 20 november (niet live: vraagt een vergelijking van 29.048 nummers over twee endpoints). ', link(DOC_BEELDBANK, 'foutenoverzicht beeldbank, punt 3 en 4')] })],
  ];
  const bibliotheek = [
    ['Koppelingen naar een ABR-begrip dat niet bestaat', 'rce/bibliotheek, …/abr/54c2435c-…', async () => {
      const r = await sparql('Kwaliteit: niet-bestaand ABR-begrip', 'rce/bibliotheek', `${sdo}SELECT (COUNT(*) AS ?n) WHERE { VALUES ?g { <https://linkeddata.cultureelerfgoed.nl/rce/bibliotheek/graphs/books> <https://linkeddata.cultureelerfgoed.nl/rce/bibliotheek/graphs/article> } GRAPH ?g { ?w sdo:about <https://data.cultureelerfgoed.nl/term/id/abr/54c2435c-fc56-4c3d-a0c7-3cf319f09f94> } }`);
      const n = Number(r[0]?.n ?? 0);
      return { oordeel: n ? 'letop' : 'ok', meting: `${nl(n)} koppelingen`, toelichting: ['Het begrip staat in geen enkele versie van het ABR; te melden bij de beheerder van Adlib. ', link(DOC_ADLIB, 'foutenoverzicht Adlib')] };
    }],
    ['Onderwerpen zonder label', 'rce/bibliotheek, begrippen uit CHT, ABR 2, RN 2 en andere thesauri', async () => {
      const q = g => `PREFIX sdo: <https://schema.org/>\nPREFIX skos: <http://www.w3.org/2004/02/skos/core#>\nSELECT ?c WHERE { { SELECT DISTINCT ?c WHERE { GRAPH <https://linkeddata.cultureelerfgoed.nl/rce/bibliotheek/graphs/${g}> { ?w sdo:about ?c } FILTER(STRSTARTS(STR(?c), "https://data.cultureelerfgoed.nl/term/id/")) } } FILTER NOT EXISTS { ?c skos:prefLabel ?l } }`;
      const [a, b] = await Promise.all([sparql('Kwaliteit: onderwerpen zonder label (boeken)', 'rce/bibliotheek', q('books')), sparql('Kwaliteit: onderwerpen zonder label (artikelen)', 'rce/bibliotheek', q('article'))]);
      const set = new Set([...a, ...b].map(r => r.c));
      const perThesaurus = {};
      for (const c of set) { const t = c.split('/term/id/')[1].split('/')[0]; perThesaurus[t] = (perThesaurus[t] ?? 0) + 1; }
      return { oordeel: set.size ? 'letop' : 'ok', meting: `${nl(set.size)} begrippen`,
        toelichting: `per thesaurus: ${Object.entries(perThesaurus).map(([t, n]) => `${t} ${n}`).join(', ')}. CHT-begrippen die niet in de CHT-graph staan (vervallen?); bw en aot zijn niet in rce/bibliotheek geïmporteerd.` };
    }],
    ['Zoekprojectie in de pas met de bron', 'rce/bibliotheek-elastic naast rce/bibliotheek', async () => {
      const [d, r] = await Promise.all([
        elastic('Kwaliteit: bibliotheek in Elastic', 'rce/bibliotheek-elastic/services/Bibliotheek', { size: 0, track_total_hits: true }),
        sparql('Kwaliteit: bibliotheek in de bron', 'rce/bibliotheek', `${sdo}SELECT (COUNT(DISTINCT ?s) AS ?n) WHERE { VALUES ?g { <https://linkeddata.cultureelerfgoed.nl/rce/bibliotheek/graphs/books> <https://linkeddata.cultureelerfgoed.nl/rce/bibliotheek/graphs/article> } GRAPH ?g { ?s a sdo:CreativeWork ; sdo:identifier/sdo:propertyID "priref" } }`),
      ]);
      const ix = d.hits.total.value, bron = Number(r[0]?.n ?? 0);
      return { oordeel: ix === bron ? 'ok' : 'letop', meting: `${nl(ix)} in Elastic, ${nl(bron)} in de bron`,
        toelichting: ix === bron ? 'gelijk' : 'na een nieuwe harvest: graph van rce/bibliotheek-elastic leegmaken, query-job opnieuw, service bijwerken' };
    }],
    ['Complexnummers als monumentnummer, ongeldige ISBN', 'Adlib', async () => ({
      oordeel: 'info', meting: 'zie foutenoverzicht', toelichting: ['Gemeten op 20 november (niet live). ', link(DOC_ADLIB, 'foutenoverzicht Adlib')] })],
  ];
  const akb = [
    ['Bestanden met een kapotte link', 'akb/akb-elastic, linkStatus', async () => {
      const veld = 'https://linkeddata cultureelerfgoed nl/def/akb-elastic#';
      const [kapot, alle] = await Promise.all([
        elastic('Kwaliteit: AKB-links met 503', 'akb/akb-elastic/services/AKB', { size: 0, track_total_hits: true, query: { match: { [`${veld}linkStatus`]: '503' } } }),
        elastic('Kwaliteit: AKB-rapporten met bestand', 'akb/akb-elastic/services/AKB', { size: 0, track_total_hits: true, query: { exists: { field: `${veld}bestand` } } }),
      ]);
      const n = kapot.hits.total.value, t = alle.hits.total.value;
      return { oordeel: n ? 'letop' : 'ok', meting: `${nl(n)} van ${nl(t)}`, toelichting: 'De links naar archisarchief.cultureelerfgoed.nl geven 503 (status van de projectie, 20 november). De PDF’s komen in de demo via DANS.' };
    }],
    ['Rapporten met een zaaknummer', 'akb/akb-elastic, zaakidentificatie', async () => {
      const veld = 'https://linkeddata cultureelerfgoed nl/def/akb-elastic#';
      const heeft = naam => ({ filter: { exists: { field: `${veld}${naam}` } } });
      const r = await elastic('Kwaliteit: AKB-rapporten met een zaaknummer', 'akb/akb-elastic/services/AKB', { size: 0, track_total_hits: true,
        aggs: { zaak: heeft('zaakidentificatie'), melding: heeft('onderzoeksmeldingnummer'), archis: heeft('archisnummer') } });
      const t = r.hits.total.value, a = r.aggregations, n = a.zaak.doc_count;
      return { oordeel: n < t ? 'letop' : 'ok', meting: `${nl(n)} van ${nl(t)} (${Math.round(100 * n / t)}%)`,
        toelichting: `Het zaaknummer is de enige sleutel van een rapport naar het onderzoek en de vondsten in rce/cho. Het veld onderzoeksmeldingnummer is bij ${nl(a.melding.doc_count)} rapporten gevuld (deels met een streepje of n.v.t.) en het Archisnummer bij ${nl(a.archis.doc_count)}; die twee nummers hebben in rce/cho geen tegenhanger.` };
    }],
    ['Rapporten die via het zaaknummer aan een onderzoek hangen', 'akb/akb-elastic naast rce/cho', async () => ({
      oordeel: 'info', meting: '6.624 van 46.449 (14%)',
      toelichting: ['Gemeten op 7 december (niet live: vraagt een vergelijking van 10.297 zaaknummers met 59.582 onderzoeksgebieden over twee endpoints). Bij 2.578 rapporten (5,5%) heeft dat onderzoeksgebied ook vondstlocaties; alleen daar toont het overzicht vondsten en grondsporen bij het rapport. Advies voor de ETL: neem het oude onderzoeksmeldingnummer mee naar het onderzoeksgebied in rce/cho, dan komt er een tweede sleutel bij voor de ongeveer 20.000 rapporten met zo’n nummer. ',
        link('#dossier=Huis%20de%20Groote%20Scheere', 'voorbeeld: Huis de Groote Scheere')] })],
  ];
  const gemeenten = [
    ['Nieuwe gemeenten met een eigen grens', 'rce/gemeentegeschiedenis: Overbetuwe, Molenwaard, Westerkwartier, Súdwest-Fryslân, Kaag en Braassem', async () => {
      const r = await sparql('Kwaliteit: grenzen van nieuwe gemeenten', 'rce/gemeentegeschiedenis', `PREFIX plato: <https://w3id.org/plato#>
SELECT ?gem (COUNT(?a) AS ?n) WHERE { GRAPH <${GG}> {
  VALUES ?gem { <https://www.gemeentegeschiedenis.nl/gemeentenaam/Overbetuwe> <https://www.gemeentegeschiedenis.nl/gemeentenaam/Molenwaard> <https://www.gemeentegeschiedenis.nl/gemeentenaam/Westerkwartier> <https://www.gemeentegeschiedenis.nl/gemeentenaam/S%C3%BAdwest-Frysl%C3%A2n> <https://www.gemeentegeschiedenis.nl/gemeentenaam/Kaag_en_Braassem> }
  OPTIONAL { ?a plato:attests_about ?gem ; plato:attests_geometry ?g } } } GROUP BY ?gem`);
      const met = r.filter(x => Number(x.n) > 0).length;
      return { oordeel: met === 5 ? 'ok' : 'letop', meting: `${met} van 5`,
        toelichting: 'gemeentegeschiedenis.nl zet de eerste grens van een nieuwe gemeente bij een voorganger. De omzetting (C:\\AI\\gemeentegeschiedenis-plato) hangt 157 van die grenzen sinds 1 december aan de opvolger; verwacht 5 van 5 nadat die versie in de LDV is geladen en de Virtuoso-service is bijgewerkt.' };
    }],
  ];
  const geo = [
    ['Waterlopen per jaar geven alle jaren', 'paleogeografischekaarten:paleogeografie_waterlopen_2000nc (WFS)', async () => {
      const q = new URLSearchParams({ service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'paleogeografischekaarten:paleogeografie_waterlopen_2000nc', outputFormat: 'application/json', propertyName: 'jaar' });
      const r = await call({ bron: 'Kwaliteit: waterlopen 2000 n.Chr.', soort: 'WFS', url: `${GEO}/paleogeografischekaarten/ows?${q}`, tel: x => x.features?.length });
      const jaren = new Set((r.features ?? []).map(f => f.properties?.jaar));
      return { oordeel: jaren.size > 1 ? 'letop' : 'ok', meting: `${jaren.size} jaren in de laag van 2000`,
        toelichting: 'Elke jaarlaag geeft via WFS alle 12 jaren (26 MB per aanroep); onder belasting volgt HTTP 400. Te melden bij de beheerder van de geodiensten. De demo filtert zelf op jaar.' };
    }],
    ['Stand van de beschermde gebieden bij PDOK', 'OGC API, rce_inspire_points, steekproef van 1.000 objecten', async () => {
      const r = await call({ bron: 'Kwaliteit: PDOK-stand', soort: 'OGC', url: 'https://api.pdok.nl/rce/beschermde-gebieden-cultuurhistorie/ogc/v1/collections/rce_inspire_points/items?f=json&limit=1000', tel: x => x.features?.length });
      const v = (r.features ?? []).map(f => f.properties?.versionid).filter(Boolean).sort();
      const nieuwste = v.at(-1) ?? '', oudste = v[0] ?? '';
      const oud = nieuwste && Date.now() - new Date(nieuwste) > 365 * 864e5;
      return { oordeel: oud ? 'letop' : 'info', meting: `versies ${oudste.slice(0, 10)} tot ${nieuwste.slice(0, 10)}`,
        toelichting: `Elk object heeft een eigen versiedatum (versionid); bij de kerk van Elst is dat november 2021. ${oud ? 'De nieuwste is meer dan een jaar oud.' : ''}` };
    }],
  ];

  const delen = [
    tabel('Datasets in de LDV', 'Omvang, laatste update en TriplyDB’s eigen vlag voor datakwaliteit, zoals in de Databeheer Cockpit. Te oud = langer niet bijgewerkt dan de pipeline belooft.', datasets),
    tabel('Catalogus', 'Vindbaarheid: staan de datasets van de RCE in het landelijke register?', catalogus),
    tabel('Beeldbank', 'rce/afbeeldingen, bron: Memorix (OAI), ETL C:\\AI\\beeldbank', beeldbank),
    tabel('Bibliotheek', 'rce/bibliotheek, bron: Adlib, ETL C:\\AI\\projects\\bibliotheek', bibliotheek),
    tabel('Archeologische rapporten', 'akb/akb en de zoekprojectie', akb),
    tabel('Gemeentegeschiedenis', 'rce/gemeentegeschiedenis, omzetting C:\\AI\\gemeentegeschiedenis-plato', gemeenten),
    tabel('Geodiensten', 'services.rce.geovoorziening.nl en PDOK', geo),
  ];
  scherm.append(...delen.map(x => x.sectie));
  const t0 = performance.now();
  await Promise.all(delen.map(x => x.klaar));
  k.stand.textContent = `Gemeten op ${new Date().toLocaleString('nl-NL')} in ${nl(Math.round(performance.now() - t0))} ms.`;
}

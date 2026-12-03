// Data-aanwas (#aanwas): wat komt erbij in de kennisregistratie, en wat gaat eraf? De CHO Diff Monitor
// (C:\AI\cho-diff-monitor, github.com/cultureelerfgoed/cho-diff-monitor) telt elke ochtend in rce/cho hoeveel objecten
// er zijn per klasse en hoe vaak elke eigenschap voorkomt, en zet die stand als daggraph in rce/diff-cho
// (…/rce/diff-cho/graph/JJJJ-MM-DD). Deze pagina haalt alle daggraphs live op, net als het dashboard van de monitor.
import { sparql } from './api.js';
import { el, kop, controleTabs, link, nl } from './status.js';

const DS = 'rce/diff-cho';
const GRAPH = 'https://linkeddata.cultureelerfgoed.nl/rce/diff-cho/graph/';
const DASHBOARD = 'https://cultureelerfgoed.github.io/cho-diff-monitor/monitor.html';
const REPO = 'https://github.com/cultureelerfgoed/cho-diff-monitor';
const CEO = 'https://linkeddata.cultureelerfgoed.nl/def/ceo#';

// De erfgoedobjecten en hun onderdelen, in gewone woorden. De rest staat in "alle tellingen".
const OBJECTEN = [
  // De klasse ceo:Rijksmonument telt ook objecten die juridisch geen rijksmonument zijn; de monitor telt per klasse.
  ['Rijksmonument', 'Objecten in het monumentenregister (alle juridische statussen)'], ['Complex', 'Complexen van rijksmonumenten'], ['Gezicht', 'Beschermde gezichten'],
  ['Werelderfgoed', 'Werelderfgoed'], ['ArcheologischTerrein', 'Archeologische terreinen'],
  ['ArcheologischOnderzoeksgebied', 'Archeologische onderzoeksgebieden'], ['Vondstlocatie', 'Vondstlocaties'],
  ['Vondsten', 'Vondsten'], ['Grondsporen', 'Grondsporen'], ['ArcheologischComplex', 'Archeologische complexen'],
  ['https://linkeddata.cultureelerfgoed.nl/def/zo/Zaak', 'Zaken (dossiers)'], ['Kennisregistratie', 'Kennisregistraties'],
  ['Omschrijving', 'Omschrijvingen'], ['Geometrie', 'Geometrieën (liggingen)'],
].map(([k, naam]) => [k.startsWith('http') ? k : CEO + k, naam]);

const PREFIX = { [CEO]: 'ceo:', 'https://linkeddata.cultureelerfgoed.nl/def/zo/': 'zo:', 'http://www.w3.org/1999/02/22-rdf-syntax-ns#': 'rdf:', 'http://www.opengis.net/ont/geosparql#': 'geo:', 'http://www.w3.org/2004/02/skos/core#': 'skos:', 'https://schema.org/': 'sdo:' };
const kort = iri => { for (const [ns, p] of Object.entries(PREFIX)) if (iri.startsWith(ns)) return p + iri.slice(ns.length); return iri; };
const isKlasse = iri => /^[A-Z]/.test(iri.split(/[#/]/).pop());
const MAAND = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const DAG = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
const datum = s => { const d = new Date(`${s}T12:00:00Z`); return `${d.getUTCDate()} ${MAAND[d.getUTCMonth()]}`; };
const langeDatum = s => { const d = new Date(`${s}T12:00:00Z`); return `${DAG[d.getUTCDay()]} ${d.getUTCDate()} ${MAAND[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const plusDagen = (s, n) => { const d = new Date(`${s}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const teken = n => (n > 0 ? `+${nl(n)}` : n < 0 ? `−${nl(-n)}` : '0');
const verschilCel = n => el('td', `getal ${n > 0 ? 'plus' : n < 0 ? 'min' : 'nul'}`, n == null ? '–' : teken(n));

// Een klein lijntje over alle meetdagen (eigen schaal per regel).
function lijntje(waarden) {
  const w = 120, h = 24, svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('class', 'lijntje'); svg.setAttribute('aria-hidden', 'true');
  const v = waarden.filter(x => x != null);
  if (v.length < 2) return svg;
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pt = waarden.map((x, i) => (x == null ? null : [2 + (i * (w - 4)) / (waarden.length - 1), hi === lo ? h / 2 : h - 3 - ((x - lo) / span) * (h - 6)]));
  const d = pt.reduce((s, p, i) => (p ? `${s}${s && pt[i - 1] ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}` : s), '');
  const pad = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  pad.setAttribute('d', d); svg.append(pad);
  return svg;
}

export async function toonAanwas(scherm) {
  const k = kop('Data-aanwas', 'Wat komt erbij in de kennisregistratie (rce/cho), en wat gaat eraf? Elke ochtend telt de CHO Diff Monitor per soort object en per eigenschap hoeveel er zijn, en legt die stand vast in de dataset rce/diff-cho. Deze pagina haalt alle dagtellingen live op.');
  const inhoud = el('div', null, el('p', 'laden', 'Dagtellingen ophalen uit rce/diff-cho…'));
  scherm.replaceChildren(controleTabs('aanwas'), k.node, inhoud);
  const t0 = performance.now();

  // Alle tellingen uit alle daggraphs, in pagina's van 10.000 (153 tellingen per dag).
  const rijen = [];
  for (let offset = 0; ; offset += 10000) {
    const r = await sparql(`Aanwas: dagtellingen${offset ? ` (vanaf ${nl(offset)})` : ''}`, DS, `PREFIX ceo: <${CEO}>
SELECT ?g ?i ?c WHERE { GRAPH ?g { ?i ceo:aantalInstanties ?c } } ORDER BY ?g ?i LIMIT 10000 OFFSET ${offset}`);
    rijen.push(...r);
    if (r.length < 10000) break;
  }
  const tel = new Map(); const dagen = new Set();
  for (const r of rijen) {
    const d = r.g.startsWith(GRAPH) ? r.g.slice(GRAPH.length) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    dagen.add(d);
    if (!tel.has(r.i)) tel.set(r.i, new Map());
    tel.get(r.i).set(d, Number(r.c));
  }
  const lijst = [...dagen].sort();
  if (!lijst.length) { inhoud.replaceChildren(el('p', 'foutmelding', 'Geen daggraphs gevonden in rce/diff-cho.')); return; }
  const eerste = lijst[0], laatste = lijst.at(-1), vorige = lijst.at(-2);
  const op = (i, d) => tel.get(i)?.get(d) ?? null;
  // De stand op de laatste meting op of vóór een datum (voor "sinds 7 dagen" als die dag zelf niet gemeten is).
  const opOfVoor = (i, d) => { for (let j = lijst.length - 1; j >= 0; j--) if (lijst[j] <= d) return op(i, lijst[j]); return null; };
  const week = plusDagen(laatste, -7);
  const ontbreekt = [];
  for (let d = eerste; d < laatste; d = plusDagen(d, 1)) if (!dagen.has(d)) ontbreekt.push(d);
  const items = [...tel.keys()];
  const sinds = (i, d) => { const a = d === eerste ? op(i, eerste) : opOfVoor(i, d), b = op(i, laatste); return a == null || b == null ? null : b - a; };
  const veranderd = vorige ? items.filter(i => op(i, laatste) !== op(i, vorige)) : [];
  const gedaald = veranderd.filter(i => op(i, laatste) < op(i, vorige));

  // Tegels: de stand in één oogopslag.
  const tegel = (getal, tekst, cls = '') => el('div', `tegel ${cls}`, el('strong', null, getal), el('span', null, tekst));
  const tegels = el('div', 'tegels',
    tegel(nl(lijst.length), `meetdagen, van ${datum(eerste)} tot ${datum(laatste)}`),
    tegel(ontbreekt.length ? nl(ontbreekt.length) : 'geen', ontbreekt.length ? `dagen zonder meting: ${ontbreekt.map(datum).join(', ')}` : 'dagen zonder meting', ontbreekt.length ? 'letop' : ''),
    tegel(nl(veranderd.length), `van de ${nl(items.length)} tellingen veranderd sinds ${vorige ? datum(vorige) : '–'}`),
    tegel(nl(gedaald.length), 'daarvan gedaald', gedaald.length ? 'letop' : ''));

  // Tabel: de erfgoedobjecten.
  const kopRij = (...t) => el('thead', null, el('tr', null, t.map(x => el('th', null, x))));
  const objectRij = (i, naam) => el('tr', null,
    el('td', null, naam, el('div', 'bronregel', kort(i))),
    el('td', 'getal', op(i, laatste) == null ? '–' : nl(op(i, laatste))),
    verschilCel(vorige ? (op(i, laatste) ?? 0) - (op(i, vorige) ?? 0) : null), verschilCel(sinds(i, week)), verschilCel(sinds(i, eerste)),
    el('td', null, lijntje(lijst.map(d => op(i, d)))));
  // Hoeveel daarvan zijn rijksmonument? Dat bepaalt de juridische status, en die telt de monitor niet per waarde.
  // Daarom hier live uit rce/cho (graph instanties-rce).
  const perStatus = el('p', null, el('strong', null, 'Rijksmonumenten: '), 'tellen…');
  sparql('Rijksmonumenten per juridische status', 'rce/cho', `PREFIX ceo: <${CEO}> PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
SELECT ?status (COUNT(DISTINCT ?rm) AS ?n) WHERE {
  GRAPH <https://linkeddata.cultureelerfgoed.nl/graph/instanties-rce> { ?rm a ceo:Rijksmonument ; ceo:heeftJuridischeStatus ?s }
  GRAPH <https://data.cultureelerfgoed.nl/term/id/rn/2/thesaurus> { ?s skos:prefLabel ?status }
} GROUP BY ?status ORDER BY DESC(?n)`).then(rijen => {
    const n = w => Number(rijen.find(r => r.status === w)?.n ?? 0);
    const rest = rijen.filter(r => r.status !== 'rijksmonument').map(r => `${nl(r.n)} met de status “${r.status}”`);
    perStatus.replaceChildren(el('strong', null, `${nl(n('rijksmonument'))} rijksmonumenten`), ` op dit moment (juridische status “rijksmonument”, live uit rce/cho). De regel “Objecten in het monumentenregister” hieronder telt de hele klasse ceo:Rijksmonument; daarin zitten ook ${rest.join(' en ')}.`);
  }).catch(e => { perStatus.replaceChildren(el('strong', null, 'Rijksmonumenten: '), `de telling per juridische status lukte niet (${e.message}). De regel hieronder telt de hele klasse ceo:Rijksmonument, ook wat juridisch geen rijksmonument is.`); });

  const objecten = el('section', 'statusblok', el('h2', null, 'Erfgoedobjecten'),
    perStatus,
    el('p', 'bronregel', `Aantal in rce/cho op ${langeDatum(laatste)}, en het verschil met de vorige meting, met een week eerder en met de eerste meting. Het lijntje toont het verloop over alle meetdagen (eigen schaal per regel).`),
    el('table', 'status aanwas', kopRij('Soort', 'Nu', `Sinds ${vorige ? datum(vorige) : '–'}`, 'Sinds 7 dagen', `Sinds ${datum(eerste)}`, 'Verloop'),
      el('tbody', null, OBJECTEN.filter(([i]) => tel.has(i)).map(([i, naam]) => objectRij(i, naam)))));

  // De grootste veranderingen sinds de eerste meting, over alle tellingen.
  const groot = items.map(i => [i, sinds(i, eerste)]).filter(([, n]) => n).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 10);
  const grootste = el('section', 'statusblok', el('h2', null, `De grootste veranderingen sinds ${datum(eerste)}`),
    el('p', 'bronregel', 'Over alle tellingen, klassen en eigenschappen. Een grote sprong in één eigenschap, zonder dat het aantal objecten meegroeit, wijst eerder op een wijziging in de verwerking dan op nieuwe objecten: dat is iets om bij de bron na te vragen.'),
    el('table', 'status aanwas', kopRij('Telling', 'Soort', `Op ${datum(eerste)}`, 'Nu', 'Verschil'),
      el('tbody', null, groot.map(([i, n]) => el('tr', null, el('td', null, kort(i)), el('td', 'bronregel', isKlasse(i) ? 'klasse (objecten)' : 'eigenschap'),
        el('td', 'getal', nl(op(i, eerste))), el('td', 'getal', nl(op(i, laatste))), verschilCel(n))))));

  // Per meetdag: hoeveel tellingen veranderden ten opzichte van de kalenderdag ervoor.
  const perDag = [];
  for (let d = plusDagen(eerste, 1); d <= laatste; d = plusDagen(d, 1)) {
    const v = plusDagen(d, -1);
    perDag.push({ d, n: dagen.has(d) && dagen.has(v) ? items.filter(i => op(i, d) !== op(i, v)).length : null, mist: !dagen.has(d) });
  }
  const max = Math.max(1, ...perDag.map(x => x.n ?? 0));
  const balken = el('div', 'balken', perDag.map(x => el('div', `balk${x.n == null ? ' leeg' : ''}`,
    el('span', 'waarde', x.n == null ? (x.mist ? 'geen meting' : 'geen vorige') : nl(x.n)),
    (() => { const b = el('span', 'staaf'); b.style.height = `${x.n == null ? 2 : Math.max(2, (x.n / max) * 80)}px`; return b; })(),
    el('span', 'dag', datum(x.d)))));
  const dagblok = el('section', 'statusblok', el('h2', null, 'Veranderde tellingen per dag'),
    el('p', 'bronregel', 'Per meetdag het aantal tellingen dat anders is dan de dag ervoor. Een dag zonder meting (of zonder meting de dag ervoor) heeft geen staaf: dan liep de dagelijkse workflow niet.'), balken);

  // Alle tellingen, voor wie het precies wil weten.
  const alle = el('details', 'statusblok', el('summary', null, `Alle ${nl(items.length)} tellingen`),
    el('table', 'status aanwas', kopRij('Telling', 'Soort', `Op ${datum(eerste)}`, vorige ? `Op ${datum(vorige)}` : '', `Op ${datum(laatste)}`),
      el('tbody', null, items.sort((a, b) => (op(b, laatste) ?? 0) - (op(a, laatste) ?? 0)).map(i => el('tr', null,
        el('td', null, kort(i)), el('td', 'bronregel', isKlasse(i) ? 'klasse' : 'eigenschap'),
        el('td', 'getal', op(i, eerste) == null ? '–' : nl(op(i, eerste))), el('td', 'getal', vorige && op(i, vorige) != null ? nl(op(i, vorige)) : '–'),
        el('td', 'getal', op(i, laatste) == null ? '–' : nl(op(i, laatste))))))));

  inhoud.replaceChildren(tegels, objecten, grootste, dagblok, alle,
    el('p', 'bronregel', 'Bron: de CHO Diff Monitor (', link(REPO, 'GitHub'), '), elke ochtend (GitHub Actions; het startmoment schuift). Hij vergelijkt tellingen, geen losse triples: een wijziging waarbij het aantal gelijk blijft, valt buiten beeld. Het eigen dashboard van de monitor: ', link(DASHBOARD, 'verloop over tijd'), '. De graphs: ', link('https://linkeddata.cultureelerfgoed.nl/rce/diff-cho', 'rce/diff-cho in de LDV'), '.'));
  k.stand.textContent = `Gemeten op ${new Date().toLocaleString('nl-NL')} in ${nl(Math.round(performance.now() - t0))} ms.`;
}

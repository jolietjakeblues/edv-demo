// Maakt triply/elastic-service.json: de configuratie van de Elasticsearch-service "AKB" op de
// zoekprojectie (construct/akb.rq), dataset akb/akb-elastic. Zelfde opzet als RADAR en BoneInfo.
// De Nederlandse analyse komt uit triply/nl-analyse.json (de algemene versie, gelijk aan RADAR).
// Gebruik: node triply/maak-service.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const map = new URL('.', import.meta.url);
const analysis = JSON.parse(readFileSync(new URL('nl-analyse.json', map), 'utf8'));

// Veldnaam in Elastic: property-IRI met een spatie in plaats van elke punt (zo noemt TriplyDB ze)
const AE = 'https://linkeddata cultureelerfgoed nl/def/akb-elastic#';
const GEO = 'http://www opengis net/ont/geosparql#asWKT';

// Tekst met Nederlandse analyse, plus .keyword (facetten, sorteren) en .exact (zonder taalverwerking).
// Dit is ook de dynamic template: een veld dat hieronder niet staat, krijgt deze mapping.
const TEKST = [
  'titel', 'omschrijving', 'samenvatting', 'trefwoord', 'onderwerp', 'periode', 'complextype', 'begrip',
];

// Korte tekst: kleine letters en accenten, plus .keyword. Namen van plaatsen, personen en instanties.
const KORT = [
  'plaats', 'plaatsInTekst', 'auteur', 'uitgever', 'plaatsUitgave', 'taal', 'bestandsnaam', 'linkStatus',
];

// Nummers: korte tekst + .keyword + .getal (long), om op nummer te zoeken en te sorteren
const NUMMER = [
  'akbNummer', 'zaakidentificatie', 'onderzoeksmeldingnummer', 'archisnummer', 'rijksmonumentnummer',
  'rapportnummer', 'nbn', 'nummer',
];

// URI's: alleen exact filteren (term, terms)
const URI = [
  'doi', 'url', 'bestand', 'deelVan', 'onderwerpUri', 'periodeUri', 'complextypeUri', 'begripUri', 'plaatsUri',
];

const GETAL = ['jaar', 'paginas'];

const alle = [TEKST, KORT, NUMMER, URI, GETAL].flat();
const dubbel = alle.filter((v, i) => alle.indexOf(v) !== i);
if (dubbel.length) throw new Error(`dubbel: ${dubbel}`);

const keyword = { type: 'keyword', ignore_above: 256 };
const tekst = {
  type: 'text', analyzer: 'nl_index', search_analyzer: 'nl_zoeken',
  fields: { keyword, exact: { type: 'text', analyzer: 'nl_exact' } },
};
const kort = { type: 'text', analyzer: 'nl_exact', fields: { keyword } };
const nummer = { type: 'text', analyzer: 'nl_exact', fields: { keyword, getal: { type: 'long', ignore_malformed: true } } };
const uri = { type: 'keyword', ignore_above: 1024 };

const velden = (namen, mapping) => Object.fromEntries(namen.map(n => [AE + n, mapping]));

const config = {
  type: 'elasticSearch',
  name: 'AKB',
  config: {
    indexTemplates: [
      { name: 'akb-elastic', index_patterns: 'index', composed_of: ['akb-elastic-tekst', 'akb-elastic-typen'] },
    ],
    componentTemplates: [
      {
        name: 'akb-elastic-tekst',
        template: {
          settings: { analysis },
          mappings: {
            dynamic_templates: [{ tekst_nl: { match_mapping_type: 'string', mapping: tekst } }],
            properties: {
              '@id': { type: 'text', fields: { keyword } },
              ...velden(TEKST, tekst),
              ...velden(KORT, kort),
              ...velden(NUMMER, nummer),
            },
          },
        },
      },
      {
        name: 'akb-elastic-typen',
        template: {
          mappings: {
            properties: {
              ...velden(URI, uri),
              ...velden(GETAL, { type: 'integer', ignore_malformed: true }),
              // vlak of punt van de onderzoekslocatie; daarom geo_shape en geen geo_point
              [GEO]: { type: 'geo_shape', ignore_malformed: true },
            },
          },
        },
      },
    ],
  },
};

writeFileSync(new URL('elastic-service.json', map), JSON.stringify(config, null, 2) + '\n');
console.log(`velden: ${alle.length} + geometrie, geschreven naar triply/elastic-service.json`);

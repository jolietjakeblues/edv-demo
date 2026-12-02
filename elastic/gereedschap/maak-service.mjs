// Maakt <map>/triply/elastic-service.json uit <map>/triply/velden.json, met dezelfde opzet als
// RADAR, BoneInfo en AKB: tekst met Nederlandse analyse, korte tekst, nummers, URI's, getallen.
// De Nederlandse analyse komt uit ../akb/triply/nl-analyse.json (de algemene versie, gelijk aan RADAR).
// Gebruik: node gereedschap/maak-service.mjs bibliotheek
import { readFileSync, writeFileSync } from 'node:fs';

const map = process.argv[2];
if (!map) throw new Error('gebruik: node gereedschap/maak-service.mjs <map>');
const basis = new URL(`../${map}/triply/`, import.meta.url);
const v = JSON.parse(readFileSync(new URL('velden.json', basis), 'utf8'));
const analysis = JSON.parse(readFileSync(new URL('../akb/triply/nl-analyse.json', import.meta.url), 'utf8'));

// Veldnaam in Elastic: property-IRI met een spatie in plaats van elke punt (zo noemt TriplyDB ze)
const NS = v.namespace.replaceAll('.', ' ');
const GEO = 'http://www opengis net/ont/geosparql#asWKT';
const lijst = k => v[k] ?? [];
const alle = ['tekst', 'kort', 'nummer', 'uri', 'getal'].flatMap(lijst);
const dubbel = alle.filter((x, i) => alle.indexOf(x) !== i);
if (dubbel.length) throw new Error(`dubbel: ${dubbel}`);

const keyword = { type: 'keyword', ignore_above: 256 };
const tekst = {
  type: 'text', analyzer: 'nl_index', search_analyzer: 'nl_zoeken',
  fields: { keyword, exact: { type: 'text', analyzer: 'nl_exact' } },
};
const kort = { type: 'text', analyzer: 'nl_exact', fields: { keyword } };
const nummer = { type: 'text', analyzer: 'nl_exact', fields: { keyword, getal: { type: 'long', ignore_malformed: true } } };
const uri = { type: 'keyword', ignore_above: 1024 };
const velden = (namen, mapping) => Object.fromEntries(namen.map(n => [NS + n, mapping]));
const geo = v.geometrie ? { [GEO]: { type: v.geometrie, ignore_malformed: true } } : {};

const config = {
  type: 'elasticSearch',
  name: v.service,
  config: {
    indexTemplates: [
      { name: v.prefix, index_patterns: 'index', composed_of: [`${v.prefix}-tekst`, `${v.prefix}-typen`] },
    ],
    componentTemplates: [
      {
        name: `${v.prefix}-tekst`,
        template: {
          settings: { analysis },
          mappings: {
            dynamic_templates: [{ tekst_nl: { match_mapping_type: 'string', mapping: tekst } }],
            properties: {
              '@id': { type: 'text', fields: { keyword } },
              ...velden(lijst('tekst'), tekst),
              ...velden(lijst('kort'), kort),
              ...velden(lijst('nummer'), nummer),
            },
          },
        },
      },
      {
        name: `${v.prefix}-typen`,
        template: {
          mappings: {
            properties: {
              ...velden(lijst('uri'), uri),
              ...velden(lijst('getal'), { type: 'integer', ignore_malformed: true }),
              ...geo,
            },
          },
        },
      },
    ],
  },
};

writeFileSync(new URL('elastic-service.json', basis), JSON.stringify(config, null, 2) + '\n');
console.log(`${map}: ${alle.length} velden${v.geometrie ? ' + geometrie' : ''}, geschreven naar ${map}/triply/elastic-service.json`);

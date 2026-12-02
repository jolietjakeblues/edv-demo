// Test triply/elastic-service.json tegen een lokale Elasticsearch (Docker), zoals bij RADAR:
// start een container, laadt de templates zoals Triply ze krijgt, indexeert uit/akb_test.ndjson
// (gemaakt door scripts/test_construct.py) en controleert types en zoekvragen.
// Gebruik: node scripts/lokaal-elastic.mjs [--keep]
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const KEEP = process.argv.includes('--keep');
const CONTAINER = 'akb-elastic-test';
const PORT = 9203;
const ES = `http://127.0.0.1:${PORT}`;
const IMAGE = 'docker.elastic.co/elasticsearch/elasticsearch:8.17.0';
const AE = 'https://linkeddata cultureelerfgoed nl/def/akb-elastic#';
const GEO = 'http://www opengis net/ont/geosparql#asWKT';
const v = n => AE + n;

let fouten = 0;
const ok = (gelukt, tekst) => { console.log(`${gelukt ? 'ok  ' : 'FOUT'}  ${tekst}`); if (!gelukt) fouten++; };
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();

async function es(method, path, body, ndjson = false) {
  const res = await fetch(ES + path, {
    method,
    headers: { 'Content-Type': ndjson ? 'application/x-ndjson' : 'application/json' },
    body: body === undefined ? undefined : ndjson ? body : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

try { docker('rm', '-f', CONTAINER); } catch { /* bestond niet */ }
docker('run', '-d', '--name', CONTAINER, '-p', `${PORT}:9200`, '-e', 'discovery.type=single-node',
  '-e', 'xpack.security.enabled=false', '-e', 'ES_JAVA_OPTS=-Xms1g -Xmx1g', IMAGE);
let klaar = false;
for (let i = 0; i < 90 && !klaar; i++) {
  try { klaar = (await fetch(`${ES}/_cluster/health`)).ok; } catch { /* nog niet */ }
  if (!klaar) await new Promise(r => setTimeout(r, 2000));
}
ok(klaar, 'Elasticsearch draait');

// 1. templates, zoals Triply ze aanmaakt
const service = JSON.parse(readFileSync(new URL('../triply/elastic-service.json', import.meta.url), 'utf8'));
for (const t of service.config.componentTemplates) {
  const r = await es('PUT', `/_component_template/${t.name}`, { template: t.template });
  ok(r.status === 200, `component template ${t.name} (${r.status}) ${r.status === 200 ? '' : JSON.stringify(r.json).slice(0, 300)}`);
}
for (const t of service.config.indexTemplates) {
  const { name, ...rest } = t;
  const r = await es('PUT', `/_index_template/${name}`, rest);
  ok(r.status === 200, `index template ${name} (${r.status}) ${r.status === 200 ? '' : JSON.stringify(r.json).slice(0, 300)}`);
}

// 2. documenten
const docs = readFileSync(new URL('../uit/akb_test.ndjson', import.meta.url), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const bulk = docs.map(d => JSON.stringify({ index: { _index: 'index', _id: d['@id'] } }) + '\n' + JSON.stringify(d)).join('\n') + '\n';
const b = await es('POST', '/_bulk?refresh=true', bulk, true);
const mis = (b.json.items ?? []).filter(i => i.index?.error);
ok(!b.json.errors, `${docs.length} documenten geïndexeerd${mis.length ? ': ' + JSON.stringify(mis[0].index.error).slice(0, 300) : ''}`);

// 3. types
const m = (await es('GET', '/index/_mapping')).json.index.mappings.properties;
const type = n => m[n]?.type;
ok(type(v('titel')) === 'text' && m[v('titel')].analyzer === 'nl_index', 'titel: tekst met nl_index');
ok(type(v('zaakidentificatie')) === 'text' && m[v('zaakidentificatie')].fields?.getal?.type === 'long', 'zaakidentificatie: nummer met .getal');
ok(type(v('doi')) === 'keyword', 'doi: keyword');
ok(type(v('jaar')) === 'integer', 'jaar: integer');
ok(type(GEO) === 'geo_shape', 'geometrie: geo_shape');

// 4. zoekvragen, afgeleid uit de documenten zelf
const telt = async (query, tekst, verwacht = n => n > 0) => {
  const r = await es('POST', '/index/_search', { size: 0, query });
  const n = r.json.hits?.total?.value ?? -1;
  ok(verwacht(n), `${tekst}: ${n}`);
};
const eerste = (veld) => docs.map(d => d[veld]?.[0]).find(Boolean);
await telt({ query_string: { query: 'opgravingen' } }, 'vrij zoeken "opgravingen" (stam van opgraving)');
await telt({ match: { [v('titel')]: 'Elst' } }, 'titel bevat Elst');
const zaak = eerste(v('zaakidentificatie'));
if (zaak) await telt({ term: { [`${v('zaakidentificatie')}.keyword`]: zaak } }, `zaakidentificatie ${zaak}`, n => n === 1);
const doi = eerste(v('doi'));
if (doi) await telt({ term: { [v('doi')]: doi } }, 'op DOI', n => n === 1);
await telt({ range: { [v('jaar')]: { gte: 1990, lte: 2030 } } }, 'jaar 1990-2030');
await telt({ geo_shape: { [GEO]: { shape: { type: 'envelope', coordinates: [[5.84, 51.93], [5.86, 51.91]] }, relation: 'intersects' } } }, 'onderzoekslocatie bij de kerk van Elst');
await telt({ term: { [`${v('plaats')}.keyword`]: 'Overbetuwe' } }, 'facet plaats = Overbetuwe');

if (!KEEP) docker('rm', '-f', CONTAINER);
console.log(fouten ? `${fouten} fout(en)` : 'alles in orde');
process.exit(fouten ? 1 : 0);

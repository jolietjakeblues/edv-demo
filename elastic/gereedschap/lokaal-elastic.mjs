// Laadt <map>/triply/elastic-service.json in een lokale Elasticsearch (Docker), indexeert
// <map>/uit/<map>_test.ndjson (gemaakt door gereedschap/test_construct.py) en controleert:
// templates geaccepteerd, documenten zonder fouten, elk veld het type uit velden.json, en per
// tekstveld een zoekvraag op een woord uit de documenten zelf.
// Gebruik: node gereedschap/lokaal-elastic.mjs <map> [--keep]
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const map = process.argv[2];
const KEEP = process.argv.includes('--keep');
const CONTAINER = `${map}-elastic-test`;
const PORT = 9204;
const ES = `http://127.0.0.1:${PORT}`;
const IMAGE = 'docker.elastic.co/elasticsearch/elasticsearch:8.17.0';
const lees = pad => readFileSync(new URL(`../${map}/${pad}`, import.meta.url), 'utf8');
const velden = JSON.parse(lees('triply/velden.json'));
const service = JSON.parse(lees('triply/elastic-service.json'));
const NS = velden.namespace.replaceAll('.', ' ');

let fouten = 0;
const ok = (gelukt, tekst) => { console.log(`${gelukt ? 'ok  ' : 'FOUT'}  ${tekst}`); if (!gelukt) fouten++; };
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
async function es(method, path, body, ndjson = false) {
  const res = await fetch(ES + path, {
    method, headers: { 'Content-Type': ndjson ? 'application/x-ndjson' : 'application/json' },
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

for (const t of service.config.componentTemplates) {
  const r = await es('PUT', `/_component_template/${t.name}`, { template: t.template });
  ok(r.status === 200, `component template ${t.name}${r.status === 200 ? '' : ' ' + JSON.stringify(r.json).slice(0, 300)}`);
}
for (const { name, ...rest } of service.config.indexTemplates) {
  const r = await es('PUT', `/_index_template/${name}`, rest);
  ok(r.status === 200, `index template ${name}${r.status === 200 ? '' : ' ' + JSON.stringify(r.json).slice(0, 300)}`);
}

const docs = lees(`uit/${map}_test.ndjson`).trim().split('\n').map(l => JSON.parse(l));
const bulk = docs.map(d => JSON.stringify({ index: { _index: 'index', _id: d['@id'] } }) + '\n' + JSON.stringify(d)).join('\n') + '\n';
const b = await es('POST', '/_bulk?refresh=true', bulk, true);
const mis = (b.json.items ?? []).filter(i => i.index?.error);
ok(!b.json.errors, `${docs.length} documenten geïndexeerd${mis.length ? ': ' + JSON.stringify(mis[0].index.error).slice(0, 300) : ''}`);

const m = (await es('GET', '/index/_mapping')).json.index.mappings.properties;
const soll = { tekst: 'text', kort: 'text', nummer: 'text', uri: 'keyword', getal: 'integer' };
for (const [soort, type] of Object.entries(soll)) {
  for (const n of velden[soort] ?? []) {
    if (!m[NS + n]) continue; // veld niet in de steekproef
    const goed = m[NS + n].type === type && (soort !== 'nummer' || m[NS + n].fields?.getal?.type === 'long');
    ok(goed, `${n}: ${m[NS + n].type}${soort === 'nummer' ? ' + .getal' : ''}`);
  }
}

for (const n of velden.tekst ?? []) {
  const woord = docs.map(d => d[NS + n]?.[0]).find(Boolean)?.split(/[^\p{L}]+/u).find(w => w.length > 4);
  if (!woord) continue;
  const r = await es('POST', '/index/_search', { size: 0, query: { match: { [NS + n]: woord } } });
  ok(r.json.hits?.total?.value > 0, `zoeken in ${n} op "${woord}": ${r.json.hits?.total?.value}`);
}

if (!KEEP) docker('rm', '-f', CONTAINER);
console.log(fouten ? `${fouten} fout(en)` : 'alles in orde');
process.exit(fouten ? 1 : 0);

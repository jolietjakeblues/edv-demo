"""Test construct/akb.rq op een paar rapporten, live tegen de SPARQL-ingang van akb/akb (alleen lezen).

De query krijgt een VALUES-regel met de te testen rapporten. Het script telt per veld de waarden,
zet de triples om naar documenten zoals TriplyDB ze in Elastic zet (veldnaam = IRI met spatie in
plaats van punt, elke waarde in een lijst) en schrijft die naar uit/akb_test.ndjson.

Gebruik: python scripts/test_construct.py [akb-id ...]
"""
import collections
import json
import pathlib
import subprocess
import sys

HIER = pathlib.Path(__file__).resolve().parent.parent
ENDPOINT = 'https://api.linkeddata.cultureelerfgoed.nl/datasets/akb/akb/sparql'
STANDAARD = ['550017091', '550000003', '550016159', '550027313']

ids = sys.argv[1:] or STANDAARD
query = (HIER / 'construct' / 'akb.rq').read_text(encoding='utf-8')
waarden = ' '.join(f'<https://linkeddata.cultureelerfgoed.nl/akb/id/{i}>' for i in ids)
query = query.replace('WHERE {\n  ?s a schema:Report .', f'WHERE {{\n  VALUES ?s {{ {waarden} }}\n  ?s a schema:Report .', 1)
assert 'VALUES ?s' in query, 'VALUES-regel niet ingevoegd'

uit = subprocess.run(['curl.exe', '-s', '--max-time', '300', '-X', 'POST', ENDPOINT,
                      '-H', 'Accept: application/n-triples', '--data-urlencode', 'query@-'],
                     input=query.encode('utf-8'), capture_output=True).stdout.decode('utf-8')
if not uit.strip() or uit.lstrip().startswith('{'):
    sys.exit(f'Geen triples: {uit[:300]}')


def term(t):
    t = t.strip()
    if t.startswith('<'):
        return t[1:-1]
    if t.startswith('"'):
        tekst = t[1:t.rindex('"')]
        return json.loads('"' + tekst + '"')
    return t


docs = collections.defaultdict(lambda: collections.defaultdict(set))
for regel in uit.splitlines():
    regel = regel.strip()
    if not regel:
        continue
    s, rest = regel.split(' ', 1)
    p, o = rest.split(' ', 1)
    docs[term(s)][term(p)].add(term(o.rstrip(' .')))

tellingen = collections.Counter()
for s, velden in docs.items():
    for p, w in velden.items():
        tellingen[p.split('#')[-1]] += len(w)
print(f'{len(docs)} documenten, {sum(tellingen.values())} triples')
for veld, n in sorted(tellingen.items()):
    print(f'  {veld:26} {n}')

(HIER / 'uit').mkdir(exist_ok=True)
with open(HIER / 'uit' / 'akb_test.ndjson', 'w', encoding='utf-8') as f:
    for s, velden in docs.items():
        doc = {'@id': s, **{p.replace('.', ' '): sorted(w) for p, w in velden.items()}}
        f.write(json.dumps(doc, ensure_ascii=False) + '\n')

elst = docs.get('https://linkeddata.cultureelerfgoed.nl/akb/id/550017091', {})
for p in sorted(elst):
    w = sorted(elst[p])
    print(f'{p.split("#")[-1]:22} {len(w):3}  {"; ".join(w)[:150]}')

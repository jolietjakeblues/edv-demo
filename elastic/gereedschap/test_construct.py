"""Test <map>/construct/<map>.rq op een paar subjects, live tegen de SPARQL-ingang (alleen lezen).

Voegt na de eerste 'WHERE {' een VALUES-regel met de subjects in, telt per veld de waarden en
schrijft documenten zoals TriplyDB ze in Elastic zet naar <map>/uit/<map>_test.ndjson.
Velden in velden.json die in de steekproef niet voorkomen, worden gemeld.

Gebruik: python -I gereedschap/test_construct.py <map> <account/dataset> <subject-URI> [...]
"""
import collections
import json
import pathlib
import subprocess
import sys

HIER = pathlib.Path(__file__).resolve().parent.parent
map_, dataset, *subjects = sys.argv[1:]
ENDPOINT = f'https://api.linkeddata.cultureelerfgoed.nl/datasets/{dataset}/sparql'

query = (HIER / map_ / 'construct' / f'{map_}.rq').read_text(encoding='utf-8')
waarden = ' '.join(f'<{s}>' for s in subjects)
kop, rest = query.split('WHERE {', 1)
query = f'{kop}WHERE {{\n  VALUES ?s {{ {waarden} }}{rest}'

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
        return json.loads('"' + t[1:t.rindex('"')] + '"')
    return t


docs = collections.defaultdict(lambda: collections.defaultdict(set))
for regel in uit.splitlines():
    if regel.strip():
        s, rest = regel.strip().split(' ', 1)
        p, o = rest.split(' ', 1)
        docs[term(s)][term(p)].add(term(o.rstrip(' .')))

tellingen = collections.Counter(p.split('#')[-1] for velden in docs.values() for p, w in velden.items() for _ in w)
print(f'{len(docs)} documenten, {sum(tellingen.values())} triples')
for veld, n in sorted(tellingen.items()):
    print(f'  {veld:24} {n}')

velden = json.loads((HIER / map_ / 'triply' / 'velden.json').read_text(encoding='utf-8'))
verwacht = {n for k in ('tekst', 'kort', 'nummer', 'uri', 'getal') for n in velden.get(k, [])}
print('niet in de steekproef:', sorted(verwacht - set(tellingen)) or 'geen')
print('niet in velden.json:', sorted(set(tellingen) - verwacht - {'asWKT'}) or 'geen')

(HIER / map_ / 'uit').mkdir(exist_ok=True)
with open(HIER / map_ / 'uit' / f'{map_}_test.ndjson', 'w', encoding='utf-8') as f:
    for s, vel in docs.items():
        f.write(json.dumps({'@id': s, **{p.replace('.', ' '): sorted(w) for p, w in vel.items()}}, ensure_ascii=False) + '\n')

eerste = next(iter(docs.values()))
for p in sorted(eerste):
    w = sorted(eerste[p])
    print(f'{p.split("#")[-1]:22} {len(w):3}  {"; ".join(w)[:140]}')

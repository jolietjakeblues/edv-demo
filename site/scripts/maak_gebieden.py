"""Maakt site/gebieden.json: per beschermd stads- of dorpsgezicht de gemeente(n), de plaats(en) en de provincie.

Waarom: een gezicht heeft in de kennisregistratie een naam, een nummer, een type en een vlak, maar geen gemeente,
plaats of provincie. De keuzehulp van de demo ("typ een plaats") heeft die wel nodig. Dit script leidt ze af uit wat
er in het vlak ligt, met de Elastic-service Erfgoed-ceo van de LDV:

  1. de rijksmonumenten (juridische status rijksmonument) binnen het vlak: hun gemeente, woonplaats en provincie;
  2. heeft het gezicht geen rijksmonument: alle objecten met een gemeente die het vlak raken;
  3. nog niets: alle objecten met een gemeente in een vak van ongeveer een kilometer om het vlak.

In stap 2 en 3 staan ook oude gemeentenamen (archeologie uit de tijd voor een herindeling). Daar telt daarom alleen
de meest genoemde gemeente en plaats die ook bij een rijksmonument voorkomt; de naam van het gezicht helpt mee.

Het veld "via" zegt welke stap het antwoord gaf (rijksmonumenten, objecten, omgeving). Aantallen staan er met opzet
niet in: die vraagt de pagina live.

Gebruik (vanuit de map site):  python scripts/maak_gebieden.py
"""
import concurrent.futures
import datetime
import json
import pathlib
import re
import time
import urllib.request

URL = 'https://api.linkeddata.cultureelerfgoed.nl/datasets/rce/erfgoed/services/Erfgoed-ceo/_search'
P = 'https://linkeddata cultureelerfgoed nl/def/ceo-elastic#'
CEO = 'https://linkeddata.cultureelerfgoed.nl/def/ceo#'
WKT = 'http://www opengis net/ont/geosparql#asWKT'
GELEEND = f'{P}geleendeGeometrie'
UIT = pathlib.Path(__file__).resolve().parent.parent / 'gebieden.json'
# Een plaats telt mee als er minstens dit deel van de objecten in het gezicht staat (de grootste telt altijd mee).
DREMPEL = 0.10

RIJKSMONUMENT = [{'term': {f'{P}klasse': f'{CEO}Rijksmonument'}}, {'term': {f'{P}juridischeStatus.keyword': 'rijksmonument'}}]
MET_GEMEENTE = [{'exists': {'field': f'{P}gemeente'}}]
AGGS = {naam: {'terms': {'field': f'{P}{veld}.keyword', 'size': 60}}
        for naam, veld in (('gemeenten', 'gemeente'), ('plaatsen', 'woonplaatsnaam'), ('provincies', 'provincie'))}


def zoek(body: dict) -> dict:
    fout = None
    for _ in range(3):
        try:
            vraag = urllib.request.Request(URL, data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'})
            return json.load(urllib.request.urlopen(vraag, timeout=120))
        except Exception as e:  # noqa: BLE001 - netwerkfout: nog een keer proberen
            fout = e
            time.sleep(2)
    raise RuntimeError(fout)


def eerste(bron: dict, veld: str):
    waarde = bron.get(veld)
    return waarde[0] if isinstance(waarde, list) and waarde else waarde


def vorm(veld: str, shape, relatie: str) -> dict:
    return {'geo_shape': {veld: {'shape': shape, 'relation': relatie}}}


def vak_om(wkt: str, marge: float = 0.01) -> dict:
    """Een rechthoek om het vlak, met een marge in graden (0,01 graad is ongeveer een kilometer)."""
    getallen = [float(x) for x in re.findall(r'-?\d+\.?\d*', wkt.split('(', 1)[1])]
    lons, lats = getallen[0::2], getallen[1::2]
    return {'type': 'envelope', 'coordinates': [[min(lons) - marge, max(lats) + marge], [max(lons) + marge, min(lats) - marge]]}


def tel(filters: list) -> dict | None:
    antwoord = zoek({'size': 0, 'track_total_hits': True, 'query': {'bool': {'filter': filters}}, 'aggs': AGGS})
    if not antwoord['hits']['total']['value']:
        return None
    return {naam: [(b['key'], b['doc_count']) for b in antwoord['aggregations'][naam]['buckets']] for naam in AGGS}


def bekend() -> tuple[set, set]:
    """De gemeenten en woonplaatsen die bij een rijksmonument voorkomen: de namen van nu."""
    antwoord = zoek({'size': 0, 'query': {'bool': {'filter': RIJKSMONUMENT}}, 'aggs': {
        'gemeenten': {'terms': {'field': f'{P}gemeente.keyword', 'size': 1000}},
        'plaatsen': {'terms': {'field': f'{P}woonplaatsnaam.keyword', 'size': 10000}}}})
    return tuple({b['key'] for b in antwoord['aggregations'][naam]['buckets']} for naam in ('gemeenten', 'plaatsen'))


def woorden(tekst: str) -> str:
    return ' ' + ' '.join(re.findall(r'[a-z0-9]+', tekst.lower())) + ' '


def ligging(hit: dict, gemeenten_nu: set, plaatsen_nu: set) -> tuple[str, dict]:
    bron = hit['_source']
    nummer, wkt = eerste(bron, f'{P}gezichtsnummer'), eerste(bron, WKT)
    binnen = {'bool': {'should': [vorm(WKT, wkt, 'within'), vorm(GELEEND, wkt, 'within')], 'minimum_should_match': 1}}
    stappen = (
        ('rijksmonumenten', lambda: tel(RIJKSMONUMENT + [binnen])),
        ('objecten', lambda: tel(MET_GEMEENTE + [vorm(WKT, wkt, 'intersects')])),
        ('omgeving', lambda: tel(MET_GEMEENTE + [vorm(WKT, vak_om(wkt), 'intersects')])),
    )
    for via, stap in stappen:
        gevonden = stap()
        if gevonden and gevonden['gemeenten']:
            naam = eerste(bron, f'{P}naam')
            if via == 'rijksmonumenten':
                totaal = sum(n for _, n in gevonden['plaatsen']) or 1
                gemeenten = [g for g, _ in gevonden['gemeenten']]
                plaatsen = [p for i, (p, n) in enumerate(gevonden['plaatsen']) if i == 0 or n / totaal >= DREMPEL]
            else:
                gemeenten = [g for g, _ in gevonden['gemeenten'] if g in gemeenten_nu][:1]
                # De plaats: een bekende plaats die in de naam van het gezicht staat, anders de meest genoemde bekende.
                in_naam = sorted((p for p in plaatsen_nu if woorden(p) in woorden(naam)), key=len, reverse=True)
                plaatsen = in_naam[:1] or [p for p, _ in gevonden['plaatsen'] if p in plaatsen_nu][:1]
                if not gemeenten:
                    continue
            return nummer, {
                'naam': naam,
                'gemeenten': gemeenten,
                'plaatsen': plaatsen,
                'provincie': gevonden['provincies'][0][0] if gevonden['provincies'] else None,
                'via': via,
            }
    return nummer, {'naam': eerste(bron, f'{P}naam'), 'gemeenten': [], 'plaatsen': [], 'provincie': None, 'via': None}


def main() -> None:
    gezichten = zoek({'size': 1000, '_source': [f'{P}naam', f'{P}gezichtsnummer', WKT],
                      'query': {'term': {f'{P}klasse': f'{CEO}Gezicht'}}})['hits']['hits']
    gezichten = [h for h in gezichten if eerste(h['_source'], f'{P}gezichtsnummer') and eerste(h['_source'], WKT)]
    gemeenten_nu, plaatsen_nu = bekend()
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        uit = dict(pool.map(lambda hit: ligging(hit, gemeenten_nu, plaatsen_nu), gezichten))
    uit = dict(sorted(uit.items(), key=lambda kv: int(kv[0])))
    # Eén gezicht per regel: klein genoeg voor de pagina en leesbaar in een diff.
    kop = {
        'gemaakt': datetime.date.today().isoformat(),
        'uitleg': 'Per beschermd gezicht (sleutel: gezichtsnummer) de gemeente(n), plaats(en) en provincie, afgeleid uit '
                  'wat er in het vlak ligt. Gemaakt met scripts/maak_gebieden.py; zie de README.',
    }
    regels = ',\n'.join(f'  {json.dumps(nummer)}: {json.dumps(g, ensure_ascii=False)}' for nummer, g in uit.items())
    tekst = json.dumps(kop, ensure_ascii=False, indent=1)[:-2] + ',\n "gezichten": {\n' + regels + '\n }\n}\n'
    json.loads(tekst)  # het bestand moet geldige JSON zijn
    UIT.write_text(tekst, encoding='utf-8')
    via = {}
    for g in uit.values():
        via[g['via']] = via.get(g['via'], 0) + 1
    print(f'{len(uit)} gezichten naar {UIT.name}; afgeleid via: {via}')
    for nummer, g in uit.items():
        if g['via'] != 'rijksmonumenten':
            print(f"  {nummer} {g['naam']}: {g['via']} -> {g['gemeenten']} / {g['plaatsen']}")


if __name__ == '__main__':
    main()

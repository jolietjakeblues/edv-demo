"""Maakt site/velden-muur.json: de Nederlandse veldnamen en invoerinstructies van de muurschilderingendatabase.

Waarom: de datadictionary van de demo (#velden) leest live uit de linked data welke velden een dataset heeft. In
rce/Muurschilderingen staat bij een veld alleen de eigenschap (schema:artworkSurface), niet hoe het veld in de
invoer heet ("grondlaag") en wat de invoerder erin hoort te zetten. Dat staat in de invoertemplates van het
bronsysteem (Omeka S, muurschilderingendatabase.nl/api/resource_templates). Die API geeft geen CORS-koppen, dus de
pagina kan hem niet zelf vragen; dit script legt de templates vast als json.

Per klasse (de klasse van het template) per eigenschap: de veldnaam, de instructie en of het veld verplicht is.
Aantallen staan er niet in: die telt de pagina live.

Gebruik (vanuit de map site):  python scripts/maak_velden_muur.py
"""
import datetime
import json
import pathlib
import urllib.request

API = 'https://muurschilderingendatabase.nl/api'
# Klassen in de data zonder eigen template, die het template van een andere klasse volgen.
OOK = {'https://schema.org/Organization': 'Personen en Organisaties'}
# Templates die niet als klasse in rce/Muurschilderingen voorkomen (algemeen sjabloon van Omeka).
NIET = {'Base Resource'}


def haal(pad):
    with urllib.request.urlopen(f'{API}/{pad}', timeout=60) as r:
        return json.load(r)


def alles(pad):
    uit, pagina = [], 1
    while True:
        deel = haal(f'{pad}?per_page=1000&page={pagina}')
        uit += deel
        if len(deel) < 1000:
            return uit
        pagina += 1


def main():
    ns = {v['o:id']: v['o:namespace_uri'] for v in alles('vocabularies')}
    iri = lambda x: ns[x['o:vocabulary']['o:id']] + x['o:local_name']
    eigenschap = {p['o:id']: p for p in alles('properties')}
    klassen = {}
    for t in alles('resource_templates'):
        if t['o:label'] in NIET or not t.get('o:resource_class'):
            continue
        klasse = iri(haal(f"resource_classes/{t['o:resource_class']['o:id']}"))
        velden = {}
        for v in t['o:resource_template_property']:
            p = eigenschap[v['o:property']['o:id']]
            velden[iri(p)] = {
                'naam': (v.get('o:alternate_label') or p['o:label']).strip(),
                'uitleg': ' '.join((v.get('o:alternate_comment') or '').split()),
                'verplicht': bool(v.get('o:is_required')),
            }
        klassen[klasse] = {'naam': t['o:label'], 'velden': velden}
    op_naam = {k['naam']: k for k in klassen.values()}
    for klasse, naam in OOK.items():
        klassen[klasse] = op_naam[naam]
    uit = {
        'bron': f'{API}/resource_templates',
        'gemaakt': datetime.date.today().isoformat(),
        'klassen': klassen,
    }
    doel = pathlib.Path(__file__).resolve().parent.parent / 'velden-muur.json'
    doel.write_text(json.dumps(uit, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    for klasse, k in klassen.items():
        print(f"{len(k['velden']):3d} velden  {k['naam']:45s} {klasse}")
    print(f'geschreven: {doel}')


if __name__ == '__main__':
    main()

"""Maakt C:/AI/demo/geodiensten/inventaris.csv uit lagen.json en de punttests (punt_*.json voor WFS, gfi_*.json voor WMS)."""
import csv, glob, json, os

OUT = 'C:/AI/demo/geodiensten'
os.makedirs(OUT, exist_ok=True)

GROEP = {
    'door de tijd': ['paleogeografischekaarten', 'landschappenT0123', 'verstedelijking', 'histland', 'Atlas_wederopbouw', 'misc',
                     'mip', 'IJsselmeer', 'machu_historic', 'cultuurhistorie_uiterwaarden', 'GroeneHart_biografie'],
    'archeologie': ['arch_verwachting_maasdal', 'verwachtingskaart_uiterwaarden', 'ikaw', 'archeoregios', 'landschappenkaart',
                    'afgedekt_pleistoceen', 'toppleistoceen', 'fysieke_staat_archeologie', 'verstoringsbronnen', 'prospectie',
                    'Noordzee_arch_onderz_potentieel', 'onderzoeksagendas', 'ms'],
    'erfgoed en structuren': ['rce', 'UNESCO_Werelderfgoed', 'dijken', 'liniesenstellingen', 'kloosterkaart', 'gebedshuizen',
                              'veenontginningen', 'wederopbouwgebieden', 'wederopbouwmonumenten', 'aardkundig_erfgoed', 'cultgis',
                              'landschapsatlas', 'landschapsatlas_view', 'Veiligheid_van_Erfgoed', 'waardekaartveelvoud'],
    'Caribisch Nederland': ['saba_statia'],
    'test of bewerking': ['geocat_test', 'landschapsatlas_edit'],
}
groep_van = {ws: g for g, lijst in GROEP.items() for ws in lijst}

lagen = json.load(open('lagen.json', encoding='utf-8'))
plekken = sorted({os.path.basename(f)[5:-5] for f in glob.glob('punt_*.json')} | {os.path.basename(f)[4:-5] for f in glob.glob('gfi_*.json')})
punt = {p: (json.load(open(f'punt_{p}.json', encoding='utf-8')) if os.path.exists(f'punt_{p}.json') else {}) for p in plekken}
gfi = {p: (json.load(open(f'gfi_{p}.json', encoding='utf-8')) if os.path.exists(f'gfi_{p}.json') else {}) for p in plekken}

rijen = []
for l in lagen:
    n = l['naam']
    r = {'groep': groep_van.get(l['workspace'], 'overig'), 'workspace': l['workspace'], 'laag': n, 'titel': l['titel'],
         'wfs': 'ja' if l['wfs'] else 'nee (alleen WMS)', 'bbox_wgs84': ','.join(f'{x:.3f}' for x in l['bbox']) if l['bbox'] else '',
         'abstract': l['abstract'][:200].replace('\n', ' ')}
    status = set()
    for p in plekken:
        v = (punt[p] if l['wfs'] else gfi[p]).get(n)
        if not v:
            r[p] = ''
            continue
        status.add(v['status'])
        r[p] = str(v.get('echt', '')) if v['status'] == 'ok' else v['status']
    r['beveiligd'] = 'ja (401)' if any('401' in s for s in status) else ''
    v = (punt.get('Elst', {}) if l['wfs'] else gfi.get('Elst', {})).get(n) or {}
    r['voorbeeld_elst'] = json.dumps(v.get('vb', [{}])[0], ensure_ascii=False)[:300] if v.get('echt') else ''
    rijen.append(r)

velden = ['groep', 'workspace', 'laag', 'titel', 'wfs', 'beveiligd'] + plekken + ['voorbeeld_elst', 'bbox_wgs84', 'abstract']
with open(f'{OUT}/inventaris.csv', 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.DictWriter(f, fieldnames=velden, delimiter=';')
    w.writeheader()
    w.writerows(sorted(rijen, key=lambda r: (r['groep'], r['workspace'], r['laag'])))
print(len(rijen), 'lagen;', 'plekken:', plekken)
for p in plekken:
    print(p, 'treffers:', sum(1 for r in rijen if r[p] not in ('', '0') and r[p].isdigit()))

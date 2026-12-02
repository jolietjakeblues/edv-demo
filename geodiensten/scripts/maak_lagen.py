"""Haalt GetCapabilities van WMS en WFS op bij de GeoServer van de RCE en schrijft lagen.json (naam, workspace, titel, abstract,
trefwoorden, bbox in WGS84, en of de laag ook als WFS bestaat)."""
import json
import urllib.request
import xml.etree.ElementTree as ET

BASE = 'https://services.rce.geovoorziening.nl/ows'
NS = {'wms': 'http://www.opengis.net/wms', 'wfs': 'http://www.opengis.net/wfs/2.0'}


def get(url: str) -> ET.Element:
    return ET.fromstring(urllib.request.urlopen(url, timeout=300).read())


wms = get(f'{BASE}?service=WMS&version=1.3.0&request=GetCapabilities')
wfs = get(f'{BASE}?service=WFS&version=2.0.0&request=GetCapabilities')
wfs_namen = {ft.find('wfs:Name', NS).text for ft in wfs.iter('{http://www.opengis.net/wfs/2.0}FeatureType')}

lagen = []
for laag in wms.iter('{http://www.opengis.net/wms}Layer'):
    naam = laag.find('wms:Name', NS)
    if naam is None or ':' not in (naam.text or ''):
        continue
    titel, abstract = laag.find('wms:Title', NS), laag.find('wms:Abstract', NS)
    bb = laag.find('wms:EX_GeographicBoundingBox', NS)
    lagen.append({
        'naam': naam.text,
        'workspace': naam.text.split(':')[0],
        'titel': (titel.text or '').strip() if titel is not None else '',
        'abstract': (abstract.text or '').strip()[:300] if abstract is not None else '',
        'keywords': [k.text for k in laag.findall('wms:KeywordList/wms:Keyword', NS) if k.text],
        'bbox': [float(bb.find('wms:' + x, NS).text) for x in ('westBoundLongitude', 'southBoundLatitude',
                                                                'eastBoundLongitude', 'northBoundLatitude')] if bb is not None else None,
        'wfs': naam.text in wfs_namen,
    })

json.dump(lagen, open('lagen.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(lagen), 'lagen,', sum(l['wfs'] for l in lagen), 'met WFS')

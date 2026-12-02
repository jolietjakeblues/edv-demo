// Kaartlagen van de RCE-GeoServer (services.rce.geovoorziening.nl) op één punt.
// WFS: GetFeature met een kleine bbox in EPSG:4326; de bbox-filter geeft ook vlakken die het punt niet bevatten,
// dus de website toetst zelf of het punt erin ligt (punt-in-vlak, met gaten). WMS zonder WFS: GetFeatureInfo (styles= verplicht).
import { call, GEO } from './api.js';

const D = 0.0004; // ca. 40 m

function inRing(ring, x, y) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[j];
    if ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) c = !c;
  }
  return c;
}
function raakt(geom, x, y) {
  if (!geom) return false;
  if (geom.type === 'Polygon' || geom.type === 'MultiPolygon') {
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    return polys.some(([buiten, ...gaten]) => inRing(buiten, x, y) && !gaten.some(g => inRing(g, x, y)));
  }
  return true; // punten en lijnen: binnen de zoekmarge
}

// Eerst het workspace-endpoint; bij elke fout (400 onder belasting, een XML-foutmelding met status 200, 404, time-out)
// na een halve seconde één keer het algemene /ows, met een ruimere time-out. Zo deed de inventaris het ook.
async function metTerugval(vraag, ws, timeout) {
  try { return await vraag(`${ws}/ows`, timeout); } catch {
    await new Promise(r => setTimeout(r, 500));
    return vraag('ows', timeout ? timeout * 2 : undefined);
  }
}

export async function wfsOpPunt(laag, lat, lon, opts = {}) {
  const ws = laag.split(':')[0];
  const q = new URLSearchParams({
    service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: laag, outputFormat: 'application/json',
    srsName: 'EPSG:4326', count: '25', bbox: `${lon - D},${lat - D},${lon + D},${lat + D},EPSG:4326`,
  });
  const vraag = (pad, timeout) => call({ bron: opts.bron ?? laag, soort: 'WFS', url: `${GEO}/${pad}?${q}`, stil: opts.stil, timeout,
    tel: d => (d.features ?? []).filter(f => raakt(f.geometry, lon, lat)).length });
  const data = await metTerugval(vraag, ws, opts.timeout);
  // Bronfout (1 december 2026): elke jaarlaag paleogeografie_waterlopen_<jaar> geeft via WFS alle 12 jaren terug
  // (26 MB per aanroep). Alleen het jaar van de laag houden.
  const jaar = /_(\d+[vn]c)$/.exec(laag)?.[1];
  // De geometrie gaat mee als __geom (niet getoond), zodat de pagina een blad of vlak op de kaart kan tekenen.
  return (data.features ?? []).filter(f => raakt(f.geometry, lon, lat) && (!jaar || f.properties?.jaar == null || f.properties.jaar === jaar)).map(f => ({ ...f.properties, __geom: f.geometry }));
}

export async function gfiOpPunt(laag, lat, lon, opts = {}) {
  const ws = laag.split(':')[0], d = 0.0005;
  const q = new URLSearchParams({
    service: 'WMS', version: '1.3.0', request: 'GetFeatureInfo', layers: laag, query_layers: laag, styles: '', crs: 'EPSG:4326',
    bbox: `${lat - d},${lon - d},${lat + d},${lon + d}`, width: '101', height: '101', i: '50', j: '50',
    info_format: 'application/json', feature_count: '5', format: 'image/png',
  });
  const vraag = (pad, timeout) => call({ bron: opts.bron ?? laag, soort: 'WMS', url: `${GEO}/${pad}?${q}`, stil: opts.stil, timeout, tel: d => (d.features ?? []).length });
  const data = await metTerugval(vraag, ws, opts.timeout);
  return (data.features ?? []).map(f => f.properties);
}

// Leesbare waarde uit de eigenschappen van een object; zonder vaste opmaak: de eerste paar velden die geen id zijn.
const SKIP = /^(__.*|ogc_fid|objectid|objectid_1|fid|id|gid|shape_.*|shape_leng|area|regionarea|versiedate|bron_\d|.*_id|regionid)$/i;
export function generiek(p) {
  return Object.entries(p ?? {}).filter(([k, v]) => !SKIP.test(k) && v != null && v !== '' && v !== 'None' && typeof v !== 'object')
    .slice(0, 4).map(([k, v]) => `${k}: ${v}`).join(' · ');
}

const jaarLabel = code => code.replace(/(\d+)vc$/, '$1 v.Chr.').replace(/(\d+)nc$/, '$1 n.Chr.');
const PALEO = ['9000vc', '5500vc', '3850vc', '2750vc', '1500vc', '500vc', '250vc', '100nc', '800nc', '1250nc', '1500nc', '1850nc', '2000nc'];

// Vaste selectie voor het objectscherm. tekst(p) geeft de regel; link(p) eventueel een document.
export const SELECTIE = [
  ...PALEO.map(j => ({ groep: 'Landschap door de tijd', laag: `paleogeografischekaarten:paleogeografie${j}`, label: jaarLabel(j), tekst: p => p.omschrijving ?? p.legenda })),
  { groep: 'Landschap door de tijd', laag: 'verstedelijking:NL1575_paleogeografie', label: 'rond 1575 (Van Deventer)', tekst: p => p.legenda },
  { groep: 'Landschap door de tijd', laag: 'verstedelijking:nl_1650_landschap', label: 'rond 1650 (Blaeu)', tekst: p => [p.legenda, p.gebruik].filter(x => x && x !== 'None').join(', ') },
  { groep: 'Historische kaarten', laag: 'misc:Minuutplanbegrenzingen', label: 'kadastraal minuutplan (1811-1832)', tekst: p => `${p.CODE}: ${p.GEMEENTE}, sectie ${p.SECTIE}, blad ${p.BLAD}`, minuutplan: true },
  { groep: 'Historische kaarten', laag: 'misc:Bonnebladen1900_index', label: 'Bonnebladen', tekst: p => `blad ${p.Blad} ${p.BLADNAAM}, edities ${p.edities}` },
  { groep: 'Historische kaarten', laag: 'landschapsatlas:waterstaatskaart1_bladwijzer', label: 'Waterstaatskaart', tekst: p => `blad ${p.bladnummer} ${p.bladnaam} (${p.jaar_bewerking})`, link: p => p.url },
  { groep: 'Historische kaarten', laag: 'landschapsatlas:historische_tramwegen', label: 'historische tramweg', tekst: p => `${p.beginpunt} – ${p.eindpunt}, geopend ${String(p.opening ?? '').slice(0, 10)}` },
  { groep: 'Gemeente en beleid', laag: 'mip:MIP_Gemeentebeschrijvingen', label: 'MIP-gemeente (1983)', tekst: p => `gemeente ${p.GEM_NAAM} (1983)`, link: p => p.PDF_URL },
  { groep: 'Gemeente en beleid', laag: 'waardekaartveelvoud:gemeentelijke_archeologische_kaarten', label: 'gemeentelijke archeologische kaart', tekst: p => `${p.gemeente}: ${p.kaartnaam} (${p.publicatiejaar})` },
  { groep: 'Gemeente en beleid', laag: 'rce:WorldHeritage', label: 'werelderfgoed', tekst: generiek },
  { groep: 'Gemeente en beleid', laag: 'UNESCO_Werelderfgoed:overbouwing_we_nedergermaanselimes_ontwikkeling', label: 'Limes: overbouwing', tekst: generiek },
  { groep: 'Landschap en archeologie', laag: 'archeoregios:Archeoregios', label: 'archeoregio', tekst: p => p.ARCHREGIO },
  { groep: 'Landschap en archeologie', laag: 'landschappenkaart:landschappenkaart_nl', label: 'archeologisch landschap', tekst: p => p.lscphfdnaa },
  { groep: 'Landschap en archeologie', laag: 'cultgis:regios', label: 'CultGIS-regio', tekst: p => p.naam, link: p => p.info },
  { groep: 'Landschap en archeologie', laag: 'landschapsatlas:landschapskarakterisering', label: 'landschapskarakterisering', tekst: p => p.regionaam, link: p => p.INFOLINK },
];

// Voor de tijdschuif op de kaart: WMS-lagen van de paleogeografische kaarten.
export const TIJDLAGEN = PALEO.map(j => ({ label: jaarLabel(j), laag: `paleogeografischekaarten:paleogeografie${j}`, ws: 'paleogeografischekaarten' }));

// Alle lagen (lagen.json, uit de inventaris van 23 november) met een beperkt aantal tegelijk.
export async function alleLagen(lat, lon, bijElke) {
  const lagen = await fetch('lagen.json').then(r => r.json());
  const rij = lagen.filter(l => !l.b);
  let i = 0;
  const werker = async () => {
    while (i < rij.length) {
      const l = rij[i++];
      try {
        // WFS waar die er is; lukt dat niet (zware lagen weigeren onder belasting met 400), dan WMS GetFeatureInfo.
        let props, via = l.w ? 'WFS' : 'WMS';
        if (l.w) {
          try { props = await wfsOpPunt(l.n, lat, lon, { stil: true, timeout: 15000 }); }
          catch { via = 'WMS (na WFS-fout)'; props = await gfiOpPunt(l.n, lat, lon, { stil: true, timeout: 15000 }); }
        } else props = await gfiOpPunt(l.n, lat, lon, { stil: true, timeout: 15000 });
        bijElke({ ...l, via }, props, null);
      } catch (e) { bijElke(l, [], e); }
    }
  };
  await Promise.all(Array.from({ length: 6 }, werker));
  return { totaal: lagen.length, gevraagd: rij.length, afgeschermd: lagen.length - rij.length };
}

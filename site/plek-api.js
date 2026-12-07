// De API "wat speelt er op deze plek?": het overzicht van één monument, naam of punt als één JSON-antwoord.
// Dezelfde logica als de pagina (plek.js, maakOverzicht): de kennisregistratie, de sleutels, en met elke sleutel de
// andere bronnen. Het antwoord bevat ook de achterkant: de stappen en elke aanroep die ervoor nodig was.
// Eén module voor de lokale server (server.mjs) en de Cloudflare Worker (worker/worker.js): geen DOM, alleen fetch.
//
//   GET /api/plek?rm=14948                  het overzicht van een rijksmonument
//   GET /api/plek?q=Huis de Groote Scheere  de beste treffer op een naam, en wat daarbij hoort
//   GET /api/plek?lat=51.92&lon=5.85        alles binnen 50 m van een punt (straal=1..500 voor een andere afstand)
//   &zonder=beeld,gemeente                  de beeldbank of de gemeente door de tijd overslaan (sneller)
//   &curl=ja                                bij elke aanroep ook de curl-opdracht
//
// De Rijkscollectie doet niet mee: die is intern en loopt via een route met een token (/api/rk).
import { asCurl } from './api.js';
import { maakOverzicht } from './plek.js';
import { LAGEN } from './ogc.js';
import { zoekAdres, monumentenOpAdres } from './adres.js';
import { VERSIE } from './versie.js';

const URI = 'https://linkeddata.cultureelerfgoed.nl/cho-kennis/id';
const antwoord = (status, data) => ({ status, type: 'application/json; charset=utf-8', body: JSON.stringify(data, null, 1) });
const leeg = v => v == null || v === '' || (Array.isArray(v) && !v.length);
const schoon = o => Object.fromEntries(Object.entries(o).filter(([, v]) => !leeg(v)));

// basis: het adres van deze API (…/api/plek). opties.log: het logboek van deze aanroep (zie zetLogbron in api.js).
export async function plekApi(url, basis, opties = {}) {
  const site = basis.replace(/\/api\/plek$/, ''), ogc = `${site}/ogc`;
  const p = url.searchParams, log = opties.log ?? [];
  const rm = p.get('rm')?.trim(), q = p.get('q')?.trim(), lat = p.get('lat'), lon = p.get('lon'), straal = p.get('straal'), adres = p.get('adres')?.trim();

  if (!rm && !q && !adres && lat == null && lon == null) {
    return antwoord(200, {
      titel: 'EDV-demo: wat speelt er op deze plek?', versie: VERSIE,
      uitleg: 'Het overzicht van één monument, naam, adres of punt als één antwoord: de objecten in de kennisregistratie, de sleutels (rijksmonumentnummers, zaaknummers, naam, ligging) en wat de andere bronnen erover hebben (archeologische rapporten, bibliotheek, Monumenten in Nederland, dier- en plantenresten, beeldbank, gemeente door de tijd). Heeft een rapport een zaaknummer, dan staan in vondstenBijOnderzoek de vondsten en grondsporen van dat onderzoek. Niets is opgeslagen: elk antwoord wordt op het moment van de vraag samengesteld uit de zoekdiensten en SPARQL-ingangen van de Linked Data Voorziening.',
      parameters: {
        rm: 'rijksmonumentnummer', q: 'een naam; de beste treffer in de kennisregistratie is het uitgangspunt',
        adres: 'een straat met een huisnummer en een plaats; staat er een rijksmonument op dat adres (via het BAG-verblijfsobject), dan het overzicht daarvan, anders alles binnen 50 m van het adres',
        'lat, lon': 'een punt in WGS84 (breedte, lengte); alles binnen de straal', straal: 'meters rond het punt, 1 tot 500 (standaard 50)',
        zonder: 'beeld, gemeente: bronnen overslaan', curl: 'ja: bij elke aanroep de curl-opdracht',
      },
      voorbeelden: [`${basis}?rm=14948`, `${basis}?q=${encodeURIComponent('Huis de Groote Scheere')}`, `${basis}?lat=51.9199&lon=5.8494&straal=50`, `${basis}?adres=${encodeURIComponent('Grote Molenstraat 2 Elst')}`],
      zieOok: { ogc, pagina: `${site}/#api` },
    });
  }

  let vraag, invoer;
  if (rm) {
    if (!/^\d{1,7}$/.test(rm)) return antwoord(400, { fout: 'rm: verwacht een rijksmonumentnummer (cijfers)' });
    vraag = `rm:${rm}`; invoer = { rm };
  } else if (lat != null || lon != null) {
    const a = Number(lat), b = Number(lon), s = straal == null ? 50 : Number(straal);
    if (lat == null || lon == null || !Number.isFinite(a) || !Number.isFinite(b) || a < 50 || a > 54 || b < 3 || b > 8) return antwoord(400, { fout: 'lat en lon: verwacht een punt in Nederland in WGS84, bijvoorbeeld lat=51.92&lon=5.85' });
    if (!Number.isInteger(s) || s < 1 || s > 500) return antwoord(400, { fout: 'straal: een heel aantal meters van 1 tot 500' });
    vraag = `punt:${a},${b},${s}`; invoer = { lat: a, lon: b, straal: s };
  } else if (adres) {
    if (adres.length > 200) return antwoord(400, { fout: 'adres: hoogstens 200 tekens' });
    invoer = { adres };
  } else {
    if (q.length > 200) return antwoord(400, { fout: 'q: hoogstens 200 tekens' });
    if (/^(rm|punt):/i.test(q)) return antwoord(400, { fout: 'q: een naam; gebruik rm= voor een rijksmonumentnummer en lat= en lon= voor een punt' });
    vraag = q; invoer = { q };
  }
  const kanWeg = ['beeld', 'gemeente'];
  const weg = (p.get('zonder') ?? '').split(',').map(x => x.trim()).filter(Boolean);
  const onbekend = weg.find(x => !kanWeg.includes(x));
  if (onbekend) return antwoord(400, { fout: `zonder: onbekende bron "${onbekend}"; mogelijk: ${kanWeg.join(', ')}` });

  const t0 = Date.now();
  // Een adres: eerst naar een punt en een BAG-verblijfsobject (Locatieserver van PDOK), dan naar het rijksmonument op
  // dat adres (adres.js). Staat er geen monument, dan is het punt van het adres het uitgangspunt.
  if (adres) {
    let adressen;
    try { adressen = await zoekAdres(adres); } catch (e) { return antwoord(502, { vraag: invoer, gevonden: false, fout: `de Locatieserver van PDOK antwoordde niet: ${e.message}` }); }
    const a = adressen[0];
    if (!a) return antwoord(404, { vraag: invoer, gevonden: false, fout: 'geen adres gevonden met deze straat en dit huisnummer (Locatieserver van PDOK); geef ook de plaats' });
    const mon = await monumentenOpAdres(a.vbo).catch(() => []);
    vraag = mon.length ? `rm:${mon[0].rm}` : `punt:${a.lat},${a.lon},50`;
    Object.assign(invoer, schoon({ gelezenAls: a.naam, ligging: { lat: a.lat, lon: a.lon }, verblijfsobject: a.vbo, rijksmonumentnummers: mon.map(m => m.rm),
      uitgangspunt: mon.length ? `rijksmonument ${mon[0].rm} (het verblijfsobject van het adres staat in de kennisregistratie)` : 'het punt van het adres, straal 50 m (op dit adres staat geen rijksmonument)',
      andereAdressen: adressen.slice(1).map(x => x.naam) }));
  }
  const uit = await maakOverzicht(vraag, { zonder: ['rk', ...weg] });
  const aanroepen = log.map(e => schoon({ bron: e.bron, soort: e.soort, methode: e.method, url: e.url, status: e.status, ms: e.ms, treffers: e.n, fout: e.fout, curl: p.get('curl') === 'ja' ? asCurl(e) : null }));
  const over = {
    versie: VERSIE, gemaakt: new Date().toISOString(), ms: Date.now() - t0, aanroepen: aanroepen.length,
    nietMeegenomen: ['Rijkscollectie (intern)', ...weg.map(x => ({ beeld: 'Beeldbank', gemeente: 'Gemeente door de tijd' })[x])],
    toelichting: 'Samengesteld op het moment van de vraag uit de Linked Data Voorziening; niets is opgeslagen. Een stap met status "fout" betekent dat die bron niet antwoordde: het overzicht is dan onvolledig.',
    links: { self: `${basis}${url.search}`, api: basis, ogc },
  };
  if (uit.fout) return antwoord(502, { vraag: invoer, gevonden: false, fout: `de kennisregistratie antwoordde niet: ${uit.fout}`, stappen: uit.stappen, aanroepen, over });
  if (!uit.gevonden) return antwoord(404, { vraag: invoer, gevonden: false, stappen: uit.stappen, aanroepen, over });

  const { anker, benoemd, naam, plaatsen, groep, rms, zaken, metJaar, zonder } = uit;
  // Een object dat ook in een laag van de OGC-API zit, krijgt het adres van dat ene object erbij (GeoJSON, met geometrie).
  const alsGeoJson = o => {
    if (o.klasse === 'rijksmonument' && o.rm) return `${ogc}/collections/rijksmonumenten/items/${o.rm}`;
    const laag = LAGEN.find(l => l.id !== 'rijksmonumenten' && o.uri?.startsWith(`${URI}/${l.pad}/`));
    return laag && o.geom ? `${ogc}/collections/${laag.id}/items/${encodeURIComponent(o.uri.slice(`${URI}/${laag.pad}/`.length))}` : null;
  };
  const rond = n => Math.round(n * 1e6) / 1e6;
  const absoluut = l => (l?.startsWith('#') ? `${site}/${l}` : l);
  const objecten = groep.map(o => schoon({
    soort: o.klasse, naam: o.naam && o.naam !== '-' ? o.naam : null, nummer: o.nummer, rijksmonumentnummer: o.rm, plaats: o.plaats, gemeente: o.gemeente,
    zaaknummers: o.zaken ? [...new Set(o.zaken)] : null, omschrijving: o.tekst?.replace(/\s+/g, ' ').trim(),
    ligging: o.punt ? { lat: rond(o.punt.lat), lon: rond(o.punt.lon) } : null, uri: o.uri,
    handle: o.verwijzingen?.handle, monumentenregister: o.verwijzingen?.monumentenregister, kennisbank: o.verwijzingen?.kennisbank, geojson: alsGeoJson(o),
  }));
  const onderdelen = [...metJaar, ...zonder].map(d => schoon({
    jaar: d.jaar, bron: d.bron, soort: d.soort, titel: d.titel, toelichting: d.sub, tekst: d.tekst, link: absoluut(d.link), beeld: d.beeld,
    doi: d.doi ? `https://doi.org/${String(d.doi).replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:)/i, '')}` : null,
    vorm: d.vorm?.map(v => v.label), catalogusnummer: d.catalogus,
    gevondenVia: [...d.via], staatOokIn: [...d.bronnen].filter(b => b !== d.bron),
  }));
  // De vondsten bij het onderzoek (stap 3h): per zaaknummer het onderzoeksgebied, de rapporten en wat er gevonden is.
  const vondstenBijOnderzoek = (uit.onderzoeken ?? []).map(o => schoon({
    zaaknummer: o.zaak, onderzoeksgebied: o.onderzoeksgebied.uri,
    rapporten: o.rapporten.map(r => schoon({ titel: r.titel, jaar: r.jaar, link: absoluut(r.link), doi: r.doi ? `https://doi.org/${r.doi}` : null })),
    vondstlocaties: o.vondstlocaties,
    vondsten: o.vondsten.map(v => schoon({ wat: v.type, materiaal: v.materiaal, aantal: v.aantal, periode: v.periode, uri: v.uri })),
    grondsporen: o.grondsporen.map(v => schoon({ wat: v.type, aantal: v.aantal, periode: v.periode, uri: v.uri })),
  }));
  over.links.pagina = rms.length ? `${site}/#rm=${anker.rm ?? rms[0]}` : anker.punt ? `${site}/#plek=${anker.punt.lat.toFixed(5)},${anker.punt.lon.toFixed(5)}` : `${site}/#dossier=${encodeURIComponent(vraag)}`;
  return antwoord(200, {
    vraag: invoer, gevonden: true,
    titel: benoemd?.naam && benoemd.naam !== '-' ? benoemd.naam : `${anker.klasse} ${anker.rm ?? anker.nummer ?? ''}`.trim(),
    plek: schoon({ lat: anker.punt ? rond(anker.punt.lat) : null, lon: anker.punt ? rond(anker.punt.lon) : null, plaats: uit.plaats, gemeente: groep.find(o => o.gemeente)?.gemeente }),
    sleutels: { rijksmonumentnummers: rms, zaaknummers: zaken, naam: naam || null, plaatsen },
    aantallen: { objecten: objecten.length, onderdelen: onderdelen.length, bronnen: new Set(onderdelen.map(d => d.bron)).size, metJaartal: metJaar.length, onderzoekenMetVondsten: vondstenBijOnderzoek.filter(o => o.vondstlocaties?.length).length },
    objecten, onderdelen, vondstenBijOnderzoek, stappen: uit.stappen, aanroepen, over,
  });
}

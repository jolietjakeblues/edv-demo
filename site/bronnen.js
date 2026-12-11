import { HANDLE, verwijzingen, verwijsLinks } from './verwijzingen.js';
// De Elastic-services in de LDV die de demo tegelijk doorzoekt, met per bron hoe een treffer eruitziet.
// Veldnamen zijn property-IRI's met een spatie in plaats van elke punt (zo maakt TriplyDB ze).

const ns = def => `https://linkeddata cultureelerfgoed nl/def/${def}#`;
const list = v => (Array.isArray(v) ? v : v == null ? [] : [v]);
const get = (src, veld) => list(src[veld]);
const eerste = (src, veld) => get(src, veld)[0];
// Een record tonen in de browser van de LDV. Tot 8 december 2026 gaven de IRI's van AKB, BoneInfo en RADAR zelf een
// 404 (zie README); sindsdien verwijzen ze door naar ditzelfde adres. De link is daarom niet gewijzigd.
const ldv = (dataset, iri) => `https://linkeddata.cultureelerfgoed.nl/${dataset}/browser?resource=${encodeURIComponent(iri)}`;
const kort = (s, n = 160) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s);

// bijzaak (per bron): velden die zeggen wie het record maakte of uitgaf (onderzoeker, uitgever, plaats van uitgave),
// niet waar het over gaat. Een zoekwoord dat alleen daar staat, telt niet mee (zie zoek.js). Zonder die regel gaf
// "Nieuwe Kerk Delft" bij de dierresten een kerk in Eindhoven, onderzocht door een bureau in Delft.

// Klasse-IRI van CEO naar een leesbaar woord
const KLASSE = {
  Rijksmonument: 'Rijksmonument', ArcheologischOnderzoeksgebied: 'Onderzoeksgebied', Vondstlocatie: 'Vondstlocatie',
  Vondsten: 'Vondsten', Grondsporen: 'Grondsporen', ArcheologischTerrein: 'Archeologisch terrein',
  ArcheologischComplex: 'Archeologisch complex', Gezicht: 'Stads- of dorpsgezicht', Werelderfgoed: 'Werelderfgoed',
};

// Een rijksmonument is een object van de klasse ceo:Rijksmonument MET de juridische status "rijksmonument"
// (ceo:heeftJuridischeStatus). De klasse alleen is niet genoeg: daarin zitten ook objecten met de status
// "geen rijksmonument" (afgevoerd of niet aangewezen) en "voorbeschermd". Op 3 december in rce/cho: 67.496 objecten,
// waarvan 63.133 rijksmonument, 4.356 geen rijksmonument en 7 voorbeschermd. Tel en kies dus altijd met IS_RM.
export const STATUS_RM = 'https://data.cultureelerfgoed.nl/term/id/rn/2/b2d9a59a-fe1e-4552-9a05-3c2acddff864';
export const KLASSE_RM = { term: { [`${ns('ceo-elastic')}klasse`]: 'https://linkeddata.cultureelerfgoed.nl/def/ceo#Rijksmonument' } };
export const VELD_STATUS = `${ns('ceo-elastic')}heeftJuridischeStatus`;
export const IS_RM = { bool: { filter: [KLASSE_RM, { term: { [VELD_STATUS]: STATUS_RM } }] } };
// Hetzelfde in SPARQL (rce/cho); de status staat in de graph instanties-rce.
export const SPARQL_IS_RM = s => `GRAPH <https://linkeddata.cultureelerfgoed.nl/graph/instanties-rce> { ${s} a ceo:Rijksmonument ; ceo:heeftJuridischeStatus <${STATUS_RM}> }`;
// De status van een object uit de zoekdienst, als woord: 'rijksmonument', 'geen rijksmonument' of 'voorbeschermd'.
export const statusVan = src => eerste(src, `${ns('ceo-elastic')}juridischeStatus`) ?? null;
const STATUSWOORD = { rijksmonument: 'Rijksmonument', 'geen rijksmonument': 'Geen rijksmonument (juridische status)', voorbeschermd: 'Voorbeschermd (nog geen rijksmonument)' };

// Vaste verwijzingen naar buiten de LDV (handle, monumentenregister, kennisbank): de regels staan in verwijzingen.js.
export { HANDLE, verwijzingen, verwijsLinks };

// De bibliotheek kent alleen de soorten "boek" en "artikel". Dat een record een e-document, een film of een cd-rom is,
// staat in de annotatie (omschrijving) en de omvang. Gemeten op 5 december: 5.738 records met een e-document of pdf,
// 307 met cd-rom, dvd of video. Een link naar het bestand zelf heeft de linked data niet; alleen de cataloguspagina.
export function vormVan(src) {
  const p = ns('bibliotheek-elastic');
  const annotatie = get(src, `${p}omschrijving`).join(' ; '), omvang = [...get(src, `${p}omvang`), ...get(src, `${p}paginering`)].join(' ; ');
  const vorm = [];
  if (/alleen beschikbaar als e-document/i.test(annotatie)) vorm.push({ soort: 'edoc', label: 'alleen als e-document' });
  else if (/e-document/i.test(annotatie)) vorm.push({ soort: 'edoc', label: 'ook als e-document' });
  else if (/\bpdf\b/i.test(omvang)) vorm.push({ soort: 'edoc', label: 'pdf' });
  if (/\b(dvd-video|dvd video|video|videoband|videocassette|blu-?ray|film)\b/i.test(omvang) || /^\s*\d*\s*dvd\b(?!-rom)/i.test(omvang)) vorm.push({ soort: 'av', label: 'film of video' });
  else if (/\b(cd-?rom|dvd-?rom)\b/i.test(omvang)) vorm.push({ soort: 'av', label: 'cd-rom' });
  else if (/\b(cd|geluidsopname|geluidscassette|grammofoonplaat)\b/i.test(omvang)) vorm.push({ soort: 'av', label: 'geluid' });
  return vorm;
}

export const BRONNEN = [
  {
    key: 'erfgoed', nummers: ['rijksmonumentnummer'].map(k => `${ns('ceo-elastic')}${k}`), naam: 'Kennisregistratie', dienst: 'Erfgoed-ceo', pad: 'rce/erfgoed/services/Erfgoed-ceo', kleur: '#c0392b',
    uitleg: 'rijksmonumenten, archeologie, gezichten (rce/cho)',
    // Rijksmonumenten eerst: daar kiest de zaal een monument uit. Alleen met de juridische status "rijksmonument".
    voorkeur: IS_RM,
    kaart(src) {
      const p = ns('ceo-elastic');
      const klasse = (eerste(src, `${p}klasse`) ?? '').split('#').pop();
      const rm = eerste(src, `${p}rijksmonumentnummer`);
      const nummer = rm ?? eerste(src, `${p}cultuurhistorischObjectnummer`);
      const titel = eerste(src, `${p}naam`) ?? eerste(src, `${p}locatienaam`) ?? eerste(src, `${p}volledigAdres`) ?? eerste(src, `${p}type`) ?? 'zonder naam';
      const plaats = eerste(src, `${p}woonplaatsnaam`) ?? eerste(src, `${p}gemeente`);
      // Bij de klasse Rijksmonument zegt de juridische status wat het is; zonder status in de zoekdienst: dat erbij.
      const status = klasse === 'Rijksmonument' ? statusVan(src) : null;
      const soort = klasse === 'Rijksmonument' ? (STATUSWOORD[status] ?? 'Object in het monumentenregister (status onbekend)') : (KLASSE[klasse] ?? klasse);
      return {
        titel, sub: [soort, nummer && `nr. ${nummer}`, plaats].filter(Boolean).join(' · '),
        tekst: eerste(src, `${p}omschrijving`) ?? eerste(src, `${p}overigeOmschrijving`), link: src['@id'], rm, status,
        verwijzingen: verwijzingen({ klasse, uri: src['@id'], nummer: eerste(src, `${p}cultuurhistorischObjectnummer`), rm, isRm: status === 'rijksmonument',
          complexnummer: eerste(src, `${p}complexnummer`), gezichtsnummer: eerste(src, `${p}gezichtsnummer`) }),
      };
    },
  },
  {
    key: 'mon', nummers: ['rijksmonumentnummer'].map(k => `${ns('monumenten-in-nederland')}${k}`), naam: 'Monumenten in Nederland', dienst: 'monumenten-in-nederland', pad: 'rce/monumenten-in-nederland/services/monumenten-in-nederland', kleur: '#8e44ad',
    uitleg: 'de twaalf provinciedelen, per passage (DBNL)',
    kaart(src) {
      const p = ns('monumenten-in-nederland');
      const deel = (eerste(src, `${p}deel`) ?? '').replace('Monumenten in Nederland. ', '');
      return {
        titel: eerste(src, 'https://schema org/name') ?? eerste(src, 'http://www w3 org/2000/01/rdf-schema#label'),
        sub: [deel, eerste(src, `${p}adres`), eerste(src, 'https://schema org/pagination') && `p. ${eerste(src, 'https://schema org/pagination')}`].filter(Boolean).join(' · '),
        tekst: eerste(src, 'https://schema org/text'), link: eerste(src, 'https://schema org/url'), rm: get(src, `${p}rijksmonumentnummer`)[0],
      };
    },
  },
  {
    key: 'akb', geo: true, nummers: ['rijksmonumentnummer', 'zaakidentificatie', 'akbNummer', 'onderzoeksmeldingnummer', 'archisnummer'].map(k => `${ns('akb-elastic')}${k}`), naam: 'Archeologische rapporten', dienst: 'AKB', pad: 'akb/akb-elastic/services/AKB', kleur: '#d35400',
    uitleg: '46.449 rapporten met herkende begrippen (akb/akb)',
    bijzaak: ['uitgever', 'plaatsUitgave'].map(k => `${ns('akb-elastic')}${k}`),
    kaart(src) {
      const p = ns('akb-elastic');
      return {
        titel: eerste(src, `${p}titel`), sub: [eerste(src, `${p}jaar`), get(src, `${p}auteur`).slice(0, 2).join('; '), eerste(src, `${p}uitgever`)].filter(Boolean).join(' · '),
        tekst: get(src, `${p}onderwerp`).join(', '), link: ldv('akb/akb', src['@id']),
        catalogus: eerste(src, `${p}akbNummer`) && `https://catalogus.cultureelerfgoed.nl/Details/fullCatalogue/${eerste(src, `${p}akbNummer`)}`,
        doi: /10\.17026\/dans-[a-z0-9-]+/i.exec(eerste(src, `${p}doi`) ?? '')?.[0]?.toLowerCase(),
      };
    },
  },
  {
    key: 'bib', nummers: ['rijksmonumentnummer', 'catalogusnummer'].map(k => `${ns('bibliotheek-elastic')}${k}`), naam: 'Bibliotheek', dienst: 'Bibliotheek', pad: 'rce/bibliotheek-elastic/services/Bibliotheek', kleur: '#16a085',
    uitleg: '337.297 boeken en artikelen (rce/bibliotheek)', nieuw: true,
    bijzaak: ['uitgever', 'plaatsUitgave'].map(k => `${ns('bibliotheek-elastic')}${k}`),
    kaart(src) {
      const p = ns('bibliotheek-elastic');
      return {
        titel: eerste(src, `${p}titel`), sub: [eerste(src, `${p}soort`), eerste(src, `${p}jaar`), get(src, `${p}auteur`).slice(0, 2).join('; '), eerste(src, `${p}tijdschrift`)].filter(Boolean).join(' · '),
        tekst: eerste(src, `${p}samenvatting`) ?? get(src, `${p}onderwerp`).join(', '), link: eerste(src, `${p}catalogus`), rm: eerste(src, `${p}rijksmonumentnummer`),
        vorm: vormVan(src),
      };
    },
  },
  {
    key: 'bone', geo: true, nummers: ['waarnemingsnummer'].map(k => `${ns('boneinfo-elastic')}${k}`), naam: 'Dierresten', dienst: 'Boneinfo', pad: 'archeozoologie/boneinfo-elastic/services/Boneinfo', kleur: '#7f8c8d',
    uitleg: 'archeozoologie (BoneInfo)',
    bijzaak: ['onderzoeker', 'onderzoeksinstantie', 'opdrachtgever', 'invoerder'].map(k => `${ns('boneinfo-elastic')}${k}`),
    kaart(src) {
      const p = ns('boneinfo-elastic');
      return {
        titel: `${eerste(src, `${p}titel`) ?? 'Dierresten'}: ${eerste(src, `${p}locatienaam`) ?? ''}`, sub: [eerste(src, `${p}plaats`), eerste(src, `${p}beginperiode`), eerste(src, `${p}publicatiejaar`)].filter(Boolean).join(' · '),
        tekst: get(src, `${p}diersoort`).join(', '), link: ldv('archeozoologie/boneinfo', src['@id']),
      };
    },
  },
  {
    key: 'radar', geo: true, nummers: ['waarnemingsnummer'].map(k => `${ns('radar-elastic')}${k}`), naam: 'Plantenresten', dienst: 'Radar', pad: 'archeobotanie/radar-elastic/services/Radar', kleur: '#27ae60',
    uitleg: 'archeobotanie (RADAR)',
    bijzaak: ['onderzoeksinstantie'].map(k => `${ns('radar-elastic')}${k}`),
    kaart(src) {
      const p = ns('radar-elastic');
      return {
        titel: eerste(src, `${p}titel`), sub: [eerste(src, `${p}locatienaam`), eerste(src, `${p}plaats`), eerste(src, `${p}publicatiejaar`)].filter(Boolean).join(' · '),
        tekst: get(src, `${p}plantnaam`).slice(0, 8).join(', '), link: eerste(src, `${p}rapportUrl`) ?? ldv('archeobotanie/radar', src['@id']),
      };
    },
  },
];

// Rijkscollectie: intern, dus via de proxyroute /api/rk van de eigen server (die voegt het TriplyDB-token toe).
// De index bevat naast werken ook personen, plaatsen en mediaobjecten als losse documenten: alleen werken hebben
// sdDatePublished. Maker en thumbnail zijn IRI's; aanvullen() haalt ze in één ids-aanroep op.
const S = 'https://schema org/';
BRONNEN.push({
  key: 'rk', naam: 'Rijkscollectie', dienst: 'rijkscollectie-rce-elastic', pad: '/api/rk', kleur: '#b7950b',
  uitleg: 'kunst en objecten van het Rijk (intern, via de proxy)', filter: { exists: { field: `${S}sdDatePublished` } },
  async aanvullen(hits, elastic) {
    const iris = [...new Set(hits.flatMap(h => [...get(h._source, `${S}creator`), ...get(h._source, `${S}associatedMedia`).slice(0, 1)]))];
    if (!iris.length) return new Map();
    const d = await elastic('Rijkscollectie: makers en beelden', '/api/rk', { size: Math.min(iris.length, 100), query: { ids: { values: iris.slice(0, 100) } } });
    return new Map(d.hits.hits.map(h => [h._id, h._source]));
  },
  kaart(src, extra = new Map()) {
    const makers = get(src, `${S}creator`).map(i => eerste(extra.get(i) ?? {}, `${S}name`)).filter(Boolean);
    const beeld = get(src, `${S}associatedMedia`).map(i => eerste(extra.get(i) ?? {}, `${S}thumbnailUrl`)).find(Boolean);
    return {
      titel: eerste(src, `${S}name`), sub: [eerste(src, `${S}alternateName`), makers.slice(0, 2).join('; '), eerste(src, `${S}temporal`)].filter(Boolean).join(' · '),
      tekst: eerste(src, `${S}description`), link: eerste(src, `${S}url`), beeld,
    };
  },
});

// Beeldbank: foto's, bouwtekeningen, prenten, minuutplans en aanwijzende tafels (rce/afbeeldingen, zes graphs).
// Geen ligging in de projectie: zoeken op woorden en nummers; een gebied gaat via de rijksmonumentnummers.
BRONNEN.push({
  key: 'beeld', naam: 'Beeldbank', dienst: 'Afbeeldingen', pad: 'rce/afbeeldingen-elastic/services/Afbeeldingen', kleur: '#2c3e50', nieuw: true,
  nummers: ['rijksmonumentnummer', 'inventarisnummer'].map(k => `${ns('afbeeldingen-elastic')}${k}`),
  uitleg: '776.512 foto’s, tekeningen, prenten en kadasterkaarten (rce/afbeeldingen)',
  // Foto's eerst: een aanwijzende tafel of minuutplan heeft een code als titel (OAT05109A010) en zegt de zaal weinig.
  voorkeur: { term: { [`${ns('afbeeldingen-elastic')}soort.keyword`]: 'foto' } },
  kaart(src) {
    const p = ns('afbeeldingen-elastic');
    const waar = [eerste(src, `${p}adres`), eerste(src, `${p}woonplaats`) ?? eerste(src, `${p}plaats`)].filter(Boolean).join(', ');
    return {
      titel: eerste(src, `${p}titel`) ?? eerste(src, `${p}soort`) ?? 'beeld',
      sub: [eerste(src, `${p}soort`), eerste(src, `${p}datum`), eerste(src, `${p}maker`), waar].filter(Boolean).join(' · '),
      tekst: eerste(src, `${p}omschrijving`), link: eerste(src, `${p}url`), beeld: eerste(src, `${p}thumbnail`),
      rm: eerste(src, `${p}rijksmonumentnummer`),
    };
  },
});

// Muurschilderingen (muur.js, SPARQL op rce/Muurschilderingen): uitgezet op 10 december 2026. De dataset mist door
// fouten aan de bronkant meer dan 5% van de schilderingen. muur.js staat er nog. Terugzetten als de bron hersteld is:
// hier de import en BRONNEN.push(BRON_MUUR); het blok op het overzicht en de telling staan in app.js van v0.7.0.

// Bronnen die nog niet als zoekbron draaien: ze staan wel op het scherm, met de reden. Nu geen.
export const NOG_NIET = [];

export const WKT = 'http://www opengis net/ont/geosparql#asWKT';
export { kort, eerste, get, list };

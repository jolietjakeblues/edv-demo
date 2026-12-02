// Muurschilderingen: de dataset rce/Muurschilderingen (muurschilderingendatabase.nl als linked data). Deze bron heeft
// geen Elastic-service: de pagina vraagt hem met SPARQL. De dataset is klein (2.868 schilderingen in 659 gebouwen), dus
// zoeken op woorden kan met een filter. De sleutel naar de andere bronnen is het rijksmonumentnummer van het gebouw.
import { sparql } from './api.js';

const DS = 'rce/Muurschilderingen';
const G = '<https://linkeddata.cultureelerfgoed.nl/rce/Muurschilderingen/graphs/muurschilderingen-latest-graph>';
const PRE = `PREFIX schema: <https://schema.org/>
PREFIX dcterms: <http://purl.org/dc/terms/>
PREFIX ceo: <https://linkeddata.cultureelerfgoed.nl/def/ceo#>
PREFIX o: <http://omeka.org/s/vocabs/o#>
PREFIX sem: <http://semanticweb.cs.vu.nl/2009/11/sem/>
`;
const KERN = `?p a schema:Painting ; o:title ?titel ; schema:location ?g .
    ?g o:title ?gebouw .
    OPTIONAL { ?g ceo:woonplaatsnaam ?plaats }
    OPTIONAL { ?g ceo:rijksmonumentnummer ?rm }`;
const lit = s => `"${String(s).toLowerCase().replace(/[\\"\n\r]/g, ' ')}"`;
const NIET = new Set(['and', 'or', 'not', 'muurschildering', 'muurschilderingen', 'schildering', 'schilderingen']);
export const woordenVan = q => q.replace(/["“”*()]/g, ' ').split(/\s+/).filter(w => w && !NIET.has(w.toLowerCase()));

// waar = { rms: [...] } | { woorden: [...] } | { namen: [...] } (een van de namen, voor "gemeente door de tijd")
export async function muurschilderingen(waar, { size = 6, label = 'Muurschilderingen' } = {}) {
  const alles = 'BIND(LCASE(CONCAT(?titel, " ", ?gebouw, " ", COALESCE(?plaats, ""))) AS ?alles)';
  const filter = waar.rms ? `?g ceo:rijksmonumentnummer ?nummer . VALUES ?nummer { ${waar.rms.map(lit).join(' ')} }`
    : waar.namen ? `${alles} FILTER(${waar.namen.map(n => `CONTAINS(?alles, ${lit(n)})`).join(' || ')})`
    : `${alles} FILTER(${waar.woorden.map(w => `CONTAINS(?alles, ${lit(w)})`).join(' && ')})`;
  const kern = `GRAPH ${G} {\n    ${KERN}\n    ${filter}\n  }`;
  const [[tel], rijen] = await Promise.all([
    sparql(`${label}: aantal`, DS, `${PRE}SELECT (COUNT(DISTINCT ?p) AS ?n) WHERE {\n  ${kern}\n}`),
    // Eén rij per schildering (SAMPLE): een gebouw met een Nederlandse en een Friese plaatsnaam gaf anders twee rijen.
    sparql(label, DS, `${PRE}SELECT ?p (SAMPLE(?titel) AS ?t) (SAMPLE(?gebouw) AS ?geb) (SAMPLE(?rm) AS ?nr) (SAMPLE(?begin) AS ?van) (SAMPLE(?eind) AS ?tot) (SAMPLE(?waar) AS ?plek) (SAMPLE(?genre) AS ?soort) (SAMPLE(?tekst) AS ?om) WHERE {
  ${kern}
  GRAPH ${G} {
    OPTIONAL { ?p sem:hasEarliestBeginTimeStamp ?begin } OPTIONAL { ?p sem:hasLatestEndTimeStamp ?eind }
    OPTIONAL { ?p ceo:locatieomschrijving ?waar } OPTIONAL { ?p schema:genre ?genre } OPTIONAL { ?p dcterms:description ?tekst }
  }
} GROUP BY ?p ORDER BY ?geb ?van LIMIT ${size}`),
  ]);
  return {
    hits: {
      total: { value: Number(tel?.n ?? 0) },
      hits: rijen.map(r => ({ _id: r.p, _source: { p: r.p, titel: r.t, gebouw: r.geb, rm: (r.nr ?? '').replace(/\D/g, '') || null, van: r.van, tot: r.tot, plek: r.plek, soort: r.soort, tekst: r.om } })),
    },
  };
}

export const BRON_MUUR = {
  key: 'muur', naam: 'Muurschilderingen', dienst: 'SPARQL op rce/Muurschilderingen', kleur: '#8e44ad', nieuw: true,
  uitleg: 'schilderingen in kerken en andere gebouwen (geen Elastic-service: live met SPARQL)',
  kaart(src) {
    const jaren = src.van && src.tot && src.van !== src.tot ? `${src.van}-${src.tot}` : src.van ?? src.tot;
    return {
      titel: src.titel, sub: [src.gebouw, jaren, src.plek, src.soort].filter(Boolean).join(' · '), tekst: src.tekst, rm: src.rm,
      link: `https://linkeddata.cultureelerfgoed.nl/rce/Muurschilderingen/browser?resource=${encodeURIComponent(src.p)}`,
    };
  },
  // Zelfde afspraak als zoekSoepel: { d, melding }. ctx: { rms, namen, naamBijNummer, size, label }.
  async zoek(q, { rms, namen, naamBijNummer = '', size = 6, label = 'Muurschilderingen' } = {}) {
    const leeg = { hits: { total: { value: 0 }, hits: [] } };
    if (rms) {
      const d = rms.length ? await muurschilderingen({ rms }, { size, label }) : leeg;
      return { d, melding: `Deze bron heeft geen ligging. Gezocht via de ${rms.length.toLocaleString('nl-NL')} rijksmonumentnummers in het gebied.` };
    }
    if (namen) return { d: await muurschilderingen({ namen }, { size, label }), melding: 'Gezocht op een van de namen, in titel, gebouw en plaats.' };
    if (/^\d{2,}$/.test(q.trim())) {
      const d = await muurschilderingen({ rms: [q.trim()] }, { size, label: `${label}: op nummer ${q.trim()}` });
      if (d.hits.total.value || !naamBijNummer) return { d, melding: d.hits.total.value ? 'Gevonden op nummer (rijksmonumentnummer van het gebouw).' : `Niets op nummer ${q.trim()}.` };
      const w = woordenVan(naamBijNummer);
      return { d: await muurschilderingen({ woorden: w }, { size, label: `${label}: op naam` }), melding: `Niets op nummer ${q.trim()}; gezocht op de naam: “${naamBijNummer}”.` };
    }
    const woorden = woordenVan(q);
    if (!woorden.length) return { d: leeg };
    return { d: await muurschilderingen({ woorden }, { size, label }), melding: 'Gezocht met SPARQL: alle woorden in titel, gebouw of plaats.' };
  },
};

// Een rapport openen via DANS, op de pagina waar het zoekwoord staat.
// De PDF komt via de proxy van de eigen server (/api/dans/...): DANS levert hem als download en zonder CORS.
// pdf.js (cdnjs) leest de tekst per pagina, in stukken via Range, en stopt bij de eerste pagina met het woord;
// daarna opent de PDF-viewer van de browser op die pagina (#page=N). Er wordt niets opgeslagen.
import { call } from './api.js';

// Versie 4.2.67 of nieuwer: daarin is CVE-2024-4367 hersteld (code uitvoeren via een lettertype in een PDF). Vanaf 4.0
// is pdf.js een ES-module: laden met import(), niet met een script-element.
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/';
let pdfjs = null;
function laadPdfJs() {
  pdfjs ??= import(`${PDFJS}pdf.min.mjs`)
    .then(lib => { lib.GlobalWorkerOptions.workerSrc = `${PDFJS}pdf.worker.min.mjs`; return lib; })
    .catch(() => { pdfjs = null; throw new Error('pdf.js laadt niet'); });
  return pdfjs;
}

function el(tag, cls, ...kids) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return n;
}
const mb = n => `${(n / 1048576).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} MB`;

export const doiVan = waarde => /10\.17026\/dans-[a-z0-9-]+/i.exec(String(waarde ?? ''))?.[0]?.toLowerCase() ?? null;

// Zoekwoorden uit de zoekvraag: zonder operatoren en leestekens, en ook zonder meervoud ("tempels" -> "tempel").
export function zoekwoorden(vraag) {
  return [...new Set(String(vraag ?? '').replace(/\b(AND|OR|NOT)\b|["()*:~^]/g, ' ').toLowerCase().split(/\s+/)
    .filter(w => w.length >= 4).flatMap(w => [w.replace(/(en|s)$/, ''), w]).filter(w => w.length >= 4))];
}

const norm = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ');

export async function openDans(doi, vraag, titel) {
  document.querySelector('.dansvenster')?.remove();
  const status = el('p', 'bronregel', 'Bestanden ophalen bij DANS…');
  const knoppen = el('div', 'dansbestanden'), lijst = el('div', 'dansviewer'), paginas = el('div', 'dansbestanden');
  let beurt = 0; // een nieuwe keuze breekt het zoeken in de vorige PDF af
  const sluit = el('button', 'knop', 'sluiten'); sluit.type = 'button';
  const venster = el('div', 'dansvenster', el('div', 'dansvak',
    el('div', 'danskop', el('strong', null, titel ?? 'Rapport via DANS'), ' ', el('a', null, doi), sluit),
    status, knoppen, paginas, lijst));
  venster.querySelector('a').href = `https://doi.org/${doi}`; venster.querySelector('a').target = '_blank';
  sluit.addEventListener('click', () => venster.remove());
  venster.addEventListener('click', e => { if (e.target === venster) venster.remove(); });
  document.body.append(venster);

  let info;
  try {
    info = await call({ bron: `DANS: bestanden van ${doi}`, soort: 'DANS', url: `/api/dans/files?doi=${encodeURIComponent(doi)}`, tel: d => d.bestanden?.length });
  } catch (e) {
    // De vraag gaat naar de proxy van de eigen server (/api/dans), niet rechtstreeks naar DANS. Zeg welke server dat is
    // en geef de weg erlangs: het rapport zelf staat bij DANS.
    const bijDans = el('a', null, 'Open het rapport bij DANS'); bijDans.href = `https://doi.org/${doi}`; bijDans.target = '_blank';
    status.replaceChildren(`Het rapport kon hier niet worden geopend: de proxy ${location.origin}/api/dans gaf “${e.message}”. `, bijDans,
      '. Staat hier 404, dan draait deze pagina op een server zonder de DANS-route (bijvoorbeeld een oude versie of een kale bestandsserver).');
    return;
  }
  const pdfs = info.bestanden.filter(b => !b.besloten).sort((a, b) => b.grootte - a.grootte);
  if (!pdfs.length) { status.textContent = info.bestanden.length ? 'Alle PDF’s in deze dataset zijn besloten.' : 'Geen PDF in deze dataset.'; return; }
  // Woorden die al in de titel staan (meestal de plaats: "Elst") zeggen niets over de vindplek; die alleen als er niets
  // anders is. "tempels Elst" zoekt in het Elst-rapport dus naar "tempel".
  const alle = zoekwoorden(vraag), inTitel = norm(`${titel ?? ''} ${info.titel ?? ''}`);
  const woorden = alle.filter(w => !inTitel.includes(norm(w))).length ? alle.filter(w => !inTitel.includes(norm(w))) : alle;
  for (const b of pdfs) {
    const k = el('button', null, `${b.naam} (${mb(b.grootte)})`); k.type = 'button';
    k.addEventListener('click', () => openPdf(b, k));
    knoppen.append(k);
  }
  openPdf(pdfs[0], knoppen.firstChild);

  async function openPdf(b, knop) {
    const mijn = ++beurt;
    knoppen.querySelectorAll('button').forEach(x => x.classList.toggle('gekozen', x === knop));
    paginas.replaceChildren();
    const url = `/api/dans/pdf/${b.id}`;
    // Elke sprong een nieuw iframe: de PDF-viewer van Chrome negeert een gewijzigd #page in een al geladen frame.
    let frame = el('iframe');
    const naar = p => {
      const nieuw = el('iframe'); nieuw.title = `${b.naam}, pagina ${p}`; nieuw.src = `${url}#page=${p}`;
      if (frame.isConnected) frame.replaceWith(nieuw);
      frame = nieuw;
      paginas.querySelectorAll('button').forEach(x => x.classList.toggle('gekozen', Number(x.dataset.p) === p));
    };
    await call({ bron: `DANS: ${b.naam}`, soort: 'DANS', url, method: 'HEAD', binair: true }).catch(() => {});
    if (!woorden.length) { status.textContent = `${b.naam}, ${mb(b.grootte)}.`; naar(1); lijst.replaceChildren(frame); return; }
    try {
      status.textContent = `Zoeken naar “${woorden.join('” of “')}” in ${b.naam}…`;
      const lib = await laadPdfJs();
      const t0 = performance.now();
      const doc = await lib.getDocument({ url, rangeChunkSize: 262144, disableAutoFetch: true, disableStream: true, isEvalSupported: false }).promise;
      // Alle pagina's tellen. De eerste vermelding staat vaak in een voorwoord of inhoudsopgave; de pagina met de meeste
      // vermeldingen is meestal de vindplek. Bij de eerste treffer opent de PDF al; na het tellen springt hij door.
      const telling = [];
      for (let p = 1; p <= doc.numPages; p++) {
        if (mijn !== beurt || !venster.isConnected) { doc.destroy(); return; }
        if (p % 10 === 1) status.textContent = `Zoeken naar “${woorden[0]}”: pagina ${p} van ${doc.numPages}${telling.length ? `, gevonden op ${telling.length} pagina’s` : ''}…`;
        const tekst = norm((await (await doc.getPage(p)).getTextContent()).items.map(i => i.str).join(' '));
        const n = woorden.reduce((s, w) => s + (tekst.split(norm(w)).length - 1), 0);
        if (!n) continue;
        const inhoud = /inhoud|contents|voorwoord|dankwoord/.test(tekst) || (tekst.match(/\.{4,}/g) ?? []).length > 5;
        telling.push({ p, n, inhoud });
        if (telling.length === 1) { naar(p); lijst.replaceChildren(frame); }
      }
      doc.destroy();
      const s = ((performance.now() - t0) / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 });
      if (!telling.length) { status.textContent = `“${woorden[0]}” komt niet voor in de tekst van ${b.naam} (${doc.numPages} pagina’s, ${s} s). Misschien een scan zonder tekstlaag.`; naar(1); lijst.replaceChildren(frame); return; }
      const top = [...telling].sort((a, c) => (a.inhoud - c.inhoud) || (c.n - a.n) || (a.p - c.p)).slice(0, 8);
      const totaal = telling.reduce((x, t) => x + t.n, 0);
      status.textContent = `“${woorden[0]}” komt ${totaal} keer voor, op ${telling.length} van de ${doc.numPages} pagina’s (alle pagina’s doorzocht in ${s} s, alleen de nodige stukken van de PDF opgehaald). De PDF staat op de pagina met de meeste vermeldingen.`;
      paginas.append(el('span', 'bronregel', 'Meeste vermeldingen: '));
      for (const t of top) {
        const k = el('button', null, `p. ${t.p} (${t.n}×)`); k.type = 'button'; k.dataset.p = t.p;
        k.addEventListener('click', () => naar(t.p));
        paginas.append(k);
      }
      naar(top[0].p);
    } catch (e) { status.textContent = `Zoeken in de PDF lukte niet (${e.message}); de PDF opent op pagina 1.`; naar(1); lijst.replaceChildren(frame); }
  }
}

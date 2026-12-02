// Zoeken dat tegen een stootje kan. Per bron in trappen, en de pagina zegt welke trap de treffers gaf:
//   1. alle woorden (lidwoorden en voorzetsels tellen niet mee);
//   2. alle woorden, ook in een iets andere spelling (Grote/Groote);
//   3. op één na alle woorden (bij drie of meer woorden): "Huis de Groote Scheere" vindt ook records zonder "huis".
// De hele zin weegt het zwaarst, dus de beste treffer staat bovenaan. Een vraag met AND, OR, NOT, "…" of * gaat
// ongewijzigd door (voor wie precies wil zoeken).
// Per woord een eigen deelvraag: zo mag "tempel" in de samenvatting staan en "Elst" in de plaats. Met één
// query_string en default_operator AND moeten alle woorden in hetzelfde veld staan zodra velden verschillende
// analyzers hebben (bibliotheek: 0 in plaats van 15 treffers).
import { elastic } from './api.js';

const STOP = new Set(['de', 'het', 'een', 'van', 'te', 'ter', 'ten', 'der', 'den', 'in', 'op', 'bij', 'aan', 'en', 'of', 'voor', 'naar', 'met', 'om', 'uit', 'tot', "'t", 't']);
const HIGHLIGHT = { fields: { '*': {} }, pre_tags: ['\u0001'], post_tags: ['\u0002'], fragment_size: 200, number_of_fragments: 1, require_field_match: false };
const esc = w => w.replace(/[+\-=&|><!(){}[\]^"~*?:\\/]/g, '\\$&');

export function ontleed(q) {
  const ruw = String(q ?? '').trim();
  if (/\b(AND|OR|NOT)\b|["()*:~]/.test(ruw)) return { expert: true, ruw, woorden: [] };
  const alle = ruw.split(/\s+/).filter(Boolean);
  const woorden = alle.filter(w => !STOP.has(w.toLowerCase()));
  return { expert: false, ruw, woorden: woorden.length ? woorden : alle };
}

function vraag(o, minimaal, vaag) {
  if (o.expert) return { query_string: { query: o.ruw } };
  const per = o.woorden.map(w => ({ query_string: { query: vaag && w.length >= 5 ? `${esc(w)}~1` : esc(w) } }));
  const zin = o.woorden.length > 1 ? [{ query_string: { query: `"${o.woorden.map(esc).join(' ')}"`, boost: 4 } }] : [];
  return { bool: { must: [{ bool: { should: per, minimum_should_match: minimaal } }], should: zin } };
}

export function trappen(o) {
  const n = o.woorden.length;
  if (o.expert) return [{ min: 0, vaag: false, label: 'precies zoals getypt' }];
  const t = [{ min: n, vaag: false, label: n > 1 ? 'alle woorden' : 'het woord' }];
  if (o.woorden.some(w => w.length >= 5)) t.push({ min: n, vaag: true, label: `${n > 1 ? 'alle woorden' : 'het woord'}, ook in een iets andere spelling` });
  if (n >= 3) t.push({ min: n - 1, vaag: true, label: `minstens ${n - 1} van de ${n} woorden (${o.woorden.join(', ')}), de beste bovenaan` });
  return t;
}

// Geeft { d, trap, nr, o }: het antwoord, de trap die treffers gaf (of de laatste), het volgnummer en de ontlede vraag.
export async function zoekSoepel(bron, q, { size = 6, naam = bron.naam, alleenStreng = false } = {}) {
  const o = ontleed(q);
  const lijst = alleenStreng ? trappen(o).slice(0, 1) : trappen(o);
  let uit;
  for (const [nr, trap] of lijst.entries()) {
    const kern = vraag(o, trap.min, trap.vaag);
    const body = { size, track_total_hits: true, query: bron.filter ? { bool: { must: [kern], filter: [bron.filter] } } : kern };
    const label = nr ? `${naam} (trap ${nr + 1}: ${trap.min < o.woorden.length ? 'minder woorden' : 'andere spelling'})` : naam;
    let d;
    try { d = await elastic(label, bron.pad, { ...body, highlight: HIGHLIGHT }); }
    catch { d = await elastic(`${label}, zonder markering`, bron.pad, body); }
    uit = { d, trap, nr, o };
    if (d.hits.total.value > 0) break;
  }
  return uit;
}

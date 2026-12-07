// Vaste verwijzingen van een erfgoedobject naar buiten de LDV: de handle, het monumentenregister en de kennisbank.
// Eén module zonder imports: de pagina (via bronnen.js) en de OGC-API (ogc.js) gebruiken dezelfde regels.
// De adressen staan niet in rce/cho; ze worden gemaakt van de nummers van het object.
//
//   rijksmonument   handle (cultuurhistorisch objectnummer: het laatste deel van de URI), monumentenregister en
//                   kennisbank (rijksmonumentnummer). Alleen met de juridische status "rijksmonument": zonder die
//                   status geeft het register 404.
//   complex         monumentenregister en kennisbank (complexnummer)
//   gezicht         kennisbank (gezichtsnummer)
//   werelderfgoed   kennisbank: één themapagina voor al het werelderfgoed, niet per object

export const HANDLE = 'https://hdl.handle.net/21.12144/';
const REGISTER = 'https://monumentenregister.cultureelerfgoed.nl';
const KENNIS = 'https://kennis.cultureelerfgoed.nl/index.php';
const THEMA_WERELDERFGOED = `${KENNIS}/Thema/Werelderfgoed`;

// klasse: de klasse in CEO zonder de IRI ervoor (Rijksmonument, Complex, Gezicht, Werelderfgoed).
// nummer: het cultuurhistorisch objectnummer; rm: het rijksmonumentnummer; isRm: heeft de status "rijksmonument".
export function verwijzingen({ klasse = 'Rijksmonument', uri, nummer, rm, isRm, complexnummer, gezichtsnummer }) {
  switch (String(klasse).toLowerCase()) {
    case 'rijksmonument': {
      if (!rm || !isRm) return null;
      const cho = nummer ?? /\/id\/rijksmonument\/(\d+)$/.exec(uri ?? '')?.[1];
      return { handle: cho ? `${HANDLE}${cho}` : null, monumentenregister: `${REGISTER}/monumenten/${rm}`, kennisbank: `${KENNIS}/Monumenten/${rm}` };
    }
    case 'complex': return complexnummer ? { monumentenregister: `${REGISTER}/complexen/${complexnummer}`, kennisbank: `${KENNIS}/Complexen/${complexnummer}` } : null;
    case 'gezicht': return gezichtsnummer ? { kennisbank: `${KENNIS}/Gezicht/${gezichtsnummer}` } : null;
    case 'werelderfgoed': return { kennisbank: THEMA_WERELDERFGOED };
    default: return null;
  }
}

// Dezelfde adressen als [tekst, adres], voor een regel met links op de pagina. De handle staat er voluit bij.
export const verwijsLinks = v => (v ? [
  v.handle && [`handle ${v.handle.slice('https://hdl.handle.net/'.length)}`, v.handle],
  v.monumentenregister && ['monumentenregister', v.monumentenregister],
  v.kennisbank && [v.kennisbank === THEMA_WERELDERFGOED ? 'kennisbank (thema Werelderfgoed)' : 'kennisbank', v.kennisbank],
].filter(Boolean) : []);

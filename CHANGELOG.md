# Changelog

Wat er per versie van de EDV-demo bij kwam of veranderde. Nieuwste versie bovenaan.

De nummering volgt [SemVer](https://semver.org/lang/nl/). De versies 0.x zijn de opbouw; 1.0.0 is de versie voor de
stuurgroep van 17 december 2026. Elke versie heeft een tag `v<nummer>` in git. De tags tot en met v0.3.0 zijn op
7 december met terugwerkende kracht gezet, op de laatste commit van die dag. Het nummer van de versie die draait, staat
in `site/versie.js` en is te zien in de kopregel van de pagina, op `/ogc` en in het antwoord van `/api/plek`.

De indeling volgt [Keep a Changelog](https://keepachangelog.com/nl/1.1.0/): Nieuw, Veranderd, Hersteld, Beveiliging.

## [Nog niet uitgebracht]

## [0.8.0] - 2026-12-11

De punten uit het doorlopen van de demo met Ruben Schalk op 10 december: bladeren in de zoekkolommen, van onderzoek
tot vondst, de muurschilderingen eruit en duidelijker uitleg.

### Nieuw

- **Toon meer** in elke zoekkolom: een kolom toont eerst zes treffers; onderaan staat de knop "Toon de volgende 10",
  met ernaast hoeveel van het totaal er staan. De nieuwe treffers komen onder de vorige, op de kaart en in de
  download (CSV, GeoJSON). Het werkt voor elke zoekweg (op woorden in trappen, op nummer, in een gebied, "gemeente …"),
  omdat de knop dezelfde vraag herhaalt vanaf de volgende treffer (`from`): `elastic` in `site/api.js` onthoudt bij
  elk antwoord de vraag (`vraagVan`). De grens is die van de zoekdienst: de eerste 10.000 treffers van een vraag.
  Aanleiding: je zag maar een deel van de treffers en kon niet verder.
- **Hulp, bijlage over de 497 kaartlagen van de RCE** (`#hulp=kaartlagen`): waar de lagen vandaan komen, wat erin
  zit, wat de knop "Doorzoek alle 497 kaartlagen" doet, hoe je het gebruikt, een voorbeeld bij de kerk van Elst en
  vragen en antwoorden. Daarin ook waarom 27 lagen een leesbare regel hebben en de rest niet: die 27 zijn voor de demo
  met de hand gekozen en opgemaakt; het verschil zit in de demo en niet in de data. Het blok zelf zegt dat nu ook, heeft
  een link naar de bijlage, en meldt na afloop "27 van de 27 gekozen lagen staan hierboven al".
- **Alle kaartlagen: de hele laag als bestand.** In de lijst staat bij elke laag met WFS "hele laag: CSV · Shapefile ·
  GeoJSON", net als bij de 27 gekozen lagen. Bij een laag die alleen als kaartbeeld bestaat (WMS) staat dat erbij.
  Van de 489 gevraagde lagen hebben er 341 WFS en 148 alleen WMS; de bronregel van het blok noemde 348, met zeven
  afgeschermde lagen meegeteld. Aanleiding: het was niet duidelijk waarom je bij de ene laag kon klikken en bij de
  andere niet.
- **Luchtfoto als ondergrond**: linksonder in de kaart van het zoekscherm en van het overzicht staat de knop
  "Luchtfoto"; een klik wisselt de ondergrond, de knop heet dan "Kaart". De keuze geldt ook voor de volgende kaart. De
  luchtfoto is de actuele opname in hoge resolutie van Beeldmateriaal Nederland, via PDOK
  (`service.pdok.nl/hwh/luchtfotorgb`, CC BY 4.0), dezelfde dienst als de gewone kaart. De monumenten, de oude kaarten
  en de kaartlagen van de RCE liggen er gewoon overheen. De kaart op het scherm SPARQL heeft de knop niet.
- **Kadastrale percelen, aan en uit te zetten**: linksonder in de kaart staat naast "Luchtfoto" de knop "Percelen";
  standaard uit. Aan toont hij de perceelgrenzen van de Kadastrale kaart (PDOK, kaartbeeld; het Kadaster tekent ze
  vanaf zoomniveau 17, anders zegt de knop "zoom in voor de grenzen"). Op het overzicht van een rijksmonument komen
  daar paars de percelen van het monument zelf bij: de kennisregistratie noemt per monument de kadastrale aanduiding
  (BRK-relatie: kadastrale gemeente, sectie, perceelnummer), en op die aanduiding geeft PDOK de vorm en de oppervlakte
  (OGC API Features). Op de knop staat hoeveel van de percelen uit de RCE-data PDOK vond; de twee vragen staan in het
  paneel API-verkeer. Bij de kerk van Elst: perceel Elst K 542, 3.880 m². 67.451 van de 67.501 rijksmonumenten hebben
  minstens één perceel in de RCE-data (gemeten op 11 december). Vraag van Ruben Schalk.
- **Toon wat erin ligt** (van onderzoek tot vondst): bij een onderzoeksgebied, archeologisch terrein of vondstlocatie
  waar iets in ligt, staat een link naar de doorzoeker (de zoekdemo op Erfgoed-ceo), die alles erin toont op alle
  niveaus: vondstlocaties, complexen, grondsporen en vondsten. Op vier plekken: in het blok "In de buurt" (een lijst
  "Van onderzoek tot vondst" met de zes objecten die het meest bevatten), in de popup op de kaart, bij een treffer in
  de zoekkolom Kennisregistratie en op het scherm van een vondstlocatie. De link staat er alleen als het object iets
  bevat (`bevatObject` in de zoekprojectie). Bij de kerk van Elst: 20 objecten met inhoud binnen 250 m. Aanleiding:
  in de oude demo is makkelijker te zien wat er op één plek is.

### Veranderd

- **Muurschilderingen uitgezet.** De dataset `rce/Muurschilderingen` mist door fouten aan de bronkant meer dan 5% van
  de schilderingen. Weg zijn: de zoekkolom (zoeken gaat nu naar acht bronnen), het blok op het overzicht van een
  monument, de telling op "Hoeveel zit er in de bronnen?", de regels op Datacontrole → Diensten (pipeline, dataset en
  SPARQL-ingang), de knop in de Datadictionary en de regel in de Hulp. `site/muur.js` en `site/velden-muur.json` staan
  er nog; terugzetten gaat met de import en `BRONNEN.push(BRON_MUUR)` in `site/bronnen.js` en het blok en de telling
  uit `site/app.js` van v0.7.0. In de Datadictionary is de dataset nog op te vragen door de naam in te typen.
- **Alle kaartlagen van de RCE op dit punt**: de uitkomst staat onder een vouw. Open staan alleen de telling per groep
  en de regel met het totaal; de lijst klap je uit. De lagen die al in het blok "Kaartlagen op dit punt" staan, komen
  niet nog een keer in de lijst (bij Elst: 54 lagen in de lijst, 27 staan er al). Boven de knop staat wat het blok
  doet.
- **Van CEO naar één document**: een zin erbij dat ook de relaties tussen erfgoedobjecten doorzoekbaar zijn (complex,
  onderzoeksgebied, wat er in een terrein ligt), omdat ze als veld in het document staan.
- **"Onderdelen" in plaats van "knopen"**: in het blok Van CEO naar één document, in de Hulp en in het paneel
  API-verkeer heet een knoop van de graaf nu een onderdeel; de eerste keer staat "knopen" er tussen haken achter. De
  uitleg begint met wat die onderdelen zijn: de omschrijving, de functie, de geometrie, de koppeling met BAG en BRK,
  elk met een eigen URI. In de code en de technische README blijft het "knoop".
- **Lagenlijst op de kaart inklapbaar**: de lijst rechtsboven op de kaart van het overzicht (de soorten in de buurt,
  met vinkjes) stond op een brede kaart vast open en nam veel ruimte in. Hij staat bij het openen nog steeds open,
  zodat de kleuren te zien zijn, en klapt in tot een knopje bij een klik op de kaart, op een vlak of op een punt, of
  als de muis de lijst verlaat. Met de muis over het knopje klapt hij weer uit. Op een smalle kaart (onder 560
  pixels) begint hij ingeklapt, zoals voorheen. Vraag van Ruben Schalk op 11 december.

## [0.7.0] - 2026-12-08

De datadictionary, de vondsten bij een onderzoek, en de punten uit een beveiligingsreview hersteld.

### Nieuw

- **Datacontrole, Datadictionary** (`#velden`, `site/velden.js`): een vierde tabblad. Kies een dataset en zie per
  named graph de klassen met het aantal objecten; een klik op een klasse geeft de velden, met per veld bij hoeveel
  objecten het gevuld is, wat voor waarde erin staat en een voorbeeld. Alles live uit de SPARQL-ingang van de
  dataset, elke klasse, elk veld en elk voorbeeld is een link, en de klasse staat in het adres
  (`#velden=rce/Muurschilderingen|https://schema.org/Painting`). Grote klassen (meer dan 100.000 objecten) in een
  gespreide steekproef van 5.000. Voor de negen bronnen van de demo, de zes zoekprojecties en elke andere openbare
  dataset van de LDV. Bij `rce/cho` staan het label en de definitie uit de CEO-ontologie erbij; bij de
  muurschilderingen de veldnaam en de invoerinstructie uit de templates van het bronsysteem
  (`site/velden-muur.json`, gemaakt door `site/scripts/maak_velden_muur.py`). Aanleiding: de vraag van Huib van
  Alphen of er per dataset een datadictionary is.
- **Vondsten bij het onderzoek**: het overzicht van een monument of plek toont bij een rapport met een zaaknummer
  ook de vondsten en grondsporen van dat onderzoek (uit Archis, in `rce/cho`): rapport → zaaknummer →
  onderzoeksgebied → vondstlocatie → vondsten. Ook in `/api/plek`, als `vondstenBijOnderzoek`. Het werkt waar
  rapport en onderzoek hetzelfde zaaknummer hebben: 6.624 van de 46.449 rapporten, waarvan 2.578 met
  vondstlocaties (gemeten op 7 december). Voorbeelden: Huis de Groote Scheere en het Valkhof. Aanleiding: de vraag
  van Huib van Alphen of de Archis-vondsten gekoppeld zijn.
- **Datacontrole, Datakwaliteit**: twee regels bij de archeologische rapporten. Live: hoeveel rapporten een
  zaaknummer hebben (10.645 van 46.449, 23%). Vaste meting van 7 december: hoeveel daarvan via dat nummer aan een
  onderzoeksgebied in `rce/cho` hangen (6.624, 14%; 2.578 met vondstlocaties), met het advies voor de ETL om het
  onderzoeksmeldingnummer mee te nemen.

### Veranderd

- **Kaart links op een breed scherm**: op het zoekscherm en het overzicht staat de kaart links, vast in beeld en zo
  hoog als het scherm; de treffers en blokken schuiven rechts. Is er naast het paneel API-verkeer minder dan
  1100 px, dan blijft de oude opbouw, met een hogere kaart (44% van de schermhoogte in plaats van 300 of 360 px).
  Staat de kaart vast, dan zoomt het muiswiel. Aanleiding: de review van Huib van Alphen.
- Documentatie en hulptekst: de handles van de rijksmonumenten bestaan en verwijzen naar het monumentenregister
  (nagemeten op 7 december bij 200 rijksmonumenten). In 0.4.0 stond dat ze nog niet waren aangemaakt. Aan de werking
  is niets veranderd: het overzicht toonde al waar een bestaande handle heen gaat.
- **Download als CSV uit het paneel API-verkeer, bij een SPARQL-vraag**: de pagina vraagt het antwoord als JSON en
  maakt er zelf de CSV van, net als bij de andere downloads. Eerder ging de CSV van de SPARQL-dienst ongezien door.
  De kolommen en waarden zijn dezelfde.

### Beveiliging

Zes punten uit een beveiligingsreview van 8 december. Aan wat de demo toont, verandert niets.

- **Inloggen heeft een limiet**: hoogstens 10 pogingen per minuut per adres en 60 per minuut in totaal; daarna de
  melding "Te veel inlogpogingen" (HTTP 429). De vertraging van 1 s bij een foute poging gold per verzoek en hield
  gelijktijdige pogingen niet tegen. De tellers zijn Rate Limiting-bindings van Cloudflare (`ratelimits` in
  `wrangler.jsonc`); ontbreekt een binding, dan telt de Worker zelf.
- **`/api/plek` heeft een limiet en een tijdsbudget**: hoogstens 30 aanvragen per minuut per adres (daarna 429), en
  alle bronaanroepen van één aanvraag krijgen samen 30 s. Daarna breekt de Worker af wat nog loopt en komt het
  antwoord met wat er is; de afgebroken stappen staan erin als fout. Een foutantwoord wordt niet meer bewaard
  (`Cache-Control: no-store`; eerder kreeg ook een fout `max-age=300`). `/ogc` heeft geen limiet gekregen: een GIS
  haalt een laag in honderden pagina's op.
- **Groottegrens tijdens het lezen**: `/api/rk` stopt met lezen zodra de 256 kB voorbij is (eerder werd het hele
  verzoek ingelezen en daarna pas gemeten); het inlogformulier is begrensd op 4 kB.
- **Doorsturen na het inloggen blijft op de site**: `next` met een tab, regeleinde of backslash erin wordt geweigerd,
  en het pad wordt pas gebruikt nadat het is genormaliseerd. Eerder kwam `/<tab>/elders.nl` door de controle en las
  de browser dat als een ander adres.
- **CSV zonder formules**: een cel die Excel of LibreOffice als formule zou lezen (begint met `=`, `+`, `-`, `@`, een
  tab of een regeleinde) krijgt een apostrof ervoor. Een gewoon getal (`-12,5`) en een los streepje blijven zoals ze
  zijn. Geldt voor alle CSV-downloads van de pagina.
- **pdf.js 4.10.38** in plaats van 3.11.174 (CVE-2024-4367, hersteld vanaf 4.2.67), met `isEvalSupported: false`.
  pdf.js is vanaf versie 4 een ES-module; het zoeken in een rapport werkt hetzelfde.

## [0.6.0] - 2026-12-07

Werelderfgoed en gezichten apart kiezen, en de gezichten van één plaats samen.

### Nieuw

- **Gezichten kiezen op plaats**: onder het zoekveld staat een typveld dat zoekt op naam, plaats, gemeente en
  provincie, met de treffers per gemeente. "Den Haag" en "Friesland" werken ook.
- **Meer gezichten samen**: heeft een plaats of gemeente meer gezichten, dan staan ze samen op de kaart, met het
  aantal rijksmonumenten per gezicht; een klik beperkt tot één gezicht (`#zoek=gezicht:1496+1309`).
  `stadsgezicht Dordrecht` geeft nu beide gezichten: 821 rijksmonumenten, 792 en 29.
- **De buren**: op de pagina van een gezicht staat "Ook in <plaats>" (met de vlakken als stippellijn), hoeveel
  gezichten de gemeente heeft, en welke gezichten en werelderfgoederen het vlak raken of overlappen.
- **Werelderfgoed als twaalf knoppen**, één per werelderfgoed. Kernzone en bufferzone zijn een schakelaar op de
  pagina van het gebied.
- Bij een gebied in meer gemeenten staat de verdeling per gemeente; bij een werelderfgoed van hooguit drie
  rijksmonumenten een directe link naar het overzicht.
- `site/gebieden.json` en `site/scripts/maak_gebieden.py`: per gezicht de gemeente, plaats en provincie. Het gezicht
  heeft die in de kennisregistratie niet; het script leidt ze af uit wat er in het vlak ligt.

### Veranderd

- De keuzelijst met 490 gebieden onder het zoekveld is weg.
- De kernzone van een werelderfgoed telt wat het vlak raakt (`intersects`) in plaats van wat er helemaal binnen ligt.
  De aantallen in een kernzone kunnen daardoor iets hoger zijn (grachtengordel 3.342 in plaats van 3.341, Hollandse
  Waterlinies 2.134 in plaats van 2.043).
- Een gezicht zonder rijksmonument zegt waarom, en de bronnen zonder ligging zoeken dan op de naam van het gezicht.
- De knop "alle" bij de functies toont het echte totaal (de telling per functie stopte bij veertig functies).

### Hersteld

- Dordrecht toonde maar één van zijn twee gezichten als je uit de lijst koos.
- De bufferzone van de Hollandse Waterlinies gaf een fout (het vlak was te groot voor de dienst); een groot vlak wordt
  nu uitgedund voordat het een vraag in gaat.
- Het Woudagemaal en het Eisinga Planetarium toonden 0 rijksmonumenten.
- `bufferzone Waterlinies` werd niet als gebiedsvraag herkend.

## [0.5.0] - 2026-12-07

Vragen aan de kennisgraaf: het scherm SPARQL.

### Nieuw

- **Vragen aan de kennisgraaf** (scherm SPARQL, `#sparql`, `site/vragen.js`): vijf klare vragen die de zoekdienst niet
  kan beantwoorden, elk met één klik en live uit `rce/cho`. Het voorbeeld is de architect: die staat in de
  kennisregistratie als gegeven bij een gebeurtenis, en in de zoekdienst alleen als woord in een omschrijving.
  - Bij hoeveel rijksmonumenten staat de architect als gegeven?
  - Welke architect heeft de meeste rijksmonumenten op zijn naam?
  - Welke rijksmonumenten zijn van Dudok? Met de kaart, en als CSV of GeoJSON.
  - Onder welke schrijfwijzen staat Cuypers geregistreerd?
  - Cuypers als gegeven of als woord: wat vindt de zoekdienst?
- Bij de vragen over één architect is de naam aan te passen. De query staat erbij en is ook aan te passen, maar dat
  hoeft niet.
- Het scherm API en de hulp noemen de SPARQL-ingang van de kennisregistratie.

### Veranderd

- De README noemt de rechthebbende van de code: de Rijksdienst voor het Cultureel Erfgoed (RCE).

## [0.4.0] - 2026-12-07

Vaste verwijzingen, zoeken op adres en het complex op het overzicht.

### Nieuw

- **Vaste verwijzingen** bij een rijksmonument, naast de link naar de LDV: de handle
  (`hdl.handle.net/21.12144/<objectnummer>`), het monumentenregister en de kennisbank. Een complex krijgt het
  monumentenregister en de kennisbank, een gezicht en werelderfgoed de kennisbank. De regels staan in
  `site/verwijzingen.js`.
- De vaste verwijzingen staan ook in de OGC-API (`/ogc`, als eigenschap en als link `related`) en in `/api/plek`.
- Op het overzicht staat achter de handle of hij al bestaat. De handles zijn op 7 december nog niet aangemaakt.
- **Zoeken op adres** (`site/adres.js`): een straat met huisnummer en plaats, in het zoekveld en in de keuzebalk. Het
  adres komt van de Locatieserver van PDOK; het rijksmonument volgt uit het BAG-verblijfsobject in de
  kennisregistratie. Staat er geen monument, dan toont de pagina wat er rond die plek speelt.
- `/api/plek?adres=…`: hetzelfde als één antwoord in JSON.
- **Complex op het overzicht**: hoort een monument bij een complex, dan staan de naam, het complexnummer en de andere
  monumenten van het complex erbij, met een eigen laag op de kaart.
- Het versienummer (`site/versie.js`) in de kopregel, op `/ogc` en in `/api/plek`.
- `CHANGELOG.md` en `LICENSE` (EUPL-1.2).

### Veranderd

- De Content-Security-Policy van de Worker laat aanroepen naar `hdl.handle.net` toe, voor de controle of een handle
  bestaat.
- De OpenAPI-beschrijving van de OGC-API (`/ogc/api`) noemt de versie van de demo; daar stond vast 0.1.0.
- README's bijgewerkt naar de stand van 7 december.

## [0.3.0] - 2026-12-05

De data zonder de pagina, en de nieuwe naam EDV-demo.

### Nieuw

- **Downloads**: een zoekresultaat, de monumenten in een gebied en een overzicht als CSV of GeoJSON; een kaartlaag ook
  als Shapefile. Elke vraag in het paneel API-verkeer is als CSV te bewaren (`site/download.js`).
- **OGC API Features** op `/ogc`: zes kaartlagen uit de kennisregistratie (rijksmonumenten, gezichten, werelderfgoed,
  archeologische terreinen, onderzoeksgebieden, vondstlocaties), openbaar, te openen in QGIS en ArcGIS
  (`site/ogc.js`).
- **Eén API per plek** op `/api/plek`: het overzicht van een rijksmonument, een naam of een punt als één antwoord in
  JSON, met de stappen en elke aanroep erbij (`site/plek.js`, `site/plek-api.js`). Openbaar, zonder de Rijkscollectie.
- Het scherm **API**: de downloads, de kaartlagen met hun aantallen en een proef met `/api/plek`.
- Het blok **Van CEO naar één document** op het overzicht: hoe de zoekdienst van de knopen in de linked data één
  document maakt (`site/projectie.js`).
- Bij records uit de bibliotheek een label voor e-document, pdf, film en cd-rom.

### Veranderd

- De demo heet **EDV-demo** (was LDV-demo); de Worker heet `edv-demo`.
- `/ogc` en `/api/plek` staan open, zonder inlog; de rest van de demo blijft achter de inlog.
- De README legt het verschil uit tussen 63.098 rijksmonumenten in de zoekdienst en 63.133 in `rce/cho`.

## [0.2.0] - 2026-12-03

Datacontrole, en de README voor de hele repository.

### Nieuw

- **Datacontrole** met drie tabbladen: Diensten (werken de zoekdiensten, kaartdiensten en pipelines?), Datakwaliteit
  (de datasets, het NDE Datasetregister en de bekende fouten in de bronnen, live geteld) en Data-aanwas (wat er per
  dag bij komt in `rce/cho`, uit de CHO Diff Monitor; `site/aanwas.js`).
- `README.md` in de hoofdmap.
- `wrangler.jsonc` in de hoofdmap, zodat `npx wrangler deploy` ook daar de goede Worker bijwerkt.

### Hersteld

- Zoeken: "Huis de Groote Scheere" en andere namen met oude spelling of een voorvoegsel.
- Rapporten uit de AKB: dubbele records samengevoegd en de volgorde van de treffers.
- Teksten en opmaak op de schermen.

## [0.1.0] - 2026-12-02

De eerste versie in deze repository.

### Nieuw

- **Zoeken in alle bronnen met één vraag**: de kennisregistratie, Monumenten in Nederland, de archeologische
  rapporten (AKB), de bibliotheek, BoneInfo, RADAR en de Rijkscollectie. Elke bron is een kolom.
- **Het overzicht van één rijksmonument**: kaart, register, rapporten en boeken, de Rijkscollectie, oude kaarten, het
  landschap door de tijd, de gemeente door de tijd en de kaartlagen van de RCE.
- Het paneel **API-verkeer**: elke aanroep met de vraag, het antwoord, de duur en dezelfde vraag als `curl`.
- **DANS-rapporten** openen op de pagina waar het zoekwoord staat.
- Zoeken in trappen (andere spelling, een woord minder) en **alles in één overzicht** (het dossier): wat bij een naam
  hoort, gevonden via monumentnummer, zaaknummer, naam en ligging.
- Zoeken op nummer: een getal is een rijksmonumentnummer.
- **Gebieden**: welke monumenten liggen in een beschermd gezicht of werelderfgoed, met de aantallen per functie.
- **Muurschilderingen** en de **beeldbank** als bron.
- Wat binnen 250 m ligt, op de kaart van het overzicht.
- De pagina Diensten (`#status`), vijftien voorbeelden, een lokale Node-server en een Cloudflare Worker met inlog.
- De zoekprojecties voor de AKB, de bibliotheek en de beeldbank (`elastic/`) en de inventaris van de geodiensten
  (`geodiensten/`).

[Nog niet uitgebracht]: https://github.com/jolietjakeblues/edv-demo/compare/v0.8.0...HEAD
[0.8.0]: https://github.com/jolietjakeblues/edv-demo/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/jolietjakeblues/edv-demo/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/jolietjakeblues/edv-demo/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/jolietjakeblues/edv-demo/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/jolietjakeblues/edv-demo/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/jolietjakeblues/edv-demo/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/jolietjakeblues/edv-demo/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/jolietjakeblues/edv-demo/releases/tag/v0.1.0

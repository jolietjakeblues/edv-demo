# EDV-demo: één vraag, alle bronnen

Een demo voor de **Erfgoed Data Voorziening (EDV)** van de Rijksdienst voor het Cultureel Erfgoed (RCE), gemaakt voor de
stuurgroep van 17 december 2026. Hij laat zien hoe de voorkant van de EDV zou kunnen werken, op de data die nu in de
Linked Data Voorziening (LDV) staat. Eén zoekvraag gaat tegelijk naar negen erfgoedbronnen. Daarna toont één pagina
alles wat de bronnen over een monument of plek weten.

De pagina slaat zelf niets op en kopieert geen data. Elk antwoord komt op dat moment uit de bron, via de API's van de
LDV (Elasticsearch en SPARQL) en de geodiensten van de RCE. Rechts op het scherm staat elke vraag die de pagina stelt:
de bron, hoe snel het antwoord kwam en hoeveel het opleverde. Er staat ook dezelfde vraag als `curl`-opdracht bij.
Zo laat de demo ook een stuk van de achterkant zien: alle aanroepen, de curl-opdrachten en de datakwaliteit.

De online versie is intern en staat achter een inlog: hij gebruikt ook een interne dataset (de Rijkscollectie).

## Wat de demo laat zien

- **Zoeken op adres** (sinds 7 december): een straat met een huisnummer geeft het rijksmonument op dat adres, of anders
  alles rond dat adres. Het adres komt van de Locatieserver van PDOK; het monument wordt gevonden via het
  BAG-verblijfsobject, dat ook in de kennisregistratie staat.
- **Zoeken in acht bronnen tegelijk**: de kennisregistratie (`rce/cho`), Monumenten in Nederland, de archeologische
  rapporten (AKB), de bibliotheek, BoneInfo (dierresten), RADAR (plantenresten), de Rijkscollectie en de beeldbank.
  (De muurschilderingen zijn op 10 december uitgezet: de dataset mist door fouten aan de bronkant meer dan 5%.) Een getal is een rijksmonumentnummer. "gemeente Overbetuwe" zoekt ook onder de namen van vóór de
  herindeling.
- **Eén overzicht per monument of plek**:
  - de kaart, met wat er binnen 250 m ligt: rijksmonumenten, archeologisch onderzoek, vondsten;
  - het register, beelden en de Rijkscollectie;
  - de vaste verwijzingen naar buiten de LDV: de handle, het monumentenregister en de kennisbank van de RCE (ook bij
    complexen, gezichten en werelderfgoed);
  - het complex waar het monument bij hoort, met de andere monumenten van dat complex op de kaart;
  - rapporten, boeken en passages, met bij elk de sleutel waarlangs het gevonden is;
  - de gemeente door de tijd, de kaartlagen van de RCE en oude kaarten (Allmaps);
  - een schuif voor het landschap van 9000 v.Chr. tot nu.
- **Gebieden**: welke monumenten liggen in een beschermd stads- of dorpsgezicht of in werelderfgoed, uitgesplitst naar
  functie (kerk, molen, woonhuis), met per bron wat er in dat gebied ligt. Werelderfgoed kies je met twaalf knoppen
  (kernzone of bufferzone); een gezicht door een plaats, gemeente of provincie te typen. Heeft een plaats meer
  gezichten, dan staan ze samen op de kaart en kies je er daarna één.
- **Rapporten lezen**: een archeologisch rapport opent bij DANS op de pagina waar het zoekwoord het vaakst staat.
- **Van CEO naar één document**: per rijksmonument de losse onderdelen (knopen) in de kennisregistratie (`rce/cho`) naast het ene document
  in de zoekprojectie, met per veld het pad in CEO. Dat laat zien waarom de zoekdienst niet rechtstreeks op `rce/cho`
  staat.
- **Vragen aan de kennisgraaf** (scherm SPARQL): vijf klare vragen die de zoekdienst niet kan beantwoorden, live uit
  `rce/cho`. Welke architect heeft de meeste rijksmonumenten op zijn naam, welke zijn van Dudok, en onder hoeveel
  schrijfwijzen staat Cuypers geregistreerd? Eén klik per vraag; de query staat erbij.
- **Datacontrole**: vier pagina's die live meten.
  - Werken de diensten en de pipelines?
  - Klopt de data? Dit zijn de datasets, de catalogus naast het NDE Datasetregister en de bekende fouten in de bronnen.
  - Wat komt er dag voor dag bij in de kennisregistratie?
  - Datadictionary: welke soorten objecten en welke velden heeft elke dataset, en hoe vaak is een veld gevuld?

## De data zonder de pagina (sinds 5 december)

- **Downloaden**: een zoekresultaat, de monumenten in een gebied en het overzicht van een monument als CSV of GeoJSON;
  elke kaartlaag als CSV, Shapefile of GeoJSON; elke vraag uit het paneel API-verkeer als CSV.
- **Een OGC-API**: de kennisregistratie als kaartlaag voor QGIS en ArcGIS (OGC API Features), op het adres `/ogc`,
  openbaar en zonder inlog. Zes lagen: rijksmonumenten, gezichten, werelderfgoed, archeologische terreinen,
  onderzoeksgebieden en vondstlocaties. Elk object heeft zijn URI in de linked data bij zich; een rijksmonument ook
  zijn handle en zijn adres in het monumentenregister en de kennisbank.
- **Eén API voor "wat speelt er op deze plek?"**: het overzicht van een rijksmonument, een naam, een adres of een punt
  als één JSON-antwoord, op het adres `/api/plek` (`?rm=14948`, `?q=Huis de Groote Scheere`,
  `?adres=Grote Molenstraat 2 Elst`, `?lat=51.92&lon=5.85`), openbaar
  en zonder inlog. Dezelfde logica als het overzicht op de pagina; in het antwoord staan ook de stappen en elke
  aanroep van een bron. De interne Rijkscollectie doet niet mee.
- **SPARQL**: de linked data zelf bevragen kan op de SPARQL-ingang van de LDV; de demo heeft daar geen eigen adres
  voor. Het scherm **SPARQL** (`#sparql`) stelt er vijf klare vragen aan.
- In de demo: het scherm **API** (`#api`). Uitleg en metingen: [site/README.md](site/README.md).
- Online gezet en getest op 5 december: beide adressen antwoorden zonder inlog, en QGIS opent de laag rijksmonumenten.

## Wat de demo nog niet kan

- **GeoPackage**: de kaartdienst van de RCE levert het formaat niet en het is in een browser niet te maken. QGIS en
  ArcGIS openen GeoJSON en Shapefile en slaan een laag daarna op als GeoPackage.
- **Handles alleen bij een rijksmonument**: de handles van de rijksmonumenten (`hdl.handle.net/21.12144/…`) bestaan en
  verwijzen naar het monumentenregister (nagemeten op 7 december: 200 van 200 in een steekproef). Op het overzicht
  staat achter de handle waar hij heen gaat. Een complex, een gezicht, een werelderfgoed en de archeologie hebben
  geen handle; een object zonder de juridische status rijksmonument ook niet.
- **Belasting**: de OGC-API en `/api/plek` staan sinds 5 december online en zijn daar met losse aanroepen getest
  (ook in QGIS), niet met veel verkeer tegelijk.

## In deze repository

| Map of bestand | Wat |
|---|---|
| [`site/`](site/) | de demo zelf: een statische pagina (HTML, CSS en JavaScript-modules, Leaflet) met een kleine Node-server voor lokaal gebruik en een Cloudflare Worker voor online. Uitleg per scherm, de bronnen, de metingen en het online zetten: [site/README.md](site/README.md) |
| [`elastic/`](elastic/) | de zoekprojecties (SPARQL CONSTRUCT) en het gereedschap om de Elastic-services in de LDV te maken: AKB, bibliotheek, beeldbank. Zie [elastic/README.md](elastic/README.md) |
| [`geodiensten/`](geodiensten/) | een inventaris van alle kaartlagen op de GeoServer van de RCE, met de scripts die hem maakten. Zie [geodiensten/README.md](geodiensten/README.md) |
| [`CHANGELOG.md`](CHANGELOG.md) | wat er per versie bij kwam of veranderde |
| [`LICENSE`](LICENSE) | de licentie van de code: EUPL-1.2 |
| [`bibliotheek-nieuw-model.md`](bibliotheek-nieuw-model.md) | wat er mis was met het nieuwe model van `rce/bibliotheek` (20 november), met de stand van 1 december |
| [`zaak-in-cho-voorbeeld.ttl`](zaak-in-cho-voorbeeld.ttl) | voorstel voor de ETL: de zaakidentificatie als sleutel aan een kennisregistratie in `rce/cho`, als voorbeeld in Turtle |

## Lokaal draaien

Nodig: Node.js 18 of nieuwer. Er zijn geen npm-pakketten nodig voor de lokale server.

```bash
node site/server.mjs
```

Open daarna <http://127.0.0.1:4180>. Bijna alles werkt zonder token: de API's van de LDV zijn open. Alleen de
Rijkscollectie (intern) loopt via een proxyroute van de server. Die heeft een TriplyDB-token nodig in de
omgevingsvariabele `TRIPLY_TOKEN`. Zet het token nooit in een bestand of op de opdrachtregel.

Online draait de demo als Cloudflare Worker, met een inlog en dezelfde proxyroutes. Hoe je hem online zet en welke
secrets nodig zijn, staat in [site/README.md](site/README.md).

## Bronnen

De erfgoeddata komt uit de LDV van de RCE (<https://linkeddata.cultureelerfgoed.nl>), onder meer de datasets:

- `rce/cho`
- `rce/afbeeldingen`
- `rce/bibliotheek`
- `akb/akb`
- `rce/monumenten-in-nederland`
- `rce/gemeentegeschiedenis`
- `rce/Muurschilderingen` (uitgezet op 10 december)
- `rce/diff-cho`
- `archeozoologie/boneinfo-elastic`
- `archeobotanie/radar-elastic`

De kaarten komen van:

- PDOK
- de GeoServer van de RCE (`services.rce.geovoorziening.nl`)
- Allmaps

De archeologische rapporten komen van DANS. Adressen komen van de Locatieserver van PDOK (BAG). Of een handle
bestaat, vraagt de pagina aan de handle-dienst (`hdl.handle.net`).

## Versies

De demo heeft een versienummer (SemVer). Het staat in [`site/versie.js`](site/versie.js) en is te zien in de kopregel
van de pagina, op `/ogc` en in het antwoord van `/api/plek` (`over.versie`). Wat er per versie veranderde, staat in
[CHANGELOG.md](CHANGELOG.md); elke versie heeft een tag `v<nummer>` in git. De versies 0.x zijn de opbouw; 1.0.0 is de
versie voor de stuurgroep van 17 december 2026.

Een nieuwe versie maken: het nummer en de datum in `site/versie.js` aanpassen, `CHANGELOG.md` aanvullen, committen,
een tag zetten (`git tag -a v0.8.0 -m "..."`) en de tag mee pushen (`git push --follow-tags`).

## Licentie

© 2026 Rijksdienst voor het Cultureel Erfgoed (RCE).

De code in deze repository valt onder de [EUPL-1.2](LICENSE). De data is niet van deze repository: die komt op het
moment van de vraag uit de bronnen hierboven en valt onder de voorwaarden van die bronnen.

## Verwante projecten

- [elastic-ceo](https://github.com/jolietjakeblues/elastic-ceo): de doorzoeker op `rce/cho`, gemodelleerd naar de
  Cultureel Erfgoed Ontologie (CEO). Het zoeken op gebied en de oude kaarten komen hieruit, en het blok "Van CEO naar
  één document" volgt de uitleg in `docs/achtergrond.md` en `docs/voorbeeld-rm14948.md`.
- [databeheer-cockpit-ldv](https://github.com/jolietjakeblues/databeheer-cockpit-ldv): het dashboard voor het
  databeheer van de LDV. De pagina's Diensten en Datakwaliteit volgen deze opzet.
- [cho-diff-monitor](https://github.com/cultureelerfgoed/cho-diff-monitor): de dagelijkse tellingen van `rce/cho`.
  Daaruit komt de pagina Data-aanwas.

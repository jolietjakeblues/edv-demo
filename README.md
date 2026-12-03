# LDV-demo: één vraag, alle bronnen

Een demo van de **Linked Data Voorziening (LDV)** van de Rijksdienst voor het Cultureel Erfgoed (RCE), gemaakt voor de
stuurgroep van 17 december 2026. Eén zoekvraag gaat tegelijk naar negen erfgoedbronnen. Daarna toont één pagina alles
wat de bronnen over een monument of plek weten.

De pagina slaat zelf niets op en kopieert geen data. Elk antwoord komt op dat moment uit de bron, via de API's van de
LDV (Elasticsearch en SPARQL) en de geodiensten van de RCE. Rechts op het scherm staat elke vraag die de pagina stelt:
de bron, hoe snel het antwoord kwam en hoeveel het opleverde. Er staat ook dezelfde vraag als `curl`-opdracht bij.

De online versie is intern en staat achter een inlog: hij gebruikt ook een interne dataset (de Rijkscollectie).

## Wat de demo laat zien

- **Zoeken in negen bronnen tegelijk**: de kennisregistratie (`rce/cho`), Monumenten in Nederland, de archeologische
  rapporten (AKB), de bibliotheek, BoneInfo (dierresten), RADAR (plantenresten), de Rijkscollectie, de beeldbank en de
  muurschilderingen. Een getal is een rijksmonumentnummer. "gemeente Overbetuwe" zoekt ook onder de namen van vóór de
  herindeling.
- **Eén overzicht per monument of plek**:
  - de kaart, met wat er binnen 250 m ligt: rijksmonumenten, archeologisch onderzoek, vondsten;
  - het register, beelden en de Rijkscollectie;
  - rapporten, boeken en passages, met bij elk de sleutel waarlangs het gevonden is;
  - de gemeente door de tijd, de kaartlagen van de RCE en oude kaarten (Allmaps);
  - een schuif voor het landschap van 9000 v.Chr. tot nu.
- **Gebieden**: welke monumenten liggen in een beschermd stads- of dorpsgezicht of in werelderfgoed, uitgesplitst naar
  functie (kerk, molen, woonhuis), met per bron wat er in dat gebied ligt.
- **Rapporten lezen**: een archeologisch rapport opent bij DANS op de pagina waar het zoekwoord het vaakst staat.
- **Datacontrole**: drie pagina's die live meten.
  - Werken de diensten en de pipelines?
  - Klopt de data? Dit zijn de datasets, de catalogus naast het NDE Datasetregister en de bekende fouten in de bronnen.
  - Wat komt er dag voor dag bij in de kennisregistratie?

## In deze repository

| Map of bestand | Wat |
|---|---|
| [`site/`](site/) | de demo zelf: een statische pagina (HTML, CSS en JavaScript-modules, Leaflet) met een kleine Node-server voor lokaal gebruik en een Cloudflare Worker voor online. Uitleg per scherm, de bronnen, de metingen en het online zetten: [site/README.md](site/README.md) |
| [`elastic/`](elastic/) | de zoekprojecties (SPARQL CONSTRUCT) en het gereedschap om de Elastic-services in de LDV te maken: AKB, bibliotheek, beeldbank. Zie [elastic/README.md](elastic/README.md) |
| [`geodiensten/`](geodiensten/) | een inventaris van alle kaartlagen op de GeoServer van de RCE, met de scripts die hem maakten. Zie [geodiensten/README.md](geodiensten/README.md) |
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

Alle data komt uit de LDV van de RCE (<https://linkeddata.cultureelerfgoed.nl>), onder meer de datasets:

- `rce/cho`
- `rce/afbeeldingen`
- `rce/bibliotheek`
- `akb/akb`
- `rce/monumenten-in-nederland`
- `rce/gemeentegeschiedenis`
- `rce/Muurschilderingen`
- `rce/diff-cho`
- `archeozoologie/boneinfo-elastic`
- `archeobotanie/radar-elastic`

De kaarten komen van:

- PDOK
- de GeoServer van de RCE (`services.rce.geovoorziening.nl`)
- Allmaps

De archeologische rapporten komen van DANS.

## Verwante projecten

- [elastic-ceo](https://github.com/jolietjakeblues/elastic-ceo): de doorzoeker op `rce/cho`, gemodelleerd naar de
  Cultureel Erfgoed Ontologie (CEO). Het zoeken op gebied en de oude kaarten komen hieruit.
- [databeheer-cockpit-ldv](https://github.com/jolietjakeblues/databeheer-cockpit-ldv): het dashboard voor het
  databeheer van de LDV. De pagina's Diensten en Datakwaliteit volgen deze opzet.
- [cho-diff-monitor](https://github.com/cultureelerfgoed/cho-diff-monitor): de dagelijkse tellingen van `rce/cho`.
  Daaruit komt de pagina Data-aanwas.

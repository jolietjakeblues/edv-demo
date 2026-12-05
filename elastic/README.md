# Elastic-services voor de EDV-demo

Drie zoekprojecties met hun Elasticsearch-service. Elk volgt het recept van RADAR en BoneInfo: één CONSTRUCT-query maakt per object één plat document, `maak-service` maakt de templates met de Nederlandse taalanalyse, en de service wordt via de API aangemaakt.

| Service | Bron | Projectie-dataset | Documenten | Nodig voor de demo? |
|---|---|---|---|---|
| **AKB** | `akb/akb` | `akb/akb-elastic` | 46.449 rapporten | **ja**: zoeken in rapporten en herkende begrippen |
| Bibliotheek (**draait**) | `rce/bibliotheek` (nieuw model, `graphs/books` en `graphs/article`) | `rce/bibliotheek-elastic` | 337.297 boeken en artikelen | nee; zonder service gaat de demo per monument via SPARQL |
| Afbeeldingen (**draait**) | `rce/afbeeldingen` (alle zes graphs) | `rce/afbeeldingen-elastic` | 776.512 foto's, tekeningen en kaarten | ja: zoekkolom Beeldbank, en beelden zonder monumentnummer op het overzicht |

Alles is op 20 november 2026 getest (bibliotheek en afbeeldingen opnieuw na de volledige harvest, dezelfde middag): elke query live op een steekproef via de SPARQL-ingang, elke template in een lokale Elasticsearch 8.17 (Docker). Uitkomst: templates geaccepteerd, juiste veldtypes, zoeken werkt.

## Stand

**Afbeeldingen draait sinds 2 december 2026, 10:57.** Alles via de API, met akkoord van de gebruiker: dataset `rce/afbeeldingen-elastic` (openbaar, CC BY), saved query `rce/afbeeldingen-elastic` (versie 1), query-job (pipeline `6b0fd359123ab6daa064e084`, graph `https://linkeddata.cultureelerfgoed.nl/rce/graph/afbeeldingen-elastic`) in 96 min, 5.507.109 statements; de voortgang stond ruim 85 minuten op 5 % en liep daarna in tien minuten naar 100 %. Service `Afbeeldingen` geladen in 6,5 min (14.189.263 statements in de index). Endpoint, CORS `*`:

```text
POST https://api.linkeddata.cultureelerfgoed.nl/datasets/rce/afbeeldingen-elastic/services/Afbeeldingen/_search
```

Live gecontroleerd: 776.512 documenten (foto 565.171, aanwijzende tafel 143.317, bouwtekening 45.814, minuutplan 15.686, prent of oude tekening 5.229, verzamelplan 1.295); rijksmonument 13417 geeft 1.170 beelden, net als SPARQL op `rce/afbeeldingen`; "Christoffel" 201.

**AKB draait sinds 20 november 2026, 11:38.** Labels geïmporteerd (ABR 2, RN 2, CHT), saved query `akb/akb-elastic` (versie 1), query-job in 9 min 40 s (3.405.359 statements, 46.449 documenten), service `AKB` op `akb/akb-elastic`. Endpoint, CORS `*`:

```text
POST https://api.linkeddata.cultureelerfgoed.nl/datasets/akb/akb-elastic/services/AKB/_search
```

Live gecontroleerd: 46.449 documenten; "tempels AND Elst" 14 treffers, met het kerkrapport 550017091; zaak 4580731100 precies 1 rapport; bereik op jaar en facet op periode werken; zoeken op het vlak rond de kerk van Elst geeft 13 rapporten.

**Bibliotheek en afbeeldingen: harvest klaar (20 november, middag), projecties herschreven en getest, nog niet aangemaakt.**

- Bibliotheek: het nieuwe model is nu compleet (337.327 records; 1.041 uit het oude model ontbreken, 17.716 zijn nieuw). De projectie gebruikt daarom het nieuwe model. De vorige versie op `graph/bib` staat in `bibliotheek/oud-model/`.
- Afbeeldingen: zes graphs in plaats van één. De monumentfout is hersteld: monumenten zijn eigen resources met het rijksmonumentnummer als PropertyValue. De vorige versie, alleen foto's, staat in `afbeeldingen/alleen-fotos/`.
- Open punt bibliotheek: de bibliotheek verwees naar ABR en RN zonder versie (`…/term/id/abr/<uuid>`), terwijl in `rce/bibliotheek` de ABR 2-graph staat; 101 ABR-begrippen (ca. 50.000 koppelingen, vooral onderzoekstypen zoals "archeologisch: booronderzoek") hadden daardoor geen label. **Opgelost in de bibliotheek-ETL** (`C:\AI\projects\bibliotheek`, nog niet gecommit): ABR en RN gaan naar versie 2 als de uuid daar bestaat (99 van 101 ABR, 21 van 21 RN). Werkt na de volgende harvest. Voor de labels van RN 2 moet graph `https://data.cultureelerfgoed.nl/term/id/rn/2/thesaurus` nog in `rce/bibliotheek` worden geïmporteerd (zoals bij de AKB).

## Volgorde

1. **AKB: labels importeren** (eenmalig, stap A0 hieronder). *Gedaan 20 november.*
2. AKB: dataset, query-job, service. *Gedaan 20 november.*
3. Bibliotheek. *Gedaan 1 december.* Afbeeldingen: na de volgende beeldbankoogst (met de ETL-fix van de gemeentecode, gecommit op 1 december).
4. Vóór 10 december klaar; daarna niets meer wijzigen.

Of alles nog draait en in de pas loopt met de bron: in de demo (`C:\AI\demo\site`) onder **Datacontrole** de pagina's Diensten (`#status`: services, `outOfSync`) en Datakwaliteit (`#kwaliteit`: Elastic naast bron, de datasets en de catalogus).

## AKB

### A0. Labels importeren in `akb/akb`

Een query-job ziet alleen de eigen dataset. Zonder deze labels blijven `periode`, en een deel van `onderwerp` en `complextype`, leeg. Importeer in TriplyDB, dataset `akb/akb`, via *Graphs → Import from dataset*:

| Uit dataset | Graph | Let op |
|---|---|---|
| `thesauri/archeologischbasisregister` | `https://data.cultureelerfgoed.nl/term/id/abr/2/thesaurus` | **alleen versie 2**, niet `…/term/id/abr/thesaurus` |
| `thesauri/referentienetwerk` | `https://data.cultureelerfgoed.nl/term/id/rn/2/thesaurus` | versie 2 |
| `thesauri/cht` | `https://data.cultureelerfgoed.nl/term/id/cht/thesaurus` | |

Zo staat het ook al in `rce/bibliotheek` (geïmporteerd op 17 november). Bijkomend voordeel: de SPARQL-ingang van `akb/akb` geeft dan ook labels, wat de demo per object gebruikt.

Controle (SPARQL op `akb/akb`): moet meer dan 0 geven.

```sparql
SELECT (COUNT(*) AS ?n) WHERE {
  ?r <http://purl.org/dc/terms/temporal> ?c .
  ?c <http://www.w3.org/2004/02/skos/core#prefLabel> ?l .
}
```

### A1. Dataset

Maak een lege, openbare dataset `akb/akb-elastic`.

### A2. Query-job

Maak een saved query met de inhoud van `akb/construct/akb.rq` (5.505 tekens), op dataset `akb/akb`. Draai hem als query-job met bestemming `akb/akb-elastic`. Draai je hem later opnieuw, maak dan eerst de graph leeg: schrijven voegt toe.

Controle (SPARQL op `akb/akb-elastic`): 46.449.

```sparql
SELECT (COUNT(DISTINCT ?s) AS ?n) WHERE { ?s <https://linkeddata.cultureelerfgoed.nl/def/akb-elastic#titel> ?t }
```

### A3. Service

In PowerShell, met een TriplyDB-token met *Management access*. Zet het token niet in een bestand of gesprek.

```powershell
$env:TRIPLY_TOKEN = "plak-hier-je-token"
curl.exe -H "Authorization: Bearer $env:TRIPLY_TOKEN" -H "Content-Type: application/json" -X POST "https://api.linkeddata.cultureelerfgoed.nl/datasets/akb/akb-elastic/services" -d "@C:\AI\demo\elastic\akb\triply\elastic-service.json"
Remove-Item Env:TRIPLY_TOKEN
```

Wacht tot de service `running` is:

```powershell
curl.exe -s "https://api.linkeddata.cultureelerfgoed.nl/datasets/akb/akb-elastic/services"
```

Controle: 46.449 documenten, en "tempel" geeft treffers.

```powershell
Invoke-RestMethod -Method Post -Uri "https://api.linkeddata.cultureelerfgoed.nl/datasets/akb/akb-elastic/services/AKB/_search" -ContentType "application/json" -Body '{"size":0,"track_total_hits":true}'
Invoke-RestMethod -Method Post -Uri "https://api.linkeddata.cultureelerfgoed.nl/datasets/akb/akb-elastic/services/AKB/_search" -ContentType "application/json" -Body '{"size":3,"query":{"query_string":{"query":"tempel"}}}'
```

### Velden

| Soort | Velden (`akb-elastic:`) |
|---|---|
| Tekst, Nederlandse analyse | titel, omschrijving, samenvatting, trefwoord, onderwerp, periode, complextype, begrip (automatisch herkend) |
| Korte tekst | plaats, plaatsInTekst (herkend in de tekst), auteur, uitgever, plaatsUitgave, taal, bestandsnaam, linkStatus |
| Nummer | akbNummer (= catalogusnummer bibliotheek), zaakidentificatie, onderzoeksmeldingnummer, archisnummer, rijksmonumentnummer, rapportnummer, nbn, nummer (alle nummers samen) |
| URI | doi, url, bestand, deelVan, onderwerpUri, periodeUri, complextypeUri, begripUri, plaatsUri |
| Getal | jaar, paginas |
| Geometrie | `geo:asWKT` van de onderzoekslocatie, als `geo_shape` (vlak of punt; alleen WGS84) |

## Bibliotheek (optioneel)

Gebruikt het **nieuwe model** (`graphs/books` en `graphs/article`). Sinds de volledige harvest van 20 november is dat completer dan het oude (`graph/bib`); zie `C:\AI\demo\bibliotheek-nieuw-model.md`, onderaan. Eén document per record met een `priref`; het veld `soort` zegt boek of artikel.

**Draait sinds 1 december 2026, 18:27.** Alles via de API (zie "Via de API"). Query-job in 37,9 min (5.609.625 statements), service `Bibliotheek` geladen in ruim 3 min, zonder fouten. Endpoint, CORS `*`:

```text
POST https://api.linkeddata.cultureelerfgoed.nl/datasets/rce/bibliotheek-elastic/services/Bibliotheek/_search
```

Live gecontroleerd: 337.297 documenten (216.831 boeken, 120.466 artikelen: precies het aantal records met een priref na de harvest van 30 november; de 337.327 hieronder was de stand van 20 november); "Elst" 468 treffers, met het tiende-eeuwse graf uit de Grote Kerk; "grafveld" 529.

0. Eerst de bibliotheek-ETL met de omzetting naar ABR 2 en RN 2 committen en opnieuw harvesten. Daarna in `rce/bibliotheek` de graph `https://data.cultureelerfgoed.nl/term/id/rn/2/thesaurus` uit `thesauri/referentienetwerk` importeren, net als stap A0. CHT en ABR 2 staan er al. ABR 1 importeren is niet meer nodig. *Gedaan: geharvest op 30 november, RN 2 geïmporteerd op 1 december; alle ABR 2- en RN 2-begrippen in de catalogus hebben een label.*
1. Dataset `rce/bibliotheek-elastic` (openbaar, CC0 zoals de bron). *Aangemaakt op 1 december.*
2. Saved query `rce/bibliotheek-elastic` (versie 1, intern) met `bibliotheek/construct/bibliotheek.rq` op `rce/bibliotheek`, query-job naar `rce/bibliotheek-elastic`, graph `https://linkeddata.cultureelerfgoed.nl/rce/graph/bibliotheek-elastic`. Controle: 337.327 subjects met `bibliotheek-elastic:soort`.
3. Service: zelfde `curl` als bij AKB, met `rce/bibliotheek-elastic` en `C:\AI\demo\elastic\bibliotheek\triply\elastic-service.json`. De service heet `Bibliotheek`.

Velden: titel, omschrijving, samenvatting, trefwoord (eigen termen), onderwerp en onderwerpUri (CHT, ABR, RN), onderwerpNaam (persoon of organisatie als onderwerp), rijksmonumentnummer, plaats, auteur, uitgever, plaatsUitgave, reeks, tijdschrift, deel, jaar, paginas, paginering, omvang, isbn, editie, catalogusnummer (= AKB-nummer bij rapporten), catalogus (link naar de catalogus), soort.

Het nieuwe model heeft geen links naar digitale bestanden; het oude had er 863, alle kapot.

## Afbeeldingen (optioneel)

Alle zes graphs van `rce/afbeeldingen`, één document per object; het veld `soort` zegt welke:

| Graph | Soort | Aantal |
|---|---|---|
| `photos` | foto | 565.170 |
| `oat` | aanwijzende tafel | 143.317 |
| `architectural_drawings` | bouwtekening | 45.814 |
| `minuutplans` | minuutplan | 15.686 |
| `old_prints_and_drawings` | prent of oude tekening | 5.229 |
| `verzamelplans` | verzamelplan | 1.295 |

Bij minuutplans, OAT en verzamelplans is `plaats` de kadastrale gemeente van 1811-1832 (bijvoorbeeld "Beugen en Rijkevoort") en `provincie` de provincie: bruikbaar voor zoeken door de tijd.

1. Dataset `rce/afbeeldingen-elastic`.
2. Saved query met `afbeeldingen/construct/afbeeldingen.rq` op `rce/afbeeldingen`, query-job naar `rce/afbeeldingen-elastic`. Controle: 776.511 subjects met `afbeeldingen-elastic:soort`. Duurt de job te lang, splits hem dan per graph (de `VALUES ?g`-lijst bovenaan inkorten).
3. Service: zelfde `curl`, met `rce/afbeeldingen-elastic` en `C:\AI\demo\elastic\afbeeldingen\triply\elastic-service.json`. De service heet `Afbeeldingen`.

Velden: soort, titel, omschrijving, datum, jaar, maker, plaats, adres, woonplaats, postcode, provincie, onderwerp en onderwerpUri (beeldbanktermen), rijksmonumentnummer, thumbnail, beeld, url, licentie, collectie, inventarisnummer, beeldbankUuid, priref.

## Via de API

Zo zijn dataset, saved query en query-job van de bibliotheek aangemaakt (1 december 2026). Het token staat alleen in `$env:TRIPLY_TOKEN`. Schrijf de JSON-body naar een tijdelijk bestand en stuur het mee met `--data-binary "@bestand"`.

| Wat | Aanroep | Body |
|---|---|---|
| Dataset | `POST /datasets/rce` | `name`, `displayName`, `accessLevel` (`public`), `description`, `license` |
| Saved query | `POST /queries/rce` | `name`, `displayName`, `description`, `dataset` (het **id** van de brondataset, uit `GET /datasets/rce/bibliotheek`), `accessLevel`, `serviceConfig: {configuredAs: "serviceType", type: "speedy"}`, `requestConfig: {payload: {query: "<tekst>"}}`, `renderConfig: {output: "Table"}`, `variables: []` |
| Query-job | `POST /pipelines/rce` | `version: 0.2`, `queries: [{name: "rce/<query>", version: 1}]`, `sourceDataset`, `targetDataset`, `targetGraphName` (**verplicht**, een IRI) |
| Voortgang | `GET /pipelines/rce/<id>` | `status`: `pending`, `running`, `finished`, `error` of `cancelled`; `progress` |

## Alternatief: alles in één Flow

De queries zijn korter dan 10.000 tekens, dus ze passen inline in een Flow. Een Flow met een taak *Construct query* (inline of saved query) en daarna *(Re)create service* (met de inhoud van `elastic-service.json` als templates) doet stap 2 en 3 in één keer. Ook dan geldt: eerst de graph leegmaken bij opnieuw draaien.

## Opnieuw testen

```bash
# AKB
python -I akb/scripts/test_construct.py 550017091 550000003
node akb/scripts/lokaal-elastic.mjs
# bibliotheek en afbeeldingen
node gereedschap/maak-service.mjs bibliotheek
python -I gereedschap/test_construct.py bibliotheek rce/bibliotheek <subject-URI> [...]
node gereedschap/lokaal-elastic.mjs bibliotheek
```

`test_construct.py` draait de query live op een steekproef en schrijft de documenten naar `uit/`. `lokaal-elastic.mjs` start een Elasticsearch-container (Docker Desktop moet draaien), laadt de templates zoals Triply ze krijgt en controleert types en zoekvragen.

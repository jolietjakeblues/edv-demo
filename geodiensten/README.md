# RCE-geodiensten voor de EDV-demo

Inventaris van alle kaartlagen op `https://services.rce.geovoorziening.nl` (GeoServer van de RCE), gemaakt op 23 november 2026.
De volledige lijst staat in [inventaris.csv](inventaris.csv) (puntkomma-gescheiden, UTF-8): per laag de groep, de workspace, de titel,
of er een WFS is, of de laag afgeschermd is, het aantal treffers op de demoplekken, een voorbeeldwaarde bij de kerk van Elst, de
omvang (bbox in WGS84) en de beschrijving.

## In getallen

| | Aantal |
|---|---|
| Workspaces | 42 |
| Kaartlagen (WMS) | 499 |
| Waarvan ook als WFS (objecten met eigenschappen) | 350 |
| Afgeschermd (HTTP 401) | 8 WFS-lagen (maritiem archief in `ms`, `landschapsatlas_edit`) en 1 WMS-laag |
| Kaartlagen met iets op het punt van de kerk van Elst | 74 (69 via WFS, 5 via WMS) |
| Op de andere demoplekken | Valkhof 92, Delft 88, Kinderdijk 88, Hindeloopen 94, Valkenburg 75, Schokland 95, Hazendonk 82 |
| WCS | niet openbaar (401) |
| WMTS (GeoWebCache) | geeft een configuratiefout |

Alle lagen hebben CORS `*`. De website kan ze dus rechtstreeks aanroepen, zonder proxy.

## Zo vraag je een plek op

**WFS (350 lagen):** `GetFeature` met een kleine `bbox` rond het punt, `srsName=EPSG:4326` (de server rekent om vanuit RD) en
`outputFormat=application/json`:

```text
https://services.rce.geovoorziening.nl/{workspace}/ows?service=WFS&version=2.0.0&request=GetFeature
  &typeNames={workspace}:{laag}&outputFormat=application/json&srsName=EPSG:4326&count=25
  &bbox={lon-d},{lat-d},{lon+d},{lat+d},EPSG:4326
```

**Let op:** de bbox-filter geeft ook vlakken terug die het punt niet bevatten (de omhullende raakt de bbox). Bij vlakken moet de
website zelf toetsen of het punt erin ligt (punt-in-vlak, met gaten). Zonder die toets zei de paleogeografische kaart dat Elst in
1850 "buitenwater" was; met de toets is het "bedijkte kwelders en riviervlakten". Geeft `{workspace}/ows` een 404, dan werkt het
algemene `/ows`.

**WMS (149 lagen zonder WFS, vooral rasters):** `GetFeatureInfo` met `info_format=application/json`. De parameter `styles=` is
verplicht (leeg mag), anders volgt een foutmelding.

## Wat bruikbaar is voor de demo

| Groep | Workspaces | Wat het de demo geeft |
|---|---|---|
| **Door de tijd** | `paleogeografischekaarten` (landschap in 9000, 5500, 3850, 2750, 1500, 500 en 250 v.Chr., 100, 800, 1250, 1500, 1850 en 2000 n.Chr.), `verstedelijking` (Nederland rond 1575 naar Jacob van Deventer, rond 1650 naar Blaeu, groeikaart van de steden), `landschappenT0123`, `histland` (verandering 1850-2000), `misc` (Bonnebladen-index, minuutplannen), `mip` (gemeenten van 1983 met MIP-beschrijving), `landschapsatlas` (historische spoor- en tramwegen, Waterstaatskaart), `Atlas_wederopbouw` (1930, 1970, 2010), `IJsselmeer`, `machu_historic` | een tijdschuif op het punt: wat lag hier in elke periode, en welke historische kaart toont het |
| **Erfgoed** | `rce` (rijksmonumenten als punt en vlak, stads- en dorpsgezichten, werelderfgoed), `UNESCO_Werelderfgoed` (monitoring 2013-2025), `kloosterkaart`, `gebedshuizen`, `liniesenstellingen`, `dijken`, `veenontginningen`, `wederopbouwgebieden`, `wederopbouwmonumenten`, `aardkundig_erfgoed`, `cultgis`, `landschapsatlas` | het officiële register naast de linked data, en structuren die geen monument zijn (dijken, linies, kloosters) |
| **Archeologie** | `archeoregios`, `landschappenkaart`, `ikaw`, `arch_verwachting_maasdal`, `verwachtingskaart_uiterwaarden`, `afgedekt_pleistoceen`, `toppleistoceen`, `fysieke_staat_archeologie`, `verstoringsbronnen`, `waardekaartveelvoud` (gemeentelijke archeologische kaarten), `prospectie`, `Noordzee_arch_onderz_potentieel`, `ms` | bij een vindplaats: regio, landschap, verwachting, gemeentelijke beleidskaart |
| Caribisch Nederland | `saba_statia` | buiten de demo |
| Test of bewerking | `geocat_test`, `landschapsatlas_edit` | niet gebruiken |

## Elst, als voorbeeld

Op het punt van de kerk van Elst geven 74 lagen iets terug. Een greep:

| Laag | Wat er staat |
|---|---|
| paleogeografie, 9000 v.Chr. tot 2000 | riviervlakte (9000 en 5500 v.Chr.), veen (3850 v.Chr.), kwelders en riviervlakten (1500 v.Chr. tot 800 n.Chr.), bedijkt (1250 en 1850), stedelijk gebied (2000) |
| NL rond 1575 en 1650 | ingedijkt overstromingsgebied; stroomrug- en komontginningen |
| historische tramwegen | tramlijn Elst (rijksweg) - Elst (RK kerk), geopend 1 mei 1910, personenvervoer gestaakt 1 augustus 1914 |
| MIP | gemeente Elst (1983), beschrijving als PDF |
| werelderfgoed | Neder-Germaanse Limes, zone Elst-Grote Kerk, 25,26% overbouwd (2013-2025) |
| Bonnebladen-index | blad 511 Elst, edities 1871, 1890, 1900, 1907, 1920, 1931 |
| minuutplannen | MIN05055I02 (Elst, sectie I, blad 02), met link naar de beeldbank |
| CultGIS, landschapskarakterisering | regio Over-Betuwe, Ooijpolder en Millingerwaard; Over-Betuwe en Liemers, met PDF |
| gemeentelijke archeologische kaarten | Overbetuwe, archeologische vindplaatsen- en verwachtingskaart (2018) |
| archeoregio, landschappenkaart | Utrechts-Gelders rivierengebied; Rijn-Maasdelta, overstromingsvlakte |

## Fout in de bron (te melden)

**Waterlopen per jaar geven alle jaren** (gevonden op 1 december 2026). Elke laag
`paleogeografischekaarten:paleogeografie_waterlopen_<jaar>` (13 lagen, 9000 v.Chr. tot 2000) geeft via WFS dezelfde 12
objecten terug, één per jaar (`jaar` = 1500nc, 1850nc, ..., 1250nc), samen 26 MB per aanroep. Het jaar in de laagnaam
filtert dus niet. Gevolg: elke WFS-aanroep haalt de hele landelijke kaart op, en een paar tegelijk laten de server andere
aanroepen met HTTP 400 weigeren. Dat verklaart ook de identieke voorbeeldwaarde (`jaar: 1500nc`) bij alle waterlopenlagen in
[inventaris.csv](inventaris.csv). De demopagina (`C:\AI\demo\site`) filtert zelf op jaar en valt terug op WMS GetFeatureInfo.

## Opnieuw meten

De scripts staan in [scripts/](scripts/) en werken in de map waar ze draaien:

```bash
python scripts/maak_lagen.py                    # GetCapabilities van WMS en WFS -> lagen.json
python scripts/punt.py Elst 51.9197 5.8483      # alle WFS-lagen, met punt-in-vlak -> punt_Elst.json
python scripts/gfi.py Elst 51.9197 5.8483       # alle lagen zonder WFS, via GetFeatureInfo -> gfi_Elst.json
python scripts/inventaris.py                    # inventaris.csv uit lagen.json en alle punt_*/gfi_*-bestanden
```

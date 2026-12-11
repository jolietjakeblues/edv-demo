# EDV-demo: de demopagina

Kale demopagina voor de stuurgroep van 17 december 2026: zo zou de voorkant van de Erfgoed Data Voorziening (EDV) kunnen werken, op de data in de Linked Data Voorziening (LDV). Sinds 5 december levert de demo de data ook zonder de pagina: downloads (CSV, GeoJSON), een OGC-API (`/ogc`) en één API per plek (`/api/plek`); GeoPackage niet. Sinds 7 december: vaste verwijzingen (handle, monumentenregister, kennisbank), zoeken op adres en het complex op het overzicht. De demo is **intern**: voor de architecten en de projectmanager (besluit van de gebruiker, 1 december). Daarom mag de interne Rijkscollectie erin. Hij doorzoekt met één vraag alle Elastic-services van de LDV,
toont per rijksmonument wat de bronnen weten, en laat in het paneel **API-verkeer** elke aanroep zien: methode, URL, query
of body, status, duur, aantal treffers, het ruwe antwoord en "kopieer als curl". De website slaat zelf niets op. Alle aangeroepen diensten staan CORS toe; alleen de interne Rijkscollectie en de PDF's van DANS lopen via proxyroutes van de eigen server (zie hieronder).

Starten (lokaal): `node C:\AI\demo\site\server.mjs` en open http://127.0.0.1:4180. In de Claude-app heet de configuratie `edv-demo`.

## Schermen

| Scherm | Adres | Wat het aanroept |
|---|---|---|
| Zoeken | `#zoek=tempels Elst`, `#zoek=Grote Molenstraat 2 Elst` | een adres: de Locatieserver van PDOK en het BAG-verblijfsobject in Erfgoed-ceo (zie "Zoeken op adres"); verder acht bronnen tegelijk (acht Elastic-services, waaronder sinds 2 december de beeldbank; de muurschilderingen via SPARQL zijn op 10 december uitgezet): Erfgoed-ceo, Monumenten in Nederland, AKB, Bibliotheek, Boneinfo, Radar en de Rijkscollectie (via de proxy); treffers met geometrie op de kaart |
| Object | `#rm=14948` | gemeente door de tijd (zie hieronder), register (SPARQL `rce/cho`, formeel standpunt), vaste verwijzingen (handle met controle bij de handle-dienst, monumentenregister, kennisbank), het complex waar het monument bij hoort (Erfgoed-ceo), beeldbank (SPARQL `rce/afbeeldingen`), bibliotheek en Monumenten in Nederland (Elastic, op rijksmonumentnummer), in de buurt (Elastic `geo_shape`, ± 250 m), 27 gekozen kaartlagen (WFS met punt-in-vlak), minuutplan-keten (WFS → `rce/afbeeldingen`), van CEO naar één document (SPARQL `rce/cho` naast Erfgoed-ceo en Erfgoed-sdo-nl5), en op verzoek alle 497 kaartlagen |
| Plek | `#plek=51.98298,5.33735`, of met een adres als kop: `#plek=<breedte>,<lengte>,<adres>` | alles rond een punt zonder eigen object: gemeente door de tijd, beschermd gebied, in de buurt (ook op de kaart: rijksmonumenten, archeologie, vondsten), kaartlagen, oude kaarten; geopend vanuit een treffer met alleen een ligging, of met een klik op de kaart |
| API | `#api` | de data zonder de pagina: het eigen OGC-adres (`/ogc`, zie "Downloads en OGC-API"), de lagen met hun aantallen, voorbeelden, de API `/api/plek` met een proef (zie "Wat speelt er op deze plek"), en waar de downloadknoppen staan |
| SPARQL | `#sparql`, `#sparql=oeuvre:Dudok` | vijf klare vragen aan de kennisgraaf die de zoekdienst niet kan beantwoorden (zie "Vragen aan de kennisgraaf"): SPARQL op `rce/cho`, en bij de vijfde vraag ook één telling in Erfgoed-ceo |
| Hulp | `#hulp` | uitleg van alle schermen, de zoeksyntax en het paneel API-verkeer |
| Schaal | `#schaal` | live tellingen: totalen van de Elastic-services, rijksmonumenten en zaakkoppelingen in `rce/cho` |
| Datacontrole | `#controle`, `#status`, `#kwaliteit`, `#aanwas`, `#velden` | diensten en pipelines, datasets en bekende fouten, de dagelijkse aanwas van `rce/cho`, en de datadictionary: klassen en velden per dataset (zie "Datacontrole") |

Tijdschuif op het objectscherm: de paleogeografische kaarten (9000 v.Chr. tot 2000) als WMS over de kaart.

**Een object kiezen** (na de vraag "waarom is onder Object alleen Elst?", 2 december): het menu "Object" gaat naar het laatst geopende object (onthouden in `sessionStorage`; eerst de kerk van Elst). Bovenaan elk objectscherm staat een keuzebalk: een rijksmonumentnummer, een van de vijftien voorbeelden, of een klik op de kaart (popup "alles over deze plek"). Elke zoektreffer met een ligging maar zonder monumentnummer heeft een link naar het objectscherm van die plek; ook de popups op de zoekkaart. Elk scherm heeft bovenaan een korte uitleg met een link naar `#hulp`.

## Kaart links op een breed scherm (7 december)

Aanleiding: de review van Huib van Alphen ("de kaart is een smalle strook over de hele breedte, ik mis het
overzicht"). De kaart was 300 px hoog (zoekscherm) of 360 px (overzicht) over de volle breedte: op een scherm van
1920 breed een strook van ongeveer 5:1.

- **Breed genoeg**: de kaart staat links, vast in beeld en zo hoog als het scherm; de rest schuift rechts. Dat geldt
  voor het zoekscherm en het overzicht (monument, plek, vindplaats). Op het overzicht staan de landschapsschuif en de
  oude kaarten onder de kaart in dezelfde kolom. Het muiswiel zoomt de kaart.
- **Niet breed genoeg** (of het lege zoekscherm, zonder kaart): de oude opbouw, kaart tussen de zoekbalk en de
  treffers. De kaart is daar hoger dan eerst: 44% van de schermhoogte, minstens 340 en hoogstens 520 px. Het
  muiswiel schuift de pagina.
- **De grens** is de ruimte naast het paneel API-verkeer: 1100 px. Met het paneel aan is dat een venster vanaf
  ongeveer 1520 px breed, met het paneel uit vanaf ongeveer 1140 px. Op een beamer van 1280 breed staat de kaart dus
  links zodra het vinkje API-verkeer uit staat.
- **Hoe**: de sjablonen `t-zoek` en `t-object` hebben een omhulsel `.splits`; `main` is een container
  (`container: scherm / size`) en de regels staan in `style.css` onder "Kaart links" (`@container scherm`). De kaart
  zit in `.kaartvak`, dat `position: sticky` krijgt. In `maakKaart` (`app.js`) volgt een `ResizeObserver` de maat van
  de kaart: Leaflet merkt zelf alleen het venster op, niet het paneel of de indeling.
- **Nagelopen** op 1920 × 1080 en 1280 × 720, met en zonder paneel: tempels Elst, stadsgezicht Dordrecht, Grote
  Molenstraat 2 Elst, Maastricht, rijksmonument 14948, een plek en een vindplaats. Met het paneel aan staan er op
  1920 breed twee bronkolommen naast de kaart, met het paneel uit drie. Niet nagelopen: de andere voorbeelden, en
  andere browsers dan die van de Claude-app (Chromium).

## Eén route: zoek, kies, overzicht (2 december)

Aanleiding: zes menuknoppen (Zoeken, Object, Dossier, Voorbeelden, Schaal, Hulp) waren niet uit te leggen. Nu is er één route, met een stappenbalk bovenaan elk scherm:

1. **Zoek**: typ een naam of plaats (bijvoorbeeld "Maastricht").
2. **Kies een treffer**: elke treffer met een monumentnummer of een ligging heeft een knop **Bekijk overzicht**. In de kolom Kennisregistratie staan rijksmonumenten bovenaan (`voorkeur` in `bronnen.js`).
3. **Overzicht**: één pagina per monument of plek, met de kaart, het register, de beeldbank, de Rijkscollectie, rapporten/boeken/passages (het dossier, ingebed, met "via welke sleutel"), gemeente door de tijd, beschermd gebied, in de buurt en de kaartlagen.

- Menu: Zoeken, Voorbeelden, Hulp, **Datacontrole** (diensten, datakwaliteit, data-aanwas en datadictionary, zie hieronder), en rechts **Object** (het laatst geopende overzicht; eerst de kerk van Elst). De schaal staat onderaan de hulppagina.
- Het losse dossier (`#dossier=<naam>`) blijft voor plekken die geen rijksmonument zijn (De Groote Scheere); is de beste treffer een rijksmonument, dan gaat de pagina door naar het overzicht van dat monument.
- **Rijkscollectie op het overzicht**: een eigen blok, gezocht op naam (de Rijkscollectie hangt niet aan een monument). De zoekvraag komt uit `voorbeelden.json` (veld `rk`), anders de naam en plaats van het monument, anders de laatste zoekvraag; ze staat in een invulveld en is aan te passen. Nieuwe Kerk Delft: 13 werken.
- **Kaart: één laag tegelijk.** De landschapsschuif en een oude kaart sluiten elkaar uit (twee kaarten over elkaar leest niemand). De zeekaarten van de GeoServer verschijnen alleen in hun eigen gebied; een egaal proefbeeld telt niet als kaart.
- **Zoeken op naam in het overzicht** eist de plaats of gemeente van het object, en alleen in het plaatsveld van de bron ("Elst" is ook een achternaam; een "Grote Kerk" zonder ligging kan overal staan).
- **Een getal is een nummer.** Bestaat de zoekvraag alleen uit cijfers, dan zoekt elke bron precies in zijn nummervelden (`nummers` in `bronnen.js`: rijksmonumentnummer; bij de AKB ook zaaknummer, AKB-nummer, onderzoeksmelding- en Archisnummer; bij de bibliotheek ook het catalogusnummer; bij BoneInfo en RADAR het waarnemingsnummer), niet in adressen of teksten. "1234" gaf eerst 59 objecten met huisnummer of perceel 1234; nu alleen rijksmonument 1234 (Amsterdam). Boven de kolommen staat dat het als nummer is gelezen, met een knop naar het overzicht van dat rijksmonument en een link om toch als tekst te zoeken (`"1234"`).
- **Dode links hersteld (te regelen in het LDV-beheer):** de IRI's van AKB (`…/akb/id/<nummer>`), BoneInfo (`…/archeozoologie/id/…`) en RADAR (`…/archeobotanie/id/…`) geven op de site een 404 ("Dataset 'id' does not exist"). Nagemeten op 2 december: voor AKB bestaat de doorverwijsregel wél (`…/akb/id/` → `akb/akb`) en de redirect-API volgt hem (`/redirect?iri=…` geeft 302 naar de browser van `akb/akb`). Maar de webserver stuurt het adres niet door naar die API: `akb` is ook de naam van een account, dus `/akb/id/…` wordt gelezen als account `akb`, dataset `id`. Bij `cho-kennis` gaat het goed omdat er geen account met die naam is. Voor BoneInfo en RADAR bestaat er geen regel, en ook daar is het eerste padsegment een accountnaam (`archeozoologie`, `archeobotanie`). Nodig: op de webserver de paden `/akb/id/`, `/archeozoologie/id/` en `/archeobotanie/id/` doorsturen naar de redirect-API, en twee regels toevoegen (naar `archeozoologie/boneinfo` en `archeobotanie/radar`). Ook de IRI's van de Rijkscollectie (`…/rce/rijkscollectie-rce/id/…`) geven 404 zonder inlog. **Hersteld door Triply op 8 december** (melding 3640): alleen de paden `/akb/id/`, `/archeozoologie/id/` en `/archeobotanie/id/` gaan nu naar de redirect-API. Nagemeten: de IRI's van alle drie geven 200 (in de browser de pagina van het record, met `Accept: text/turtle` de beschrijving), en de datasetpagina's zelf ook. De pagina linkt nog rechtstreeks naar de browser van de dataset (`…/akb/akb/browser?resource=<IRI>`); dat is hetzelfde adres als waar de IRI nu naartoe verwijst.
- Kwaliteitscontrole (lijst `front-end-kwaliteitscontrole-nl.md`), hersteld: favicon en meta description toegevoegd, een `h1` op elk scherm, zichtbare focus, onbekend pad geeft 404 (was 500), geen `console.log`. Niet van toepassing voor een interne demo achter een inlog: sitemap, canonical, social preview (de pagina staat op `noindex`). Nog niet gedaan: testen op telefoon en tablet, en volledig met het toetsenbord.

## Vragen aan de kennisgraaf (`vragen.js`, `#sparql`, 7 december)

Aanleiding: de pitch noemt SPARQL als datadienst, en de demo gebruikte SPARQL alleen achter de schermen. Dit scherm
laat zien wat SPARQL kan en de zoekdienst niet: een verband volgen en erover tellen. Het voorbeeld is de architect.

- **Waarom de zoekdienst dit niet kan**: het document in `Erfgoed-ceo` heeft geen architect, geen datering en geen
  stijl. Een architect is daar alleen een woord in de omschrijving. In `rce/cho` is hij een gegeven, drie stappen van
  het monument: monument → `ceo:heeftGebeurtenis` → `ceo:heeftActorEnRol` → `ceo:heeftActor`, met de rol
  "architect / bouwkundige / constructeur" (`ceo:heeftRol`).
- **Vijf klare vragen**, elk een knop; een klik stelt de vraag. Bij de demo hoeft niemand een query te typen.

| Nr. | Vraag | Adres | Uitkomst op 7 december |
|---|---|---|---|
| 1 | Bij hoeveel rijksmonumenten staat de architect als gegeven? | `#sparql` of `#sparql=dekking` | 63.133 rijksmonumenten, 5.591 met een architect (8,9%), 6.443 koppelingen; 1,5 s |
| 2 | Welke architect heeft de meeste rijksmonumenten op zijn naam? | `#sparql=meeste` | J.F. Metzelaar 81, Kropholler 70, Dudok 62, Bureau Stellingbouw 59; 2,0 s |
| 3 | Welke rijksmonumenten zijn van Dudok? | `#sparql=oeuvre:Dudok` | 64 monumenten (36 in Eindhoven: het Witte Dorp), met de kaart; 0,4 s |
| 4 | Onder welke schrijfwijzen staat Cuypers geregistreerd? | `#sparql=schrijfwijzen:Cuypers` | 14 schrijfwijzen; 0,2 s |
| 5 | Cuypers als gegeven of als woord: wat vindt de zoekdienst? | `#sparql=woord:Cuypers` | 81 rijksmonumenten als gegeven, 366 met het woord in de zoekdienst |

- **De naam** is bij vraag 3, 4 en 5 aan te passen (invulveld, of een van de namen eronder); elk woord moet in de naam
  van de actor staan. Een naam in de lijst van vraag 2 of 4 is een link naar de monumenten van die naam.
- **De query** staat onder de uitklap "Bekijk de SPARQL-vraag". Hij is aan te passen en uit te voeren; een aangepaste
  query geeft de tabel (en de kaart, als er een kolom `wkt` is) zonder de uitleg. Alleen SELECT en ASK. Time-out: 30 s.
- **De uitkomst**: een zin of tegels, de kaart (kolom `wkt`), de tabel (tot 500 rijen) en downloads (CSV, en GeoJSON
  bij een ligging). Een rijksmonumentnummer is een link naar het overzicht. Elke vraag staat in het paneel
  API-verkeer, met de curl-opdracht.
- **Alleen formeel standpunt**, en alleen objecten met de juridische status "rijksmonument" (zelfde regel als
  `SPARQL_IS_RM`).
- **Twee graphs**: het monument, de gebeurtenis en de koppeling staan in `instanties-rce`; welke actor het is en in
  welke rol (als begrip) staat in de graph `actorenrol`. In `instanties-rce` staan actor en rol alleen als tekst.
  Een vraag die de rol als begrip binnen `instanties-rce` zoekt, geeft niets.
- **Geen eigen SPARQL-adres**: de vragen gaan naar de SPARQL-ingang van de LDV
  (`api.linkeddata.cultureelerfgoed.nl/datasets/rce/cho/sparql`). De demo slaat niets op, dus een eigen `/sparql` zou
  alleen een doorgeefluik zijn.

Wat het scherm ook laat zien (datakwaliteit):

- De architect is bij ongeveer één op de elf rijksmonumenten vastgelegd. Het antwoord is dus "wat is vastgelegd",
  niet "alles wat een architect bouwde". Dat staat op het scherm.
- De namen zijn niet genormaliseerd: elke schrijfwijze is een eigen begrip ("Cuypers, P.J.H.", "Cuypers, dr. P.J.H.",
  "Cuypers, P.J.H"). Een achternaam kan ook van meer personen zijn.
- Het woord in de zoekdienst telt iets anders dan het gegeven: het kan ook een straatnaam of een vergelijking zijn.

Getest op 7 december (lokaal): de vijf vragen, een naam uit de lijst (Metzelaar, J.F.: 81, waarvan 58 in Veenhuizen),
een getypte naam (Berlage: 23), een naam die niet bestaat, een aangepaste SELECT, een ASK en een foute query (melding,
geen fout in de pagina). Niet getest: in de Worker, en het bouwjaar erbij (de datering loopt via een periodebegrip).

## Vaste verwijzingen: handle, monumentenregister, kennisbank (`verwijzingen.js`, 7 december)

Naast de link naar het object in de LDV staan nu de vaste adressen buiten de LDV. De regels staan op één plek,
`verwijzingen.js` (zonder imports), voor de pagina (via `bronnen.js`) en voor de OGC-API (`ogc.js`).

| Soort object | Verwijzing | Adres | Gemaakt van |
|---|---|---|---|
| Rijksmonument | handle | `https://hdl.handle.net/21.12144/<nummer>` | het cultuurhistorisch objectnummer (het laatste deel van de URI in `rce/cho`) |
| Rijksmonument | monumentenregister | `https://monumentenregister.cultureelerfgoed.nl/monumenten/<nummer>` | het rijksmonumentnummer |
| Rijksmonument | kennisbank | `https://kennis.cultureelerfgoed.nl/index.php/Monumenten/<nummer>` | het rijksmonumentnummer |
| Complex | kennisbank | `https://kennis.cultureelerfgoed.nl/index.php/Complexen/<nummer>` | het complexnummer |
| Complex | monumentenregister | `https://monumentenregister.cultureelerfgoed.nl/complexen/<nummer>` | het complexnummer (hetzelfde adres als `seeAlso` in de zoekprojectie) |
| Gezicht | kennisbank | `https://kennis.cultureelerfgoed.nl/index.php/Gezicht/<nummer>` | het gezichtsnummer |
| Werelderfgoed | kennisbank | `https://kennis.cultureelerfgoed.nl/index.php/Thema/Werelderfgoed` | vast: één themapagina voor al het werelderfgoed, ook de bufferzones |

Voorbeeld, de kerk van Elst (rijksmonument 14948, object 59284): handle `21.12144/59284`, register en kennisbank
`…/14948`. Let op het verschil: de handle heeft het objectnummer, de andere twee het rijksmonumentnummer. Bij een
complex toont de zoekkolom het objectnummer ("nr. 62473"), terwijl de links het complexnummer gebruiken (511109).

- **Waar**: op het overzicht onder de kop ("Vaste verwijzingen"), bij elke treffer in de zoekkolom Kennisregistratie
  (rijksmonument, complex, gezicht, werelderfgoed), in de lijst "Wat hoort erbij", boven de kolommen bij een gezicht of
  werelderfgoed (`#zoek=gezicht:1558`), en in `/api/plek` per object (`handle`, `monumentenregister`, `kennisbank`,
  naast `uri`).
- **In de OGC-API**: elk object in de lagen rijksmonumenten, gezichten en werelderfgoed heeft de adressen als
  eigenschap (`handle`, `monumentenregister`, `kennisbank`, direct na `uri`) en als link met `rel: related`. Complexen
  zijn geen laag (geen geometrie). De archeologische lagen hebben geen van deze verwijzingen.
- **Een rijksmonument alleen bij de juridische status "rijksmonument"**: zonder die status geeft het register 404
  (nagemeten: 515288).
- De adressen staan niet in `rce/cho`; de pagina maakt ze van de nummers.
- **De handles bestaan (nagemeten op 7 december).** `hdl.handle.net/21.12144/59284` gaat met een 302 naar
  `monumentenregister.cultureelerfgoed.nl/monumenten/14948`. Steekproef bij de handle-dienst: 200 rijksmonumenten met
  de juridische status "rijksmonument", alle 200 hebben een handle en elke handle verwijst naar het register op het
  eigen rijksmonumentnummer. De handle-dienst geeft als tijdstip van de handles 3 tot en met 7 december; eerder op
  7 december gaf Elst nog een 404. Geen handle (404) hebben: objecten van de klasse Rijksmonument zonder die status
  (60 van 60), complexen (30 van 30), gezichten (30 van 30), werelderfgoed (18 van 18) en archeologische
  onderzoeksgebieden (30 van 30). Dat past bij de regel in `verwijzingen.js`: de demo toont de handle alleen bij een
  rijksmonument met die status. Het voorvoegsel 21.12144 is van SURF.
- **Controle op het overzicht** (`controleerHandle` in `app.js`): de pagina vraagt de handle-dienst of de handle bestaat
  (`https://hdl.handle.net/api/handles/21.12144/<nummer>`, mag vanuit de browser) en zet het antwoord achter de handle:
  rood "bestaat nog niet bij hdl.handle.net" (de dienst geeft 404), of groen "bestaat: verwijst naar …" met het adres
  waar de handle heen gaat. De vraag staat in het paneel API-verkeer als soort "Handle"; een 404 staat daar als
  "mislukt". Voor de Worker staat `hdl.handle.net`
  sinds versie 0.4.0 in `connect-src` van de Content-Security-Policy (`worker/worker.js`); daarvoor hield de browser
  de vraag online tegen en stond er "nu niet te controleren". Getest op 7 december met Elst, lokaal en in de lokale
  Worker, toen de handle nog niet bestond: rood. Later op 7 december lokaal getest met de Grote Kerk in Dordrecht
  (`#rm=13417`): groen, "handle 21.12144/57156 (bestaat: verwijst naar
  https://monumentenregister.cultureelerfgoed.nl/monumenten/13417)". De groene uitkomst is niet in de Worker getest.
  Alleen op het overzicht (één vraag), niet per zoektreffer.
- Het register antwoordt 200 (monumenten 1234 en 14948, complexen 511109 en 332530). De kennisbank geeft aan een
  script een controlepagina; die adressen zijn niet nagelopen.
- Getest op 7 december: `/ogc/collections/rijksmonumenten/items/14948` (drie adressen), gezicht 1558 (Bourtange) en een
  werelderfgoed in de OGC-API, `#zoek=Vinkenduin` (twee complexen), `#zoek=gezicht:1558` en `#zoek=werelderfgoed:899`.
- Niet in de CSV- en GeoJSON-downloads van de pagina.

## Zoeken op adres (`adres.js`, 7 december)

Wie een straat met een huisnummer typt, krijgt het rijksmonument op dat adres, of anders het overzicht van de plek.
Twee stappen, in één module zonder DOM (de pagina en `/api/plek` gebruiken dezelfde):

| Stap | Aanroep | Wat |
|---|---|---|
| 1 | Locatieserver van PDOK (`api.pdok.nl/bzk/locatieserver/search/v3_1/free`, `fq=type:adres`) | het adres, het punt (WGS84) en het BAG-verblijfsobject (`adresseerbaarobject_id`) |
| 2 | Elastic `Erfgoed-ceo`, `verblijfsobjectIdentificatie` = dat verblijfsobject, met de juridische status "rijksmonument" | de rijksmonumenten op het adres |

- **Zoekscherm**: lijkt de vraag op een adres (`lijktAdres`: letters en dan een huisnummer, of een postcode met een
  huisnummer), dan staat boven de treffers een vak "Dit is ook een adres", met per monument een knop naar het overzicht
  en een link "alles rond dit adres". Staat er geen monument: "Bekijk wat er op deze plek speelt" (het plekscherm,
  met het adres als kop: `#plek=<breedte>,<lengte>,<adres>`). De kolommen zoeken gewoon op de woorden.
- **Overzicht**: in de keuzebalk het veld "of een adres". Eén adres met één monument gaat meteen naar dat overzicht,
  één adres zonder monument naar de plek; bij meer adressen of meer monumenten naar het zoekscherm met de keuzes.
- **API**: `/api/plek?adres=Grote Molenstraat 2 Elst`. Met een monument op het adres is dat het uitgangspunt, anders
  het punt van het adres met een straal van 50 m. In `vraag` staat hoe het adres gelezen is (`gelezenAls`, `ligging`,
  `verblijfsobject`, `rijksmonumentnummers`, `uitgangspunt`). Geen adres gevonden geeft 404, PDOK onbereikbaar 502.
  Het scherm API kiest zelf `adres=` als de proefvraag op een adres lijkt.
- **Een adres telt alleen** als de straat (of de postcode) en het huisnummer in de vraag staan: de Locatieserver geeft
  anders altijd iets terug ("Plan Molenaarsgraaf 2010" lijkt op een adres en geeft geen vak). Staat de plaats in de
  vraag, dan alleen die plaats; staat het huisnummer er precies zo ("10", niet "10a"), dan alleen dat adres. Zonder
  plaats ("Dorpsstraat 1") komen er tot drie adressen als keuze.
- **Dekking**: 58.162 van de 63.098 rijksmonumenten in de zoekdienst hebben een BAG-verblijfsobject. Een monument
  zonder (een brug, een grenspaal) wordt zo niet gevonden; dan helpt "alles rond dit adres".
- In het paneel API-verkeer: soort "PDOK". PDOK staat aanroepen vanuit de browser toe en staat al in de
  Content-Security-Policy van de Worker.

Getest op 7 december: "Grote Molenstraat 2 Elst" en "6661DJ 2" (twee monumenten: kerktoren 14947 en kerk 14948),
"Lange Geldersekade 2 Dordrecht" (13417, Grote Kerk; vanuit de keuzebalk direct naar het overzicht), "Markt 87 Delft"
(11901), "Keizerstraat 35 Utrecht" (36188), "Dorpsstraat 10 Elst" (geen monument, plekscherm met het adres als kop),
`/api/plek?adres=…` voor Elst (18 objecten) en de Dorpsstraat (0,5 s, 17 aanroepen), en een adres dat niet bestaat (404).

## Complex op het overzicht (`blokComplex` in `app.js`, 7 december)

Hoort een rijksmonument bij een complex, dan staat dat op het overzicht. De zoekdienst kent per complex zijn
monumenten (`heeftRijksmonument`) en het hoofdobject (`heeftHoofdobject`), en per monument het complex
(`isOnderdeelVanComplex`).

- **Onder de kop**: "Hoort bij complex: Vinkenduin (complexnummer 511109), als hoofdobject, 4 monumenten", met de
  links naar de LDV, het monumentenregister en de kennisbank (zie "Vaste verwijzingen").
- **Blok "Complex: …"** (het eerste blok): de monumenten van het complex, het hoofdobject bovenaan, met functie,
  nummer en een knop naar het overzicht van elk. Meer dan tien: de rest achter een uitklap.
- **Kaart**: de andere monumenten van het complex als paarse punten, boven wat er in de buurt ligt; de knop "Toon het
  hele complex op de kaart" zoomt uit naar alle monumenten.
- Twee vragen aan Erfgoed-ceo: één per overzicht ("Hoort dit monument bij een complex?"), en alleen bij een complex
  een tweede voor de monumenten. Een monument zonder complex (Elst) krijgt geen regel en geen blok.
- Niet in `/api/plek`, en een complex heeft geen eigen overzicht (geen ligging); het staat wel als treffer in de
  zoekkolom Kennisregistratie.

Getest op 7 december: `#rm=511110` (Vinkenduin, 4 monumenten, 3 paars op de kaart) en `#rm=521052` (Complex
H. Dionijsius in Tilburg, 8 monumenten).

## Downloads en OGC-API (`download.js`, `ogc.js`, 5 december)

Aanleiding: de pitch voor de stuurgroep noemt als datadiensten onder meer exports en een OGC-API, en de demo had geen
van beide. Er wordt niets klaargezet of bewaard: elk bestand en elke kaartlaag wordt bij de vraag gemaakt.

**Downloads** (`download.js`; CSV volgens RFC 4180 met komma's en een BOM, GeoJSON in WGS84; een cel die een spreadsheet als formule zou lezen, krijgt een apostrof ervoor):

| Waar | Wat | Hoe |
|---|---|---|
| Zoekscherm, boven de kolommen | de treffers als CSV; de treffers met een ligging als GeoJSON | uit wat de kolommen tonen |
| Zoekscherm bij een gezicht of werelderfgoed | de monumenten op de kaart (tot 1.500) als CSV of GeoJSON | uit dezelfde vraag als de punten op de kaart |
| Overzicht van een monument of plek | rapporten, boeken en passages als CSV; de objecten op de plek als GeoJSON | uit het dossier (`dossier.js`) |
| Overzicht, kaartlagen | de hele kaartlaag als CSV, Shapefile of GeoJSON | een link naar de WFS van de RCE met een ander `outputFormat` |
| Paneel API-verkeer, per regel | SPARQL en Elastic: knop "download als CSV"; WFS: links CSV, Shapefile, GeoJSON | SPARQL: dezelfde vraag, het JSON-antwoord als tabel; Elastic: de treffers, één kolom per veld |

GeoPackage kan niet: de kaartdienst kent `csv`, `SHAPE-ZIP`, `application/json`, KML en DXF, geen GeoPackage, en in de
browser is het niet te maken zonder een SQLite-bibliotheek.

**OGC API Features** (`ogc.js`, adres `/ogc`): deel 1 (Core) met GeoJSON en een OpenAPI-beschrijving. Eén module zonder
DOM, gebruikt door `server.mjs` en door de Worker. Elke aanroep wordt één zoekvraag aan de Elastic-service `Erfgoed-ceo`;
het antwoord wordt omgezet naar GeoJSON.

| Adres | Wat |
|---|---|
| `/ogc` | startpagina met links |
| `/ogc/conformance`, `/ogc/api` | onderdelen van de standaard; OpenAPI 3.0 |
| `/ogc/collections`, `/ogc/collections/{laag}` | de zes lagen |
| `/ogc/collections/{laag}/items` | objecten: `limit`, `bbox`, `q` (vrije tekst), een filter per eigenschap (`gemeente`, `woonplaatsnaam`, `hoofdfunctie`, ...), en `cursor` of `offset` om te bladeren |
| `/ogc/collections/{laag}/items/{id}` | één object; bij rijksmonumenten is het id het rijksmonumentnummer |

- **Lagen en aantallen** (5 december): rijksmonumenten 63.098 (klasse Rijksmonument met de juridische status
  "rijksmonument"), gezichten 472, werelderfgoed 18, archeologische terreinen 13.025, onderzoeksgebieden 113.591,
  vondstlocaties 111.898. Complexen, vondsten en grondsporen hebben in de zoekprojectie geen geometrie en zijn geen laag.
- **Geometrie**: de eigen geometrie (`geo:asWKT`), anders de geleende (terrein: van het rijksmonument; vondstlocatie:
  van het onderzoeksgebied), dan met `geometrieGeleend: true`. Vlakken altijd als MultiPolygon, coördinaten afgekapt op
  zeven decimalen. Alleen WGS84.
- **Eigenschappen**: alle velden van het zoekdocument, met de veldnaam zonder de IRI ervoor, plus `uri` (het object in
  de linked data) en de vaste verwijzingen (`handle`, `monumentenregister`, `kennisbank`; zie "Vaste verwijzingen"). Meer waarden in één veld staan achter elkaar met " | ".
- **Bladeren**: Elastic geeft met `from`/`size` hoogstens 10.000 resultaten. Daarom sorteert elke lijst op de URI
  (`@id.keyword`) en wijst de link `next` met `cursor=<laatste URI>` naar het vervolg (`search_after`). Getest: 12
  pagina's van 1.000 onderzoeksgebieden, 12.000 verschillende objecten, in 4,4 s.
- **Per pagina**: lokaal hoogstens 1.000 objecten. In de Worker standaard 100: het omzetten van 1.000 rijksmonumenten
  (5,6 MB uit Elastic, 3,6 MB GeoJSON) kost ongeveer 50 ms rekentijd, en het gratis Workers-abonnement geeft 10 ms per
  aanroep. Met een betaald abonnement kan het omhoog: zet in `wrangler.jsonc` `"vars": { "OGC_MAX": "1000" }`.
  Een GIS merkt er weinig van: het volgt de link `next`.
- **Openbaar**: `/ogc` staat in de Worker vóór de inlog (een GIS kan niet inloggen), alleen GET, met CORS open. De rest
  van de demo blijft achter de inlog. Het is een demo: het adres verdwijnt als de Worker uit gaat.
- **In QGIS**: Laag → Laag toevoegen → WFS / OGC API - Features → Nieuw → het adres `https://<worker>/ogc`.
  Getest op 5 december met het online adres: QGIS opent de laag rijksmonumenten en haalt zelf de volgende pagina's op.
  Voor een kaart eronder: in het paneel Browser onder XYZ-tegels dubbelklikken op OpenStreetMap, en die laag onder
  de monumenten slepen. De andere vijf lagen zijn niet in QGIS geopend, wel met curl.
- **Naast de OGC API van PDOK** (zie "Oude kaarten en OGC API"): PDOK heeft de INSPIRE-set met beschermde gebieden,
  met per object een eigen versiedatum. Deze laag komt uit de zoekprojectie op de linked data (zo vers als die projectie), met alle velden van de
  zoekprojectie, ook archeologie, en met de URI van elk object.

Getest op 5 december: "tempels Elst" 27 treffers als CSV, 14 met ligging als GeoJSON; stadsgezicht Dordrecht 792
monumenten; overzicht 14948: 18 onderdelen als CSV, 16 objecten als GeoJSON; `/ogc/collections/rijksmonumenten/items/14948`
(MultiPolygon, 37 eigenschappen); kaartvak rond Elst 7 rijksmonumenten en 114 onderzoeksgebieden; kerken in Overbetuwe 21.

## Wat speelt er op deze plek: één API (`plek.js`, `plek-api.js`, `/api/plek`, 5 december)

De pitch van de EDV vraagt om "één slimme API" die zegt wat er op een plek speelt. De demo had die logica al, in het
overzicht van een monument of plek (het dossier), maar verweven met de pagina. Nu staat de logica los in `plek.js`
(`maakOverzicht`, zonder DOM) en gebruiken de pagina (`dossier.js`, alleen nog het tekenen) en de API dezelfde functie.

| Aanroep | Wat |
|---|---|
| `GET /api/plek?rm=14948` | het overzicht van een rijksmonument |
| `GET /api/plek?q=Huis de Groote Scheere` | de beste treffer op een naam in de kennisregistratie, en wat daarbij hoort |
| `GET /api/plek?lat=51.9199&lon=5.8494` | alles binnen 50 m van een punt (WGS84); `straal=1..500` voor een andere afstand |
| `GET /api/plek?adres=Grote Molenstraat 2 Elst` | het rijksmonument op een adres, of anders alles binnen 50 m van het adres (zie "Zoeken op adres") |
| `&zonder=beeld,gemeente` | de beeldbank of de gemeente door de tijd overslaan |
| `&curl=ja` | bij elke aanroep van een bron ook de curl-opdracht |
| `GET /api/plek` | uitleg van de parameters en voorbeelden |

Het antwoord (JSON):

- `titel`, `plek` (ligging, plaats, gemeente) en `sleutels` (rijksmonumentnummers, zaaknummers, naam, plaatsen);
- `objecten`: wat in de kennisregistratie bij de plek hoort, met soort, nummers, omschrijving, ligging, de URI in de
  linked data en, als het object in een laag van de OGC-API zit, het adres van dat object als GeoJSON;
- `onderdelen`: rapporten, boeken, passages, dier- en plantenresten, beelden en gemeenten, op volgorde van tijd, elk
  met `gevondenVia` (de sleutel) en `staatOokIn` (de andere bron bij een dubbel record);
- `vondstenBijOnderzoek`: per zaaknummer van een gevonden rapport het onderzoeksgebied, de rapporten, de
  vondstlocaties en de vondsten en grondsporen (wat, materiaal, aantal, periode); zie "Vondsten bij het onderzoek";
- `stappen`: hoe het overzicht gemaakt is, met per stap de uitkomst en de duur;
- `aanroepen`: elke vraag aan een bron (bron, soort, adres, status, duur, treffers);
- `over`: tijdstip, duur, wat niet meedeed, en links (dit antwoord, de OGC-API, de pagina).

Niets gevonden geeft 404 (met de stappen), een verkeerde parameter 400, een kennisregistratie die niet antwoordt 502.
Valt één van de andere bronnen uit, dan is het antwoord 200 en heeft die stap de status `fout`.

Hoe het werkt:

- **Geen opslag**: elk antwoord wordt samengesteld uit de zoekdiensten en SPARQL-ingangen van de LDV, net als de pagina.
- **Een punt** (`lat`, `lon`) is nieuw ten opzichte van de pagina: stap 1 zoekt dan alles wat binnen de straal ligt
  (ook een groot gebied dat over het punt valt, zoals werelderfgoed), en het dichtstbijzijnde object is het uitgangspunt.
  Op naam wordt alleen gezocht met de naam van dat ene object.
- **De Rijkscollectie doet niet mee**: die is intern en loopt via `/api/rk` met een token. Op de pagina (na inlog) wel.
- **Een eigen logboek per aanroep**: `api.js` houdt de aanroepen bij voor het paneel API-verkeer. Op de server zou dat
  één lijst voor iedereen zijn; daarom krijgt elke aanroep van `/api/plek` een eigen lijst (`zetLogbron` in `api.js`,
  met `AsyncLocalStorage` in `server.mjs` en de Worker; de Worker heeft daarvoor de vlag `nodejs_als` in `wrangler.jsonc`).
- **Openbaar**: `/api/plek` staat in de Worker vóór de inlog, net als `/ogc`: alleen GET, CORS open, geen secrets,
  alleen openbare bronnen. Het antwoord mag vijf minuten bewaard worden (`Cache-Control: public, max-age=300`).

Gemeten op 5 december (lokaal): rijksmonument 14948 geeft 16 objecten en 46 onderdelen uit 7 bronnen in 0,2 tot 0,5 s
met 14 aanroepen (39 kB); met `zonder=beeld,gemeente` 18 onderdelen met 9 aanroepen, dezelfde 18 als op de pagina.
"Huis de Groote Scheere": 12 objecten, 8 onderdelen, 20 aanroepen. Het punt 51.9199, 5.8494 (Elst): 20 objecten
(3 rijksmonumenten, 15 onderzoeksgebieden, 2 keer werelderfgoed: de limes), 49 onderdelen, 20 aanroepen. Zes
gelijktijdige aanroepen in `wrangler dev`: elk antwoord heeft zijn eigen aanroepen.

Online gemeten op 5 december, zonder inlog: rijksmonument 14948 in 0,7 s; rijksmonument 13417 (Grote Kerk Dordrecht)
20 objecten en 90 onderdelen uit 7 bronnen met 19 aanroepen in 0,4 s (73 kB); een punt in de binnenstad van Dordrecht
(`lat=51.8143&lon=4.6583&straal=25`) 13 objecten, waaronder het beschermd gezicht. `/api/rk` blijft 401 en `/plek.js`
gaat naar de inlog.

Bekende punten:

- **Rekentijd in de Worker**: een antwoord kost lokaal ruwweg 30 tot 50 ms rekentijd (grof gemeten, Windows telt in
  stappen van 16 ms); het gratis Workers-abonnement geeft 10 ms per aanroep. Online (5 december) gaven twaalf
  aanroepen achter elkaar allemaal 200; met veel verkeer tegelijk is het niet getest. Geeft de Worker een fout over
  rekentijd (Cloudflare-fout 1102), dan helpt een betaald abonnement of `zonder=beeld,gemeente`.
- **Grote antwoorden**: een plek met lange omschrijvingen is groot ("Dom Utrecht": 215 kB).
- **Geen geometrie in het antwoord**: alleen de ligging als punt; het vlak staat achter de link `geojson` (OGC-API).

## Van CEO naar één document (`projectie.js`, 5 december)

Op het overzicht van een rijksmonument staat het blok "Van CEO naar één document"; de knop "Hoe wordt dit monument
doorzoekbaar?" onder de omschrijving springt ernaartoe. Het laat zien waarom de zoekdienst niet rechtstreeks op
`rce/cho` staat. De uitleg komt uit `C:\AI\elastic-ceo\docs` (`achtergrond.md` en `voorbeeld-rm14948.md`, hetzelfde
monument als het hoofdvoorbeeld van de demo), maar alles op het scherm is live gemeten.

Drie aanroepen, alle drie in het paneel API-verkeer:

| Aanroep | Wat |
|---|---|
| SPARQL op `rce/cho` | alle paden van het monument naar een waarde, tot vier stappen, binnen de graph `instanties-rce`; het label van een begrip komt er buiten de graph bij (één stap extra) |
| Elastic `Erfgoed-ceo` | het ene document van dit monument in de zoekprojectie |
| Elastic `Erfgoed-sdo-nl5` | hetzelfde object in de schema.org-index, voor de vergelijking; lukt die vraag niet, dan valt alleen de vergelijking weg |

- **Woordkeus**: op het scherm heet een knoop van de graaf sinds 11 december een "onderdeel" (de eerste keer met
  "knopen" tussen haken); in de code en in deze README blijft het "knoop".
- **Tegels**: het aantal knopen in `rce/cho`, het grootste aantal stappen naar een waarde, het aantal velden in het
  document en in schema.org.
- **De velden van het document**, met per veld het pad in CEO en het aantal stappen. De koppeling legt de pagina zelf
  (`koppel` in `projectie.js`): eerst op naam en waarde (`ceo:volledigAdres` → `volledigAdres`), dan op het label van
  een begrip ("Kerk" achter `heeftFunctieNaam`), en een jaartal als het jaar van een datum. Velden met een andere naam
  staan in `ANDERE_NAAM`, velden die de projectie zelf afleidt (aantal beelden, één afbeelding, de link naar het
  register) in `AFGELEID`; beide volgen `construct/alles.rq` van elastic-ceo.
- **Wat niet meegaat**: de waarden in CEO die niet in het document staan, zoals kennisregistratienummers,
  `formeelStandpunt`, de registratiedata van deelregistraties, de kwaliteit en herkomst van de geometrie, en de
  zaaknummers. Die laatste haalt de demo daarom met SPARQL op (het dossier).
- Een pad loopt niet door een ander erfgoedobject heen (`OBJECT` in `projectie.js`): het complex waar een monument bij
  hoort is een verwijzing. Zonder die regel telden bij rijksmonument 521052 (Tilburg) de andere monumenten van het
  complex mee: 134 knopen in plaats van 55.

Gemeten op 5 december:

| Monument | Knopen | Stappen | Velden | Niet in het document | schema.org |
|---|---|---|---|---|---|
| 14948, kerk van Elst | 9 | tot 3 | 37 | 20 | 11 |
| 13417, Grote Kerk Dordrecht | 11 | tot 3 | 40 | 32 | 12 |
| 521052, Goirkestraat 68 Tilburg | 55 | tot 4 | 44 | 137 | 11 |

De SPARQL-vraag duurt 0,2 tot 0,4 s. Bij Elst zijn het nu 9 knopen en niet de 7 uit `voorbeeld-rm14948.md` (19
oktober): er hangen sindsdien twee zaken aan de kennisregistraties. Bekend punt: een jaartal dat uit een periode komt
(het jaar van een ABR-periode) ligt verder dan vier stappen en staat dan als "niet gevonden binnen vier stappen".

## E-documenten en audiovisueel in de bibliotheek (`vormVan` in `bronnen.js`, 5 december)

Aanleiding: de vraag van de stuurgroep om ook ongestructureerde data (pdf, Word) en audiovisueel materiaal te laten
zien. De B&AC-catalogus is de bibliotheek (`rce/bibliotheek`) en het DAM is de beeldbank (`rce/afbeeldingen`); beide
zijn al zoekbron in de demo. Nageteld op 5 december:

| Bron | Wat erin zit | Pdf, Word of audiovisueel |
|---|---|---|
| Beeldbank | 776.512 beelden: foto 565.171, aanwijzende tafel 143.317, bouwtekening 45.814, minuutplan 15.686, prent of oude tekening 5.229, verzamelplan 1.295 | geen video of geluid (alleen `schema:ImageObject`) |
| Bibliotheek | boek 216.831, artikel 120.466; alleen de beschrijving | 5.738 records met "e-document" in de annotatie of "pdf" in de omvang (787 met een rijksmonumentnummer); 307 met cd-rom, dvd of video in de omvang (2 met een rijksmonumentnummer: 15211 en 38120) |

- De bibliotheek kent alleen de soorten "boek" en "artikel". `vormVan` leest uit de annotatie (`omschrijving`) en de
  omvang (`omvang`, `paginering`) wat het is, en de pagina toont dat als label bij de treffer: "alleen als e-document",
  "ook als e-document", "pdf", "film of video", "cd-rom" of "geluid". In de zoekkolom en in het dossier op het overzicht.
- Het bestand openen kan niet: de linked data heeft alleen de link naar de cataloguspagina (`schema:url`), en op de
  cataloguspagina van een e-document (nagekeken: catalogusnummer 200115564) staat geen link naar het bestand. Te
  regelen in de bron: het adres van het e-document als `schema:encoding` of `schema:associatedMedia` meeleveren, en de
  soort (e-document, film) als eigen veld in plaats van in de annotatie.
- Voorbeelden: `#zoek=Keizerstraat 35 Utrecht` (twee e-documenten bij rijksmonument 36188), `#rm=15211` (Westerkerk
  Enkhuizen: een dvd over de restauratie van de orgelkas, tussen 32 onderdelen in het dossier). Geen van de tien
  voorbeeldmonumenten heeft zo'n record.

## Zoeken in trappen (`zoek.js`) en het dossier (`dossier.js`), 2 december

Aanleiding: "Huis de groote scheere" gaf niets uit de bibliotheek, omdat elk woord moest voorkomen en geen record "huis" bevat.

**Zoeken in trappen**, per bron, en de kolom zegt welke trap de treffers gaf:

1. alle woorden (lidwoorden en voorzetsels tellen niet mee); de hele zin weegt het zwaarst. Sinds 3 december:
   - elk woord gaat met zijn **oude of nieuwe spelling** de vraag in: oo/ee voor één medeklinker en een klinker ↔ o/e
     ("Groote" ↔ "Grote", "steenen" ↔ "stenen"; e → ee alleen in de eerste lettergreep), y ↔ ij, ae → aa, ck → k
     (`spelling()`). De Elastic-services in de LDV kennen dat verschil niet; het zijn vaste regels, geen vrije
     afwijking, dus geen ruis. Alle woorden blijven verplicht;
   - een **soortwoord voor een naam** (huis, kasteel, slot, havezate, borg, stins, buitenplaats, landgoed, hofstede,
     villa) hoeft niet voor te komen bij drie of meer woorden: "Huis de Groote Scheere" heet in de bronnen meestal
     gewoon "Groote Scheere". Het woord telt wel mee in de volgorde. Bij twee woorden niet, anders vindt
     "Kasteel Doorwerth" alles in Doorwerth;
2. geeft dat niets, dan telt de bron per woord hoe vaak het voorkomt (één aanroep met `aggs`), en dan: een woord dat de bron niet kent mag één letter afwijken, mits de variant zeldzaam is (hoogstens 5% van de bron): "Doorwert" vindt Doorwerth;
3. het zeldzaamste woord precies, de andere één letter anders;
4. bij drie of meer woorden: zonder het eerste of het laatste woord, het meest algemene van die twee (een naam staat aaneen), nooit het zeldzaamste en nooit een woord dat de bron niet kent. Een tweede weglaatpoging is getest en weer geschrapt: die gaf ruis (51 dierresten op "huis groote").

Een bron die echt niets heeft, geeft zo ook niets (eerste poging met "minstens 2 van de 3 woorden" gaf ruis: 61 dierresten, 40 kunstwerken).

Gemeten op 3 december, oude naast nieuwe zoeklogica, voor alle zoekvragen uit de voorbeelden en het draaiboek:

| Vraag | Kennisregistratie | Monumenten in Nederland | AKB | Bibliotheek | Beeldbank |
|---|---|---|---|---|---|
| Huis de Groote Scheere | 2 → 9 | 1 → 3 | 3 → 3 | 6 → 8 | 1 → 2 |
| Huis de Grote Scheere | 1 → 9 | 1 → 3 | 0 → 3 | 1 → 8 | 0 → 2 |
| Grote Scheere | 2 → 9 | 1 → 3 | 3 → 3 | 1 → 8 | 1 → 2 |

Dierresten, plantenresten en de Rijkscollectie blijven 0. Verder verandert alleen "Grote Kerk Dordrecht" een beetje (door "Groote Kerk"): Rijkscollectie 7 → 8 (ook op het overzicht van rijksmonument 13417: "Stadhuis te Dordrecht, Groote Kerk te Dordrecht"), beeldbank 78 → 83, bibliotheek 55 → 58. "tempels Elst", "Grote Kerk Elst", "Nieuwe Kerk Delft" en de knop Kerk in stadsgezicht Dordrecht geven hetzelfde als eerst. Een vraag met `AND`, `OR`, `"…"` of `*` gaat ongewijzigd door.

**Wie het maakte telt niet mee (3 december).** "Nieuwe Kerk Delft" gaf bij de dierresten een kerk in Eindhoven en een huis in Kerk-Avezaath: "Nieuwe" stond in de periode (Nieuwe tijd), "Kerk" in het soort vindplaats en "Delft" bij de onderzoeker (een bureau in Delft). In BoneInfo staat "Delft" 461 keer, waarvan 436 keer alleen zo. Elke bron heeft daarom een lijst `bijzaak` in `bronnen.js`: de velden die zeggen wie het record maakte of uitgaf, niet waar het over gaat.

| Bron | Telt niet mee |
|---|---|
| Dierresten (BoneInfo) | onderzoeker, onderzoeksinstantie, opdrachtgever, invoerder |
| Plantenresten (RADAR) | onderzoeksinstantie |
| AKB en Bibliotheek | uitgever, plaats van uitgave |

Een woord dat alleen in zo'n veld staat, telt in geen enkele trap mee (in `qs()`: die velden wegen 0, en `min_score` laat een record vallen dat alleen daarop scoort). De auteur telt wel mee. Uitzondering: bij één los woord dat verder nergens staat, zoekt de bron als laatste ook in die velden, en zegt dat erbij.

Gemeten: "Nieuwe Kerk Delft" dierresten 3 → 0, bibliotheek 70 → 67, AKB 218 → 217; "Grote Kerk Dordrecht" bibliotheek 58 → 57. De getallen uit het draaiboek blijven gelijk ("tempels Elst" 6, 14, 15, 5; "tempel Grote Kerk Elst" één rapport; De Groote Scheere).

Nog open: de AKB geeft op "Nieuwe Kerk Delft" 217 rapporten, de meeste niet uit Delft. Daar telt een plaats mee die alleen in de tekst van het rapport is herkend (`plaatsInTekst`, en ook `begrip`: daar staan plaatsnamen tussen). Zonder die twee velden blijven er 3 over, alle uit Delft, maar dan vallen ook goede treffers weg ("tempels Elst" 14 → 11, "Schokland" 96 → 22).

**Dossier** (`#dossier=<naam>`, eigen menuknop, en een link "Maak een dossier van …" op het zoekscherm): één plek, alles bij elkaar, met bij elk onderdeel via welke sleutel het gevonden is. De stappen staan los op de pagina ("Zo is dit dossier gemaakt"), met uitkomst en duur; de aanroepen zelf staan in het paneel API-verkeer.

| Stap | Wat |
|---|---|
| 1 | de vraag in de kennisregistratie (alle soorten objecten, ook archeologisch terrein of complex); de beste treffer is het anker |
| 1b | wat hoort erbij: dezelfde naam binnen 1 km, en archeologie op de plek zelf (binnen 150 m) |
| 2 | sleutels: rijksmonumentnummers, zaaknummers (SPARQL `ceo:heeftZaak` op `rce/cho`), de naam, de ligging |
| 3 | per bron: AKB (zaaknummer, naam, 500 m), bibliotheek (monumentnummer, naam), Monumenten in Nederland, BoneInfo en RADAR (500 m, naam), Rijkscollectie (naam), beeldbank (monumentnummer), gemeente door de tijd (ligging). Is de naam algemeen (meer dan 25 treffers, "Grote Kerk"), dan met de plaats erbij |
| 3h | vondsten bij het onderzoek: de zaaknummers van de gevonden rapporten → het onderzoeksgebied met dat zaaknummer → vondstlocaties → vondsten en grondsporen (één SPARQL-vraag op `rce/cho`); zie hieronder |
| 4 | samenvoegen: zelfde catalogusnummer, of zelfde titel en jaar, is één regel ("staat ook in: Bibliotheek"); alles op volgorde van tijd |

Getest: De Groote Scheere (geen rijksmonument: 13 objecten, 6 zaaknummers; het rapport uit 2015 is gevonden via naam, via zaaknummer 2381824100 én binnen 500 m, en staat ook in de bibliotheek; DANS-knop) en Grote Kerk Elst (39 objecten, 3 monumentnummers, 54 onderdelen uit 7 bronnen). De andere voorbeeldlinks op de dossierpagina zijn nog niet nagelopen. De beeldbank koppelt op monumentnummer; in een los dossier zonder rijksmonument zoekt hij op naam en plaats (de Elastic-service Afbeeldingen draait sinds 2 december).

### Vondsten bij het onderzoek (stap 3h, 7 december)

Aanleiding: de vraag van Huib van Alphen of de Archis-vondsten aan de rapporten gekoppeld zijn. Ze stonden al in de
demo (kolom Kennisregistratie, de laag "Vondsten en grondsporen" op de kaart), maar alleen via de plek naast de
rapporten. Nu ook via een sleutel:

```
rapport (AKB)  →  zaaknummer  →  onderzoeksgebied (rce/cho)  →  vondstlocatie  →  vondsten en grondsporen
               zaakidentificatie   ceo:heeftZaak op de            ceo:bevatObject    ceo:bevatObject
                                   kennisregistratie
```

- **Waar**: in het overzicht, boven "Door de tijd", onder de kop **Vondsten bij het onderzoek**: per onderzoek de
  keten (rapport, zaak, onderzoeksgebied, vondstlocatie) en twee tabellen met wat, materiaal, aantal en periode. Op
  het overzicht van een rijksmonument, op het overzicht op naam (`#dossier=`) en in `/api/plek` (veld
  `vondstenBijOnderzoek`). Niet op het plekscherm en het vindplaatsscherm: die maken geen dossier.
- **Hoe**: `vondstenBijOnderzoek` in `plek.js`, na stap 3a. Elk gevonden rapport brengt zijn eigen zaaknummers mee,
  ook als het via de naam of binnen 500 m is gevonden. Type, materiaal en periode zijn de Nederlandse labels van de
  begrippen (`heeftTypeNaam`, `heeftMateriaalNaam`, `heeftBeginDatering` en `heeftEindDatering` → `heeftPeriode`).
- **Dekking** (gemeten op 7 december, alle rapporten in de AKB naast alle onderzoeksgebieden in `rce/cho`):

  | | Rapporten | Deel van 46.449 |
  |---|---|---|
  | met een zaaknummer | 10.645 | 23% |
  | zaaknummer hoort bij een onderzoeksgebied in `rce/cho` | 6.624 | 14% |
  | dat onderzoeksgebied heeft vondstlocaties | 2.578 | 5,5% |

  Aan de andere kant: 59.582 van de 114.511 onderzoeksgebieden hebben een zaak, 18.572 daarvan ook vondstlocaties.
- **Wat niet koppelt**: het oude onderzoeksmeldingnummer (ruim 21.000 rapporten, meest vijf cijfers) en het
  Archisnummer (12.936 rapporten) raken niets in `rce/cho`: niet op zaaknummer en niet op objectnummer, en de CEO
  heeft er geen eigenschap voor. Komt het onderzoeksmeldingnummer mee naar het onderzoeksgebied, dan kunnen veel meer
  rapporten een harde sleutel krijgen (te regelen in de ETL, niet in de demo).
- **Getest**: De Groote Scheere (`#dossier=Huis de Groote Scheere`: één onderzoek, 18 soorten vondsten, 3 soorten
  grondsporen), het Valkhof (`#rm=31192`: twee onderzoeken, 23 en 3), en via de API een punt in Marssum en in
  Sittard. Van de tien voorbeeldmonumenten hebben er vijf een onderzoek met een vondstlocatie (Sint
  Odiliënberg 33643, Valkhof 31192, Thorn 35490, Grote Kerk 13417, Ens 526159; bij Thorn staan bij de vondstlocatie
  geen vondsten). Drie hebben een onderzoek zonder vondstlocaties (39683, 11872, 30543), één heeft geen rapport met
  een zaaknummer (22171), en bij Elst (14948) hoort het ene zaaknummer bij de rapporten bij geen onderzoeksgebied.
- **In de data gezien**: de aantallen 999 en 9.999 komen voor (vermoedelijk "niet geteld"; niet nagevraagd). Bij
  Marssum heet het type van keramiek, dierlijk bot en metaal alle drie "dolkniet"; dat staat zo in `rce/cho`.

## Zoeken op nummer: nummer, in de buurt, naam (2 december)

Een zoekvraag van alleen cijfers is een nummer, geen tekst (anders vindt "1234" elk huisnummer en perceel 1234).
De pagina zoekt eerst het rijksmonument met dat nummer op in de kennisregistratie. Daarna volgt elke bron dezelfde
keten (`zoekSoepel` in `zoek.js`, de nummer-tak):

1. **Op nummer**, in de nummervelden van de bron (`nummers` in `bronnen.js`): rijksmonumentnummer, zaaknummer,
   AKB-nummer, catalogusnummer, waarnemingsnummer.
2. **In de buurt**: een bron met een ligging (`geo: true`: AKB, BoneInfo, RADAR) zoekt wat binnen 250 m van het
   monument ligt.
3. **Op naam**: de naam en plaats van het monument. Alleen een echte naam telt; bij een monument met alleen een adres
   wordt niet op naam gezocht. Voor de vijftien voorbeelden geldt de zoekvraag `rk` uit `voorbeelden.json`.

In de kolom staat welke stap de treffers gaf. Gemeten: 11872 (Nieuwe Kerk Delft) geeft Rijkscollectie 13 op naam en
BoneInfo 1 binnen 250 m; 13417 (Grote Kerk Dordrecht) geeft Rijkscollectie 7 op naam, AKB 4 binnen 250 m en 8
muurschilderingen op nummer. Bekend punt: de AKB op naam geeft bij Delft 218 treffers met ruis.

## Gebieden: welke monumenten liggen in een gezicht of werelderfgoed (`gebied.js`, 2 december)

De 472 beschermde stads- en dorpsgezichten en de 18 zones van het werelderfgoed staan als object met een vlak in de
kennisregistratie (Elastic-service Erfgoed-ceo). Zelfde aanpak als de doorzoeker (`C:\AI\elastic-ceo`,
`?binnen=gezicht:1325`).

- **Herkennen.** `stadsgezicht Dordrecht`, `monumenten in werelderfgoed Beemster`, `bufferzone Waterlinies`, of de
  code `gezicht:1496`, `werelderfgoed:899`, `bufferzone:759`. Een los woord "gezicht" telt alleen vooraan of na "in"
  of "beschermd" ("Gezicht op Delft" is een schilderij). Hoe je een gebied kiest, staat hieronder bij "Kiezen".
- **Wat ligt erin.** De pagina haalt het vlak op en telt de rijksmonumenten erin (`geo_shape`, op de eigen en de
  geleende geometrie; `within` bij een gezicht en een bufferzone, `intersects` bij de kernzone van een werelderfgoed,
  zie "Kiezen"). Daarna per bron:
  - bron met een ligging (kennisregistratie, AKB, BoneInfo, RADAR): wat in het vlak ligt;
  - bron met rijksmonumentnummers (bibliotheek, Monumenten in Nederland, muurschilderingen): wat hoort bij de
    rijksmonumenten in het vlak (een `terms`-vraag, of `VALUES` in SPARQL, met alle nummers);
  - anders (Rijkscollectie): op de naam van het gebied. Dat geldt ook voor een bron met rijksmonumentnummers als er
    geen rijksmonument in het gebied ligt.
- **Functies.** Boven de kolommen staat per hoofdfunctie hoeveel monumenten er in het gebied liggen (een
  `terms`-aggregatie op `hoofdfunctie.keyword`, 0,1 s). Een klik filtert alle bronnen op die functie
  (`gezicht:1496 functie:Kerk`). Getypt kan ook: in `kerken in stadsgezicht Dordrecht` past "kerken" niet in een
  gebiedsnaam en wordt het de functie (via de Nederlandse analyse: "kerken" vindt "Kerk"). De hoofdfunctie is in de
  kennisregistratie altijd formeel standpunt (nagemeten: 163.279 hoofdfuncties, alle `formeelStandpunt true`).
  Met een functie zoeken bronnen zonder monumentnummer (BoneInfo, RADAR) niet: die kennen geen functies.
- **Kaart.** Het vlak (onder de monumenten en niet klikbaar), en alle rijksmonumenten erin als punt (tot 1.500),
  elk met functie en een link naar het overzicht.
- **Overzicht van een monument.** Onder de kop staat "Ligt in: beschermd gezicht …", met een link naar alles wat daar
  nog meer in ligt (`ligtIn`, een punt-in-vlakvraag).
- Een treffer in de kennisregistratie die zelf een gezicht of werelderfgoed is, heeft de knop "Toon wat erin ligt".

Gemeten op 3 december, met de juridische status rijksmonument: gezicht Dordrecht 792 rijksmonumenten (0,5 s), 26
rapporten, 123 boeken en artikelen, 12 muurschilderingen; werelderfgoed De Beemster 88; Koloniën van Weldadigheid 154;
de grachtengordel van Amsterdam 3.341. De volledige lijst staat in de doorzoeker; de link staat in het vak boven de
kolommen.

### Kiezen: werelderfgoed en gezichten apart (7 december)

Tot 7 december stond onder het zoekveld één keuzelijst met 490 regels. Dat werkte niet: de lijst was te lang, en
Dordrecht heeft twee gezichten ("Dordrecht" en "19e-eeuwse Schil Dordrecht") waarvan de tweede onder de "1" stond en
na een keuze uit de lijst niet meer genoemd werd. Werelderfgoed en gezichten zijn ook verschillende dingen.

- **Werelderfgoed: twaalf knoppen.** Eén per werelderfgoed, niet per zone. Kernzone en bufferzone zijn een schakelaar
  op de pagina van het gebied (`werelderfgoed:759` en `bufferzone:759`). De bufferzone is de ring om de kern.
- **Gezichten: eerst de plaats, dan het gebied.** Een typveld zoekt op naam, plaats, gemeente en provincie
  (`zoekGezichten`), met de treffers per gemeente. De volgorde: een heel woord uit de naam of de plaats waar het
  gezicht ligt; dan de gemeente; dan de provincie; dan een stuk van de naam. "Den Haag", "Den Bosch" en "Friesland"
  worden vertaald naar de naam in de registratie.
- **Meer gezichten samen.** Horen de treffers bij één plaats of gemeente (en zijn het er niet meer dan 25), dan gaan
  ze samen op de kaart als één samengesteld gebied: `gezicht:1496+1309`. Boven de kolommen staat het aantal per
  gezicht (één korte vraag per gezicht); een klik beperkt tot dat ene gezicht. Zo geeft `stadsgezicht Dordrecht` beide
  gezichten, `stadsgezicht Sneek` Sneek en Stationsgebied Sneek (niet alle twintig van de gemeente) en
  `gezichten gemeente Súdwest-Fryslân` alle twintig. Past de vraag op meer plaatsen ("Bergen": Noord-Holland en Bergen
  op Zoom) of op een provincie, dan laat de pagina kiezen, per gemeente gegroepeerd.
- **De buren.** Op de pagina van één gezicht staat altijd "Ook in <plaats>" met de andere gezichten van die plaats (hun
  vlak als stippellijn op de kaart), en hoeveel gezichten de gemeente heeft. "Raakt of overlapt" komt uit één vraag met
  het vlak (`raaktAan`, `geo_shape intersects` op gezichten en werelderfgoed): Naarden ligt in de Hollandse Waterlinies,
  en bij een werelderfgoed staan de gezichten die erin of ertegenaan liggen.
- **Waar een gezicht ligt: `gebieden.json`.** Een gezicht heeft in de kennisregistratie een naam, een nummer, een type
  en een vlak, maar geen gemeente, plaats of provincie (nagekeken in `rce/cho` en in de zoekprojectie). Het script
  `scripts/maak_gebieden.py` leidt ze af uit de rijksmonumenten in het vlak (460 gezichten); voor de twaalf gezichten
  zonder rijksmonument uit de andere objecten die het vlak raken (elf) of in de omgeving (één). Het veld `via` zegt
  welke weg het was. Aantallen staan niet in het bestand: die vraagt de pagina live. Opnieuw maken (ongeveer twee
  minuten, 470 aanroepen): `python scripts/maak_gebieden.py` vanuit de map `site`. Ontbreekt het bestand, dan werkt
  alles op naam. Beter is dat de RCE gemeente en provincie aan het gezicht toevoegt, zoals bij een rijksmonument; dan
  kan het bestand weg.
- **Kernzone: `intersects`.** Een werelderfgoed is soms het monument zelf. Het vlak van het Woudagemaal en van het
  Eisinga Planetarium valt samen met het gebouw, en "helemaal binnen het vlak" gaf daar 0 rijksmonumenten. De kernzone
  telt daarom wat het vlak raakt; een monument op de grens telt bij de kern en niet bij de bufferzone. Liggen er hooguit
  drie rijksmonumenten in de kern, dan staat er een directe link naar het overzicht ("Dit werelderfgoed is een
  rijksmonument").
- **Grote vlakken.** De Hollandse Waterlinies zijn als tekst 0,8 MB (kernzone) en 2,6 MB (bufferzone). De
  monumentenvraag stuurt het vlak twee keer mee (eigen en geleende geometrie) en de dienst weigerde de bufferzone
  ("request entity too large"). Een vlak boven 300.000 tekens wordt daarom uitgedund voordat het een vraag in gaat
  (`versimpel`: Douglas-Peucker met ongeveer twee meter, zes decimalen); de bufferzone wordt zo 0,26 MB. Getekend wordt
  het echte vlak. Ligt een gebied in meer gemeenten, dan staat de verdeling erbij (de kernzone: 32 gemeenten).
- **Geen rijksmonument.** Twaalf gezichten hebben er geen (Philipsdorp in Eindhoven, drie wijken in Heerlen). De
  pagina zegt dan dat een gezicht het geheel beschermt, en de bronnen zonder ligging zoeken op de naam.

Gemeten op 7 december: Dordrecht samen 821 rijksmonumenten (Dordrecht 792, de Schil 29); Den Haag 15 gezichten, 987;
Súdwest-Fryslân 20 gezichten, 459; Hollandse Waterlinies kernzone 2.134 in 32 gemeenten en bufferzone 1.629 in 38
(eerst een fout); grachtengordel van Amsterdam kernzone 3.342; Woudagemaal en Eisinga Planetarium elk 1 (eerst 0);
De Beemster 88 en de Koloniën van Weldadigheid 154, als eerst. De kaart toont tot 1.500 monumenten en zegt het als
er meer zijn.

### Wat telt als rijksmonument

Een rijksmonument is een object van de klasse `ceo:Rijksmonument` **met de juridische status "rijksmonument"**
(`ceo:heeftJuridischeStatus` = `…/term/id/rn/2/b2d9a59a-fe1e-4552-9a05-3c2acddff864`, in de graph `instanties-rce`).
De klasse alleen is niet genoeg: daarin zitten ook objecten met de status "geen rijksmonument" (afgevoerd of nooit
aangewezen) en "voorbeschermd". Stand 3 december in `rce/cho`: 63.133 rijksmonument, 4.356 geen rijksmonument,
7 voorbeschermd; samen 67.496 in de klasse.

- De regel staat op één plek: `IS_RM` (Elastic) en `SPARQL_IS_RM` (SPARQL) in `bronnen.js`. Elke telling, elk filter
  en elke kaartlaag met rijksmonumenten gebruikt die.
- Een object zonder de status heet in de demo "Geen rijksmonument (juridische status)": grijs op de kaart, apart
  geteld in de buurt, met een waarschuwing op het overzicht (bijvoorbeeld `#rm=515288`).
- De Elastic-service Erfgoed-ceo is een oudere lading dan `rce/cho` en telt 63.098 met de status. De pagina Schaal en
  Data-aanwas tellen live met SPARQL (63.133); gebieden, de buurt, de OGC-laag en het scherm API tellen in Elastic.
- Het verschil van 35, per monument uitgezocht op 5 december (alle URI's met de status uit beide bronnen naast elkaar):
  37 objecten zijn in `rce/cho` rijksmonument en staan in de zoekdienst nog als "voorbeschermd" (Lage Zwaluwe 13,
  Nieuwe-Tonge 9, Puttershoek 8, Hansweert 6, Scherpenisse 1; rijksmonumentnummers 532567 tot 532609). In `rce/cho`
  heeft bijvoorbeeld 532567 de inschrijfdatum 2 oktober 2026 en de registratiedatum 29 oktober; de zoekdienst heeft
  nog de registratiedatum 18 februari. Omgekeerd zijn 2 objecten in `rce/cho` "geen rijksmonument" en in de zoekdienst
  nog rijksmonument (34205 Staphorst, 4727 Amsterdam). 37 min 2 is 35. De zoekdienst is dus van vóór 29 oktober.
- Het ligt niet aan de geometrie: alle 37 hebben er een. Wel hebben 18 van de 63.098 rijksmonumenten in de zoekdienst
  geen geometrie; die tellen mee in de OGC-laag en komen daar als object zonder vlak.
- Gevolg in de demo zolang de zoekdienst niet is bijgewerkt: die 37 staan niet in de OGC-laag en niet in de tellingen
  per gebied, en hun overzicht (`#rm=532567`) waarschuwt dat de status geen "rijksmonument" is.

## In de buurt op de kaart (2 december)

Op het overzicht van een monument en van een plek (`#plek=51.81669,4.67022`) staat alles wat binnen ± 250 m ligt ook
op de kaart, niet alleen in het blok "In de buurt" (`blokBuurt` en `tekenBuurt` in `app.js`):

- Eén `geo_shape`-vraag per bron op hetzelfde vak (gestippeld op de kaart): de kennisregistratie (tot 1.500, met een
  telling per klasse), de AKB, BoneInfo en RADAR (tot 500).
- Per soort een laag met een eigen kleur, aan en uit te zetten met de lagenknop rechtsboven: rijksmonumenten,
  archeologische terreinen, archeologisch onderzoek (kennisregistratie), rapporten (AKB), vondsten, dierresten,
  plantenresten, en een beschermd gezicht of werelderfgoed als omtrek.
- Een klik geeft de naam, de link naar de bron, "Bekijk overzicht" bij een rijksmonument en de DANS-knop bij een rapport.
  Eerst worden alle vlakken getekend en dan pas de punten: een punt in een onderzoeksgebied blijft zo aanklikbaar.
  Alles ligt onder het eigen object van het scherm.
- Een plek opent ingezoomd op het vak en toont onder de kop in welk gezicht of werelderfgoed hij ligt.

Gemeten bij `#plek=51.81669,4.67022` (Dordrecht, binnenstad): 476 rijksmonumenten (en 7 objecten zonder de
juridische status rijksmonument, grijs op de kaart), 93 onderzoeksgebieden, 21
rapporten, 5 dierresten, 9 plantenresten en 2 gezichten op de kaart.

## Luchtfoto als ondergrond (`ondergrond` in `app.js`, 11 december)

`maakKaart` zet in elke kaart twee ondergronden klaar: de BRT-achtergrondkaart en de luchtfoto, beide WMTS-tegels van
PDOK (`service.pdok.nl`). De luchtfoto is de laag `Actueel_orthoHR` van Beeldmateriaal Nederland (CC BY 4.0; de
bronvermelding staat rechtsonder in de kaart). Een knop linksonder wisselt; `metFoto` onthoudt de keuze tot de pagina
herladen wordt. De tegels gaan met `bringToBack` onder de oude kaarten (Allmaps) en de WMS-lagen van de RCE. De
Content-Security-Policy van de Worker liet `service.pdok.nl` al toe voor afbeeldingen, dus daar verandert niets. De
kaart van het scherm SPARQL (`vragen.js`) maakt zijn eigen kaart en heeft de knop niet. Getest bij Elst: 9 tegels van
de luchtfoto geladen op het overzicht, terugwisselen op het zoekscherm.

## Kadastrale percelen (`percelenknop` en `percelenVan` in `app.js`, 11 december)

De knop "Percelen" staat linksonder in elke kaart, naast "Luchtfoto", en staat bij elke nieuwe kaart uit. Twee delen:

- **De perceelgrenzen**: de laag `Kadastralekaart` van de WMS van PDOK
  (`service.pdok.nl/kadaster/kadastralekaart/wms/v5_0`). De dienst tekent pas vanaf schaal 1:6.000; de laag heeft
  daarom `minZoom` 17 en de knop zegt bij minder "zoom in voor de grenzen".
- **De percelen van het monument** (alleen op het overzicht van een rijksmonument; `toonObject` zet
  `map.eigenPercelen`). Eerst SPARQL op `rce/cho`: `ceo:heeftBasisregistratieRelatie/ceo:heeftBRKRelatie` geeft per
  perceel `gemeentecode` (de kadastrale gemeentecode), `sectie` en `perceelnummer`; een vorm staat er niet. Dan per
  perceel één vraag aan de OGC API van PDOK
  (`api.pdok.nl/kadaster/brk-kadastrale-kaart/ogc/v1/collections/perceel/items` met `kadastrale_gemeente_code`,
  `sectie` en `perceelnummer`), hoogstens 40 (`MAX_PERCELEN`). De vraag gaat pas uit als de knop aangezet wordt; de
  kaart zoomt dan naar de percelen. Een perceel dat PDOK niet (meer) kent, telt niet mee in "x van y" op de knop.

Beide diensten staan aanroepen vanuit de browser toe, en de Content-Security-Policy van de Worker liet
`service.pdok.nl` (beeld) en `api.pdok.nl` (data) al toe. Getest op 11 december: Elst K 542 (RM 14948), Bloemendaal
H 344 (RM 511110), Nijmegen C, vijf percelen (RM 31192), Dordrecht F 2506 (RM 13417): steeds alle percelen gevonden.
Niet gebouwd: de Kadaster-kennisgraaf (KKG) kent bij perceel Elst K 542 drie publiekrechtelijke beperkingen met de
grondslag "Erfgoedwet: afschrift inschrijving monument in rijksmonumentenregister"; dat is het spiegelbeeld van de
registratie van de RCE. Of de browser die SPARQL-ingang direct mag aanroepen, is niet vastgesteld.

## Toon meer in een zoekkolom (`zoekBron` in `app.js`, `vraagVan` in `api.js`, 10 december)

Een kolom toont eerst zes treffers. Onderaan staat "Toon de volgende 10" (`MEER`), met hoeveel van het totaal er staan.
`elastic` onthoudt bij elk antwoord de vraag die het gaf (een WeakMap, op te vragen met `vraagVan`); de knop stuurt
dezelfde vraag opnieuw met `from` en `size`. Daardoor werkt het voor elke zoekweg zonder dat `zoek.js` of `gebied.js`
iets van bladeren weet: de trap die treffers gaf, zoeken op nummer, in de buurt van een monument, in een gebied. De
nieuwe treffers gaan door dezelfde functie als de eerste zes (`toon`): kaartje, kaart, download, en bij de AKB het
samenvoegen van dubbele rapporten over de pagina's heen. Grens: `from + size` hoogstens 10.000 (`MAX_VENSTER`), de
grens van de zoekdienst. Getest op 10 december: tempels Elst (Bibliotheek 6 → 15, AKB 6 → 14), Maastricht
(Kennisregistratie, Rijkscollectie via de proxy, Beeldbank, Dierresten) en stadsgezicht Dordrecht (zoeken in een
gebied), steeds zonder dubbele treffers.

## Toon wat erin ligt (`erin` en `erinLink` in `app.js`, 10 december)

Bij een onderzoeksgebied, archeologisch terrein of vondstlocatie waar iets in ligt (`ceo-elastic:bevatObject` is
gevuld) staat een link naar de doorzoeker, de zoekdemo op Erfgoed-ceo (`C:\AI\elastic-ceo`):
`…/?binnen=in:<soort>:<nummer>`, met als nummer het getal in de URI (gelijk aan `cultuurhistorischObjectnummer`). De
doorzoeker toont dan alles erin, op alle niveaus (`ligtInObject` en `onderzoeksgebied`). De link staat in het blok
"In de buurt" (lijst "Van onderzoek tot vondst", de zes objecten die het meest bevatten), in de popup op de kaart, bij
een treffer in de zoekkolom Kennisregistratie en op het scherm van een vondstlocatie. Niet bij rijksmonumenten: de
doorzoeker zoekt die op rijksmonumentnummer en de demo heeft daar het eigen overzicht voor. Gemeten op 10 december bij
de kerk van Elst: 20 objecten met inhoud binnen 250 m; onderzoeksgebied 10369529 geeft in de doorzoeker 3
vondstlocaties en 4 vondsten.

## Muurschilderingen (`muur.js`, 2 december; uitgezet op 10 december)

**Uitgezet op 10 december 2026**: de dataset mist door fouten aan de bronkant meer dan 5% van de schilderingen. De
zoekkolom, het blok op het overzicht, de telling en de regels op Datacontrole zijn weg; `muur.js` en
`velden-muur.json` staan er nog (terugzetten: zie de CHANGELOG). Wat hieronder staat, beschrijft hoe het werkte.

De dataset `rce/Muurschilderingen` (muurschilderingendatabase.nl als linked data: 2.868 schilderingen in 659 gebouwen,
waarvan 583 met een rijksmonumentnummer) heeft geen Elastic-service. De pagina vraagt hem live met SPARQL (Speedy):

- **Zoekkolom**: alle woorden in titel, gebouw of plaats (`CONTAINS`); een getal is het rijksmonumentnummer van het
  gebouw; bij "gemeente …" een van de namen; bij een gebied de rijksmonumentnummers in het vlak.
- **Overzicht van een monument**: het blok Muurschilderingen, via het rijksmonumentnummer.
- Altijd binnen één graph (`…/graphs/muurschilderingen-latest-graph`): zonder die beperking telt elke schildering
  dubbel en liep een vraag met veel OPTIONAL's vast (504 na 57 s). Met de graph: 0,1 tot 0,4 s.
- Bij zoeken op nummers moet `ceo:rijksmonumentnummer` een verplicht patroon zijn: met alleen een OPTIONAL past een
  gebouw zonder nummer bij elke waarde uit `VALUES` (dat gaf 647 treffers in plaats van 8).
- Nog niet: miniaturen. De linked data bevat alleen de media-URI; de adressen van de beelden staan in de Omeka-API van
  muurschilderingendatabase.nl, en die staat geen aanroep vanuit de browser toe (geen CORS). Dat vraagt een proxyroute.
- Een eigen Elastic-service (zoals bij de bibliotheek) geeft soepel zoeken en zoeken in de beschrijving en iconografie.

## Beeldbank als zoekbron (sinds 2 december), en beelden zonder monumentnummer

De Elastic-service Afbeeldingen (`rce/afbeeldingen-elastic`, 776.512 beelden) is een zoekkolom zoals de andere:
woorden, een getal (rijksmonumentnummer of inventarisnummer), "gemeente …" en gebieden (via de rijksmonumentnummers;
de projectie heeft geen ligging). Foto's gaan voor (`voorkeur`): een aanwijzende tafel of minuutplan heeft een code als
titel. De voorkeur werkt nu ook in de expert-modus (vragen met OR, zoals bij "gemeente …"); dat gold ook voor de
kennisregistratie.

Het blok Beeldbank op het overzicht koppelt op rijksmonumentnummer (SPARQL). Daaronder staat sinds 2 december
"Ook in de beeldbank, zonder dit monumentnummer": beelden met de naam van het monument in titel of omschrijving, in
dezelfde plaats, die niet aan dit nummer hangen. Grote Kerk Dordrecht: 13 (onder meer gezichten vanaf de Nieuwe
Haven). Alleen bij een echte naam; de zaal moet zelf beoordelen of ze over het monument gaan. In een los dossier
zonder rijksmonument (stap 3f) zoekt de beeldbank op naam en plaats.

Zoeken op adres is nagemeten en helpt niet: bij Lange Geldersekade 2 in Dordrecht hebben alle 1.258 beelden het
monumentnummer al.

## Rapporten lezen: DANS, en dubbele records in de AKB

Een rapport met een DANS-DOI opent in de demo zelf: de knop "open het rapport (DANS)" haalt de bestandenlijst bij DANS
op, de PDF via de proxy (`/api/dans/pdf/<id>`), en opent hem op de pagina met de meeste vermeldingen van het zoekwoord.
15.852 van de 46.449 AKB-records hebben een DOI.

- De directe links naar het Archis-archief (`bestand`, 22.193 records) werken niet: `linkStatus` is bij alle 503, en
  `archisarchief.cultureelerfgoed.nl` geeft van buiten geen antwoord. Die links toont de demo daarom niet.
- Hetzelfde rapport staat soms twee keer in de AKB: een record uit de catalogus (met auteurs, zonder DOI) en een uit
  DANS (met DOI), bijvoorbeeld 550022846 en 550040462 (Plan Molenaarsgraaf, 2010). De zoekkolom voegt ze samen op
  jaar en titel (zonder hoofdletters en leestekens) en zet de DANS-knop bij de bovenste; het overzicht deed dat al.
  Te melden bij de bron: in de AKB horen ze één record te zijn.

## Rijkscollectie via de proxy (`/api/rk`)

`rce/rijkscollectie-rce` is intern: de Elastic-service geeft zonder TriplyDB-token "Not found or unauthorized", en het token mag niet in de browser. De lokale server (`server.mjs`) heeft daarom één proxyroute, naar het voorbeeld van de Worker in `C:\AI\elastic-rijkscollectie`:

- `POST /api/rk` stuurt de zoekvraag door naar `rijkscollectie-rce-elastic/_search` en voegt het token toe uit de omgevingsvariabele `TRIPLY_TOKEN` (de Windows-gebruikersvariabele). Het token komt niet in een antwoord, een log of het paneel API-verkeer.
- Alleen POST, body hoogstens 256 kB, `size` hoogstens 500; zonder token geeft de route 503.
- De index bevat naast werken ook personen, plaatsen en mediaobjecten als losse documenten. De zoekkolom filtert op werken (alleen die hebben `sdDatePublished`; een filter op het type werkt niet, dat veld is als tekst geanalyseerd) en haalt makers en thumbnails per zoekvraag op met één `ids`-aanroep.
- Gemeten op 1 december: 134.165 werken; "molen Wijk bij Duurstede" geeft 11 werken, waaronder de etsen van Willem Witsen (1907-1908); "Elst" geeft 8, waaronder "Boerderijen bij Elst" en portretten van Maria Anna Sya van der Elst (zoeken op naam).
- **Online:** dezelfde route in een Cloudflare Worker, met het token als secret en een inlogpagina (zoals `elastic-rijkscollectie`), ook al is de demo intern. Gebouwd en sinds 5 december online (zie "Online zetten"). De DANS-PDF's gaan via dezelfde Worker (DANS levert ze als download en zonder CORS).

## DANS-rapporten op de vindplek (`dans.js`, `/api/dans/...`)

AKB-rapporten met een DANS-DOI hebben een knop "open het rapport op de vindplek (DANS)": op het zoekscherm, en op het objectscherm in "in de buurt" (daar met de laatste zoekvraag).

- **Proxy in `server.mjs`.** De API van het Data Station Archaeology geeft geen CORS-header en levert een bestand via een 303 naar de objectstore van SURF, als download. De server:
  - `GET /api/dans/files?doi=10.17026/dans-…`: titel en de PDF's van de dataset (id, naam, grootte, besloten);
  - `GET /api/dans/pdf/<id>`: volgt de doorverwijzing (alleen naar `objectstore.surf.nl`) en geeft het bestand inline door, met `Range` (206), zodat de browser alleen de stukken ophaalt die hij nodig heeft;
  - `HEAD /api/dans/pdf/<id>`: type en grootte.
  - Niets wordt opgeslagen of gecachet.
- **Zoeken in de PDF.** pdf.js 4.10.38 (cdnjs, als ES-module; sinds 8 december, eerder 3.11.174 met CVE-2024-4367) leest de tekst van elke pagina en telt de zoekwoorden. Woorden uit de titel van het rapport (meestal de plaats) tellen niet mee: "tempels Elst" zoekt naar "tempel". De PDF opent bij de eerste vermelding en springt na het tellen naar de pagina met de meeste vermeldingen; een inhoudsopgave of voorwoord gaat achteraan. Knoppen tonen de acht pagina's met de meeste vermeldingen. Elke sprong is een nieuw iframe (de PDF-viewer van Chrome negeert een gewijzigd `#page`).
- **Gemeten op 1 december**, Elst-rapport (ZAR 31, DANS-ZRP-6RNN, 250 pagina's, 64 MB): "tempel" 448 keer op 100 pagina's, alle pagina's doorzocht in ongeveer 16 s; de PDF opent op pagina 150 (25 vermeldingen: tempel II, de monumentale tempels, het tempelterrein). Een rapport van 33 pagina's: 0,5 s.
- **Online:** dezelfde routes in de Worker (samen met de Rijkscollectie).

## Online zetten (Cloudflare Worker, `worker/worker.js`, `wrangler.jsonc`)

Online draait de demo als Cloudflare Worker op `edv-demo.<subdomein>.workers.dev`, naar het voorbeeld van `C:\AI\elastic-rijkscollectie`. De Worker draait vóór de statische bestanden (`run_worker_first`):

- **Inlog voor de hele site**: eigen inlogpagina (`/login`), ondertekend sessiecookie (7 dagen, `HttpOnly`, `SameSite=Lax`, online `__Host-`), 1 s vertraging bij een foute poging en hoogstens 10 pogingen per minuut per adres en 60 in totaal (daarna 429); `/logout` meldt af. Na het inloggen gaat de bezoeker alleen naar een pad op de site zelf. Zonder inlog: `/api/...` geeft 401, de rest gaat naar `/login`. Alleen `style.css` is vrij (voor de inlogpagina).
- **Dezelfde proxyroutes als `server.mjs`**: `/api/rk` (Rijkscollectie, token als secret), `/api/dans/files`, `/api/dans/pdf/<id>`.
- **`/api/plek` zonder inlog** (sinds 5 december): het overzicht van een monument, naam of punt als JSON, openbaar, alleen GET, met CORS open en zonder secrets (zie "Wat speelt er op deze plek"). Hoogstens 30 aanvragen per minuut per adres (daarna 429) en 30 s voor alle bronaanroepen van één aanvraag samen. Getest in `wrangler dev`: `/api/plek?rm=14948` geeft 200 zonder inlog, `/api/rk` blijft 401, `/plek.js` gaat naar de inlog.
- **Online gezet op 5 december**: `npx wrangler deploy` meldt `edv-demo`, 24 bestanden; `/` gaat naar de inlog, `/ogc` en `/api/plek` antwoorden zonder inlog. De waarschuwing over Preview URLs hoort erbij: die staan bewust uit.
- **De OGC-API zonder inlog** (sinds 5 december): `/ogc` en alles eronder is openbaar, alleen GET, met CORS open en zonder secrets (zie "Downloads en OGC-API"). Getest in `wrangler dev`: `/ogc` geeft 200, `/`, `/app.js` en `/ogc.js` gaan naar de inlog, `/api/rk` geeft 401.
- **Verzoeklimieten** (sinds 8 december): drie Rate Limiting-bindings van Cloudflare in `wrangler.jsonc` (`ratelimits`: `LOGIN_PER_ADRES`, `LOGIN_TOTAAL`, `PLEK_PER_ADRES`), per minuut en per locatie van Cloudflare. Ze komen mee met `npx wrangler deploy`; er hoeft niets in het dashboard. Ontbreekt een binding, dan telt de Worker zelf in het geheugen (`LIMIETEN` in `worker.js`; houd de aantallen gelijk). Het `namespace_id` is een eigen getal per teller, uniek binnen het account. Getest in `wrangler dev`: twaalf foute inlogpogingen tegelijk geven tien keer 401 en twee keer 429; de 31e aanvraag van `/api/plek` binnen een minuut geeft 429.
- **Statische bestanden**: deze map, zonder wat in `.assetsignore` staat (`server.mjs`, `worker/`, `wrangler.jsonc`, `README.md`, ...). Getest: die geven ook na inlog 404.
- **Headers**: Content-Security-Policy met alleen de diensten die de demo aanroept (unpkg en cdnjs voor Leaflet en pdf.js, PDOK, memorix, Allmaps, de GeoServer, de LDV-API, de OGC API en de Locatieserver van PDOK, de handle-dienst `hdl.handle.net`, en voor de datacontrole de GitHub-API en het NDE Datasetregister); voor de PDF-route alleen `frame-ancestors 'self'`, anders kan het venster de PDF niet tonen. `noindex`, `no-store`.
- **Secrets**: `AUTH_USER`, `AUTH_PASS`, `TRIPLY_TOKEN`. Zonder secrets geeft de Worker 503 op alles (dicht, niet open).

Lokaal testen (getest op 1 december: inlog, zoeken met zeven bronnen, objectscherm met oude kaarten en tijdschuif, DANS-rapport op p. 150, geen CSP-fouten; op 3 december de datacontrole: `#status` 28 × in orde, inclusief de GitHub-API, catalogus 6 van 6 via het NDE Datasetregister, `#aanwas`, geen CSP-fouten): de startconfiguratie `edv-demo-worker` (poort 8787). Die zet `AUTH_USER` en `AUTH_PASS` als lokale testwaarden in de omgeving en laat `TRIPLY_TOKEN` uit de Windows-gebruikersvariabele komen; wrangler leest ze uit de omgeving ("Using secrets defined in process.env"). **Geef het token niet als `--var` mee**: `npx` zet de hele opdrachtregel in zijn log.

Deployen (zelf doen; vraagt een Cloudflare-login):

```powershell
cd C:\AI\demo\site
npx wrangler login
npx wrangler secret put AUTH_USER
npx wrangler secret put AUTH_PASS
npx wrangler secret put TRIPLY_TOKEN
npx wrangler deploy
```

`wrangler secret put` vraagt de waarde zelf; het token komt zo niet in een bestand of in de geschiedenis van de shell. Een nieuw wachtwoord (`secret put AUTH_PASS`) maakt alle sessies ongeldig.

**Deployen vanuit de hoofdmap (3 december).** `npx wrangler deploy` in `C:\AI\demo` in plaats van `C:\AI\demo\site` maakte zelf een `wrangler.jsonc` met alleen statische bestanden. Het gevolg was een tweede Worker, `demo.<subdomein>.workers.dev`: de nieuwe pagina's, maar zonder inlog en zonder proxyroutes. Daar gaf een DANS-rapport "HTTP 404" en bleef de Rijkscollectie leeg. Het bestand in de hoofdmap beschrijft nu dezelfde Worker `edv-demo` (met `main` en `run_worker_first`), dus deployen kan vanuit beide mappen. Controle na een deploy: wrangler meldt `edv-demo`, en het adres vraagt om in te loggen. De Worker `demo` kan weg met `npx wrangler delete --name demo`.

## Datacontrole: diensten, datakwaliteit, data-aanwas en datadictionary (`status.js`, `aanwas.js`, `velden.js`, 3 december)

Sinds 3 december een eigen onderdeel in het menu, met vier pagina's als tabbladen (de datadictionary sinds 7 december). Het neemt de aanpak over van twee
eigen projecten:

- de **Databeheer Cockpit LDV** (`C:\AI\projects\databeheer-cockpit-ldv`, github.com/jolietjakeblues/databeheer-cockpit-ldv):
  diensten, pipelines, datasets en de catalogus naast het NDE Datasetregister, elk met een oordeel;
- de **CHO Diff Monitor** (`C:\AI\cho-diff-monitor`, github.com/cultureelerfgoed/cho-diff-monitor): elke ochtend de
  tellingen per klasse en per eigenschap van `rce/cho`, als daggraph in `rce/diff-cho`.

Alles meet live vanuit de browser, zonder token. Elke meting loopt via `call()` en staat dus in het paneel API-verkeer,
met de curl-opdracht; "opnieuw meten" doet alles opnieuw. Oordeel per regel: in orde, traag (meer dan 3 s), let op, fout,
info. Een meting die niet lukt door de controle zelf (bijvoorbeeld de limiet van GitHub) is "info: onbekend", geen fout:
dat zegt niets over de dienst (zelfde regel als de cockpit).

- **`#controle`**: de ingang, met de vier pagina's in gewone woorden.
- **`#status`, Diensten** (28 metingen, minder dan 1 s):
  - de acht Elastic-services: draait de service (TriplyDB-services-API), loopt hij achter op zijn dataset
    (`outOfSync`), wanneer geladen, aantal documenten en duur van een telling (de Rijkscollectie via de proxy);
  - zeven SPARQL-ingangen met een ASK-vraag, waaronder de Virtuoso-service van de gemeentegeschiedenis;
  - geodiensten en kaarten bij de kerk van Elst: WFS (minuutplan), WMS (kaartbeeld, beoordeeld op type, niet op
    grootte), OGC API van PDOK, één Allmaps-tegel, DANS via de proxy, één thumbnail van images.memorix.nl;
  - **pipelines** (de zeven uit `config/sources.yaml` van de cockpit die achter de data van de demo zitten, plus de
    kunstcollecties-ETL): CHO Diff Monitor dagelijks en wekelijks, de dagelijkse triple-telling van CHO, de
    datacatalogus, de muurschilderingen, de thesauri van PoolParty naar de LDV, Rijksmonumenten in schema.org, en de
    oogst van de Rijkscollectie uit Adlib (`kunstcollecties-etl`, vult `rce/rijkscollectie-rce`). Per workflow de
    laatste run (GitHub-API, `actions/workflows/<wf>/runs?per_page=1`): mislukt = fout, langer geleden dan het ritme
    plus één dag = let op. De kunstcollecties-ETL heeft geen ritme (hij start alleen met de hand); daar telt alleen de
    uitkomst. Op 3 december stond hij op fout: de Adlib-server bij Axiell gaf 503, de data in de LDV was nog heel.
    Zonder token mag GitHub 60 vragen per uur per adres; dat is ruim zeven keer meten.
- **`#kwaliteit`, Datakwaliteit**:
  - **datasets in de LDV** (13, van `rce/cho` tot `rce/diff-cho`): triples, graphs, laatste update en de vlag
    `hasDataQualityIssues` van TriplyDB (die is een fout). Waar een pipeline een ritme belooft, ook "te oud" (zoals
    `max_age_days` in de cockpit): `rce/cho`, de datacatalogus en Rijksmonumenten-sdo 3 dagen, de muurschilderingen 8,
    `rce/diff-cho` 2;
  - **catalogus**: hoeveel datasets uit de eigen catalogus (`rce/datacatalog`, Virtuoso) heeft het NDE
    Datasetregister de afgelopen twee dagen gelezen (`schema:dateRead`)? Dezelfde twee vragen als de cockpit. Stand
    3 december: 6 van 6;
  - bekende fouten in de bronnen, live geteld waar dat kan (tabel hieronder).
- **`#aanwas`, Data-aanwas** (`aanwas.js`): één SPARQL-vraag op `rce/diff-cho` haalt alle dagtellingen op
  (`?i ceo:aantalInstanties ?c` per graph `…/graph/JJJJ-MM-DD`, in pagina's van 10.000; nu 1.219 regels, 0,1 s).
  Daaruit:
  - tegels: aantal meetdagen, dagen zonder meting, hoeveel van de 153 tellingen veranderden sinds de vorige meting en
    hoeveel daalden;
  - de erfgoedobjecten in gewone woorden (rijksmonumenten, complexen, gezichten, werelderfgoed, archeologische
    terreinen, onderzoeksgebieden, vondstlocaties, vondsten, grondsporen, zaken, kennisregistraties, omschrijvingen,
    geometrieën): nu, sinds de vorige meting, sinds 7 dagen, sinds de eerste meting, en een lijntje;
  - de tien grootste veranderingen over alle tellingen;
  - per dag hoeveel tellingen veranderden (een dag zonder meting heeft geen staaf);
  - alle tellingen, ingeklapt; links naar het dashboard van de monitor en naar `rce/diff-cho`.
- **`#velden`, Datadictionary** (`velden.js`, sinds 7 december): welke soorten objecten heeft een dataset, en welke
  velden heeft elke soort? Niets is vastgelegd; de pagina vraagt het aan de Speedy-ingang van de dataset zelf.
  Aanleiding: de vraag van Huib van Alphen of er per dataset een datadictionary is (die is er niet in de LDV; het
  tabblad Schema van `rce/Muurschilderingen` is leeg).
  - Kiezen: de negen bronnen van de demo, de zes zoekprojecties, of een andere dataset van de LDV (`account/dataset`
    in het invulveld). De Rijkscollectie ontbreekt: die is intern.
  - `#velden=<account/dataset>`: de klassen per named graph met het aantal objecten
    (`SELECT ?g ?c (COUNT(?s) AS ?n) WHERE { GRAPH ?g { ?s a ?c } } GROUP BY ?g ?c`). `rce/Muurschilderingen`: 0,1 s;
    `rce/cho`: ongeveer 25 s (29 graphs, 158 klassen).
  - Een klik op een klasse haalt de velden: per eigenschap bij hoeveel objecten hij gevuld is (aantal, percentage en
    een balkje), het gemiddelde aantal waarden als dat meer dan één is, wat voor waarde erin staat (afgeleid uit het
    voorbeeld) en één voorbeeld. De klasse, de eigenschap en een voorbeeld dat een IRI is, zijn links; er is ook een
    link naar de objecten in de LDV. De klasse komt in het adres (`#velden=<dataset>|<klasse-IRI>`), dus een veldenlijst
    is door te sturen.
  - Tot 100.000 objecten telt de pagina de hele klasse. Daarboven een steekproef van vijf blokken van 1.000, gelijk
    gespreid over de klasse (`OFFSET`): een telling over alle 3,3 miljoen kennisregistraties geeft na een minuut een
    time-out, en de eerste 5.000 zijn allemaal van één soort (6 van de 15 velden). Gespreid: 8 s. Een veld dat zelden
    gevuld is, kan in de steekproef ontbreken; dat staat erbij.
  - De velden zijn geteld binnen de graph van de klasse. Een eigenschap van hetzelfde object in een andere graph
    staat dus bij die graph, niet hier.
  - Label en definitie: heeft de dataset zelf een `rdfs:label`/`skos:prefLabel` of `skos:definition`/`rdfs:comment`
    bij de eigenschap, dan staat die erbij (Nederlands gaat voor). In `rce/cho` is dat de CEO-ontologie.
  - Een dataset zonder klassen (een zoekprojectie: elk document is één platte lijst velden) krijgt meteen de velden,
    geteld in de eerste 5.000 documenten.
  - **Muurschilderingen: veldnamen uit de invoer** (`velden-muur.json`). In de linked data staat bij een veld alleen de
    eigenschap (`sdo:artworkSurface`), niet hoe het in de invoer heet ("grondlaag") en wat erin hoort. Dat staat in de
    invoertemplates van het bronsysteem (Omeka S, `muurschilderingendatabase.nl/api/resource_templates`). Die API geeft
    geen CORS-koppen, dus `scripts/maak_velden_muur.py` legt de templates vast: per klasse per eigenschap de veldnaam,
    de instructie en of het veld verplicht is (10 klassen, 4 tot 28 velden). De pagina zet ze bij de live telling, en
    meldt welke velden wel in de invoer staan maar bij geen enkel object gevuld zijn. Opnieuw maken na een wijziging
    van de templates: `python scripts/maak_velden_muur.py` vanuit de map `site`. Ontbreekt het bestand, dan toont de
    pagina alleen de eigenschappen.
  De monitor vergelijkt tellingen, geen losse triples. De reeks begint op 23 november 2026.

Stand 3 december (meting van 2 december): 8 meetdagen, geen meting op 28 november en 1 december; de klasse
`ceo:Rijksmonument` telt 67.496 objecten (onveranderd sinds 23 november), waarvan 63.133 met de juridische status
rijksmonument (live geteld in rce/cho; de monitor telt per klasse, niet per status), onderzoeksgebieden +153, vondsten +203, zaken +239. De grootste sprong:
`ceo:heeftVertrouwelijkAanduiding` van 253.162 naar 491.488 (+238.326) zonder dat het aantal objecten meegroeit; dat
wijst op een wijziging in de verwerking, na te vragen bij de bron.

Bekende fouten (`#kwaliteit`):

| Bron | Meting | Stand 3 december | Verwacht |
|---|---|---|---|
| Beeldbank | plaatsen van kaarten met meer dan één provincie | 0 (was 4 op 1 december) | opgelost met de oogst van 1 december (ETL-fix gemeentecode); de bron heeft de fout nog |
| Beeldbank | monumentnummers die niet bestaan of complexnummers zijn | 41 nummers, 371 objecten (20 november, niet live) | melden |
| Bibliotheek | koppelingen naar het ABR-begrip dat niet bestaat | 435 | melden bij Adlib |
| Bibliotheek | onderwerpen zonder label | 17 (cht 12, bw 3, abr 1, aot 1) | |
| Bibliotheek | Elastic in de pas met de bron | 337.297 = 337.297 | gelijk |
| AKB | bestanden met een kapotte link | 22.193 van 22.193 (503) | PDF's via DANS |
| AKB | rapporten met een zaaknummer (toegevoegd 7 december) | 10.645 van 46.449 (23%), live; onderzoeksmeldingnummer bij 21.091 en Archisnummer bij 12.927 rapporten | het zaaknummer is de enige sleutel naar onderzoek en vondsten in `rce/cho` |
| AKB | rapporten die via het zaaknummer aan een onderzoek hangen (toegevoegd 7 december) | 6.624 van 46.449 (14%), waarvan 2.578 met vondstlocaties (7 december, niet live: de vergelijking van 10.297 zaaknummers met 59.582 onderzoeksgebieden loopt in één vraag tegen de tijdslimiet van het endpoint) | advies ETL: het onderzoeksmeldingnummer meenemen naar het onderzoeksgebied (zie "Vondsten bij het onderzoek") |
| Gemeentegeschiedenis | nieuwe gemeenten met een eigen grens | 1 van 5 | 5 van 5 na laden van de omzetting van 1 december |
| Geodiensten | waterlopen per jaar geven alle jaren | 12 jaren in de laag van 2000 | 1; melden |
| PDOK | versiedatum van de beschermde gebieden (steekproef 1.000) | 2019-07 tot 2026-12 | info |

## De vijftien voorbeelden (`#voorbeelden`, `voorbeelden.json`)

Elst en de veertien voorbeelden uit het voorbeeldendoc (20 november), elk met een link naar het objectscherm, één of twee
zoekvragen en de zoekset "gemeente … door de tijd". De inhoud komt pas bij het openen live uit de bronnen.

- Negen monumenten openen op rijksmonumentnummer (`#rm=…`).
- De vijf archeologische vindplaatsen openen op `#vondst=<vondstlocatie>,<waarnemingsnummer>`: de vondstlocatie uit CHO (via Erfgoed-ceo), RADAR en BoneInfo op het waarnemingsnummer uit Archis. De ligging: de geleende geometrie uit CHO (alleen Valkenburg heeft die), anders het punt uit RADAR of BoneInfo; de vondstlocaties zelf hebben in CHO geen geometrie.
- Getest op 1 december, alle vijftien: de aantallen kloppen met het doc (bv. Wijk bij Duurstede 43 beelden en 2 bibliotheekrecords, Valkhof 326 en 13, Dordrecht 1.170 en 31 en geen koppeling met Monumenten in Nederland; Valkenburg 4 RADAR-sites en 17 BoneInfo-clusters), en gemeente door de tijd geeft dezelfde rijtjes als het doc.

**Grenzen in de gemeentegeschiedenis:** gemeentegeschiedenis.nl hangt de eerste grens van een nieuwe gemeente aan het document van een voorganger, met de naam van de nieuwe gemeente: "Elst, 2001" heet Overbetuwe, "Graafstroom, 2013" heet Molenwaard, "Leek, 2019" heet Westerkwartier, "Sneek, 2011" heet Súdwest-Fryslân. Daarom hebben Overbetuwe en Westerkwartier zelf geen grenzen. De omzetting (`C:\AI\gemeentegeschiedenis-plato`) neemt die naam over op de grensattestatie (`plato:attests_name`); de pagina gebruikt die naam, niet de gemeente waar de attestatie over gaat. Op 1 december is de omzetting aangepast: 157 van zulke grenzen staan nu bij de opvolger (Overbetuwe 2001, Molenwaard 2013, Westerkwartier 2019). Werkt in de LDV pas na het opnieuw laden van `data/gemeentegeschiedenis.trig` en het bijwerken van de Virtuoso-service; de pagina werkt met beide versies.

**Beeldbank sneller:** eerst 24 beelden kiezen in een subquery, dan de details; sorteren over alle beelden met details duurde bij Dordrecht 20 s, nu 0,2 s.

## Oude kaarten en OGC API (objectscherm)

- **Oude kaart**, onder de tijdschuif: alle oude kaarten op het punt, op jaar, met een schuif voor de dekking. Twee bronnen:
  - **Allmaps**: gegeorefereerde scans uit collecties; welke kaarten er zijn staat in `oude-kaarten.json` (5.302 kaarten, overgenomen uit `C:\AI\elastic-ceo\web`, gemaakt op 21 oktober). Het beeld komt als tegels van de Allmaps Tile Server. Bij de kerk van Elst: Bonneblad 511 uit 1871, 1890, 1900, 1903, 1907, 1920 en 1931 (TU Delft) en vier bladen van de Waterstaatskaart (UB Utrecht).
  - **RCE-GeoServer**: de historische rasterkaarten (WMS zonder WFS): Atlas van de wederopbouw (1930, 1970, 2010), historische kaarten van de Waddenzee (1584-1799), paleohoogte (T0-T3), KLD-kaart. De omvang in de capabilities is te grof (Groningse en Amsterdamse kaarten "liggen" volgens de bbox ook over Elst), dus de pagina vraagt per kandidaat een proefbeeld van 128 × 128 op en neemt alleen kaarten met meer dan 2% beeld. Bij Elst: t0-t3 paleohoogte en de KLD-kaart.
- **Minuutplan**: het blad uit de WFS (`misc:Minuutplanbegrenzingen`) staat als gestippelde omtrek op de kaart; de scan zelf staat in de beeldbank (`rce/afbeeldingen`), niet in Allmaps.
- **OGC API Features (PDOK)**: `https://api.pdok.nl/rce/beschermde-gebieden-cultuurhistorie/ogc/v1`, collecties `rce_inspire_polygons` en `rce_inspire_points` (INSPIRE: rijksmonumenten, gezichten, werelderfgoed; CORS `*`). Bij de kerk van Elst: RM 14947, 14948, 531051 en de Neder-Germaanse Limes. **Elk object heeft een eigen versiedatum** (`versionid`): bij Elst november 2021, elders tot december 2024 (steekproef van 1.000 punten op de pagina `#kwaliteit`). De RCE-GeoServer zelf heeft geen OGC API (`/ogc/...` geeft 404).

## Gemeente door de tijd (`tijd.js`)

Live uit `rce/gemeentegeschiedenis` (PLATO-model; graphs `gemeentegeschiedenis` 1812-2021, `tooi` voor de herindelingen
daarna, `identiteit` als koppeling).

- **Zoeken op `gemeente <naam>`** (bv. `#zoek=gemeente Overbetuwe`): de pagina maakt eerst een zoekset. Die bestaat uit de gemeente, haar opvolgers tot nu (samengevoegd, opgenomen, opgevolgd, verdeeld; niet de losse gebiedsoverdrachten) en de gemeenten die samen in de huidige zijn opgegaan. Daarna zoekt hij in elke bron op al die namen. Bij elke treffer staat welke naam erin voorkomt, met de naam van nu ("Valburg: gemeente tot 2001, nu Overbetuwe"). Gemeten: gemeente Elst of Overbetuwe geeft Elst, Overbetuwe, Heteren en Valburg; BoneInfo dan 38 in plaats van alleen de records onder Overbetuwe. Gemeente Molenaarsgraaf geeft Graafstroom (1986), Molenwaard (2013) en Molenlanden (2019), plus Giessenlanden.
- **Objectscherm, blok "Gemeente door de tijd"**: in welke gemeente het punt lag, per grens (1812-2021), en waarin die gemeente daarna opging. Een klik op een jaar tekent die grens op de kaart. Kerk van Elst: grenzen van Elst uit 1812, 1818, 1967, 1974, 1998 en 2001, en op 1 januari 2001 samengevoegd tot Overbetuwe (die zelf geen grenzen in de dataset heeft).
- **Welke ingang:** alles via de gewone SPARQL-ingang (Speedy, 0,05 s per query), behalve de punt-in-grensquery (`geof:sfIntersects`), die alleen op de Virtuoso-service werkt (0,1 s). Zet de gemeente direct in het patroon (`VALUES`): een `FILTER(?van = ?x)` achteraf liet de Virtuoso-service vastlopen (503, 1 december).
- **Nog niet:** gelijknamige gemeenten (`Bergen_NH`, `Bergen_Li`) worden alleen op de exacte schrijfwijze gevonden; woonplaatsen (twee keer Elst: Overbetuwe en Rhenen) worden nog niet onderscheiden; gemeenten die pas na 2021 zijn ontstaan staan alleen in `tooi` en worden op naam nog niet gevonden.

Zoekvraag: losse woorden worden `woord1 AND woord2`. Niet via `default_operator: AND`: dan moeten alle woorden in één
veld staan, en in de bibliotheek staat "tempel" in de samenvatting en "Elst" in de plaats (0 in plaats van 15 treffers).

## Gemeten op 1 december 2026 (Elst, RM 14948)

- "tempels Elst": kennisregistratie 6 (Grote Kerk bovenaan), Monumenten in Nederland 2, AKB 14, bibliotheek 15, dierresten 5, plantenresten 1.
- Objectscherm: 64 beelden, 2 bibliotheekrecords, 1 passage in Monumenten in Nederland, 61 treffers in de buurt, 27 van 27 gekozen kaartlagen met een waarde, minuutplan MIN05055I02 met beeld.
- Alle kaartlagen: 489 bevraagd in ongeveer 45 s (6 tegelijk), 70 met iets op het punt, 1 fout (een Saba-laag), 8 afgeschermd.
  Sinds 10 december staat de lijst onder een vouw, zonder de 27 lagen die al in "Kaartlagen op dit punt" staan; open
  staat alleen de telling per groep (bij Elst op 10 december: 54 in de lijst, 27 al erboven, 68 s).
  Sinds 11 december staat de uitleg in de Hulp, als bijlage (`#hulp=kaartlagen`, `h2#hulp-kaartlagen` in `index.html`;
  `route` in `app.js` springt naar `hulp-<waarde>`). Alleen voor `SELECTIE` is een leesbare regel gemaakt (en soms
  een link naar het document). De downloadlinks (`laagAls`) staan sinds 11 december ook in de lijst van alle lagen,
  bij elke laag met WFS (`l.w` in `lagen.json`); bij een laag zonder WFS staat "alleen als kaartbeeld (WMS)". Van de
  489 gevraagde lagen hebben er 341 WFS en 148 alleen WMS. Getest bij Elst op 11 december: 54 lagen in de lijst, 49 met
  de drie links en 5 alleen kaartbeeld. Bronfout: `kloosterkaart:kloosterkaart_kapittels` geeft als GeoJSON voor de
  hele laag HTTP 400 (`ArrayIndexOutOfBoundsException` in de GeoServer; met `count=1` gaat het goed), CSV en Shapefile
  werken. De links zijn niet per laag nagelopen. Een link naar het kaartbeeld zelf (WMS GetMap) is
  geprobeerd en weggelaten: `misc:KLDkaart` gaf een foutmelding in plaats van een beeld. De 348 die eerder in de bronregel stond, telde 7
  afgeschermde lagen mee.

## Bekende punten

- **Bronfout geodiensten:** elke jaarlaag `paleogeografischekaarten:paleogeografie_waterlopen_<jaar>` geeft via WFS alle 12 jaren terug (26 MB per aanroep, de hele landelijke kaart). Onder belasting weigert de server dan met HTTP 400. De pagina houdt alleen het jaar van de laag over, en vraagt een laag die via WFS mislukt opnieuw op via WMS GetFeatureInfo. Te melden bij de beheerder van de geodiensten.
- Elke WFS/WMS-aanroep: eerst `{workspace}/ows`; bij een fout na een halve seconde het algemene `/ows`.
- Veel zoeksets tegelijk (vijftien parallel) geven 503 bij de SPARQL-ingang van `rce/gemeentegeschiedenis`; in de demo loopt er steeds één.
- Het paneel API-verkeer tekent met `setTimeout`, niet met `requestAnimationFrame`: die loopt niet in een verborgen tabblad.

## Bestanden

| Bestand | Wat |
|---|---|
| `index.html`, `style.css` | pagina en opmaak; Leaflet 1.9.4 van unpkg (met SRI), kaart van PDOK |
| `app.js` | de schermen, de routering en het paneel API-verkeer |
| `api.js` | elke aanroep: duur, status, treffers, time-out, curl; op de server een eigen logboek per aanroep (`zetLogbron`) |
| `bronnen.js` | de Elastic-services en hoe een treffer eruitziet |
| `kaartlagen.js` | WFS/WMS op een punt, punt-in-vlak, de gekozen lagen en de reeks met alle lagen |
| `tijd.js` | gemeente door de tijd: zoekset, punt door de tijd, grens tekenen |
| `status.js` | datacontrole: de ingang `#controle`, de tabbladen, `#status` (diensten en pipelines) en `#kwaliteit` (datasets, catalogus, bekende fouten) |
| `aanwas.js` | datacontrole: `#aanwas`, de dagtellingen van `rce/cho` uit de CHO Diff Monitor (`rce/diff-cho`) |
| `velden.js` | datacontrole: `#velden`, de datadictionary: klassen per graph en velden per klasse, live uit de SPARQL-ingang van een dataset |
| `velden-muur.json`, `scripts/maak_velden_muur.py` | de veldnamen en invoerinstructies van de muurschilderingendatabase (uit de Omeka-templates), en het script dat het bestand maakt |
| `dans.js` | een DANS-rapport openen op de pagina met het zoekwoord |
| `zoek.js` | zoeken in trappen per bron, en de nummerketen (nummer, in de buurt, naam) |
| `dossier.js` | het dossier op de pagina: tekent het overzicht dat `plek.js` samenstelt |
| `plek.js` | het overzicht van één plek of object: de kennisregistratie, de sleutels en de andere bronnen; zonder DOM, gebruikt door `dossier.js` en `plek-api.js` |
| `plek-api.js` | de API `/api/plek`: het overzicht als JSON; zonder DOM, gebruikt door `server.mjs` en de Worker |
| `gebied.js` | gezichten en werelderfgoed: herkennen en kiezen (ook meer gezichten samen), het vlak, de monumenten en functies erin, de buren, per bron wat erin ligt |
| `gebieden.json`, `scripts/maak_gebieden.py` | per gezicht de gemeente, plaats en provincie (die het gezicht zelf niet heeft), en het script dat het bestand maakt uit de LDV |
| `muur.js` | de muurschilderingen via SPARQL (`rce/Muurschilderingen`) |
| `projectie.js` | van CEO naar één document: de paden in `rce/cho` naast het document in de zoekprojectie |
| `vragen.js` | vragen aan de kennisgraaf (`#sparql`): vijf klare SPARQL-vragen op `rce/cho` over architecten, met tabel, kaart en downloads |
| `download.js` | downloads: CSV en GeoJSON van wat op het scherm staat, en een aanroep uit het paneel API-verkeer als CSV |
| `ogc.js` | OGC API Features op de zoekprojectie (`/ogc`); zonder DOM, gebruikt door `server.mjs` en de Worker |
| `verwijzingen.js` | de vaste verwijzingen naar buiten de LDV (handle, monumentenregister, kennisbank) per soort object; zonder imports, gebruikt door `bronnen.js` en `ogc.js` |
| `versie.js` | het versienummer van de demo, op één plek: voor de kopregel van de pagina, `/ogc` (startpagina en OpenAPI) en `/api/plek` (`over.versie`). Zie `CHANGELOG.md` in de hoofdmap |
| `adres.js` | zoeken op adres: de Locatieserver van PDOK, en het rijksmonument op het adres via het BAG-verblijfsobject; zonder DOM, gebruikt door `app.js` en `plek-api.js` |
| `worker/worker.js`, `wrangler.jsonc`, `.assetsignore` | de Cloudflare Worker voor online (inlog en proxyroutes) |
| `voorbeelden.json` | de vijftien voorbeelden |
| `oude-kaarten.js`, `oude-kaarten.json` | Allmaps: index van gegeorefereerde kaarten en de hulpfuncties (overgenomen uit `elastic-ceo`) |
| `geo.js` | WKT naar Leaflet (overgenomen uit `C:\AI\elastic-ceo\web\geo.js`) |
| `lagen.json` | de 497 kaartlagen uit `C:\AI\demo\geodiensten\inventaris.csv` (zonder test- en bewerkingslagen) |
| `server.mjs` | lokale server: deze bestanden, de proxyroutes, `/ogc` en `/api/plek` |

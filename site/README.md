# LDV-demo: de demopagina

Kale demopagina voor de stuurgroep van 17 december 2026. De demo is **intern**: voor de architecten en de projectmanager (besluit van de gebruiker, 1 december). Daarom mag de interne Rijkscollectie erin. Hij doorzoekt met één vraag alle Elastic-services van de LDV,
toont per rijksmonument wat de bronnen weten, en laat in het paneel **API-verkeer** elke aanroep zien: methode, URL, query
of body, status, duur, aantal treffers, het ruwe antwoord en "kopieer als curl". De website slaat zelf niets op. Alle aangeroepen diensten staan CORS toe; alleen de interne Rijkscollectie en de PDF's van DANS lopen via proxyroutes van de eigen server (zie hieronder).

Starten (lokaal): `node C:\AI\demo\site\server.mjs` en open http://127.0.0.1:4180. In de Claude-app heet de configuratie `ldv-demo`.

## Schermen

| Scherm | Adres | Wat het aanroept |
|---|---|---|
| Zoeken | `#zoek=tempels Elst` | negen bronnen tegelijk (acht Elastic-services, waaronder sinds 2 december de beeldbank, en de muurschilderingen via SPARQL): Erfgoed-ceo, Monumenten in Nederland, AKB, Bibliotheek, Boneinfo, Radar en de Rijkscollectie (via de proxy); treffers met geometrie op de kaart |
| Object | `#rm=14948` | gemeente door de tijd (zie hieronder), register (SPARQL `rce/cho`, formeel standpunt), beeldbank (SPARQL `rce/afbeeldingen`), bibliotheek en Monumenten in Nederland (Elastic, op rijksmonumentnummer), in de buurt (Elastic `geo_shape`, ± 250 m), 27 gekozen kaartlagen (WFS met punt-in-vlak), minuutplan-keten (WFS → `rce/afbeeldingen`), en op verzoek alle 497 kaartlagen |
| Plek | `#plek=51.98298,5.33735` | alles rond een punt zonder eigen object: gemeente door de tijd, beschermd gebied, in de buurt (ook op de kaart: rijksmonumenten, archeologie, vondsten), kaartlagen, oude kaarten; geopend vanuit een treffer met alleen een ligging, of met een klik op de kaart |
| Hulp | `#hulp` | uitleg van alle schermen, de zoeksyntax en het paneel API-verkeer |
| Schaal | `#schaal` | live tellingen: totalen van de Elastic-services, rijksmonumenten en zaakkoppelingen in `rce/cho` |
| Datacontrole | `#controle`, `#status`, `#kwaliteit`, `#aanwas` | diensten en pipelines, datasets en bekende fouten, en de dagelijkse aanwas van `rce/cho` (zie "Datacontrole") |

Tijdschuif op het objectscherm: de paleogeografische kaarten (9000 v.Chr. tot 2000) als WMS over de kaart.

**Een object kiezen** (na de vraag "waarom is onder Object alleen Elst?", 2 december): het menu "Object" gaat naar het laatst geopende object (onthouden in `sessionStorage`; eerst de kerk van Elst). Bovenaan elk objectscherm staat een keuzebalk: een rijksmonumentnummer, een van de vijftien voorbeelden, of een klik op de kaart (popup "alles over deze plek"). Elke zoektreffer met een ligging maar zonder monumentnummer heeft een link naar het objectscherm van die plek; ook de popups op de zoekkaart. Elk scherm heeft bovenaan een korte uitleg met een link naar `#hulp`.

## Eén route: zoek, kies, overzicht (2 december)

Aanleiding: zes menuknoppen (Zoeken, Object, Dossier, Voorbeelden, Schaal, Hulp) waren niet uit te leggen. Nu is er één route, met een stappenbalk bovenaan elk scherm:

1. **Zoek**: typ een naam of plaats (bijvoorbeeld "Maastricht").
2. **Kies een treffer**: elke treffer met een monumentnummer of een ligging heeft een knop **Bekijk overzicht**. In de kolom Kennisregistratie staan rijksmonumenten bovenaan (`voorkeur` in `bronnen.js`).
3. **Overzicht**: één pagina per monument of plek, met de kaart, het register, de beeldbank, de Rijkscollectie, rapporten/boeken/passages (het dossier, ingebed, met "via welke sleutel"), gemeente door de tijd, beschermd gebied, in de buurt en de kaartlagen.

- Menu: Zoeken, Voorbeelden, Hulp, **Datacontrole** (diensten, datakwaliteit en data-aanwas, zie hieronder), en rechts **Object** (het laatst geopende overzicht; eerst de kerk van Elst). De schaal staat onderaan de hulppagina.
- Het losse dossier (`#dossier=<naam>`) blijft voor plekken die geen rijksmonument zijn (De Groote Scheere); is de beste treffer een rijksmonument, dan gaat de pagina door naar het overzicht van dat monument.
- **Rijkscollectie op het overzicht**: een eigen blok, gezocht op naam (de Rijkscollectie hangt niet aan een monument). De zoekvraag komt uit `voorbeelden.json` (veld `rk`), anders de naam en plaats van het monument, anders de laatste zoekvraag; ze staat in een invulveld en is aan te passen. Nieuwe Kerk Delft: 13 werken.
- **Kaart: één laag tegelijk.** De landschapsschuif en een oude kaart sluiten elkaar uit (twee kaarten over elkaar leest niemand). De zeekaarten van de GeoServer verschijnen alleen in hun eigen gebied; een egaal proefbeeld telt niet als kaart.
- **Zoeken op naam in het overzicht** eist de plaats of gemeente van het object, en alleen in het plaatsveld van de bron ("Elst" is ook een achternaam; een "Grote Kerk" zonder ligging kan overal staan).
- **Een getal is een nummer.** Bestaat de zoekvraag alleen uit cijfers, dan zoekt elke bron precies in zijn nummervelden (`nummers` in `bronnen.js`: rijksmonumentnummer; bij de AKB ook zaaknummer, AKB-nummer, onderzoeksmelding- en Archisnummer; bij de bibliotheek ook het catalogusnummer; bij BoneInfo en RADAR het waarnemingsnummer), niet in adressen of teksten. "1234" gaf eerst 59 objecten met huisnummer of perceel 1234; nu alleen rijksmonument 1234 (Amsterdam). Boven de kolommen staat dat het als nummer is gelezen, met een knop naar het overzicht van dat rijksmonument en een link om toch als tekst te zoeken (`"1234"`).
- **Dode links hersteld (te regelen in het LDV-beheer):** de IRI's van AKB (`…/akb/id/<nummer>`), BoneInfo (`…/archeozoologie/id/…`) en RADAR (`…/archeobotanie/id/…`) geven op de site een 404 ("Dataset 'id' does not exist"). Nagemeten op 2 december: voor AKB bestaat de doorverwijsregel wél (`…/akb/id/` → `akb/akb`) en de redirect-API volgt hem (`/redirect?iri=…` geeft 302 naar de browser van `akb/akb`). Maar de webserver stuurt het adres niet door naar die API: `akb` is ook de naam van een account, dus `/akb/id/…` wordt gelezen als account `akb`, dataset `id`. Bij `cho-kennis` gaat het goed omdat er geen account met die naam is. Voor BoneInfo en RADAR bestaat er geen regel, en ook daar is het eerste padsegment een accountnaam (`archeozoologie`, `archeobotanie`). Nodig: op de webserver de paden `/akb/id/`, `/archeozoologie/id/` en `/archeobotanie/id/` doorsturen naar de redirect-API, en twee regels toevoegen (naar `archeozoologie/boneinfo` en `archeobotanie/radar`). Ook de IRI's van de Rijkscollectie (`…/rce/rijkscollectie-rce/id/…`) geven 404 zonder inlog. Tot dan linkt de pagina naar de browser van de dataset (`…/akb/akb/browser?resource=<IRI>`).
- Kwaliteitscontrole (lijst `front-end-kwaliteitscontrole-nl.md`), hersteld: favicon en meta description toegevoegd, een `h1` op elk scherm, zichtbare focus, onbekend pad geeft 404 (was 500), geen `console.log`. Niet van toepassing voor een interne demo achter een inlog: sitemap, canonical, social preview (de pagina staat op `noindex`). Nog niet gedaan: testen op telefoon en tablet, en volledig met het toetsenbord.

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
| 4 | samenvoegen: zelfde catalogusnummer, of zelfde titel en jaar, is één regel ("staat ook in: Bibliotheek"); alles op volgorde van tijd |

Getest: De Groote Scheere (geen rijksmonument: 13 objecten, 6 zaaknummers; het rapport uit 2015 is gevonden via naam, via zaaknummer 2381824100 én binnen 500 m, en staat ook in de bibliotheek; DANS-knop) en Grote Kerk Elst (39 objecten, 3 monumentnummers, 54 onderdelen uit 7 bronnen). De andere voorbeeldlinks op de dossierpagina zijn nog niet nagelopen. De beeldbank koppelt alleen op monumentnummer; op naam kan zodra de Elastic-service Afbeeldingen draait.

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
  of "beschermd" ("Gezicht op Delft" is een schilderij). Onder het zoekveld staat een keuzelijst met alle gebieden.
  Past de naam bij meer gebieden, dan kiest de pagina de best passende en toont de andere als keuze.
- **Wat ligt erin.** De pagina haalt het vlak op en telt de rijksmonumenten erin (`geo_shape within`, op de eigen en de
  geleende geometrie). Daarna per bron:
  - bron met een ligging (kennisregistratie, AKB, BoneInfo, RADAR): wat in het vlak ligt;
  - bron met rijksmonumentnummers (bibliotheek, Monumenten in Nederland, muurschilderingen): wat hoort bij de
    rijksmonumenten in het vlak (een `terms`-vraag, of `VALUES` in SPARQL, met alle nummers);
  - anders (Rijkscollectie): op de naam van het gebied.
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
  Data-aanwas tellen live met SPARQL (63.133); gebieden en de buurt tellen in Elastic.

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

## Muurschilderingen (`muur.js`, 2 december)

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
- **Online:** dezelfde route in een Cloudflare Worker, met het token als secret en een inlogpagina (zoals `elastic-rijkscollectie`), ook al is de demo intern. Nog niet gebouwd; deploy alleen met akkoord. De DANS-PDF's gaan via dezelfde Worker (DANS levert ze als download en zonder CORS).

## DANS-rapporten op de vindplek (`dans.js`, `/api/dans/...`)

AKB-rapporten met een DANS-DOI hebben een knop "open het rapport op de vindplek (DANS)": op het zoekscherm, en op het objectscherm in "in de buurt" (daar met de laatste zoekvraag).

- **Proxy in `server.mjs`.** De API van het Data Station Archaeology geeft geen CORS-header en levert een bestand via een 303 naar de objectstore van SURF, als download. De server:
  - `GET /api/dans/files?doi=10.17026/dans-…`: titel en de PDF's van de dataset (id, naam, grootte, besloten);
  - `GET /api/dans/pdf/<id>`: volgt de doorverwijzing (alleen naar `objectstore.surf.nl`) en geeft het bestand inline door, met `Range` (206), zodat de browser alleen de stukken ophaalt die hij nodig heeft;
  - `HEAD /api/dans/pdf/<id>`: type en grootte.
  - Niets wordt opgeslagen of gecachet.
- **Zoeken in de PDF.** pdf.js 3.11.174 (cdnjs) leest de tekst van elke pagina en telt de zoekwoorden. Woorden uit de titel van het rapport (meestal de plaats) tellen niet mee: "tempels Elst" zoekt naar "tempel". De PDF opent bij de eerste vermelding en springt na het tellen naar de pagina met de meeste vermeldingen; een inhoudsopgave of voorwoord gaat achteraan. Knoppen tonen de acht pagina's met de meeste vermeldingen. Elke sprong is een nieuw iframe (de PDF-viewer van Chrome negeert een gewijzigd `#page`).
- **Gemeten op 1 december**, Elst-rapport (ZAR 31, DANS-ZRP-6RNN, 250 pagina's, 64 MB): "tempel" 448 keer op 100 pagina's, alle pagina's doorzocht in ongeveer 16 s; de PDF opent op pagina 150 (25 vermeldingen: tempel II, de monumentale tempels, het tempelterrein). Een rapport van 33 pagina's: 0,5 s.
- **Online:** dezelfde routes in de Worker (samen met de Rijkscollectie).

## Online zetten (Cloudflare Worker, `worker/worker.js`, `wrangler.jsonc`)

Online draait de demo als Cloudflare Worker op `ldv-demo.<subdomein>.workers.dev`, naar het voorbeeld van `C:\AI\elastic-rijkscollectie`. De Worker draait vóór de statische bestanden (`run_worker_first`):

- **Inlog voor de hele site**: eigen inlogpagina (`/login`), ondertekend sessiecookie (7 dagen, `HttpOnly`, `SameSite=Lax`, online `__Host-`), 1 s vertraging bij een foute poging; `/logout` meldt af. Zonder inlog: `/api/...` geeft 401, de rest gaat naar `/login`. Alleen `style.css` is vrij (voor de inlogpagina).
- **Dezelfde proxyroutes als `server.mjs`**: `/api/rk` (Rijkscollectie, token als secret), `/api/dans/files`, `/api/dans/pdf/<id>`.
- **Statische bestanden**: deze map, zonder wat in `.assetsignore` staat (`server.mjs`, `worker/`, `wrangler.jsonc`, `README.md`, ...). Getest: die geven ook na inlog 404.
- **Headers**: Content-Security-Policy met alleen de diensten die de demo aanroept (unpkg en cdnjs voor Leaflet en pdf.js, PDOK, memorix, Allmaps, de GeoServer, de LDV-API, de OGC API van PDOK, en voor de datacontrole de GitHub-API en het NDE Datasetregister); voor de PDF-route alleen `frame-ancestors 'self'`, anders kan het venster de PDF niet tonen. `noindex`, `no-store`.
- **Secrets**: `AUTH_USER`, `AUTH_PASS`, `TRIPLY_TOKEN`. Zonder secrets geeft de Worker 503 op alles (dicht, niet open).

Lokaal testen (getest op 1 december: inlog, zoeken met zeven bronnen, objectscherm met oude kaarten en tijdschuif, DANS-rapport op p. 150, geen CSP-fouten; op 3 december de datacontrole: `#status` 28 × in orde, inclusief de GitHub-API, catalogus 6 van 6 via het NDE Datasetregister, `#aanwas`, geen CSP-fouten): de startconfiguratie `ldv-demo-worker` (poort 8787). Die zet `AUTH_USER` en `AUTH_PASS` als lokale testwaarden in de omgeving en laat `TRIPLY_TOKEN` uit de Windows-gebruikersvariabele komen; wrangler leest ze uit de omgeving ("Using secrets defined in process.env"). **Geef het token niet als `--var` mee**: `npx` zet de hele opdrachtregel in zijn log.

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

**Deployen vanuit de hoofdmap (3 december).** `npx wrangler deploy` in `C:\AI\demo` in plaats van `C:\AI\demo\site` maakte zelf een `wrangler.jsonc` met alleen statische bestanden. Het gevolg was een tweede Worker, `demo.<subdomein>.workers.dev`: de nieuwe pagina's, maar zonder inlog en zonder proxyroutes. Daar gaf een DANS-rapport "HTTP 404" en bleef de Rijkscollectie leeg. Het bestand in de hoofdmap beschrijft nu dezelfde Worker `ldv-demo` (met `main` en `run_worker_first`), dus deployen kan vanuit beide mappen. Controle na een deploy: wrangler meldt `ldv-demo`, en het adres vraagt om in te loggen. De Worker `demo` kan weg met `npx wrangler delete --name demo`.

## Datacontrole: diensten, datakwaliteit en data-aanwas (`status.js`, `aanwas.js`, 3 december)

Sinds 3 december een eigen onderdeel in het menu, met drie pagina's als tabbladen. Het neemt de aanpak over van twee
eigen projecten:

- de **Databeheer Cockpit LDV** (`C:\AI\projects\databeheer-cockpit-ldv`, github.com/jolietjakeblues/databeheer-cockpit-ldv):
  diensten, pipelines, datasets en de catalogus naast het NDE Datasetregister, elk met een oordeel;
- de **CHO Diff Monitor** (`C:\AI\cho-diff-monitor`, github.com/cultureelerfgoed/cho-diff-monitor): elke ochtend de
  tellingen per klasse en per eigenschap van `rce/cho`, als daggraph in `rce/diff-cho`.

Alles meet live vanuit de browser, zonder token. Elke meting loopt via `call()` en staat dus in het paneel API-verkeer,
met de curl-opdracht; "opnieuw meten" doet alles opnieuw. Oordeel per regel: in orde, traag (meer dan 3 s), let op, fout,
info. Een meting die niet lukt door de controle zelf (bijvoorbeeld de limiet van GitHub) is "info: onbekend", geen fout:
dat zegt niets over de dienst (zelfde regel als de cockpit).

- **`#controle`**: de ingang, met de drie pagina's in gewone woorden.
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

## Bekende punten

- **Bronfout geodiensten:** elke jaarlaag `paleogeografischekaarten:paleogeografie_waterlopen_<jaar>` geeft via WFS alle 12 jaren terug (26 MB per aanroep, de hele landelijke kaart). Onder belasting weigert de server dan met HTTP 400. De pagina houdt alleen het jaar van de laag over, en vraagt een laag die via WFS mislukt opnieuw op via WMS GetFeatureInfo. Te melden bij de beheerder van de geodiensten.
- Elke WFS/WMS-aanroep: eerst `{workspace}/ows`; bij een fout na een halve seconde het algemene `/ows`.
- Nog niet gebouwd: beeldbank als Elastic-bron (wacht op de oogst). De Worker is gebouwd en lokaal getest, nog niet gedeployed.
- Veel zoeksets tegelijk (vijftien parallel) geven 503 bij de SPARQL-ingang van `rce/gemeentegeschiedenis`; in de demo loopt er steeds één.
- Het paneel API-verkeer tekent met `setTimeout`, niet met `requestAnimationFrame`: die loopt niet in een verborgen tabblad.

## Bestanden

| Bestand | Wat |
|---|---|
| `index.html`, `style.css` | pagina en opmaak; Leaflet 1.9.4 van unpkg (met SRI), kaart van PDOK |
| `app.js` | de schermen, de routering en het paneel API-verkeer |
| `api.js` | elke aanroep: duur, status, treffers, time-out, curl |
| `bronnen.js` | de Elastic-services en hoe een treffer eruitziet |
| `kaartlagen.js` | WFS/WMS op een punt, punt-in-vlak, de gekozen lagen en de reeks met alle lagen |
| `tijd.js` | gemeente door de tijd: zoekset, punt door de tijd, grens tekenen |
| `status.js` | datacontrole: de ingang `#controle`, de tabbladen, `#status` (diensten en pipelines) en `#kwaliteit` (datasets, catalogus, bekende fouten) |
| `aanwas.js` | datacontrole: `#aanwas`, de dagtellingen van `rce/cho` uit de CHO Diff Monitor (`rce/diff-cho`) |
| `dans.js` | een DANS-rapport openen op de pagina met het zoekwoord |
| `zoek.js` | zoeken in trappen per bron, en de nummerketen (nummer, in de buurt, naam) |
| `dossier.js` | het dossier: alles over één plek of object, met de sleutel waarlangs het gevonden is |
| `gebied.js` | gezichten en werelderfgoed: herkennen, het vlak, de monumenten en functies erin, per bron wat erin ligt |
| `muur.js` | de muurschilderingen via SPARQL (`rce/Muurschilderingen`) |
| `worker/worker.js`, `wrangler.jsonc`, `.assetsignore` | de Cloudflare Worker voor online (inlog en proxyroutes) |
| `voorbeelden.json` | de vijftien voorbeelden |
| `oude-kaarten.js`, `oude-kaarten.json` | Allmaps: index van gegeorefereerde kaarten en de hulpfuncties (overgenomen uit `elastic-ceo`) |
| `geo.js` | WKT naar Leaflet (overgenomen uit `C:\AI\elastic-ceo\web\geo.js`) |
| `lagen.json` | de 497 kaartlagen uit `C:\AI\demo\geodiensten\inventaris.csv` (zonder test- en bewerkingslagen) |
| `server.mjs` | lokale server, alleen deze bestanden |

# Bibliotheek: wat er mis is met het nieuwe model

> **Stand 1 december 2026.** Wat hieronder staat, is grotendeels achterhaald. Het nieuwe model is compleet: 216.831 boeken en 120.466 artikelen, samen 337.297 records met een priref. Het oude model (`graph/bib`) is uit de dataset verdwenen. Archeologische begrippen wijzen naar ABR 2 en RN 2 (bibliotheek-ETL, 55.191 koppelingen); de RN 2-graph is geïmporteerd. Nog over: 435 koppelingen naar een ABR-begrip dat niet bestaat, en 17 onderwerpen zonder label (live: pagina `#kwaliteit` van de demopagina). De Elastic-service `Bibliotheek` op `rce/bibliotheek-elastic` draait sinds 1 december.

Gemeten op 20 november 2026 in `rce/bibliotheek`, via de SPARQL-ingang.

Het nieuwe model (`graphs/books` en `graphs/article`, geüpload op 17 november 2026) is geen nieuwe versie van de hele catalogus, maar een deel ervan. Het oude model (`graph/bib`, geüpload op 17 maart 2025) is daardoor nog steeds het volledigst. Beide staan in dezelfde dataset.

## In getallen

| | Oud model (`graph/bib`) | Nieuw model (`books` + `article`) |
|---|---|---|
| Records | 320.652 | 182.335 (155.422 + 26.923) |
| Alleen in dit model | 138.327 | 10 |
| Records met een rijksmonument | 9.938 | 5.817 (4.790 + 1.027) |
| Verschillende rijksmonumenten | 6.511 | 3.454 |
| AKB-rapporten (het AKB-nummer is het catalogusnummer) | 46.428 van de 46.449 | 31.556 |

## Wat er mis is

1. **Het nieuwe model mist 43% van de catalogus.** 138.327 records staan alleen in het oude model. Het gat zit vooral in twee nummerreeksen:

   | Reeks | In het oude model | Ontbreekt in het nieuwe | |
   |---|---|---|---|
   | 2xxxxxxxx (vooral artikelen) | 118.447 | 92.182 | 78% |
   | 5xxxxxxxx (vooral rapporten) | 62.823 | 31.191 | 50% |
   | 1xxxxx (6 cijfers) | 33.694 | 1.999 | 6% |
   | 5-cijferige nummers | ruim 92.000 | enkele honderden | 0-2% |

   Voorbeeld: het rapport over de Grote Kerk van Elst (AKB 550017091) en het record "Kerkinterieur; Kleuronderzoek; Orgel" (500000832, RM 14948) staan alleen in het oude model.

2. **De koppeling met monumenten is bijna gehalveerd.** 3.198 rijksmonumenten hebben in het oude model literatuur en in het nieuwe niet; 141 hebben het alleen in het nieuwe.

3. **Het monument is een eigen resource zonder link naar CHO.** In het oude model staat `ceo:rijksmonumentnummer` op het record. In het nieuwe wijst `schema:about` naar `…/rce/bibliotheek/id/monument/<uuid>` (`schema:LandmarksOrHistoricalBuildings`), met alleen een `schema:PropertyValue` "rijksmonumentnummer". Er is geen verwijzing naar de CHO-URI (`…/cho-kennis/id/rijksmonument/<cho-id>`), dus koppelen kan alleen op nummer.

4. **Eigen termen zonder thesaurus.** `schema:about` wijst 376.848 keer naar eigen termen (`…/rce/bibliotheek/id/term/…`). Die 9.825 termen hebben alleen een type en een naam, geen verwijzing naar de CHT. Daarnaast zijn er 250.377 verwijzingen naar CHT-begrippen.

5. **Geen eenduidige exportdatum.** Binnen één upload van 17 november 2026 loopt `schema:sdDatePublished` van oktober 2024 tot juli 2026 (de grootste groepen: 6 mei 2026, 19 mei 2026, 21 juli 2026, 16 en 17 oktober 2024). Het lijkt een optelsom van deeloogsten.

6. **Twee modellen in één dataset, zonder aanduiding welke geldt.** Wie `?s a schema:Book` telt, krijgt 182.325 boeken dubbel, met verschillende URI's (`…/bib/id/…` en `…/rce/bibliotheek/id/…`).

7. **De koppeling met de AKB is niet vastgelegd.** Het AKB-nummer is het catalogusnummer, maar geen van beide modellen legt een `schema:sameAs` naar `…/akb/id/<nummer>`.

## Ook in het oude model

- 863 links naar digitale bestanden zijn verkeerd gecodeerd, bijvoorbeeld `https:%5C%5Carchisarchief.cultureelerfgoed.nl%5Cbibliotheek%5C…` (backslashes in plaats van schuine strepen).

## Voorstel

1. Exporteer de hele catalogus in het nieuwe model, of laat het oude model staan tot dat kan.
2. Koppel het monument aan de CHO-URI, of houd minstens `ceo:rijksmonumentnummer` op het record.
3. Koppel de eigen termen aan de CHT waar dat kan (`skos:exactMatch`).
4. Zet bij archeologische rapporten `schema:sameAs` naar `…/akb/id/<catalogusnummer>`.
5. Houd één geldend model in de dataset; zet het andere in een duidelijk benoemde archiefgraph of verwijder het.
6. Geef één exportdatum per levering.

**Voor de demo:** de Elastic-service en de koppeling met monumenten gebruiken het oude model (`graph/bib`).

## Stand na de volledige harvest (20 november 2026, middag)

De volledige harvest lost het grootste punt op. Wat hierboven staat, beschrijft de upload van 17 november.

| | Oud model (`graph/bib`) | Nieuw model 17 november | Nieuw model 20 november |
|---|---|---|---|
| Records | 320.652 | 182.335 | **337.327** (216.866 boeken, 120.461 artikelen) |
| Uit het oude model ontbrekend | | 138.317 (43%) | **1.041 (0,3%)** |
| Nieuw ten opzichte van het oude model | | | 17.716 |
| Records met een monument als onderwerp | 6.511 | 3.454 | **12.239** (7.042 monumenten) |

Per punt:

1. **Onvolledig:** opgelost. Er ontbreken nog 1.041 records, verspreid over alle reeksen (de meeste in de 5xx-reeks: 349). Mogelijk zijn die in de catalogus vervallen.
2. **Monumentkoppeling:** ruim verbeterd. Het monument is nog steeds een eigen resource (`…/rce/bibliotheek/id/monument/<uuid>`) met het rijksmonumentnummer als PropertyValue, zonder link naar de CHO-URI. Via het nummer is de koppeling wel te leggen.
3. **Eigen termen zonder CHT:** onveranderd. 599.043 koppelingen naar eigen termen, 409.636 naar de CHT.
4. **Nieuw punt: ABR 1 in plaats van ABR 2.** Archeologische begrippen (101 begrippen, 50.649 koppelingen, vooral onderzoekstypen zoals "archeologisch: booronderzoek") wijzen naar `…/term/id/abr/<uuid>`, de oude versie van het ABR. Ook de 21 RN-begrippen gebruiken de oude vorm (`…/term/id/rn/<uuid>`, niet `…/rn/2/…`).
5. **Exportdatum:** `schema:sdDatePublished` loopt nu van 28 juni 2020 tot 20 november 2026 (1.062 verschillende datums). Het lijkt eerder de wijzigingsdatum van het record dan de datum van de levering.
6. **Twee modellen in één dataset:** onveranderd. `graph/bib` staat er nog naast.
7. **AKB-koppeling:** onveranderd. Er zijn 32 `schema:sameAs`-links, allemaal naar de catalogus zelf; geen naar `…/akb/id/<nummer>`. De koppeling loopt via het catalogusnummer (`priref`).
8. **Digitale bestanden:** het nieuwe model heeft geen links naar bestanden; `schema:url` is de catalogus. Het oude model had er 863, alle verkeerd gecodeerd.

**Voor de demo, vanaf 20 november:** de Elastic-service gebruikt het nieuwe model. De query voor het oude model blijft bewaard in `elastic/bibliotheek/oud-model/`.

# Prepare GEDCOM for Kinship Atlas

[Русский](GEDCOM.ru.md) · English · [Project](../README.en.md) · [Download the fictional example](../examples/example.ged)

## Export and file structure

Export the tree as **GEDCOM 7 in UTF-8**. The viewer also reads GEDCOM 5.5 and 5.5.1. Re-export a legacy file in UTF-8 if names are garbled. Renaming another file format to `.ged` leaves its structure as is.

Start with `HEAD` and `GEDC/VERS`, and end with `TRLR`. Give each `INDI` and `FAM` record a unique identifier. Include every person referenced by a family record.

| What to show | Where to record it |
| --- | --- |
| Name and alternate names | `INDI/NAME`. Put the surname between slashes, as in `Vera /Beregova/`. Use a separate `NAME` for other recorded names. In GEDCOM 7, use `NAME/TRAN` for a transliteration of the same name. |
| Partners and children | One `FAM` per union. Link people through `HUSB`, `WIFE` and `CHIL`. Check that each person's `FAMS` or `FAMC` points back to the same `FAM`. |
| Birth, death and residence | `INDI/BIRT`, `INDI/DEAT` and `INDI/RESI`. Use `DATE` for the date, `PLAC` for the place and `NOTE` for a note. |
| Marriage and divorce | `FAM/MARR` and `FAM/DIV`. Use a separate `FAM` for another union. |
| Uncertain dates | For example, `ABT 1910` or `BET 1908 AND 1912`. Use English month abbreviations in dates, such as `14 MAR 1928`. |
| Sources | Create a `SOUR` record with a `TITL`. Add `SOUR @S1@` to the relevant event or note. Put a page or folio in `PAGE` and quoted text in `DATA/TEXT`. |

Use `PEDI` under `FAMC` for adopted or foster relationships. Record disputed relationships with `STAT CHALLENGED` and cite the evidence. Relationships marked `DISPROVEN` are excluded from the tree.

[GEDCOM 7 specification](https://gedcom.io/specifications/FamilySearchGEDCOMv7.html)

## Places on the map

Transcribe `PLAC` from the source. A marker needs both coordinates under `PLAC/MAP` within the map projection. If you cannot verify a location, keep its name as text. Events without a marker remain available in **Places**.

```gedcom
1 BIRT
2 DATE 14 MAR 1928
2 PLAC Tver, Russia
3 FORM City, Country
3 MAP
4 LATI N56.8587
4 LONG E35.9176
2 SOUR @S1@
3 PAGE fol. 12
```

For a street, record its historical name, city, event date and source. Identify the place level in `FORM`, for example `Street, City, Country`. To preserve a street-level point from GEDCOM, keep `PLAC` at street level, omitting house and flat numbers. Events with a separate `ADDR` receive an overview marker. Overview coordinates are rounded to roughly one kilometre. Links to Google Maps and Yandex Maps center on the area for an overview point and show a pin for a street point.

The optional `place-register.json` can hold historical locations with dates and evidence. It is specific to this viewer. Plain GEDCOM works on its own. [Place register reference in Russian](../GEDCOM-MODEL.md#необязательное-приложение-к-gedzip)

## Photos and GEDZIP

- Reference images using `OBJE` and `FILE`. In GEDZIP, use a relative path with forward slashes, such as `photos/vera.webp`. Match the case of each filename. Encode spaces as `%20` in a GEDCOM 7 `FILE` reference and keep the literal spaces in the ZIP entry name.
- Put **`gedcom.ged`** at the root of the GEDZIP archive. Put the referenced `photos` folder beside it. Save the archive as a regular ZIP with the `.gdz` extension.
- The viewer supports JPEG, PNG, GIF, WebP and AVIF. For filenames without an extension, specify the type under `FILE/FORM`, for example `image/webp`. For a plain `.ged` file, choose a folder from **Materials → Attachments**. Remote images remain references in the original GEDCOM record.
- The archive and total accepted uncompressed data are limited to 256 MiB. Each accepted entry is limited to 48 MiB. An archive can contain up to 25,000 entries. A standalone GEDCOM file can be up to 48 MiB.

[GEDZIP specification](https://gedcom.io/specifications/FamilySearchGEDCOMv7.html#the-familysearch-gedzip-file-format)

Open the finished file in the viewer. Start from someone you know, check their parents, partners and children, open a source and verify one event with coordinates and one event with a text-only place.

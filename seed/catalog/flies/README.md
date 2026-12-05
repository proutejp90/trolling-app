# Flashers, flies and meat rigs (2 December 2026)

The owner's collected files of 2 December 2026, added to `seed/catalog/catalog.json` with
`npm run catalog:add-csv -- seed/catalog/flies` (see `docs/TROUT-CATALOG.md` for the tool).

- `flies_colorways.csv`: the rows of the owner's 478-row `colorways.csv` for the nine models below, unchanged. The other rows (spoons, J-Plug, Ace Hi Plug) were loaded on 29 November and are already in the catalog file, colour for colour.
- `flies_models_sizes.csv`: written from the owner's `makers.csv` and `model_sizes.csv` and the collector's table of types. The owner's `models.csv` did not reach this session, so each model's type comes from that table.

| Maker and model | Type | New colours | With photo |
| --- | --- | --- | --- |
| Dreamweaver Spin Doctor | attractor (flasher) | 102 (124 total) | 101 |
| Pro-Troll ProChip Fin Flasher | attractor (flasher) | 77 | 75 |
| A-TOM-MIK Tournament Series Trolling Fly | fly | 53 | 53 |
| A-TOM-MIK King Meat Rig | meat_rig | 34 | 27 |
| Howie Tackle Howie Fly | fly | 26 | 26 |
| Dreamweaver Cut Bait Meat Head Rig | meat_rig | 18 | 18 |
| Dreamweaver Action Trolling Fly | fly | 17 | 17 |
| A-TOM-MIK Terminator Meat Rig | meat_rig | 12 | 12 |
| A-TOM-MIK Live Tournament Series Trolling Fly | fly | 11 | 11 |

From the collector's notes:

- Every photo link is a FishUSA product swatch, rights unverified. The permission note in `seed/catalog/PERMISSION-REQUEST.md` applies to Pro-Troll, Howie Tackle and A-TOM-MIK too.
- Ten colours have no photo because the shop shows a placeholder or none: seven King Meat Rig, two ProChip, one Spin Doctor.
- Twelve FishUSA-only Spin Doctor colours were left out, as with earlier retailer exclusives.
- ProChip colours are not matched to sizes: the shop lists PC4, PC8 and PC11 on one page. PC lengths are read from the model number.
- Six of the models list no size.
- Photo links were read from the shop's pages, not opened one by one. Open a few per model before loading.
- No base colours yet. A colour with a plain colour word in its name (166) can be recommended on that word, as the loader already allows; the other 184 cannot be recommended on colour until their patterns get a base colour.

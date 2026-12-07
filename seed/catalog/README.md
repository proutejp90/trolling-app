# The lure catalog file

The real catalog (makers, models, sizes, colors, part numbers and photos) goes into the app from one file that the owner writes and approves: `seed/catalog/catalog.json`. Nothing is collected by a script. The job reads the file, loads it, and fetches only the photo links written in it, each one once.

`example.catalog.json` shows every field. It's a made-up maker, not real data.

## Steps

1. Copy `example.catalog.json` to `catalog.json` and replace its contents with real entries.
2. Check it. This writes nothing and fetches nothing:
   ```bash
   npm run db:seed:catalog
   ```
   It lists every problem in words, every color name it couldn't place, and every photo link it would fetch.
3. When the file is right, fill in `"approved": { "by": "your name", "on": "2026-12-01" }`.
4. Load it, either way:
   - **From GitHub:** commit the file to `main`, then run the "Seed catalog" workflow from the Actions tab with "apply" ticked.
   - **From a computer:** `npm run db:seed:catalog -- --apply`, with `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set.

Running it again is safe. Rows already in are left alone, and a photo already stored is not fetched again.

## The file

| Field | Meaning |
|---|---|
| `approved` | `null` until you approve the file. Then `{ "by", "on" }`. The job refuses to write without it. |
| `patterns[]` | Named color patterns shared across makers: `name`, optional `family`, `aliases`, and `base_color`, `secondary_color`, `marking` when you know them. `review` is `needs_review` (the default) or `approved`: a base color loads either way, but only an approved one is recommended on color. |
| `makers[].name`, `website`, `is_house_brand` | The maker. |
| `makers[].photos_allowed` | `false` hides all this maker's photos. |
| `makers[].photo_permission` | `{ "granted_by", "granted_on", "terms" }` once the maker has said yes in writing. Its photos are then marked "permission granted". |
| `models[]` | `name`, `lure_type` (spoon, plug, attractor, fly, meat_rig, crankbait, crawler_harness), `attractor_kind` (flasher or dodger), `speed_min_mph`, `speed_max_mph`, `source_url`, `sizes[]`, optional `photo`. |
| `models[].target` | `walleye` marks every size of the model as a walleye lure; left out, they are salmon and trout lures. A crankbait or a crawler harness is always a walleye lure. A walleye lure is never offered on a salmon and trout screen. |
| `models[].lip`, `max_dive_ft` | A crankbait only: `shallow` or `deep`, and the deepest its maker or a shop says it trolls. |
| `models[].blade_style`, `blade_size`, `hooks`, `bait` | A crawler harness only: `colorado`, `indiana`, `willow` or `smile`; the blade size as printed; 2 or 3 hooks; `crawler` or `artificial`. |
| `models[].is_generic` | `true` for a stand-in no one maker owns, such as a crawler harness named by its blade. |
| `sizes[]` | `label` as the maker prints it, optional `length_in`, `weight_oz`. `"verified": false` marks a size nobody has confirmed. `"target": "walleye"` marks one size of a spoon as the walleye size. |
| `models[].colors_in_every_size_verified` | `false` when nobody has confirmed that every color comes in every size. The app offers every color of a model in each of its sizes either way; the check lists what is unverified. These marks live in the file only. |
| `colorways[].name` | The color name exactly as the maker prints it. It's never rewritten. Finish, back and pattern are read from it. |
| `colorways[].pattern`, `base_color` | Set these only to correct what the name alone would give. |
| `colorways[].source_url`, `checked_on` | The maker's page for this color and the date you checked it. |
| `colorways[].part_numbers` | The maker's part number for each size: `{ "Magnum": "EX-201" }`. |
| `colorways[].discontinued` | `true` marks a dropped color. It's never deleted. |
| `photo` | One photo for a color, or one for a model (shown for colors with none). |

## Photos

A photo is `{ "url", "source_type", "credit" }` or, for your own, `{ "file", "source_type": "own" }`.

| `source_type` | Where it comes from | Rights recorded |
|---|---|---|
| `own` | A file beside `catalog.json` (for example `photos/frog.jpg`), or a link | Owned. No credit line. |
| `maker` | A link to the maker's own image | Permission granted if the maker has `photo_permission`; otherwise unverified. Credited to the maker. |
| `retailer` | A link to a shop's image | Unverified. Needs a `credit` naming the shop. |

- `larger_url` is an optional bigger copy of the same picture. The job tries it first and uses `url` if it doesn't load. The link kept on record is always `url`.
- Links must start with `https://`. JPEG, PNG, WebP, AVIF or GIF, up to 20 MB.
- Each photo is stored as three WebP files, 96, 320 and 1024 px on the long edge, in the `lure-photos` storage bucket. The link and the credit are kept with it.
- Unverified photos show only while the `show_unverified_photos` setting is on. `PERMISSION-REQUEST.md` is a short note to send a maker.

## Base colors

The base colors are reviewed in `base_colors_proposed.csv`, one row per color (`docs/BASE-COLORS.md`). To change one, edit its row; to approve a row, add an `approved` column and put `yes` in it. A shared pattern is approved once every row for it says yes. Then:

```bash
npm run catalog:base-colors -- --write
```

This writes the colors into `catalog.json`: one base color per shared pattern, a pattern of its own for each color without one (named for its maker and color), and Black Ladder as a marking rather than a pattern. Check and load the file as above. Loading again updates each pattern's base color and review, and moves a color to the pattern the file now gives it.

## Adding lures from CSV files

A folder of the owner's CSV files (`<name>_models_sizes.csv`, `<name>_colorways.csv`, `<name>_base_colors_proposed.csv`, as in `trout/`) goes into `catalog.json` in two steps:

```bash
npm run catalog:add-csv -- seed/catalog/trout --write
npm run catalog:base-colors -- --write
```

The first adds the makers, models, sizes and colours (a retailer's "Exclusive Color - " comes off the name, and the colour is marked exclusive to that shop). The second reads every `*base_colors_proposed.csv` under `seed/catalog` and gives each colour its pattern; a row without `approved = yes` waits for review, and low-confidence rows are printed first. Then check and load the file as above.

Walleye lures come from `seed/walleye/` the same way, marked as walleye lures (`docs/LAKES-WALLEYE-SPEC.md`, section 5):

```bash
npm run catalog:add-csv -- seed/walleye --target walleye --write
```

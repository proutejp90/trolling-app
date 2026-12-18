# Port board

The owner's spec has three phases. This file says what is built. Phase A (branch `board-a-submit`) is sending a
fish and the owner's review queue. Nothing is public yet: Phase B adds the public boards and the rules page, Phase C
the home card and the photo pre-check.

## 1. What an entry is

One landed fish from the angler's own log, of a board species (chinook, coho, lake trout, steelhead, brown trout),
caught this season and within 30 days, with a fish photo (required) and a scale photo (optional).
`public.board_entries`, one per pass (`pass_id` is unique). It never holds or returns where on the lake the fish was
caught: the port comes from the trip, and `passes.lat`/`lon` are never read.

Status is `pending`, `approved` or `rejected` (rejected needs a reason). `weighed` can be set only on approval.
Flags: `heavy` (at or above the closer-look weight), `date_mismatch` (photo time more than 24 h from the catch).

## 2. Limits (`src/lib/board.ts`, thresholds)

| Fish | Refused above (state record, lb) | Flagged at or above (lb) |
|---|---|---|
| Chinook | 47.86 | 35 |
| Coho | 30.56 | 22 |
| Lake trout | 61.5 | 35 |
| Steelhead | 26.5 | 20 |
| Brown trout | 41.45 | 30 |

Minimum 1.0 lb, one decimal. Above the record the angler reads: "That would beat the Michigan state record. Contact
a DNR fisheries biologist to have it certified, then send us the result." The closer-look weights are placeholders
for the owner to confirm; they are thresholds, so changing them needs no deploy.

## 3. Photos

1. The phone reads the capture time from the Exif, then crops and redraws the photo through a canvas at most
   1600 px on the long side, JPEG under about 400 KB (`src/lib/board-photo.ts`). The redraw drops every tag.
2. `POST /api/board/uploads` gives one-time signed addresses under `incoming/<user>/`. The photo goes straight to
   storage.
3. `POST /api/board/entries` checks the fish, weight, name and paths; the server reads each upload, re-encodes it
   with sharp, refuses it if any metadata is left (`src/server/board/photos.ts`), stores it at
   `entries/<user>/<entry>/fish.jpg` and `scale.jpg`, and deletes the upload. Any refusal deletes the uploads.

The bucket is private with no client policies. Reads are signed addresses that expire.

Deleting an entry, a pass, the whole log or the account removes the photo files too.

## 4. Screens

- **Add your fish** (`/log/board/add?pass=…`, `src/components/board/add-fish.tsx`): full screen, two steps.
  1 Photos: fish photo, scale photo, a crop screen each, and the reminder to crop out people and anything that shows
  where you were. 2 Details: weight (with the spoken weight from the trip, if any, to check), kept or released,
  length, board name, the consent box. Send for review is the one lime button and stays dim until the box is ticked.
  Cancel with photos chosen asks first. Sent shows a sheet with My entries and Back to the log.
- **Entry point**: a landed fish of a board species in a trip's pass list shows "Send to the port board".
- **My board entries** (`/log/board`): each entry, its status in words with an icon, the reason if rejected, and
  Delete (asks first, removes the photos).
- **Admin, Port board** (`src/components/admin/board-tab.tsx`): pending entries, flagged first then oldest, both
  photos side by side, the facts, how many of this angler's entries were approved before. Keys: A approve,
  W approve and mark Weighed, R then 1–7 reject with a reason, J/K move, Z undo the last. All in ⌘K too.

## 5. API

| Route | Who | Does |
|---|---|---|
| `GET /api/board/fish?pass=` | angler | The fish as Add your fish shows it, and why it can't be sent if it can't |
| `POST /api/board/uploads` | angler | 1 or 2 signed upload addresses |
| `GET/POST /api/board/entries` | angler | My entries; send one |
| `DELETE /api/board/entries/:id` | angler | Delete one, with its photos |
| `GET/PUT /api/board/name` | angler | The board name |
| `GET/POST /api/admin/board` | owner | The queue; approve, weighed, reject, undo |
| `PUT/GET /api/board/test-file` | e2e only | The in-memory store, only when `BOARD_STORE=memory` |

## 6. Setup

- The migration creates the bucket on Supabase. The server needs `SUPABASE_SERVICE_ROLE_KEY` in Netlify's
  environment variables to sign uploads and read photos; without it the board routes answer 503.

## 7. Not built yet

- Public boards, the rules page and the privacy page addition (Phase B).
- The home card, the recap link and the photo pre-check (Phase C).
- Uploads that are never sent stay under `incoming/` until a cleanup job is added.
- If a pass is edited so it's no longer landed, its entry stays; the reviewer sees the fish as sent.

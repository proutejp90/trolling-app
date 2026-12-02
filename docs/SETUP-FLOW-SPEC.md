# First-time setup

Written 2026-12-01. This is a proposal for the owner to approve. It adds a short setup the first time an angler opens the app, so the first recommendation fits their port, their rods and their targets.

## Principles

- The app is usable before sign-in. Setup never blocks a recommendation.
- Under a minute. Nothing is typed except an email.
- Every step can be skipped, and a skipped step uses the default the app uses today.
- Everything set here can be changed later in My boat.
- Each step asks for one thing and says in one line what it changes.

## The flow

| Step | Asks | Control | If skipped |
| --- | --- | --- | --- |
| 1. Home port | Where do you fish most? | The port list, with "Use my location" above it | Grand Haven |
| 2. Your rods | What do you run? | The rod picker from the spread builder | The default boat, labeled Default |
| 3. Targets | What are you after? | Salmon, steelhead, brown trout, lake trout, as toggles | The season's targets |
| 4. Save it | Keep this setup and your log on any device | Email field and a Send link button | Setup is kept on this device only |

A progress mark shows the step out of four. Back and Skip are on every step. After step 4, or on skipping it, the angler lands on the home screen with their port's conditions brief and a recommendation.

## Step 1: Home port

- "Use my location" asks the device for its position once, picks the nearest port in the list, and shows it for the angler to confirm. The position is used for that pick and is not stored.
- If the angler declines the location prompt, the list stays and nothing else changes.
- The choice is saved as the default port. It drives the home screen brief, the first recommendation and the reports digest.
- The line under the heading: "We show this port's water and reports when you open the app."

## Step 2: Your rods

Updated 2026-12-01 with the owner's decisions. This replaces the earlier rod picker for salmon and trout ports. Use the same list on the recommendation screen and in My boat.

**The screen**

- One list titled "My rods". Each row is a rod type with a plus and minus counter.
- The total shows at the top, such as "7 rods".
- Counts start at zero, with one button, "Use a typical boat", that fills in 2 downriggers, 2 low wire divers, 2 high braid divers, one 10-color lead core and one 300 ft copper.
- Tapping a row with a count above zero opens its details. Every detail has a default, so nothing has to be filled in.
- The list can be saved as a named setup, such as "Full spread" or "Solo, 4 rods". An angler can keep several and picks one when starting a trip. The first one saved is the default.
- The line under the heading: "We build the spread from the rods you have."

**Order**

Shown first: Downrigger, Diver, Lead core, Copper. Under a "More" row: Slide diver, Secret weapon rig, Torpedo or weighted braid, Flat line.

**Rod types and details**

| Rod type | Details | Defaults |
| --- | --- | --- |
| Downrigger | Runs sliders or stackers (yes or no). Probe on one (yes or no) | No, no |
| Diver | Line: wire or braid. Diver size: standard or magnum. Position: low or high | Wire, standard, low |
| Slide diver | Same as Diver, plus lead length in feet | Braid, standard, high, 20 ft |
| Lead core | Colors: 2, 3, 5, 7 or 10 (full core). On a board (yes or no) | 10, yes |
| Copper | Length in feet: 100, 150, 200, 250, 300, 400 or 450. On a board (yes or no) | 300, yes |
| Secret weapon rig | Lead core run off a downrigger. Colors: 2, 3 or 5 | 3 |
| Torpedo or weighted braid | Weight size in ounces. Line out in feet | Owner to supply defaults |
| Flat line | On a board (yes or no) | No |

**Rules for the list**

- Lead core and copper get one row per length. Adding a lead core asks for the colors and creates a row such as "Lead core, 3 color"; a second length creates a second row. The same applies to copper lengths. Each row has its own counter.
- Divers get one row per combination of line, size and position, so "Low wire diver" and "High braid diver" are separate rows.
- Planer boards are not a rod type. They are the "On a board" switch on lead core, copper and flat line rows.
- Thumper rods and weighted steel are left out on purpose.
- Walleye ports use their own rod types from the walleye spec (boards with line out, snap weights, in-line weights, lead core, small divers). The list component is the same; the rows come from the port's target species.

**Also on this step**

- A count of how many people usually fish, 1 to 6, sits below the list with the state's rod limit per angler beside it.
- The result is saved to `boat_rods` and replaces the default boat for this angler.

## Step 3: Targets

- Four toggles: salmon, steelhead, brown trout, lake trout. The season's targets are switched on to start.
- Saved as the angler's preferred targets. The season still decides which of them are offered on a given day, and the target picker on the recommendation screen still changes it for one trip.
- With every toggle off, the season's targets are used.
- The line under the heading: "We pick lures and depths for these fish."

## Step 4: Save it

- One email field and one button. The app sends the sign-in link as it does today, and the account is created on first use of the link.
- The setup made in steps 1 to 3 is held on the device and written to the account when the angler signs in, on this device or after opening the link on another.
- Below the field, a link to the privacy page.
- "Not now" skips it. The home screen then carries one quiet line, "Save your setup", that opens this step again. It is shown until the angler signs in or dismisses it, and never as a pop-up.
- The "help improve the app" question is asked once, at first sign-in, as the accounts section already states. It is not part of setup.

## Returning and existing anglers

- An angler who already has an account, a default port or a boat setup does not see the flow.
- An angler who signs in on a new device gets their saved setup and skips the flow.
- If the device holds a setup and the account holds a different one, the account's setup wins and the angler is told in one line.
- Setup is offered once. Closing it part way keeps the steps already answered and does not reopen it. My boat holds the rest.

## My boat

A settings screen, reached from the menu and from the rod picker.

- Home port, rods and their details, people fishing, preferred targets.
- A "Run setup again" button.
- A link to My data for export, sharing choices and account deletion.

## Left out on purpose

- **Lure inventory.** Asking which lures an angler owns is slow. It comes later as an optional tackle box.
- **Units, theme and notifications.** Defaults are fine, and they live in settings.
- **A tour of the screens.** The first recommendation does that job.

## Data model

- `profiles` gains `default_port_id`, `preferred_targets`, `people_fishing`, `setup_completed_at` and `setup_skipped_steps`.
- `boat_rods` holds one row per list row: `setup_id`, `rod_type` (downrigger, diver, slide_diver, lead_core, copper, swr, torpedo, flat_line), `count`, `line_type`, `diver_size`, `diver_position`, `lead_ft`, `leadcore_colors`, `copper_ft`, `on_board`, `runs_sliders`, `has_probe`, `weight_oz`, `line_out_ft`. Unused fields are null.
- `boat_setups`: `id`, `user_id`, `name`, `is_default`, `people_fishing`. A trip records the `setup_id` it used.
- Before sign-in, the same fields are kept on the device under one key and cleared after they are written to the account.

## What gets measured

- How many anglers start setup, finish each step, and skip each step.
- Time from first open to first recommendation.
- How many save with an email at step 4, and how many do so later from the home screen line.

Counts only, with no angler id attached.

## Tests

- A first-time angler who skips every step lands on a Grand Haven recommendation with the default boat, labeled Default.
- Choosing Ludington in step 1 makes the home screen brief and the first recommendation use Ludington.
- Setting 2 downriggers and 2 coppers in step 2 gives a spread of 4 rods, and no diver or lead core appears in it.
- Adding a 3-color and a 10-color lead core makes two rows with separate counters, and the spread assigns them different depths.
- A saved setup can be picked when starting a trip, and the trip stores which setup it used.
- No thumper or weighted steel option appears anywhere.
- Declining the location prompt leaves the port list in place and stores no position.
- Switching on only lake trout in step 3 gives lake trout setups when the season offers lake trout, and the season's targets when it does not.
- A setup made before sign-in appears in the account after the angler opens the emailed link on another device.
- An angler with an existing account never sees the flow.
- The whole flow can be completed with the keyboard and a screen reader, and every control has a label.

## Open questions for the owner

- Should the skipped-port default stay Grand Haven, or be the port nearest the device when location is allowed?
- Step 2 and boards: decided. Boards are an "On a board" switch on lead core, copper and flat line rows.
- What default weight and line out should Torpedo or weighted braid use?

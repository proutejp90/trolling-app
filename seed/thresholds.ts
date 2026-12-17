import type { Threshold } from "@recommender/engine";

const t = (
  name: string,
  value: Threshold["value"],
  unit: string,
  note: string,
  is_owner_estimate = false,
): Threshold => ({ name, value, unit, note, is_owner_estimate });

export const thresholds: Threshold[] = [
  // Depth and color (spec: Thresholds)
  t("temp_band_f", { min: 45, max: 55 }, "F", "Preferred Chinook temperature band."),
  t("red_max_ft", 20, "ft", "Depth where plain red stops reading as red."),
  t("orange_max_ft", 30, "ft", "Depth where plain orange fades."),
  t("yellow_max_ft", 45, "ft", "Depth where yellow fades."),
  t("green_max_ft", 65, "ft", "Depth where green fades."),
  t("blue_max_ft", 110, "ft", "Depth where blue fades."),
  t("uv_max_ft", 60, "ft", "Deepest lure depth where UV finishes are allowed."),
  t("glow_lead_ft", 65, "ft", "Below this lure depth glow ranks first."),
  t("murky_factor", 0.5, "ratio", "Multiplier on color band depths in stained or murky water. No research behind it.", true),
  t("upwelling_wind_hours", 24, "h", "Hours of north or east wind in the last 48 that mark an upwelling. No research behind it.", true),
  t("upwelling_shift_ft", 15, "ft", "How far R08 moves the depth range shallower. From six summers of Ludington buoy history; see docs/research/upwelling-shift.md.", true),
  t("warm_water_f", null, "F", "Temperature at the lure that counts as warm for P09. Not set; P09 is skipped until the owner gives a value.", true),

  // Speed by lure type (all Lore). Plug ranges live in R17 and R18.
  t("speed_spoon_mph", { min: 2.4, max: 3.0 }, "mph", "Spoon speed range."),
  t("speed_flasher_fly_mph", { min: 2.0, max: 2.5 }, "mph", "Flasher and fly speed range."),
  t("speed_meat_rig_mph", { min: 1.8, max: 2.2 }, "mph", "Meat rig speed range. Sources say only that meat runs slower than spoons.", true),

  // Presentation
  t("spoon_first_max_ft", 55, "ft", "P01, P07: spoons rank first above this lure depth."),
  t("spoon_exclude_min_ft", 100, "ft", "P02, P03: below this lure depth spoons are excluded."),
  t("big_attractor_min_ft", 80, "ft", "P10: below this lure depth use 10 to 12 inch attractors."),
  t("staging_water_max_ft", 70, "ft", "P05: Aug to Oct in this much water or less ranks plugs first."),
  t("meat_min_hours_after_sunrise", 2, "h", "P06: meat joins the spread this long after sunrise."),
  t("no_bite_swap_minutes", 45, "min", "P12 tip: swap one line to a plug after this long with no bites."),
  t("default_lines", 4, "lines", "Lines assumed when the angler gives none.", true),
  t("third_type_min_lines", 6, "lines", "A third lure type appears only with this many lines."),
  t("leader_8in_flasher_in", 23, "in", "Fly leader behind an 8 inch flasher."),
  t("leader_11in_flasher_in", 28, "in", "Fly leader behind an 11 inch flasher."),

  // The cold season (docs/YEAR-ROUND.md). A day of the year is written as month times 100 plus day: April 15 is 415.
  t("cold_season_max_f", 50, "F", "The cold-water rules apply when the port's surface temperature, averaged over cold_season_avg_days, is below this.", true),
  t("cold_season_avg_days", 7, "days", "How many days of surface temperature the cold season is decided on.", true),
  t("cold_season_min_days", 4, "days", "A station's average counts only when it reported on at least this many of those days. Otherwise the lake model decides.", true),
  t("cold_season_start", 1101, "MMDD", "First day of the cold season when no temperature is known: November 1.", true),
  t("cold_season_end", 415, "MMDD", "Last day of the cold season when no temperature is known: April 15.", true),
  t("summer_guard_start", 601, "MMDD", "From this day the cold season never applies, so a summer upwelling cannot switch the rules: June 1.", true),
  t("summer_guard_end", 930, "MMDD", "Last day of the summer guard: September 30.", true),
  t("cold_lure_depth_max_ft", 15, "ft", "C02: lure depth in the top this many feet. Also the fallback on cold days no depth rule covers.", true),
  t("cold_water_depth_min_ft", 6, "ft", "C02: shallowest water to fish.", true),
  t("cold_water_depth_max_ft", 25, "ft", "C02: deepest water to fish.", true),

  // Angler's own data
  t("probe_max_age_h", 3, "h", "How long a probe reading stays level 0.", true),
  t("probe_max_miles", 5, "mi", "How far from the boat a probe reading stays level 0.", true),
  t("min_personal_passes", 20, "passes", "Passes needed before the personal results stage runs.", true),
  t("min_option_passes", 5, "passes", "Passes an option needs before its hits per hour count.", true),
  // Brown and lake trout (docs/TROUT-RULES.md)
  t("brown_lure_depth_max_ft", 10, "ft", "Brown trout lure depth in cold water and in fall: the top of the water down to this. No source gives a number.", true),
  t("brown_spring_water_min_ft", 7, "ft", "Shallowest water browns are fished in, spring.", true),
  t("brown_spring_water_max_ft", 20, "ft", "Deepest water browns are fished in, spring.", true),
  t("brown_temp_band_f", { min: 50, max: 65 }, "F", "The water brown trout prefer (Michigan DNR). In summer the lures go where the water enters it."),
  t("brown_spring_speed_mph", { min: 1.0, max: 1.5 }, "mph", "Brown trout speed in cold water (Capt. Jim Hirt)."),
  t("brown_clear_speed_mph", { min: 1.5, max: 2.0 }, "mph", "Brown trout speed in clear water under a bright sky.", true),
  t("lake_trout_bottom_offset_ft", { min: 2, max: 8 }, "ft", "How far off bottom lake trout lures run. No source gives a number.", true),
  t("lake_trout_spring_water_min_ft", 40, "ft", "Shallowest water lake trout are fished in, spring (Michigan DNR reports)."),
  t("lake_trout_spring_water_max_ft", 60, "ft", "Deepest water lake trout are fished in, spring (Michigan DNR reports)."),
  t("lake_trout_summer_water_min_ft", 100, "ft", "Shallowest water lake trout are fished in, June to September (Michigan DNR reports)."),
  t("lake_trout_summer_water_max_ft", 150, "ft", "Deepest water lake trout are fished in, June to September (Michigan DNR reports)."),
  t("lake_trout_speed_mph", { min: 1.5, max: 2.0 }, "mph", "Lake trout speed (Lakeland Boating; MidWest Outdoors)."),
  t("lake_trout_deep_ft", 100, "ft", "Lure depth past which glow and UV lead for lake trout (L05).", true),
  t("leader_dodger_in", 21, "in", "Fly or Spin-N-Glo leader behind a dodger: the middle of the 18 to 24 in one source gives.", true),

  // Combined figures from anglers who said yes (docs/ACCOUNTS-PRIVACY.md)
  t("min_anglers_stat", 5, "anglers", "Anglers a combined figure needs before it is stored or used.", true),
  t("max_angler_share", 0.4, "share", "The most of a combined figure's passes one angler may supply. More, and the figure is not stored.", true),
  // Shared catch reports (docs/BUILD-SPEC.md, "Shared catch reports")
  t("min_reporters", 5, "anglers", "A port shows anglers' catches only once this many different anglers shared there in report_window_days."),
  t("report_window_days", 7, "days", "The days of shared catches a port's report covers."),
  t("share_delay_hours", 24, "h", "A shared catch shows this long after it was caught, so nobody gives away a live bite."),
  t("max_shares_per_day", 30, "catches", "The most catches one angler can share in a day."),
  // Voice logging (docs/VOICE-AND-RECAP.md)
  t("voice_model_calls_per_trip", 60, "calls", "The most sentences a trip may send to the model to be understood. Past it, a sentence the phone cannot place is kept as a note.", true),
  // Trip recap (docs/VOICE-AND-RECAP.md, part 2)
  t("recap_min_minutes", 45, "min", "A setup must run this long with no hit before the trip recap calls it a miss.", true),

  // Data freshness
  t("show_unverified_photos", 1, "yes/no", "Whether photos with no permission on file are shown. 1 shows them, by the owner's choice; 0 falls back to the model photo, then a swatch."),
  t("station_max_miles", 25, "mi", "Farthest buoy used for a port's water temperature."),
  t("station_fresh_minutes", 120, "min", "A station counts as reporting when its newest reading is younger than this. Older readings are not used."),
  t("obs_stale_hours", 6, "h", "Observations older than this show the stale state."),
  t("obs_fresh_hours", 3, "h", "Observations must be newer than this for high confidence."),
  t("report_max_age_days", 21, "d", "Reports older than this are ignored."),
  t("report_catchup_days", 120, "d", "How far back the report reader looks for a report it has not stored, so a missed run or a late first run catches up. Older reports are still read only when named."),
  t("charter_years", 10, "y", "How many of the newest years of the DNR's charter logs the Usually, by month card sums (docs/CHARTER-MONTHS.md).", true),
  t("charter_min_hours", 500, "h", "A month needs at least this many charter angler hours in those years before it shows a catch rate.", true),
  t("charter_min_years", 3, "y", "A month needs charter hours in at least this many of those years before it shows a catch rate.", true),
  t("season_min_hours", 1000, "h", "Home's season card: a month needs at least this many charter angler hours over the charter_years window (docs/SEASON-CARD.md). The cards are rebuilt when the charter months are loaded.", true),
  t("season_min_years", 5, "y", "Home's season card: a month needs charter hours in at least this many years of that window.", true),
  t("report_neighbor_miles", 30, "mi", "A fishing report from a port within this distance stands in when a port has none of its own.", true),
  t("obs_max_age_hours", 24, "h", "Buoy readings older than this are not used at all.", true),

  // Reading the forecast
  t("sky_overcast_min_pct", 70, "%", "Forecast sky cover at or above this counts as overcast; below it, bright.", true),
  t("wind_calm_max_kt", 5, "kt", "Wind at or below this counts as calm for P07, from a buoy today or the forecast otherwise.", true),
  t("low_light_minutes", 45, "min", "Light is low this long either side of sunrise and sunset.", true),
  t("first_light_end_h", 1.5, "h", "First light ends this long after sunrise, and morning begins.", true),
  t("midday_start_h", 4, "h", "Midday begins this long after sunrise.", true),
  t("evening_start_h", 2.5, "h", "Evening begins this long before sunset.", true),
  t("clock_max_skew_minutes", 10, "min", "A phone clock further than this from the server's is not believed."),
  t("forecast_horizon_days", 5, "d", "Forecasts are used for trips up to this many days ahead. Beyond it, month defaults.", true),
  t("steep_wave_min_ft", 2, "ft", "A short, steep wave (height in feet over half its period in seconds) is described on the forecast from this height up. Lower on shallow water: see threshold_scopes. It names the wave and rates nothing.", true),
  t("clarity_answer_max_age_days", 3, "d", "An angler's clarity answer at a port is offered again for this many days.", true),

  // The radar card (docs/WEATHER-RADAR.md, 4)
  t("radar_near_miles", 10, "mi", "The radar summary line samples the forecast frames at the port and within this distance of it."),
  t("radar_storm_miles", 25, "mi", "Heavy returns on live radar within this distance of the port make the line \"Storms near now\"."),
  t("radar_light_dbz", 20, "dBZ", "A forecast frame at or above this, near the port, counts as light rain or snow."),
  t("radar_heavy_dbz", 45, "dBZ", "At or above this counts as heavy: storms."),

  // The lake model
  t("break_min_drop_f", 2, "F", "A break is shown only when the water cools at least this much from the surface to the bottom. Less, and the column is mixed: its steepest step is noise, not a break. Applies to the lake model and a buoy's string.", true),
  t("break_max_ft", 150, "ft", "The lake map shows a break only down to this depth, in five equal steps. A deeper break is shown as no break, with mixed water.", true),
  t("model_max_age_h", 24, "h", "The lake model is skipped when its latest run is older than this. A day, because the job that reads it can run late or miss a turn, and an older run still holds a forecast for the hour."),
  t("model_stale_hours", 12, "h", "The top bar calls the lake model stale past this. A run is about 3.5 h old when it lands and the next lands 6 h later, so a model on time is up to about 9.5 h old; 12 h means a run was missed."),
  t("model_upwelling_drop_f", 2, "°F", "How much colder the near-shore surface must be than a day earlier, with the cold layer a model layer shallower, to read an upwelling from the lake model.", true),
  t("model_check_max_miles", 5, "mi", "A buoy profile is compared with the lake model at a sample point within this distance.", true),
  t("model_agree_ft", 10, "ft", "A buoy or probe within this of the model's break depth raises model confidence to high.", true),

  // The spread from the angler's rods (docs/SETUP-FLOW-SPEC.md, step 2): rules of thumb at trolling speed, for the owner to confirm
  t("leadcore_ft_per_color", 5, "ft", "How deep each color of lead core takes the lure, at trolling speed. A 10-color full core runs at about 10 times this.", true),
  t("copper_ft_per_100ft", 20, "ft", "How deep each 100 ft of copper takes the lure, at trolling speed.", true),
  t("flat_line_depth_ft", 5, "ft", "Where a flat line runs.", true),
  t("downrigger_max_ft", 150, "ft", "The deepest a downrigger is set when building the spread.", true),
  t("diver_max_ft", 80, "ft", "The deepest a standard diver is set when building the spread.", true),
  t("diver_magnum_extra_ft", 20, "ft", "How much deeper a magnum diver reaches than a standard one.", true),
  t("torpedo_max_ft", 50, "ft", "The deepest a torpedo or weighted braid rod is set when building the spread, until the owner supplies its defaults.", true),
  t("rod_limit_per_angler", 3, "rods", "The rod limit per angler shown beside people fishing. Michigan's Great Lakes waters allow 3 lines per angler; every port in the list is in Michigan.", true),

  // Ask Waypoint (docs/ASK-TERN.md, 5 and 6)
  t("ask_daily_limit_signed_in", 20, "questions", "Ask Waypoint questions a signed-in angler may ask a day. Fast-path searches (a port, lure or color on its own) do not count.", true),
  t("ask_daily_limit_anonymous", 5, "questions", "Ask Waypoint questions a device that is not signed in may ask a day.", true),
  t("ask_cache_minutes", 30, "min", "How long an Ask Waypoint answer is reused for the same question, port and hour. Never for an answer from the angler's log.", true),
  t("ask_max_lookups", 4, "lookups", "The most lookups Ask Waypoint runs for one question.", true),

  // The forecast panel
  t("forecast_stale_hours", 3, "h", "A forecast fetched longer ago than this is marked stale on the forecast panel."),
  t("alerts_stale_minutes", 30, "min", "Alerts fetched longer ago than this are marked stale on the forecast panel."),

  // More than one lake (docs/LAKES-WALLEYE-SPEC.md). Starting values; nothing reads them yet.
  t("border_notice_miles", 2, "mi", "With location on, the trip shows one notice when the boat is within this distance of the Ontario line or a state line.", true),
  t("clarity_port_miles", 5, "mi", "The satellite clarity index is sampled within this distance of a port.", true),
  t("clarity_max_age_days", 5, "days", "A satellite clarity reading older than this is not shown.", true),

  // Walleye (docs/LAKES-WALLEYE-SPEC.md, section 10). All starting values, for the captains to confirm.
  t("walleye_cold_water_f", 48, "F", "Surface temperature below which walleye take stickbaits run slow (walleye.com, Crankbait Trolling on Erie). A starting value.", true),
  t("walleye_cold_speed_mph", { min: 1.0, max: 1.5 }, "mph", "Walleye speed in cold water. A starting value from the lakes spec.", true),
  t("walleye_harness_speed_mph", { min: 1.0, max: 1.8 }, "mph", "Crawler harness speed. A starting value from the lakes spec.", true),
  t("walleye_warm_speed_mph", { min: 2.0, max: 3.0 }, "mph", "Walleye spoon and crankbait speed in warm water. A starting value from the lakes spec.", true),
  t("walleye_above_marks_ft", 5, "ft", "How far above the sonar marks a walleye spread reaches. Lures run at and just above the marks, never below. No research behind it.", true),
  t("walleye_spring_depth_ft", null, "ft", "Walleye lure depth in spring with no marks. Not set; the app asks for the marks until a captain gives a range.", true),
  t("walleye_summer_depth_ft", null, "ft", "Walleye lure depth in summer with no marks. Not set; the app asks for the marks until a captain gives a range.", true),
  t("walleye_fall_depth_ft", null, "ft", "Walleye lure depth in fall and winter with no marks. Not set; the app asks for the marks until a captain gives a range.", true),
  t("erie_central_summer_max_ft", null, "ft", "Deepest walleye lure depth in Lake Erie's Central Basin in summer, above the low-oxygen water. Not set; rule W20 stays off until a captain confirms it.", true),
];

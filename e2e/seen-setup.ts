/**
 * Every test opens the app as an angler who has been offered first-time setup and passed it by, with nothing set
 * up: the app as it was before setup existed. The setup tests (setup.spec.ts) start from a fresh device instead.
 */
export const SEEN_SETUP = {
  cookies: [],
  origins: [{
    origin: "http://localhost:3210",
    localStorage: [{ name: "tern.setup", value: JSON.stringify({ boat: { default_port: null, preferred_targets: [], people_fishing: null, setup_completed_at: null, setup_skipped_steps: [], setups: [] }, offered: true, pending: false, save_line_dismissed: true }) }],
  }],
};
export const FRESH_DEVICE = { cookies: [], origins: [] };

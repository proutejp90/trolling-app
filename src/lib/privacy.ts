/**
 * The privacy page's words, kept here so the owner can edit them in one place
 * (docs/ACCOUNTS-PRIVACY.md). Change PRIVACY_VERSION and PRIVACY_DATE whenever the words change:
 * the version each angler saw at first sign-in is recorded.
 */
export const PRIVACY_VERSION = "2026-12-01.1";
export const PRIVACY_DATE = "December 1, 2026";

/** Where questions go. Set NEXT_PUBLIC_CONTACT_EMAIL; until then the page says so. */
export const contactEmail = (): string | null => process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || null;

export interface PrivacySection { heading: string; body: string[] }

export const PRIVACY_SECTIONS: PrivacySection[] = [
  { heading: "What we keep", body: ["Your email address, so you can sign in. Your trolling log: trips, passes, catches, lures, depths, speeds, probe readings and notes. Where each pass and probe reading was logged, so your log can show where your hits were. The recommendations you were given. Your rod setup."] },
  { heading: "What we do not keep", body: ["Your position when you only ask for a setup: it is used for that answer and not stored. Your password, because there is none."] },
  { heading: "Who can see it", body: ["Only you. The person who runs this app can reach the database to keep it working.", "If you turn on Share my catches by port, anglers looking at a port see one grouped line for anglers on this app: how many anglers reported, how many fish, how deep and on what kinds of lures. Your catches count in it only when at least three anglers shared catches at that port in the last 21 days. It never shows your name, a trip, a time or where you were."] },
  { heading: "How we use it", body: ["To give you better recommendations from your own results. If you say yes, to improve the lure catalog and the advice for everyone, in combined form that does not identify you. Never sold. Never given to lure makers or anyone else."] },
  { heading: "Your choices", body: ["Export your log, change your sharing choices, or delete your account, all from My data."] },
  { heading: "How long", body: ["Until you delete it. Deleting your account removes it from the app at once. Copies in the database's backups age out on its provider's own schedule."] },
];

/** The shared-catch question, word for word. Asked only in My data, with neither answer chosen. */
export const SHARE_QUESTION = "Add my catches at a port to that port's grouped line for other anglers, with at least two others and without my name?";

/** The improve-the-app question, word for word. Asked once, with neither answer chosen. */
export const IMPROVE_QUESTION = "Use my log, combined with others and without my name, to improve the lure catalog and advice for everyone?";

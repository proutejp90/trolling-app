/**
 * The privacy page's words, kept here so the owner can edit them in one place
 * (docs/ACCOUNTS-PRIVACY.md). Change PRIVACY_VERSION and PRIVACY_DATE whenever the words change:
 * the version each angler saw at first sign-in is recorded.
 */
export const PRIVACY_VERSION = "2026-12-16.2";
export const PRIVACY_DATE = "December 16, 2026";

/** Where questions go. Set NEXT_PUBLIC_CONTACT_EMAIL; until then the page says so. */
export const contactEmail = (): string | null => process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || null;

export interface PrivacySection { heading: string; body: string[] }

export const PRIVACY_SECTIONS: PrivacySection[] = [
  { heading: "What we keep", body: ["Your email address, so you can sign in. If you sign in with Google, Google also sends your name and picture; they are thrown away before anything is stored, and Google is told nothing about your log. Your trolling log: trips, passes, catches, lures, depths, speeds, probe readings and notes. Where each pass and probe reading was logged, so your log can show where your hits were. The recommendations you were given. Your rod setup.", "If you log by voice: what you said, as text, with the entry it made. Never the sound itself. On a phone that can turn speech into text on its own, the sound never leaves the phone; otherwise your browser's speech service (Google for Chrome, Apple for Safari) turns what you say while you hold Talk into text. Hands-free listening is offered only on phones that do it on their own, and words said without \"Hey Waypoint\" are ignored and not kept. Others on the boat may be heard.", "If you ask Waypoint a question: the question, what the app looked up to answer it, the answer and whether you marked it up or down, with your account, or with a random number kept on this phone if you are not signed in. They are kept so the person who runs the app can see which answers miss and what data is lacking. A question about your own log is answered only from your log, and only when you are signed in. Your last five questions are also kept on this phone so you can ask them again."] },
  { heading: "What we do not keep", body: ["Your position when you only ask for a setup: it is used for that answer and not stored. Your password, because there is none.", "Who opens a store. When you tap a store on Shop this setup, the app counts that the listing was opened and where it sat in the list, with nothing about you. The store sees a visitor arriving from Waypoint, as from any link, and is not told who you are. Waypoint is not paid for these links."] },
  { heading: "Who can see it", body: ["Only you. The person who runs this app can reach the database to keep it working.", "If you turn on Share my catches, each fish you log from then on is added to its port's catch totals, in rough terms only: the port and zone, the day and a time window, the species, depth in 20 ft bands, the lure type, pattern and colour, and speed in 0.2 mph bands. Never your position, the exact time or depth, your name, boat or photos, your notes or probe readings. A catch shows 24 hours after you log it, and a port shows catches only once 5 different anglers shared there in 7 days. Turning it off stops new shares at once, and you can delete what you shared."] },
  { heading: "How we use it", body: ["To give you better recommendations from your own results. If you say yes, to improve the lure catalog and the advice for everyone, in combined form that does not identify you. Never sold. Never given to lure makers or anyone else."] },
  { heading: "Your choices", body: ["Export your log, change your sharing choices, or delete your account, all from My data."] },
  { heading: "How long", body: ["Until you delete it. Deleting your account removes it from the app at once, your questions to Waypoint included. Copies in the database's backups age out on its provider's own schedule."] },
];

/** The improve-the-app question, word for word. Asked once, with neither answer chosen. */
export const IMPROVE_QUESTION = "Use my log, combined with others and without my name, to improve the lure catalog and advice for everyone?";

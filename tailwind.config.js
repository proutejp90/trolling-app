// Waterline's Tailwind mapping, for the angler screens. Every value is a variable from
// src/styles/tokens.css, generated from design-system/waterline/tokens.json.
// theme.colors is replaced, not extended, so the default palette does not exist.
const { type } = require("./design-system/waterline/tokens.json");

// Waterline's type styles, by name, with their line height, weight and letter spacing.
const fontSize = Object.fromEntries(type.groups.flatMap((g) => g.styles).map((s) => [
  s.name, [s.fontSize, { lineHeight: s.lineHeight, fontWeight: String(s.fontWeight), ...(s.letterSpacing ? { letterSpacing: s.letterSpacing } : {}) }],
]));

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{ts,tsx}"],
  // Night and Red light are both dark faces.
  darkMode: ["selector", '[data-theme="night"], [data-theme="red"]'],
  theme: {
    colors: {
      transparent: "transparent", current: "currentColor",
      bg: "var(--bg)",
      surface: { 1: "var(--surface-1)", 2: "var(--surface-2)", 3: "var(--surface-3)" },
      border: { DEFAULT: "var(--border)", strong: "var(--border-strong)" },
      ink: { DEFAULT: "var(--ink)", 2: "var(--ink-2)", 3: "var(--ink-3)" },
      lume: { DEFAULT: "var(--lume)", ink: "var(--lume-ink)", text: "var(--lume-text)", edge: "var(--lume-edge)", soft: "var(--lume-soft)" },
      // "This is yours". Small marks only: a dot, a 3px bar, an underline, a word (docs/WATERLINE-2.md, B3).
      ember: { DEFAULT: "var(--ember)", ink: "var(--ember-ink)", text: "var(--ember-text)", edge: "var(--ember-edge)", soft: "var(--ember-soft)" },
      sonar: { DEFAULT: "var(--sonar)", soft: "var(--sonar-soft)" },
      warn: { DEFAULT: "var(--warn)", soft: "var(--warn-soft)" },
      alert: { DEFAULT: "var(--alert)", soft: "var(--alert-soft)" },
      zone: { cold: "var(--zone-cold)", target: "var(--zone-target)", warm: "var(--zone-warm)" },
      // The chart ramp, least to most. An addition to Waterline (docs/DATA-VIZ.md).
      viz: { 1: "var(--viz-1)", 2: "var(--viz-2)", 3: "var(--viz-3)", 4: "var(--viz-4)", 5: "var(--viz-5)" },
      // The forecast's weather icons. An addition to Waterline (docs/WATERLINE-2.md, A2), set in src/styles/waterline-additions.css.
      sky: { sun: "var(--sky-sun)", moon: "var(--sky-moon)", cloud: "var(--sky-cloud)", "cloud-fill": "var(--sky-cloud-fill)", rain: "var(--sky-rain)" },
      focus: "var(--focus)",
    },
    fontFamily: { data: "var(--font-data)", ui: "var(--font-ui)" },
    fontSize,
    borderRadius: { none: "0", sm: "var(--radius-sm)", md: "var(--radius-md)", lg: "var(--radius-lg)", full: "9999px" },
    // Waterline has no shadows anywhere.
    boxShadow: { none: "none" },
    extend: {
      spacing: { 0.5: "2px" },
      height: { touch: "var(--touch)", "touch-lg": "var(--touch-lg)", "touch-xl": "var(--touch-xl)", topbar: "56px" },
      minHeight: { touch: "var(--touch)", "touch-lg": "var(--touch-lg)", "touch-xl": "var(--touch-xl)" },
      minWidth: { touch: "var(--touch)" },
      transitionTimingFunction: { out: "cubic-bezier(0.16, 1, 0.3, 1)" },
    },
  },
};

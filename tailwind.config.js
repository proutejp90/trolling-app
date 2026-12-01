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
      // Motion (docs/MOTION-SPEC.md): every duration and curve is a token from src/styles/tokens.css.
      transitionDuration: { fast: "var(--motion-fast)", base: "var(--motion-base)", slow: "var(--motion-slow)", max: "var(--motion-max)" },
      transitionTimingFunction: { standard: "var(--ease-standard)", enter: "var(--ease-enter)", exit: "var(--ease-exit)", out: "var(--ease-enter)" },
      // One keyframe per pattern in the spec's section 3. Shifts and scales are tokens, so reduced motion turns them into plain fades.
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "fade-out": { from: { opacity: "1" }, to: { opacity: "0" } },
        rise: { from: { opacity: "0", transform: "translateY(var(--shift-1))" }, to: { opacity: "1", transform: "none" } },
        "rise-2": { from: { opacity: "0", transform: "translateY(var(--shift-2))" }, to: { opacity: "1", transform: "none" } },
        pop: { from: { opacity: "0", transform: "scale(var(--scale-enter))" }, to: { opacity: "1", transform: "none" } },
        "slide-from-right": { from: { opacity: "0", transform: "translateX(var(--shift-3))" }, to: { opacity: "1", transform: "none" } },
        "slide-from-left": { from: { opacity: "0", transform: "translateX(calc(var(--shift-3) * -1))" }, to: { opacity: "1", transform: "none" } },
        skeleton: { "0%, 100%": { opacity: "1" }, "50%": { opacity: "0.6" } },
        tint: { from: { backgroundColor: "var(--lume-soft)" }, to: { backgroundColor: "transparent" } },
      },
      animation: {
        "fade-in": "fade-in var(--motion-base) var(--ease-enter) both",
        "fade-out": "fade-out var(--motion-fast) var(--ease-exit) both",
        rise: "rise var(--motion-slow) var(--ease-enter) both",
        "rise-2": "rise-2 var(--motion-slow) var(--ease-enter) both",
        pop: "pop var(--motion-base) var(--ease-enter) both",
        "slide-from-right": "slide-from-right var(--motion-slow) var(--ease-enter) both",
        "slide-from-left": "slide-from-left var(--motion-slow) var(--ease-enter) both",
        skeleton: "skeleton var(--motion-loop) var(--ease-standard) infinite",
        tint: "tint var(--motion-attn) var(--ease-standard) both",
      },
    },
  },
};

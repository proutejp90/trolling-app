import { SKY_KINDS, SKY_LABEL, type SkyIcon as SkyKind } from "@/lib/forecast-view";

/*
 * The forecast's weather icons: two-tone, drawn with the sky tokens (docs/WATERLINE-2.md, B4).
 * 2px stroke, round caps. Each has its own shape, so the colour never carries the meaning alone:
 * in Red light, where every colour is red, a sun is still a disc with rays and rain is still drops.
 */
const CLOUD = "M7.2 17.5a3.9 3.9 0 0 1-.6-7.75 5.4 5.4 0 0 1 10.5-.9 4.35 4.35 0 0 1-.3 8.65z";
const MOON = "M19.5 14.2A7.6 7.6 0 1 1 9.8 4.5a6.1 6.1 0 0 0 9.7 9.7z";
const RAYS = "M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4";

const cloud = (dy = 0, scale = 1, dx = 0) => (
  <path d={CLOUD} transform={`translate(${dx} ${dy}) scale(${scale})`} fill="var(--sky-cloud-fill)" stroke="var(--sky-cloud)" vectorEffect="non-scaling-stroke" />
);
/** A small sun at the top left, for behind a cloud. */
const smallSun = (
  <g stroke="var(--sky-sun)">
    <circle cx="8" cy="8" r="3" fill="var(--sky-sun)" />
    <path d="M8 2v1.2M2 8h1.2M3.8 3.8l.9.9M12.2 3.8l-.9.9M3.8 12.2l.9-.9" />
  </g>
);
const smallMoon = <path d={MOON} transform="translate(1.5 0.5) scale(.5)" fill="var(--sky-moon)" stroke="var(--sky-moon)" vectorEffect="non-scaling-stroke" />;
const drops = (xs: number[]) => <path d={xs.map((x) => `M${x} 18.2l-1 2.8`).join("")} stroke="var(--sky-rain)" />;

const DRAW: Record<SkyKind, React.ReactNode> = {
  sun: <g stroke="var(--sky-sun)"><circle cx="12" cy="12" r="4.2" fill="var(--sky-sun)" /><path d={RAYS} /></g>,
  moon: <path d={MOON} fill="var(--sky-moon)" stroke="var(--sky-moon)" />,
  partly: <>{smallSun}{cloud(6.2, 0.78, 4.6)}</>,
  "night-partly": <>{smallMoon}{cloud(6.2, 0.78, 4.6)}</>,
  cloud: cloud(1),
  showers: <>{smallSun}{cloud(3.4, 0.74, 5.4)}{drops([12, 16.5])}</>,
  rain: <>{cloud(-2.4, 0.92, 1)}{drops([8.5, 12.5, 16.5])}</>,
  storm: <>{cloud(-2.4, 0.92, 1)}<path d="M13.2 14.6l-3 3.9h2.4l-1 3 3.6-4.4h-2.5l1-2.5z" fill="var(--sky-sun)" stroke="var(--sky-sun)" strokeWidth="1" strokeLinejoin="round" />{drops([7.8, 18.2])}</>,
};

/** One sky icon. With `label` it is an image with that name; without, it is decoration beside its own words. */
export function SkyIcon({ kind, size = 24, label }: { kind: SkyKind; size?: number; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" data-sky={kind}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} className="flex-none">
      {DRAW[kind]}
    </svg>
  );
}

/** The sky key: all eight icons with their words, always on show under the hour strip. */
export function SkyKey() {
  return (
    <section className="wl-glass-inner wl-sky-key" aria-label="Sky key">
      <h4 className="wl-label">Sky key</h4>
      <ul>
        {SKY_KINDS.map((kind) => (
          <li key={kind}><SkyIcon kind={kind} size={20} /><span>{SKY_LABEL[kind]}</span></li>
        ))}
      </ul>
    </section>
  );
}

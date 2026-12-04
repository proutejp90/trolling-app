/**
 * Waypoint's logo (docs/BRAND.md, board "Waypoint · M9 + J1, the full set"). The mark is the plotter tile: a lume
 * rounded square with a dark four-point star. The lockup is the mark, then "Waypoint" in Outfit ExtraBold, sentence
 * case, tracked in, kerned with the font's own pairs and set as outlines so it never falls back to another font.
 * Colours are Waterline's tokens (the tile is the lume button's colours), so it follows Night, Day and Red light.
 */

/** "Waypoint" as outlines: cap height 700; the box runs from the top of the t to the bottom of the y and p. */
const WORD_VIEWBOX = "12.8 -722.7 4244.4 927.1";
const WORD = "M235 0 12.8 -700H187.6L309 -290.3L429.5 -700H570.7L691.1 -288.3L813.5 -700H987.3L764.2 0H622L499.6 -416.6L378.1 0Z M1163 9.9Q1095.9 9.9 1043.6 -22.7Q991.3 -55.3 961.6 -112.1Q932 -168.8 932 -240.9Q932 -314 961.6 -371.2Q991.3 -428.5 1043.6 -460.6Q1095.9 -492.7 1163 -492.7Q1208.5 -492.7 1246 -476.9Q1269.7 -466 1287.4 -451.2V-482.8H1456.3V0H1287.4V-32.6Q1269.7 -17.8 1246 -6.9Q1208.5 9.9 1163 9.9ZM1199.6 -143.2Q1242 -143.2 1268.2 -170.8Q1294.4 -198.4 1294.4 -241.9Q1294.4 -270.5 1282.5 -292.2Q1270.7 -314 1249.4 -326.8Q1228.2 -339.6 1200.6 -339.6Q1172.9 -339.6 1151.7 -326.8Q1130.5 -314 1118.1 -291.7Q1105.8 -269.5 1105.8 -241.9Q1105.8 -213.3 1117.6 -191Q1129.5 -168.8 1151.2 -156Q1172.9 -143.2 1199.6 -143.2Z M1557 204.4 1661.6 -24.7 1478 -482.8H1661.6L1744.6 -205.4L1827.5 -482.8H2011.1L1812.7 1L1729.8 204.4Z M2307.3 9.9Q2260.9 9.9 2221.4 -6.9Q2203.7 -14.8 2187.9 -24.7V204.4H2020V-482.8H2191.8V-457.1Q2205.6 -467 2222.4 -474.9Q2260.9 -492.7 2307.3 -492.7Q2377.4 -492.7 2430.7 -460.6Q2484.1 -428.5 2514.2 -371.2Q2544.3 -314 2544.3 -240.9Q2544.3 -168.8 2514.2 -112.1Q2484.1 -55.3 2430.7 -22.7Q2377.4 9.9 2307.3 9.9ZM2274.8 -143.2Q2303.4 -143.2 2325.1 -156Q2346.8 -168.8 2358.7 -191Q2370.5 -213.3 2370.5 -241.9Q2370.5 -270.5 2358.7 -292.2Q2346.8 -314 2325.1 -326.8Q2303.4 -339.6 2275.7 -339.6Q2249.1 -339.6 2227.4 -327.3Q2205.6 -315 2193.8 -292.7Q2181.9 -270.5 2181.9 -241.9Q2181.9 -213.3 2193.8 -191Q2205.6 -168.8 2226.9 -156Q2248.1 -143.2 2274.8 -143.2Z M2823.7 10.9Q2745.7 10.9 2685 -22.2Q2624.3 -55.3 2588.7 -113Q2553.2 -170.8 2553.2 -242.9Q2553.2 -315 2588.2 -371.7Q2623.3 -428.5 2684.5 -461.6Q2745.7 -494.6 2822.7 -494.6Q2899.7 -494.6 2960.4 -461.6Q3021.2 -428.5 3056.7 -371.7Q3092.2 -315 3092.2 -242.9Q3092.2 -170.8 3057.2 -113Q3022.1 -55.3 2961.4 -22.2Q2900.7 10.9 2823.7 10.9ZM2822.7 -142.2Q2851.3 -142.2 2872.6 -154.5Q2893.8 -166.9 2905.6 -189.6Q2917.5 -212.3 2917.5 -241.9Q2917.5 -271.5 2905.1 -293.7Q2892.8 -315.9 2872.1 -328.3Q2851.3 -340.6 2822.7 -340.6Q2795.1 -340.6 2773.3 -327.8Q2751.6 -315 2739.8 -292.7Q2727.9 -270.5 2727.9 -240.9Q2727.9 -212.3 2739.8 -189.6Q2751.6 -166.9 2773.3 -154.5Q2795.1 -142.2 2822.7 -142.2Z M3129.8 0V-482.8H3302.5V0ZM3215.7 -539.1Q3177.2 -539.1 3151.5 -565.2Q3125.8 -591.4 3125.8 -630.9Q3125.8 -669.4 3151.5 -696.1Q3177.2 -722.7 3215.7 -722.7Q3256.1 -722.7 3281.3 -696.1Q3306.5 -669.4 3306.5 -630.9Q3306.5 -591.4 3281.3 -565.2Q3256.1 -539.1 3215.7 -539.1Z M3685.6 0V-272.5Q3685.6 -306.1 3665.9 -325.3Q3646.1 -344.6 3615.5 -344.6Q3594.8 -344.6 3578.5 -335.7Q3562.2 -326.8 3553.3 -311Q3544.4 -295.2 3544.4 -272.5V0H3372.6V-482.8H3544.4V-451.2Q3558.3 -461.1 3574 -470Q3618.5 -492.7 3675.7 -492.7Q3728.1 -492.7 3769 -468.5Q3810 -444.3 3833.7 -403.8Q3857.4 -363.3 3857.4 -312V0Z M3978.8 0V-339.6H3872.2V-482.8H3978.8V-682.2H4150.6V-482.8H4257.3V-339.6H4150.6V0Z";

/** The star at the centre of the 24 grid. At 20px and below the tile fills more and the star is bigger (the small cut). */
const STAR = "M12 6Q12.96 11.04 18 12Q12.96 12.96 12 18Q11.04 12.96 6 12Q11.04 11.04 12 6Z";
const STAR_SMALL = "M12 4.6Q13.63 10.37 19.4 12Q13.63 13.63 12 19.4Q10.37 13.63 4.6 12Q10.37 10.37 12 4.6Z";

function MarkPaths({ small = false }: { small?: boolean }) {
  return small ? (
    <>
      <rect x="1.5" y="1.5" width="21" height="21" rx="6" className="wp-tile" />
      <path d={STAR_SMALL} className="wp-star" />
    </>
  ) : (
    <>
      <rect x="2.5" y="2.5" width="19" height="19" rx="6" className="wp-tile" />
      <path d={STAR} className="wp-star" />
    </>
  );
}

/** The lockup. Its size follows the font size: cap height 0.7em, mark 1.4em (two cap heights), gap 0.315em. */
export function WaypointLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`wp-logo ${className}`} role="img" aria-label="Waypoint">
      <svg viewBox="0 0 24 24" className="wp-logo-mark" aria-hidden="true"><MarkPaths /></svg>
      <svg viewBox={WORD_VIEWBOX} className="wp-logo-word" aria-hidden="true"><path d={WORD} /></svg>
    </span>
  );
}

/** The mark alone, for icons and narrow screens. At 20px and below it switches to the small cut. */
export function WaypointMark({ size = 32, label = "Waypoint" }: { size?: number; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} role="img" aria-label={label} className="wp-mark">
      <MarkPaths small={size <= 20} />
    </svg>
  );
}

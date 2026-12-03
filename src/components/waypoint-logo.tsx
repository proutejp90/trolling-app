/**
 * Waypoint's logo (docs/BRAND.md, board "Waypoint · Y6, the full set"). The mark is a lume ring with four ticks around
 * an ink four-point star. The lockup is the mark, then the word WAYPOINT in Barlow ExtraBold, kerned with the font's
 * own pairs and set as outlines so it never falls back to another font. Colours are Waterline's tokens, so both follow
 * Night, Day and Red light.
 */

/** WAYPOINT as outlines: cap height 700, in this viewBox. */
const WORD_VIEWBOX = "22 -700 4545 700";
const WORD = "M209 -10 23 -687 22 -691Q22 -700 33 -700H185Q195 -700 198 -690L285 -326Q286 -322 288 -322Q290 -322 291 -326L369 -689Q371 -700 382 -700H521Q531 -700 534 -690L621 -326Q622 -322 624 -322Q626 -322 627 -326L708 -689Q710 -700 721 -700H869Q883 -700 880 -687L711 -10Q708 0 697 0H554Q543 0 541 -11L454 -397Q453 -401 451 -401Q449 -401 448 -397L370 -11Q368 0 357 0H223Q212 0 209 -10Z M1281 -10 1255 -99Q1253 -103 1250 -103H1022Q1019 -103 1017 -99L991 -10Q988 0 977 0H824Q818 0 815 -3.5Q812 -7 814 -14L1028 -690Q1031 -700 1041 -700H1230Q1240 -700 1243 -690L1458 -14Q1459 -12 1459 -9Q1459 0 1448 0H1295Q1284 0 1281 -10ZM1061 -231H1210Q1216 -231 1214 -237L1138 -494Q1137 -498 1135 -497.5Q1133 -497 1132 -494L1057 -237Q1056 -231 1061 -231Z M1614 -14V-251Q1614 -255 1613 -257L1408 -686Q1406 -690 1406 -692Q1406 -700 1417 -700H1571Q1581 -700 1585 -691L1694 -438Q1697 -432 1700 -438L1810 -691Q1814 -700 1824 -700H1979Q1986 -700 1988.5 -696.5Q1991 -693 1988 -686L1780 -257Q1779 -255 1779 -251V-14Q1779 -9 1775.5 -5.5Q1772 -2 1767 -2H1626Q1621 -2 1617.5 -5.5Q1614 -9 1614 -14Z M2551 -477Q2551 -412 2521.5 -362Q2492 -312 2438 -285Q2384 -258 2313 -258H2191Q2186 -258 2186 -253V-12Q2186 -7 2182.5 -3.5Q2179 0 2174 0H2032Q2027 0 2023.5 -3.5Q2020 -7 2020 -12V-688Q2020 -693 2023.5 -696.5Q2027 -700 2032 -700H2321Q2389 -700 2441.5 -672Q2494 -644 2522.5 -593.5Q2551 -543 2551 -477ZM2386 -473Q2386 -511 2360.5 -534.5Q2335 -558 2294 -558H2191Q2186 -558 2186 -553V-395Q2186 -390 2191 -390H2294Q2335 -390 2360.5 -413Q2386 -436 2386 -473Z M2580 -250V-450Q2580 -526 2614 -584.5Q2648 -643 2709.5 -675.5Q2771 -708 2852 -708Q2933 -708 2995 -675.5Q3057 -643 3091 -584.5Q3125 -526 3125 -450V-250Q3125 -172 3091 -113Q3057 -54 2995 -21.5Q2933 11 2852 11Q2771 11 2709.5 -21.5Q2648 -54 2614 -113Q2580 -172 2580 -250ZM2959 -245V-452Q2959 -503 2929.5 -534.5Q2900 -566 2852 -566Q2805 -566 2775.5 -534.5Q2746 -503 2746 -452V-245Q2746 -193 2775.5 -162Q2805 -131 2852 -131Q2900 -131 2929.5 -162Q2959 -193 2959 -245Z M3182 -12V-688Q3182 -693 3185.5 -696.5Q3189 -700 3194 -700H3336Q3341 -700 3344.5 -696.5Q3348 -693 3348 -688V-12Q3348 -7 3344.5 -3.5Q3341 0 3336 0H3194Q3189 0 3185.5 -3.5Q3182 -7 3182 -12Z M3826 -700H3968Q3973 -700 3976.5 -696.5Q3980 -693 3980 -688V-12Q3980 -7 3976.5 -3.5Q3973 0 3968 0H3832Q3822 0 3818 -8L3588 -390Q3586 -393 3584 -392.5Q3582 -392 3582 -388L3583 -12Q3583 -7 3579.5 -3.5Q3576 0 3571 0H3429Q3424 0 3420.5 -3.5Q3417 -7 3417 -12V-688Q3417 -693 3420.5 -696.5Q3424 -700 3429 -700H3566Q3576 -700 3580 -692L3809 -311Q3811 -308 3813 -308.5Q3815 -309 3815 -313L3814 -688Q3814 -693 3817.5 -696.5Q3821 -700 3826 -700Z M4567 -688V-569Q4567 -564 4563.5 -560.5Q4560 -557 4555 -557H4380Q4375 -557 4375 -552V-12Q4375 -7 4371.5 -3.5Q4368 0 4363 0H4221Q4216 0 4212.5 -3.5Q4209 -7 4209 -12V-552Q4209 -557 4204 -557H4035Q4030 -557 4026.5 -560.5Q4023 -564 4023 -569V-688Q4023 -693 4026.5 -696.5Q4030 -700 4035 -700H4555Q4560 -700 4563.5 -696.5Q4567 -693 4567 -688Z";

/** The star at the centre of the 24 grid. Below 21px it is drawn bigger and the ticks drop (the small cut). */
const STAR = "M12 6.8Q12.73 11.27 17.2 12Q12.73 12.73 12 17.2Q11.27 12.73 6.8 12Q11.27 11.27 12 6.8Z";
const STAR_SMALL = "M12 5.8Q12.99 11.01 18.2 12Q12.99 12.99 12 18.2Q11.01 12.99 5.8 12Q11.01 11.01 12 5.8Z";
const TICKS = "M12 2.25V6.25M12 21.75V17.75M2.25 12H6.25M21.75 12H17.75";

function MarkPaths({ small = false }: { small?: boolean }) {
  return small ? (
    <>
      <circle cx="12" cy="12" r="8.6" className="wp-ring" strokeWidth="3.6" />
      <path d={STAR_SMALL} className="wp-star" />
    </>
  ) : (
    <>
      <circle cx="12" cy="12" r="8.5" className="wp-ring" strokeWidth="2.5" />
      <path d={TICKS} className="wp-ring" strokeWidth="2.5" strokeLinecap="round" />
      <path d={STAR} className="wp-star" />
    </>
  );
}

/** The lockup. Its size follows the font size: cap height 0.7em, mark 1.4em (two cap heights), gap 0.35em. */
export function WaypointLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`wp-logo ${className}`} role="img" aria-label="Waypoint">
      <svg viewBox="0 0 24 24" className="wp-logo-mark" aria-hidden="true"><MarkPaths /></svg>
      <svg viewBox={WORD_VIEWBOX} className="wp-logo-word" aria-hidden="true"><path d={WORD} /></svg>
    </span>
  );
}

/** The mark alone, for icons and the desktop rail. At 20px and below it switches to the small cut. */
export function WaypointMark({ size = 32, label = "Waypoint" }: { size?: number; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} role="img" aria-label={label} className="wp-mark">
      <MarkPaths small={size <= 20} />
    </svg>
  );
}

/**
 * How the radar pictures are drawn on the card's still and the Radar side's map (docs/WEATHER-RADAR.md, Drawing the
 * radar). Pure, so both screens and their tests share it.
 */
import { TILE } from "./radar-tiles";

/** The blur, in a tile's own pixels: about a third of a radar cell at zoom 9, enough to round off its squares. */
export const BLUR_TILE_PX = 0.8;

/** The blur's standard deviation in the map's units, for tiles drawn `size` units wide (coarser tiles blur more). */
export const blurFor = (size: number = TILE): number => BLUR_TILE_PX * (size / TILE);

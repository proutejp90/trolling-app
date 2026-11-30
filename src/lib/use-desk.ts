"use client";

import { useSyncExternalStore } from "react";

/** From this width the result is a desktop dashboard; under it, the phone column (docs/WATERLINE-3.md, part B). */
export const DESK_QUERY = "(min-width: 1024px)";
const subscribe = (change: () => void) => { const mq = window.matchMedia(DESK_QUERY); mq.addEventListener("change", change); return () => mq.removeEventListener("change", change); };
/** True on a window at least 1024px wide. False while the page is still being drawn on the server. */
export const useDesk = () => useSyncExternalStore(subscribe, () => window.matchMedia(DESK_QUERY).matches, () => false);

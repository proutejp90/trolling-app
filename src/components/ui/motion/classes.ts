/** The press pattern's class (docs/MOTION-SPEC.md, section 3). A plain module, so server components can use it too. */
export const PRESS = "m-press";

/** Where the app's Reduce motion switch is kept on this device. */
export const MOTION_KEY = "tern.motion";
/** The boot script for the page head: applies the switch before the first paint, the same way the theme is. */
export const MOTION_SCRIPT = `(function(){try{if(localStorage.getItem("${MOTION_KEY}")==="reduce"){document.documentElement.dataset.motion="reduce"}}catch(e){}})()`;

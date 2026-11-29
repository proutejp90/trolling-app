/**
 * Whether the component test page may be served. It is for development. A production build
 * answers 404 unless the server was started with DEV_GALLERY=1, which only the browser tests do,
 * so they can measure the components in a real browser. The live site never sets it.
 */
export const galleryAllowed = (env: { NODE_ENV?: string; DEV_GALLERY?: string }) => env.NODE_ENV !== "production" || env.DEV_GALLERY === "1";

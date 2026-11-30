import type { Metadata, Viewport } from "next";
import { OfflineReady } from "@/components/offline-ready";
import { SiteFooter } from "@/components/site-footer";
// Barlow and Barlow Condensed ship with the app (SIL Open Font License), so the screens draw in them with no signal.
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow/latin-700.css";
import "@fontsource/barlow/latin-800.css";
import "@fontsource/barlow-condensed/latin-600.css";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: "Fathom",
  applicationName: "Fathom",
  manifest: "/manifest.webmanifest",
  appleWebApp: { title: "Fathom", statusBarStyle: "black-translucent" },
  description: "A starting trolling setup for Lake Michigan Chinook, from conditions, reports and angler experience.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// Runs before paint: the saved theme wins, else the phone's setting. Meridian saved "dark" and "light";
// those become Night and Day and are saved under their new names.
const themeScript = `(function(){var d=document.documentElement;try{var t=localStorage.getItem("theme");if(t==="dark"){t="night"}else if(t==="light"){t="day"}if(t!=="night"&&t!=="day"&&t!=="red"){t=matchMedia("(prefers-color-scheme: light)").matches?"day":"night"}else{localStorage.setItem("theme",t)}d.dataset.theme=t}catch(e){d.dataset.theme="night"}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="wl">{children}<SiteFooter /><OfflineReady /></body>
    </html>
  );
}

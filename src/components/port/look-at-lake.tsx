"use client";
/**
 * "Look at the lake" (docs/PORT-CAMERAS.md): the port's cameras, under the current conditions on Today. It loads
 * after the page, so the port page is no slower, and a port with no camera shows nothing. The card starts closed.
 * Each camera so far is a link to its operator's page, opened in a new tab; NOAA stills and YouTube streams come
 * in later steps and load only when asked.
 */
import { ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { Collapsible } from "@/components/ui/collapsible";
import type { Webcam } from "@/lib/webcams";

export function LookAtLake({ port }: { port: string }) {
  const [cams, setCams] = useState<Webcam[] | null>(null);
  const [open, setOpen] = useState(false);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    let live = true;
    fetch(`/api/webcams?${new URLSearchParams({ port })}`).then((r) => (r.ok ? r.json() : { cameras: [] }))
      .then((d: { cameras?: Webcam[] }) => { if (live) setCams(d.cameras ?? []); }).catch(() => { if (live) setCams([]); });
    return () => { live = false; };
  }, [port]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  if (!cams?.length) return null;
  const summary = cams.length === 1 ? cams[0]!.name : `${cams.length} cameras: ${cams.map((c) => c.name).join(", ")}`;
  return (
    <div id="look-at-the-lake" className="scroll-mt-4" data-look-at-lake>
      <Collapsible title="Look at the lake" summary={summary} open={open} onToggle={() => setOpen(!open)}>
        {online ? (
          <ul className="cam-list">
            {cams.map((c) => (
              <li key={c.id} className="cam-entry" data-cam={c.embed_kind}>
                <p className="text-body font-semibold text-ink">{c.name}</p>
                {c.view ? <p className="text-small text-ink-2">{c.view}</p> : null}
                <p className="text-small text-ink-3">{c.operator}</p>
                <a href={c.url} target="_blank" rel="noopener noreferrer" className="wl-btn wl-glass-control cam-open">
                  <ExternalLink size={18} strokeWidth={2.5} aria-hidden="true" />Open camera<span className="sr-only"> (opens {c.operator}&apos;s page in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        ) : <p role="status" className="p-4 text-ink-2" data-cam-offline>Cameras need a connection.</p>}
      </Collapsible>
    </div>
  );
}

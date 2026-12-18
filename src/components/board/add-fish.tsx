"use client";
/**
 * Add your fish (docs/PORT-BOARD.md, 2; the owner's board "Port board · adding a fish, full screen on the grid"): a
 * full screen in two steps, opened from a landed fish in the log. 1 Photos: the fish photo (required) and the scale
 * photo (optional), each cropped on its own screen. 2 Details: the weight, kept or released, length, the board name
 * and the consent box. Send for review is the screen's one lime button. Nothing is public until an admin approves.
 */
import { Camera, Check, ImagePlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Dialog, Sheet } from "@/components/ui/motion";
import { useHideAskPill } from "@/components/ask/ask-sheet";
import { boardNameProblem, checkWeight, BOARD_DEFAULTS, isBoardSpecies, SPECIES_NAME } from "@/lib/board";
import { cropFor, encodePhoto, RATIOS, readPhoto, uploadPhoto, type Ratio } from "@/lib/board-photo";
import { fishColor } from "@/lib/fish";
import { accessToken } from "@/lib/supabase";

interface Fish { pass_id: string; species: string | null; port: string; caught_at: string; caught_on: string; said_weight_lb: number | null; board_name: string | null; problem: string | null; time_zone: string }
interface Picked { bitmap: ImageBitmap; takenAt: string | null; ratio: Ratio; zoom: number; panX: number; panY: number; preview: string }
type Which = "fish" | "scale";

const authed = async (init: RequestInit = {}) => ({ ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${(await accessToken()) ?? ""}`, "content-type": "application/json" } });
const when = (iso: string, tz: string) => new Date(iso).toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function AddFish({ passId }: { passId: string }) {
  useHideAskPill();
  const router = useRouter();
  const [fish, setFish] = useState<Fish | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [photos, setPhotos] = useState<Partial<Record<Which, Picked>>>({});
  const [cropping, setCropping] = useState<Which | null>(null);
  const [weight, setWeight] = useState("");
  const [released, setReleased] = useState(false);
  const [length, setLength] = useState("");
  const [name, setName] = useState("");
  const [editName, setEditName] = useState(false);
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [discard, setDiscard] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const res = await fetch(`/api/board/fish?pass=${encodeURIComponent(passId)}`, await authed()).catch(() => null);
      const body = res ? ((await res.json().catch(() => null)) as (Fish & { error?: string }) | null) : null;
      if (!live) return;
      if (!res || !res.ok || !body) { setError(body?.error ?? "Couldn't load that fish. Check your signal and try again."); return; }
      setFish(body);
      if (body.said_weight_lb !== null) setWeight(String(body.said_weight_lb));
      if (body.board_name) setName(body.board_name); else setEditName(true);
    })();
    return () => { live = false; };
  }, [passId]);

  const cancel = () => (photos.fish || photos.scale ? setDiscard(true) : router.push("/log"));
  const pick = async (which: Which, file: File | undefined) => {
    if (!file) return;
    try {
      const { bitmap, takenAt } = await readPhoto(file);
      setPhotos((p) => ({ ...p, [which]: { bitmap, takenAt, ratio: "4:3", zoom: 1, panX: 0, panY: 0, preview: URL.createObjectURL(file) } }));
      setCropping(which);
    } catch { setProblem("That photo couldn't be opened. Try another."); }
  };

  const species = fish && isBoardSpecies(fish.species) ? fish.species : null;
  const w = Number(weight);
  const weightCheck = species && weight.trim() ? checkWeight(species, w, BOARD_DEFAULTS) : null;
  const nameProblem = boardNameProblem(name);
  const ready = consent && !!photos.fish && weightCheck?.ok === true && !nameProblem && !sending;

  const send = useCallback(async () => {
    if (!fish || !photos.fish) return;
    setSending(true); setProblem(null);
    try {
      const which: Which[] = photos.scale ? ["fish", "scale"] : ["fish"];
      const slotsRes = await fetch("/api/board/uploads", { method: "POST", ...(await authed()), body: JSON.stringify({ count: which.length }) });
      const slots = (await slotsRes.json()) as { slots?: { path: string; url: string }[]; error?: string };
      if (!slotsRes.ok || !slots.slots) throw new Error(slots.error ?? "Couldn't get ready to upload.");
      const paths: Partial<Record<Which, string>> = {};
      for (const [i, k] of which.entries()) {
        const p = photos[k]!;
        const ratio = RATIOS.find((r) => r.key === p.ratio)!.value;
        const blob = await encodePhoto(p.bitmap, cropFor(p.bitmap.width, p.bitmap.height, ratio, p.zoom, p.panX, p.panY));
        await uploadPhoto(slots.slots[i]!.url, blob);
        paths[k] = slots.slots[i]!.path;
      }
      const res = await fetch("/api/board/entries", {
        method: "POST", ...(await authed()),
        body: JSON.stringify({ pass_id: fish.pass_id, weight_lb: w, length_in: length.trim() ? Number(length) : null, released, fish_photo: paths.fish, scale_photo: paths.scale ?? null, photo_taken_at: photos.fish.takenAt, board_name: name.trim(), consent: true }),
      });
      const out = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(out?.error ?? "Couldn't send it. Try again.");
      setSent(true);
    } catch (err) { setProblem(err instanceof Error ? err.message : "Couldn't send it. Try again."); } finally { setSending(false); }
  }, [fish, photos, w, length, released, name]);

  if (error) return <Shell step={step} onCancel={() => router.push("/log")}><p role="alert" className="wl-panel wl-glass-panel bf-note">{error}</p></Shell>;
  if (!fish) return <Shell step={1} onCancel={() => router.push("/log")}><p className="bf-note text-ink-2" role="status">Loading your fish…</p></Shell>;
  if (fish.problem) return <Shell step={1} onCancel={() => router.push("/log")}><FishRow fish={fish} /><p role="alert" className="wl-panel wl-glass-panel bf-note">{fish.problem}</p><Link href="/log/board" className="wl-btn wl-glass-control">My board entries</Link></Shell>;

  if (cropping && photos[cropping]) {
    return <CropScreen photo={photos[cropping]!} label={cropping === "fish" ? "Fish photo" : "Scale photo"} onDone={(p) => { setPhotos((x) => ({ ...x, [cropping]: p })); setCropping(null); }} />;
  }

  const foot = step === 1
    ? <button type="button" className="wl-btn wl-btn-primary" disabled={!photos.fish} onClick={() => setStep(2)} data-board-next>Next: details</button>
    : <button type="button" className="wl-btn wl-btn-primary" disabled={!ready} onClick={() => void send()} data-board-send>{sending ? "Sending…" : "Send for review"}</button>;
  const footNote = step === 1 ? (photos.fish ? null : "Add the fish photo to go on") : !consent ? "Tick the box to send" : null;

  return (
    <Shell step={step} onCancel={cancel} onBack={step === 2 ? () => setStep(1) : undefined} foot={<>{problem ? <p role="alert" className="bf-problem">{problem}</p> : null}{foot}{footNote ? <p className="bf-foot-note">{footNote}</p> : null}</>}>
      <FishRow fish={fish} />
      {step === 1 ? (
        <>
          <PhotoSlot which="fish" label="Fish photo" need="Required" hint="The whole fish, as large as you can." photo={photos.fish} onPick={pick} onCrop={() => setCropping("fish")} />
          <PhotoSlot which="scale" label="Scale photo" need="Optional" hint="Show the scale reading to earn a Weighed badge." photo={photos.scale} onPick={pick} onCrop={() => setCropping("scale")} small />
          <p className="bf-warn">Crop out people who haven&apos;t agreed to be posted, and anything that shows where you were on the lake.</p>
        </>
      ) : (
        <>
          <div className="bf-thumbs wl-panel wl-glass-panel">
            {photos.fish ? <img src={photos.fish.preview} alt="Your fish photo" /> : null}
            {photos.scale ? <img src={photos.scale.preview} alt="Your scale photo" /> : <span className="bf-thumb-none">No scale photo</span>}
            <button type="button" className="bf-link" onClick={() => setStep(1)}>Edit photos</button>
          </div>
          <section className="bf-section">
            <label className="wl-label bf-label" htmlFor="bf-weight">Weight</label>
            <div className="bf-weight">
              <span className="bf-weight-field"><input id="bf-weight" inputMode="decimal" autoComplete="off" value={weight} onChange={(e) => setWeight(e.target.value.replace(/[^\d.]/g, ""))} aria-describedby="bf-weight-note" data-board-weight /><span className="bf-unit" aria-hidden="true">lb</span></span>
              {fish.said_weight_lb !== null ? <span className="bf-heard">Heard on the trip<br /><b>“about {fish.said_weight_lb}”</b></span> : null}
            </div>
            <p id="bf-weight-note" className={weightCheck && !weightCheck.ok ? "bf-problem" : "bf-check"}>
              {weightCheck && !weightCheck.ok ? weightCheck.error : fish.said_weight_lb !== null ? "Check it: a spoken weight is an estimate." : "To one decimal, like 12.3."}
            </p>
          </section>
          <section className="bf-section">
            <p className="wl-label bf-label">About the fish</p>
            <div className="wl-panel wl-glass-panel bf-facts">
              <div className="bf-seg" role="radiogroup" aria-label="Kept or released">
                <button type="button" role="radio" aria-checked={!released} onClick={() => setReleased(false)}>Kept</button>
                <button type="button" role="radio" aria-checked={released} onClick={() => setReleased(true)}>Released</button>
              </div>
              <label className="bf-row"><span>Length</span><input inputMode="decimal" placeholder="Optional · in" value={length} onChange={(e) => setLength(e.target.value.replace(/[^\d.]/g, ""))} aria-label="Length in inches, optional" /></label>
              <div className="bf-row bf-name">
                {editName ? (
                  <label className="bf-name-edit"><span className="wl-label">On the board as</span><input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="A first name, boat name or handle" aria-describedby="bf-name-note" data-board-name /><span id="bf-name-note" className={name && nameProblem ? "bf-problem" : "bf-check"}>{name && nameProblem ? nameProblem : "2 to 24 characters. No links."}</span></label>
                ) : (
                  <><span><span className="wl-label">On the board as</span><b className="bf-name-now">{name}</b></span><button type="button" className="bf-link" onClick={() => setEditName(true)}>Change</button></>
                )}
              </div>
            </div>
          </section>
          <section className="wl-panel wl-glass-panel bf-consent">
            <label className="bf-consent-row">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-board-consent />
              <span className="bf-box" aria-hidden="true">{consent ? <Check size={16} strokeWidth={3.4} /> : null}</span>
              <span>I caught this fish out of this port, the weight is accurate, and everyone shown in these photos is fine with them being posted.</span>
            </label>
            <p className="bf-consent-foot">Delete it any time under My board entries.</p>
          </section>
        </>
      )}
      <Dialog open={discard} onClose={() => setDiscard(false)} className="bf-dialog" aria-label="Discard this entry?">
        <p className="bf-dialog-title">Discard this entry?</p>
        <p className="text-ink-2">Your photos haven&apos;t been sent. They stay on your phone.</p>
        <div className="bf-dialog-buttons"><button type="button" className="wl-btn wl-glass-control" onClick={() => setDiscard(false)}>Keep going</button><button type="button" className="wl-btn wl-glass-control bf-discard" onClick={() => router.push("/log")}>Discard</button></div>
      </Dialog>
      <Sheet open={sent} onClose={() => router.push("/log")} className="lg-sheet" aria-label="Sent for review">
        <div className="lg-sheet-in bf-sent" data-board-sent>
          <span className="bf-sent-mark" aria-hidden="true" />
          <h2 className="text-title-2">Sent for review</h2>
          <p className="text-ink-2">It will appear on the {fish.port} board once approved.</p>
          <div className="bf-dialog-buttons"><Link href="/log/board" className="wl-btn wl-glass-control">My entries</Link><Link href="/log" className="wl-btn wl-glass-control">Back to the log</Link></div>
        </div>
      </Sheet>
    </Shell>
  );
}

function Shell({ step, onCancel, onBack, foot, children }: { step: 1 | 2; onCancel: () => void; onBack?: () => void; foot?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bf-screen" data-board-add>
      <header className="bf-head">
        <div className="bf-head-row">
          <button type="button" className="bf-head-btn" onClick={onBack ?? onCancel}>{onBack ? "Back" : "Cancel"}</button>
          <h1 className="bf-title">Add your fish</h1>
          <span className="bf-step">{step} of 2</span>
        </div>
        <div className="bf-progress" aria-hidden="true"><i data-on={step >= 1} /><i data-on={step >= 2} /></div>
        <div className="bf-steps"><span data-on={step === 1}>1 · Photos</span><span data-on={step === 2}>2 · Details</span></div>
      </header>
      <div className="bf-body">{children}</div>
      {foot ? <footer className="bf-foot">{foot}</footer> : null}
    </div>
  );
}

function FishRow({ fish }: { fish: Fish }) {
  const name = isBoardSpecies(fish.species) ? SPECIES_NAME[fish.species] : "Fish";
  return (
    <div className="wl-panel wl-glass-panel bf-fish" data-board-fish>
      <span className="bf-fish-square" style={{ background: fishColor(fish.species ?? "") ?? "var(--ink-3)" }} aria-hidden="true" />
      <span><b>{name} · {fish.port}</b><span className="bf-fish-sub">Landed {when(fish.caught_at, fish.time_zone)} · from your trip</span></span>
    </div>
  );
}

function PhotoSlot({ which, label, need, hint, photo, onPick, onCrop, small = false }: { which: Which; label: string; need: string; hint: string; photo?: Picked; onPick: (w: Which, f: File | undefined) => void; onCrop: () => void; small?: boolean }) {
  const cam = useRef<HTMLInputElement>(null), lib = useRef<HTMLInputElement>(null);
  return (
    <section className="bf-section" data-photo-slot={which}>
      <p className="bf-label-row"><span className="wl-label">{label}</span><span className="bf-need">{need}</span></p>
      <input ref={cam} type="file" accept="image/jpeg,image/webp,image/heic,image/*" capture="environment" hidden onChange={(e) => onPick(which, e.target.files?.[0])} aria-label={`${label}: take a photo`} />
      <input ref={lib} type="file" accept="image/jpeg,image/webp,image/heic,image/*" hidden onChange={(e) => onPick(which, e.target.files?.[0])} aria-label={`${label}: from your photos`} data-photo-input={which} />
      {photo ? (
        <div className={`bf-photo ${small ? "bf-photo-small" : ""}`}>
          <img src={photo.preview} alt={label} />
          <div className="bf-photo-acts"><button type="button" onClick={onCrop}>Crop</button><button type="button" onClick={() => lib.current?.click()}>Replace</button></div>
        </div>
      ) : (
        <div className={`bf-pick ${small ? "bf-photo-small" : ""}`}>
          <button type="button" onClick={() => cam.current?.click()}><Camera size={26} aria-hidden="true" />Take a photo</button>
          <button type="button" onClick={() => lib.current?.click()}><ImagePlus size={26} aria-hidden="true" />From your photos</button>
        </div>
      )}
      <p className="bf-hint">{hint}</p>
    </section>
  );
}

/** Its own screen: a ratio, a zoom and a drag to frame the fish and leave people out. */
function CropScreen({ photo, label, onDone }: { photo: Picked; label: string; onDone: (p: Picked) => void }) {
  const [p, setP] = useState(photo);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const ratio = RATIOS.find((r) => r.key === p.ratio)!.value;
  const crop = cropFor(p.bitmap.width, p.bitmap.height, ratio, p.zoom, p.panX, p.panY);
  useEffect(() => {
    const c = canvas.current; const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const box = c.parentElement!.getBoundingClientRect();
    const s = Math.min(box.width / crop.w, box.height / crop.h);
    c.width = Math.round(crop.w * s); c.height = Math.round(crop.h * s);
    ctx.drawImage(p.bitmap, crop.x, crop.y, crop.w, crop.h, 0, 0, c.width, c.height);
  }, [p, crop.x, crop.y, crop.w, crop.h]);
  const move = (dx: number, dy: number) => setP((q) => ({ ...q, panX: Math.max(-1, Math.min(1, q.panX + dx)), panY: Math.max(-1, Math.min(1, q.panY + dy)) }));
  const down = (e: ReactPointerEvent) => { (e.target as Element).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, panX: p.panX, panY: p.panY }; };
  const moveTo = (e: ReactPointerEvent) => {
    const d = drag.current; if (!d) return;
    const room = 160; // dragging 160 px moves from the middle to an edge
    setP((q) => ({ ...q, panX: Math.max(-1, Math.min(1, d.panX - (e.clientX - d.x) / room)), panY: Math.max(-1, Math.min(1, d.panY - (e.clientY - d.y) / room)) }));
  };
  return (
    <div className="bf-screen bf-crop" data-board-crop>
      <header className="bf-head"><div className="bf-head-row"><button type="button" className="bf-head-btn" onClick={() => onDone(photo)}>Back</button><h1 className="bf-title">Crop</h1><button type="button" className="bf-head-btn bf-done" onClick={() => onDone(p)}>Done</button></div></header>
      <div className="bf-crop-area" onPointerDown={down} onPointerMove={moveTo} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        tabIndex={0} role="application" aria-label={`${label}. Drag or use the arrow keys to move the frame.`}
        onKeyDown={(e) => { const k = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key]; if (k) { e.preventDefault(); move(k[0]!, k[1]!); } }}>
        <canvas ref={canvas} />
      </div>
      <div className="bf-body">
        <div className="bf-seg" role="radiogroup" aria-label="Shape">
          {RATIOS.map((r) => <button key={r.key} type="button" role="radio" aria-checked={p.ratio === r.key} onClick={() => setP({ ...p, ratio: r.key, panX: 0, panY: 0 })}>{r.label}</button>)}
        </div>
        <label className="bf-zoom"><span className="wl-label">Zoom</span><input type="range" min={1} max={4} step={0.05} value={p.zoom} onChange={(e) => setP({ ...p, zoom: Number(e.target.value) })} /></label>
        <p className="bf-hint">Drag to frame the fish. Leave people out. The photo is shrunk and its location data removed on your phone before it uploads.</p>
      </div>
    </div>
  );
}

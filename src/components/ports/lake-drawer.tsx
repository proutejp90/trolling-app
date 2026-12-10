"use client";
/**
 * The lake chip and its drawer (docs/LAKE-DRAWER.md, design D3). The chip names the current port's lake on Home; the
 * drawer lists each lake and the port it goes to, the one used there last. A row's port side opens that lake's ports.
 */
import { Check, ChevronDown, ChevronRight, Clock } from "lucide-react";
import { useMemo, useState } from "react";
import { Sheet } from "@/components/ui/motion";
import { drawerPorts, drawerRows, thumbPath } from "@/lib/lake-drawer";
import { MICHIGAN_LAKE, shoreRings } from "@/lib/lake-geo";
import { portsOnLake, type PickerPort } from "@/lib/port-picker";

const BASIN_OF = (ports: readonly PickerPort[], lake: string) => new Map(portsOnLake(ports, lake).flatMap((g) => g.ports.map((p) => [p.name, g.heading] as const)));

/** The lake's shore, small. Decoration: the lake's name always sits beside it. */
export function LakeShape({ lake, size, current = false }: { lake: string; size: [number, number]; current?: boolean }) {
  const d = useMemo(() => thumbPath(shoreRings({ ...MICHIGAN_LAKE, id: lake }), size[0], size[1]), [lake, size]);
  if (!d) return null;
  return (
    <svg className={`ld-shape${current ? " ld-shape-on" : ""}`} width={size[0]} height={size[1]} viewBox={`0 0 ${size[0]} ${size[1]}`} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function LakeChip({ lake, name, open, onOpen }: { lake: string; name: string; open: boolean; onOpen: () => void }) {
  return (
    <button type="button" className="ld-chip wl-glass-control" aria-haspopup="dialog" aria-expanded={open} onClick={onOpen} data-lake-chip>
      <LakeShape lake={lake} size={[18, 18]} current />
      <span>{name}</span>
      <ChevronDown size={16} strokeWidth={2.5} aria-hidden="true" />
      <span className="sr-only">. Change lake</span>
    </button>
  );
}

export function LakeDrawer<P extends PickerPort>({ open, onClose, tabs, ports, currentPort, last, onPick, onPicker }: {
  open: boolean; onClose: () => void;
  tabs: readonly { id: string; name: string }[]; ports: readonly P[]; currentPort: string | null; last: Readonly<Record<string, string>>;
  /** A port picked: the same path as picking it in Port and day. */
  onPick: (port: P) => void;
  /** Port and day, opened on this lake's tab: for a lake with no remembered port, and All N ports. */
  onPicker: (lake: string) => void;
}) {
  const rows = drawerRows(tabs, ports, currentPort, last);
  const [opened, setOpened] = useState<string | null>(null);
  const close = () => { setOpened(null); onClose(); };
  const go = (row: (typeof rows)[number]) => {
    if (row.current) return close();
    const to = ports.find((p) => p.name === row.goTo);
    setOpened(null);
    if (to) onPick(to); else onPicker(row.id);
  };
  return (
    <Sheet open={open} onClose={close} className="lg-sheet" aria-label="Lake">
      <div className="lg-sheet-in ld" data-lake-drawer>
        <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
        <h2 className="text-title-3 m-0">Lake</h2>
        <div role="radiogroup" aria-label="Lake" className="ld-rows">
          {rows.map((row) => {
            const list = opened === row.id ? drawerPorts(ports, row.id, last, currentPort) : null;
            const basins = list ? BASIN_OF(ports, row.id) : null;
            const lakeWord = row.name.replace(/^Lake /, "");
            return (
              <div key={row.id} className="ld-lake" data-lake-row={row.id}>
                <div className="ld-row">
                  <button type="button" role="radio" aria-checked={row.current} className="ld-go" onClick={() => go(row)}
                    aria-label={`${row.name}, ${row.fish}. ${row.current ? `You're on ${row.goTo}` : row.goTo ? `Goes to ${row.goTo}` : "Pick a port"}`}>
                    <LakeShape lake={row.id} size={[44, 40]} current={row.current} />
                    <span className="ld-words"><span className="ld-name">{row.name}</span><span className="ld-fish">{row.fish}</span></span>
                  </button>
                  <button type="button" className="ld-to" aria-expanded={opened === row.id} aria-label={`${lakeWord} ports`} onClick={() => setOpened((o) => (o === row.id ? null : row.id))} data-lake-to>
                    {row.current ? <Check size={16} strokeWidth={3} aria-hidden="true" className="ld-check" /> : row.goTo ? <Clock size={13} strokeWidth={2.5} aria-hidden="true" /> : null}
                    <span className={row.current ? "ld-to-here" : row.goTo ? undefined : "ld-to-none"}>{row.goTo ?? "Pick a port"}</span>
                  </button>
                </div>
                {list ? (
                  <ul className="ld-ports" data-lake-ports={row.id}>
                    {list.ports.map((p) => (
                      <li key={p.name}>
                        <button type="button" className="ld-port" onClick={() => { setOpened(null); onPick(p); }}>
                          <span className="ld-port-name">{p.name}{last[row.id] === p.name ? <Clock size={12} strokeWidth={2.5} aria-label="Last used here" /> : null}</span>
                          {basins?.get(p.name) ? <span className="ld-basin">{basins.get(p.name)}</span> : null}
                        </button>
                      </li>
                    ))}
                    {!list.ports.length ? <li className="ld-none">No other ports on this lake.</li> : null}
                    {list.more ? (
                      <li><button type="button" className="ld-port ld-all" onClick={() => { setOpened(null); onPicker(row.id); }}>All {list.total} {lakeWord} ports<ChevronRight size={14} strokeWidth={2.5} aria-hidden="true" /></button></li>
                    ) : null}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </div>
        <p className="ld-foot">A lake opens on the port you used there last. Tap the port to pick another.</p>
      </div>
    </Sheet>
  );
}

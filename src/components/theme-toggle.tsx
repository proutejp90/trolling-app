"use client";

import { Check, ChevronRight, Moon, Settings, Ship, Sun, Sunrise } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useShowSummaries } from "@/components/quiz/summaries";
import { motionMs, PopoverPanel, PRESS, Sheet, usePopover, useReduceMotion } from "@/components/ui/motion";

const THEMES = [
  { id: "night", name: "Night", icon: Moon },
  { id: "day", name: "Day", icon: Sun },
  { id: "red", name: "Red light", icon: Sunrise },
] as const;
type Theme = (typeof THEMES)[number]["id"];

/**
 * The Settings button in the top bar: the theme (Night, Day, or Red light for keeping night vision before
 * sunrise) with the display settings kept beside it. A 48px button with the settings icon, named Settings: it used
 * to show the theme's own icon, and a moon does not say Settings (docs/HOME-POLISH.md, 5). On a phone it opens a Settings
 * drawer from the bottom, like the app's other sheets; from 1024px wide, a small menu under it.
 * Each choice is named in words and the current one is marked, because in Red light colour tells
 * nothing apart.
 */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);
  const { open, setOpen, root, trigger, mounted, shown } = usePopover({ closeOnScroll: true });
  const [showAi, setShowAi] = useShowSummaries();
  const [reduce, setReduce] = useReduceMotion();
  const menu = useId();
  // Phone or wide screen, read on the client: the drawer below 1024px, the menu from there up.
  const [wide, setWide] = useState(false);
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setWide(mq.matches);
    on(); mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useEffect(() => {
    const now = document.documentElement.dataset.theme;
    setTheme(THEMES.some((t) => t.id === now) ? (now as Theme) : "night");
  }, []);


  function choose(next: Theme) {
    // Colours crossfade over --motion-base while the theme changes (docs/MOTION-SPEC.md, Theme switch).
    const root = document.documentElement;
    root.dataset.themeSwitching = "";
    setTimeout(() => { delete root.dataset.themeSwitching; }, motionMs("base") + 50);
    root.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch { /* private mode: the choice lasts for this page only */ }
    setTheme(next);
    setOpen(false);
  }
  const isOpen = wide ? open : drawer;

  const current = THEMES.find((t) => t.id === theme) ?? THEMES[0];
  return (
    <div ref={root} className="relative">
      <button
        ref={trigger} type="button" aria-haspopup={wide ? "menu" : "dialog"} aria-expanded={isOpen} aria-controls={wide && mounted ? menu : undefined} aria-label="Settings" title="Settings" data-theme-now={current.id}
        onClick={() => (wide ? setOpen(!open) : setDrawer(true))}
        className={`${PRESS} inline-flex h-touch min-w-touch items-center justify-center rounded-md text-ink-2 hover:bg-surface-3 hover:text-ink`}
      >
        <Settings size={20} strokeWidth={2.5} aria-hidden="true" />
      </button>
      {!wide ? (
        <Sheet open={drawer} onClose={() => setDrawer(false)} className="lg-sheet" aria-label="Settings">
          <div className="lg-sheet-in st" data-settings-drawer>
            <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
            <h2 className="text-title-3 m-0">Settings</h2>
            {/* The same choices as the wide menu, with the same roles, laid out for a thumb. */}
            <div role="menu" aria-label="Theme" className="st-body">
              <span className="wl-label" aria-hidden="true">Theme</span>
              <div className="st-seg">
                {THEMES.map((t) => (
                  <button key={t.id} type="button" role="menuitemradio" aria-checked={t.id === current.id} className="st-seg-item" onClick={() => { choose(t.id); setDrawer(false); }}>
                    <t.icon size={18} strokeWidth={2.5} aria-hidden="true" />{t.name}
                  </button>
                ))}
              </div>
              <div className="st-card">
                <button type="button" role="menuitemcheckbox" aria-checked={showAi} onClick={() => setShowAi(!showAi)} className="st-switch">
                  <span className="flex flex-col"><span className="st-name">Show AI summaries</span><span className="text-small text-ink-2">Off hides the brief and the digest. Readings and reports still show.</span></span>
                  <span aria-hidden="true" className={`ai-switch-mark ${showAi ? "on" : ""}`} />
                </button>
                <button type="button" role="menuitemcheckbox" aria-checked={reduce} onClick={() => setReduce(!reduce)} data-reduce-motion className="st-switch">
                  <span className="flex flex-col"><span className="st-name">Reduce motion</span><span className="text-small text-ink-2">Things fade instead of sliding or growing.</span></span>
                  <span aria-hidden="true" className={`ai-switch-mark ${reduce ? "on" : ""}`} />
                </button>
              </div>
              <a role="menuitem" href="/boat" className="st-card st-link"><span className="flex items-center gap-2"><Ship size={20} strokeWidth={2.5} aria-hidden="true" />My boat</span><ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" className="text-ink-3" /></a>
            </div>
            <button type="button" className="wl-btn wl-glass-control" onClick={() => setDrawer(false)}>Close</button>
          </div>
        </Sheet>
      ) : null}
      {wide && mounted ? (
        <PopoverPanel shown={shown} id={menu} role="menu" aria-label="Theme" className="absolute right-0 top-full mt-1 w-72 overflow-hidden rounded-md border border-border-strong bg-surface-2">
          {THEMES.map((t) => (
            <button
              key={t.id} type="button" role="menuitemradio" aria-checked={t.id === current.id} onClick={() => choose(t.id)}
              className="m-select flex h-touch w-full items-center justify-between gap-2 px-3 text-left text-ui text-ink hover:bg-surface-3"
            >
              <span className="flex items-center gap-2"><t.icon size={20} strokeWidth={2.5} aria-hidden="true" />{t.name}</span>
              {t.id === current.id ? <Check size={20} strokeWidth={2.5} aria-hidden="true" className="text-lume-text" /> : null}
            </button>
          ))}
          {/* A display setting kept with the theme: whether the AI brief and digest show (docs/AI-SUMMARIES.md, 2.5). */}
          <button
            type="button" role="menuitemcheckbox" aria-checked={showAi} onClick={() => setShowAi(!showAi)}
            className="flex min-h-touch w-full items-center justify-between gap-2 border-t border-border px-3 py-2 text-left text-ui text-ink hover:bg-surface-3"
          >
            <span className="flex flex-col"><span>Show AI summaries</span><span className="text-small text-ink-2">Off hides the brief and the digest. Readings and reports still show.</span></span>
            <span aria-hidden="true" className={`ai-switch-mark ${showAi ? "on" : ""}`} />
          </button>
          {/* Less motion on this phone, whatever the phone's own setting (docs/MOTION-SPEC.md, Open questions 3). */}
          <button
            type="button" role="menuitemcheckbox" aria-checked={reduce} onClick={() => setReduce(!reduce)} data-reduce-motion
            className="flex min-h-touch w-full items-center justify-between gap-2 border-t border-border px-3 py-2 text-left text-ui text-ink hover:bg-surface-3"
          >
            <span className="flex flex-col"><span>Reduce motion</span><span className="text-small text-ink-2">Things fade instead of sliding or growing.</span></span>
            <span aria-hidden="true" className={`ai-switch-mark ${reduce ? "on" : ""}`} />
          </button>
          {/* The angler's boat: home port, rods and targets (docs/SETUP-FLOW-SPEC.md, My boat). */}
          <a role="menuitem" href="/boat" className="flex h-touch w-full items-center justify-between gap-2 border-t border-border px-3 text-left text-ui text-ink hover:bg-surface-3">
            <span className="flex items-center gap-2"><Ship size={20} strokeWidth={2.5} aria-hidden="true" />My boat</span>
          </a>
        </PopoverPanel>
      ) : null}
    </div>
  );
}

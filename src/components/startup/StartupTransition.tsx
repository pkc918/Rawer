import { useUiText } from "@/i18n/uiText";
import { useEffect, useState, type ReactNode } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { finishStartupWindow, prepareStartupWindow } from "@/lib/native-window";
import { RawerWordmark } from "./RawerWordmark";

type Phase = "preparing" | "drawing" | "revealing" | "ready";

export function shouldPlayStartup() {
  return (
    typeof window !== "undefined" &&
    (isTauri() || new URLSearchParams(window.location.search).get("intro") === "1")
  );
}

export function StartupTransition({ children }: { children: ReactNode }) {
  const translateUi = useUiText();
  const [phase, setPhase] = useState<Phase>(() => (shouldPlayStartup() ? "preparing" : "ready"));

  useEffect(() => {
    if (!shouldPlayStartup()) return;
    let cancelled = false;
    let completing = false;
    const timers: number[] = [];
    let frame = 0;
    const root = document.documentElement;
    root.dataset.startup = "active";

    async function complete() {
      if (cancelled || completing) return;
      completing = true;
      // Unclip the UI before restoring its opaque native surface.
      setPhase("ready");
      delete root.dataset.startup;
      try {
        await finishStartupWindow();
      } catch (error) {
        console.error("Failed to finish startup transition:", error);
      }
    }

    const later = (callback: () => void, delay: number) => {
      timers.push(window.setTimeout(callback, delay));
    };

    // A failed bridge or interrupted animation must not block the workspace.
    later(() => void complete(), 5000);
    void prepareStartupWindow()
      .then((play) => {
        if (cancelled || completing) return;
        if (!play || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          void complete();
          return;
        }
        // Give WebKit a painted initial dash and mask before starting.
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            if (cancelled || completing) return;
            setPhase("drawing");
            later(() => setPhase("revealing"), 1450);
            later(() => void complete(), 2070);
          });
        });
      })
      .catch((error: unknown) => {
        console.error("Failed to prepare startup transition:", error);
        void complete();
      });

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      cancelAnimationFrame(frame);
      delete root.dataset.startup;
    };
  }, []);

  return (
    <div data-startup-phase={phase} className="relative isolate h-full w-full">
      <div className="startup-workspace h-full w-full" inert={phase !== "ready"}>
        {children}
      </div>
      {phase !== "ready" && (
        <div
          role="status"
          aria-label={translateUi("正在启动 Rawer")}
          className="startup-logo pointer-events-none absolute inset-0 z-50 flex items-center justify-center"
        >
          <RawerWordmark />
        </div>
      )}
    </div>
  );
}

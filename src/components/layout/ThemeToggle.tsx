import { useEffect, useRef, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { useLocalStorageState } from "ahooks";
import { Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { syncNativeWindowTheme } from "@/lib/native-window";

function applyTheme(isDark: boolean) {
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.style.colorScheme = isDark ? "dark" : "light";
}

export function ThemeToggle() {
  const { t } = useTranslation();
  const isTransitioning = useRef(false);
  const [theme, setTheme] = useLocalStorageState<"light" | "dark">("rawer-theme", {
    defaultValue: "light",
  });
  const isDark = theme === "dark";
  const label = t(isDark ? "navigation.lightTheme" : "navigation.darkTheme");

  useEffect(() => {
    applyTheme(isDark);
    void syncNativeWindowTheme(isDark).catch((error: unknown) => {
      console.error("Failed to synchronize native window theme:", error);
    });
  }, [isDark]);

  async function toggleTheme(event: MouseEvent<HTMLButtonElement>) {
    if (isTransitioning.current) return;

    const nextIsDark = !isDark;
    const updateTheme = () => {
      flushSync(() => setTheme(nextIsDark ? "dark" : "light"));
      applyTheme(nextIsDark);
    };

    if (
      !document.startViewTransition ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      updateTheme();
      return;
    }

    // Keyboard activation has no pointer position; use the button center.
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.detail === 0 ? bounds.left + bounds.width / 2 : event.clientX;
    const y = event.detail === 0 ? bounds.top + bounds.height / 2 : event.clientY;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const root = document.documentElement;
    let transition: ViewTransition | undefined;

    isTransitioning.current = true;
    // Configure the mask before snapshot creation so its first frame is clipped.
    root.dataset.themeTransition = nextIsDark ? "dark" : "light";
    root.style.setProperty("--theme-transition-x", `${x}px`);
    root.style.setProperty("--theme-transition-y", `${y}px`);
    root.style.setProperty("--theme-transition-radius", `${radius}px`);
    try {
      transition = document.startViewTransition(updateTheme);
      await transition.ready;
      await transition.finished;
    } catch {
      // A skipped animation must still leave the requested theme applied.
      transition?.skipTransition();
      updateTheme();
    } finally {
      delete root.dataset.themeTransition;
      root.style.removeProperty("--theme-transition-x");
      root.style.removeProperty("--theme-transition-y");
      root.style.removeProperty("--theme-transition-radius");
      isTransitioning.current = false;
    }
  }

  return (
    <IconTooltip label={label} side="bottom">
      <Button
        type="button"
        variant="toolbar"
        size="icon"
        aria-label={label}
        onClick={toggleTheme}
        className="size-7"
      >
        {isDark ? (
          <Sun aria-hidden="true" className="size-4" strokeWidth={1.8} />
        ) : (
          <Moon aria-hidden="true" className="size-4" strokeWidth={1.8} />
        )}
      </Button>
    </IconTooltip>
  );
}

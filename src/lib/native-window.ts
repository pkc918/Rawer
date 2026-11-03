import { invoke, isTauri } from "@tauri-apps/api/core";

export async function syncNativeWindowTheme(isDark: boolean): Promise<void> {
  if (!isTauri()) return;
  await invoke("set_window_theme", { theme: isDark ? "dark" : "light" });
}

export async function toggleWindowZoom(): Promise<void> {
  if (!isTauri()) return;
  await invoke("toggle_window_zoom");
}

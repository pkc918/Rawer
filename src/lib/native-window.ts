import { invoke, isTauri } from "@tauri-apps/api/core";

export async function syncNativeWindowTheme(isDark: boolean): Promise<void> {
  if (!isTauri()) return;
  await invoke("set_window_theme", { theme: isDark ? "dark" : "light" });
}

export async function toggleWindowZoom(): Promise<void> {
  if (!isTauri()) return;
  await invoke("toggle_window_zoom");
}

export async function setWindowControlsHidden(hidden: boolean): Promise<void> {
  if (!isTauri()) return;
  await invoke("set_window_controls_hidden", { hidden });
}

export async function prepareStartupWindow(): Promise<boolean> {
  return isTauri() ? invoke<boolean>("prepare_startup") : true;
}

export async function finishStartupWindow(): Promise<void> {
  if (isTauri()) await invoke("finish_startup");
}

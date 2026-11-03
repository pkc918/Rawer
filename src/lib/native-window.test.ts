import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { syncNativeWindowTheme, toggleWindowZoom } from "./native-window";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn().mockResolvedValue(undefined),
  isTauri: vi.fn(),
}));

describe("native window integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps browser previews independent of the native bridge", async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    await syncNativeWindowTheme(true);
    await toggleWindowZoom();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("synchronizes both theme choices with the native window", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    await syncNativeWindowTheme(true);
    await syncNativeWindowTheme(false);
    expect(invoke).toHaveBeenNthCalledWith(1, "set_window_theme", { theme: "dark" });
    expect(invoke).toHaveBeenNthCalledWith(2, "set_window_theme", { theme: "light" });
  });

  it("uses the resize workaround for titlebar zoom", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    await toggleWindowZoom();
    expect(invoke).toHaveBeenCalledExactlyOnceWith("toggle_window_zoom");
  });
});

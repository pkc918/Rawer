import { describe, expect, it, vi } from "vite-plus/test";
import {
  DetailRegionSession,
  detailRegionCovers,
  detailTileSize,
  type DetailRegionRequest,
} from "./detail-region-session";
import type { DetailRegionPixels } from "./detail-region";

const request = (x = 0.5): DetailRegionRequest => ({
  point: { x, y: 0.5 },
  width: 200,
  height: 120,
  halo: 8,
});
const region = (x = 0.5): DetailRegionPixels => ({
  width: 512,
  height: 512,
  origin: [Math.round(x * 4000 - 256), 1244],
  full: [4000, 3000],
  pixels: new Float32Array(0),
});
function deferred() {
  let resolve!: (value: DetailRegionPixels) => void;
  const promise = new Promise<DetailRegionPixels>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe("responsive original-size detail region streaming", () => {
  it("reuses overscan for nearby movement, zooming and slider changes; respects halo and image edges", () => {
    expect(detailRegionCovers(region(), request(0.52))).toBe(true);
    expect(detailRegionCovers(region(), request(0.6))).toBe(false);
    expect(detailRegionCovers(region(), { ...request(), width: 500, halo: 16 })).toBe(false);
    expect(
      detailRegionCovers(
        { ...region(), width: 80, height: 50, origin: [0, 0], full: [80, 50] },
        request(0),
      ),
    ).toBe(true);
    expect(detailTileSize(320, 8)).toBe(640);
    expect(detailTileSize(640, 180)).toBe(1024);
  });
  it("does not issue IPC for motion within the loaded tile", async () => {
    const load = vi.fn(async () => region());
    const publish = vi.fn();
    const session = new DetailRegionSession(load, publish, vi.fn());
    session.request(request());
    await flush();
    for (const x of [0.501, 0.502, 0.51, 0.52]) session.request(request(x));
    expect(load).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledTimes(1);
  });
  it("keeps one request in flight and replaces intermediate drag targets with the latest", async () => {
    const first = deferred(),
      last = deferred();
    const load = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(last.promise);
    const publish = vi.fn();
    const session = new DetailRegionSession(load, publish, vi.fn());
    session.request(request());
    session.request(request(0.6));
    session.request(request(0.7));
    session.request(request(0.8));
    expect(load).toHaveBeenCalledTimes(1);
    first.resolve(region());
    await flush();
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[1][0].point.x).toBe(0.8);
    last.resolve(region(0.8));
    await flush();
    expect(publish).toHaveBeenLastCalledWith(region(0.8));
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("ignores completion after exiting and does not spin on a failed or insufficient response", async () => {
    const pending = deferred();
    const publish = vi.fn();
    const session = new DetailRegionSession(() => pending.promise, publish, vi.fn());
    session.request(request());
    session.dispose();
    pending.resolve(region());
    await flush();
    expect(publish).not.toHaveBeenCalled();
    const fail = vi.fn(),
      load = vi.fn(async () => {
        throw new Error("read failed");
      });
    const retry = new DetailRegionSession(load, publish, fail);
    retry.request(request());
    await flush();
    retry.request(request());
    expect(load).toHaveBeenCalledTimes(1);
    expect(fail).toHaveBeenCalledTimes(1);
    const short = vi.fn(async () => region(0.2));
    const mismatch = new DetailRegionSession(short, publish, fail);
    mismatch.request(request());
    await flush();
    expect(short).toHaveBeenCalledTimes(1);
  });
  it("keeps the current tile when a pending distant read finishes after dragging back", async () => {
    const distant = deferred(),
      publish = vi.fn();
    const load = vi.fn().mockResolvedValueOnce(region()).mockReturnValueOnce(distant.promise);
    const session = new DetailRegionSession(load, publish, vi.fn());
    session.request(request());
    await flush();
    session.request(request(0.8));
    session.request(request());
    distant.resolve(region(0.8));
    await flush();
    expect(load).toHaveBeenCalledTimes(2);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenLastCalledWith(region());
  });
});

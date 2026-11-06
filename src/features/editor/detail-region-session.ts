import type { Point } from "./canvas-viewport";
import type { DetailRegionPixels } from "./detail-region";

export type DetailRegionRequest = { point: Point; width: number; height: number; halo: number };

/** The visible crop plus processing halo must be inside the cached tile. */
export function detailRegionCovers(
  region: Pick<DetailRegionPixels, "origin" | "full" | "width" | "height">,
  request: DetailRegionRequest,
) {
  const axes = [
    [request.point.x, request.width, region.origin[0], region.width, region.full[0]],
    [request.point.y, request.height, region.origin[1], region.height, region.full[1]],
  ];
  return axes.every(([point, size, start, length, full]) => {
    const visible = Math.min(size, full);
    const left = Math.max(0, Math.min(full - visible, Math.round(point * full - visible / 2)));
    return (
      start <= Math.max(0, left - request.halo) &&
      start + length >= Math.min(full, Math.ceil(left + visible + request.halo))
    );
  });
}

export function detailTileSize(visible: number, halo: number) {
  return Math.min(1024, Math.max(512, Math.ceil((visible + halo * 2 + 192) / 128) * 128));
}

/** One IPC in flight; continuous dragging replaces the pending target, never queues decodes. */
export class DetailRegionSession {
  private desired?: DetailRegionRequest;
  private region?: DetailRegionPixels;
  private running = false;
  private disposed = false;
  private completed = "";

  constructor(
    private load: (request: DetailRegionRequest) => Promise<DetailRegionPixels>,
    private publish: (region: DetailRegionPixels) => void,
    private fail: (error: unknown) => void,
  ) {}

  request(request: DetailRegionRequest) {
    this.desired = request;
    void this.run();
  }

  private async run() {
    const request = this.desired;
    if (
      this.disposed ||
      this.running ||
      !request ||
      (this.region && detailRegionCovers(this.region, request))
    )
      return;
    const key = JSON.stringify(request);
    if (key === this.completed) return;
    this.running = true;
    try {
      const region = await this.load(request);
      if (this.disposed) return;
      // A quick drag out and back must not replace a useful tile with a stale one.
      if (
        this.desired &&
        this.region &&
        detailRegionCovers(this.region, this.desired) &&
        !detailRegionCovers(region, this.desired)
      )
        return;
      this.region = region;
      this.publish(region);
    } catch (error) {
      if (!this.disposed && request === this.desired) this.fail(error);
    } finally {
      this.completed = key;
      this.running = false;
      if (!this.disposed) void this.run();
    }
  }

  dispose() {
    this.disposed = true;
    this.region = undefined;
  }
}

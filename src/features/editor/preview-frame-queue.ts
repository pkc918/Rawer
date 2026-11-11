/** Coalesce pointer work without dropping points from the caller's stroke path. */
export class PreviewFrameQueue {
  private frame?: number;
  private pending?: () => void;
  constructor(
    private request: (callback: FrameRequestCallback) => number = (callback) =>
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame(callback)
        : (setTimeout(() => callback(0), 0) as unknown as number),
    private cancelRequest: (id: number) => void = (id) => {
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(id);
      else clearTimeout(id);
    },
  ) {}
  schedule(callback: () => void) {
    this.pending = callback;
    if (this.frame !== undefined) return;
    this.frame = this.request(() => {
      this.frame = undefined;
      const pending = this.pending;
      this.pending = undefined;
      pending?.();
    });
  }
  cancel() {
    if (this.frame !== undefined) this.cancelRequest(this.frame);
    this.frame = undefined;
    this.pending = undefined;
  }
}

/** Only the newest unsaved snapshot waits behind an in-flight write. */
export class LatestSaveQueue<T> {
  private pending?: { value: T };
  private running?: Promise<void>;
  private timer?: ReturnType<typeof setTimeout>;
  constructor(
    private write: (value: T) => Promise<void>,
    private delay = 250,
    private onError: (error: unknown) => void = () => {},
  ) {}
  schedule(value: T) {
    this.pending = { value };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.flush().catch(this.onError);
    }, this.delay);
  }
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.running) {
      await this.running.catch(() => {});
      await this.flush();
      return;
    }
    const next = this.pending;
    if (!next) return;
    this.pending = undefined;
    const task = this.write(next.value);
    this.running = task;
    try {
      await task;
    } finally {
      if (this.running === task) this.running = undefined;
    }
    if (this.pending) await this.flush();
  }
}

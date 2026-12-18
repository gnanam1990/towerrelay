import type { GeneratedView } from "./generate";

const DEFAULT_MAX_ENTRIES = 200;
const DEFAULT_FALLBACK_TTL_MS = 30_000;

interface Entry {
  readonly view: GeneratedView;
  readonly expiresAt: number;
}

export interface ViewCacheOptions {
  /** Completed results beyond this many are dropped, least recently used first. */
  readonly maxEntries?: number;
  /** A fallback is kept only briefly, so a recovered provider is asked again soon. */
  readonly fallbackTtlMs?: number;
  readonly now?: () => number;
}

/**
 * An in-process cache of generated panels keyed by the exact model request. Requests still
 * running are held apart from the bounded results, so identical requests arriving together
 * always share one model call. Requests carry the revision, so a changed case never hits an
 * old entry.
 */
export class ViewCache {
  private readonly entries = new Map<string, Entry>();
  private readonly pending = new Map<string, Promise<GeneratedView>>();
  private readonly maxEntries: number;
  private readonly fallbackTtlMs: number;
  private readonly now: () => number;

  constructor(options: ViewCacheOptions = {}) {
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
    this.fallbackTtlMs = options.fallbackTtlMs ?? DEFAULT_FALLBACK_TTL_MS;
    this.now = options.now ?? Date.now;
  }

  /** Completed results plus requests still running. */
  get size(): number {
    return this.entries.size + this.pending.size;
  }

  run(key: string, produce: () => Promise<GeneratedView>): Promise<GeneratedView> {
    const hit = this.entries.get(key);
    if (hit && hit.expiresAt > this.now()) {
      // Re-insert to mark it as recently used.
      this.entries.delete(key);
      this.entries.set(key, hit);
      return Promise.resolve(hit.view);
    }
    const running = this.pending.get(key);
    if (running) return running;
    const promise = produce();
    this.pending.set(key, promise);
    promise.then(
      (view) => {
        this.pending.delete(key);
        this.store(key, view);
      },
      () => this.pending.delete(key),
    );
    return promise;
  }

  private store(key: string, view: GeneratedView): void {
    const expiresAt = view.fallback ? this.now() + this.fallbackTtlMs : Number.POSITIVE_INFINITY;
    // Delete first: Map.set on an existing key keeps its old, oldest position.
    this.entries.delete(key);
    this.entries.set(key, { view, expiresAt });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) return;
      this.entries.delete(oldest);
    }
  }
}

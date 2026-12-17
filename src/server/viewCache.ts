import type { GeneratedView } from "./generate";

const DEFAULT_MAX_ENTRIES = 200;
const DEFAULT_FALLBACK_TTL_MS = 30_000;

interface Entry {
  readonly promise: Promise<GeneratedView>;
  expiresAt: number;
}

export interface ViewCacheOptions {
  /** Oldest entries are dropped beyond this many. */
  readonly maxEntries?: number;
  /** A fallback is kept only briefly, so a recovered provider is asked again soon. */
  readonly fallbackTtlMs?: number;
  readonly now?: () => number;
}

/**
 * An in-process cache of generated panels keyed by the exact model request. It stores the
 * promise, so identical requests arriving together share one model call. Requests carry the
 * revision, so a changed case never hits an old entry.
 */
export class ViewCache {
  private readonly entries = new Map<string, Entry>();
  private readonly maxEntries: number;
  private readonly fallbackTtlMs: number;
  private readonly now: () => number;

  constructor(options: ViewCacheOptions = {}) {
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
    this.fallbackTtlMs = options.fallbackTtlMs ?? DEFAULT_FALLBACK_TTL_MS;
    this.now = options.now ?? Date.now;
  }

  get size(): number {
    return this.entries.size;
  }

  run(key: string, produce: () => Promise<GeneratedView>): Promise<GeneratedView> {
    const hit = this.entries.get(key);
    if (hit && hit.expiresAt > this.now()) {
      // Re-insert to mark it as recently used.
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit.promise;
    }
    const entry: Entry = { promise: produce(), expiresAt: Number.POSITIVE_INFINITY };
    // Delete first: Map.set on an existing key keeps its old, oldest position.
    this.entries.delete(key);
    this.entries.set(key, entry);
    this.evict();
    entry.promise.then(
      (view) => {
        if (view.fallback) entry.expiresAt = this.now() + this.fallbackTtlMs;
      },
      () => {
        if (this.entries.get(key) === entry) this.entries.delete(key);
      },
    );
    return entry.promise;
  }

  private evict(): void {
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) return;
      this.entries.delete(oldest);
    }
  }
}

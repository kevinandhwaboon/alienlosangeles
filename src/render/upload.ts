import type { BufferAttribute } from 'three';

/** Sends only the first `n` entries to the graphics card. The pools are far larger than what is usually on screen. */
export function send(n: number, ...attributes: (BufferAttribute | null)[]): void {
  if (n > 0) for (const a of attributes) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
}

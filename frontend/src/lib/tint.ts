import type { CSSProperties } from 'react';

/** Hue (0 to 360) of the `tint` colours (`bg-tint`, `text-tint-foreground`…) of an element and its content. */
export function tint(hue: number): CSSProperties {
  return { '--tint-h': hue } as CSSProperties;
}

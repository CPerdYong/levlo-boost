// Levlo brand mark: the L-arrow with EV standing on its tail (see Levlo Brand Book).
// Paths are in the logo's own units; viewBox crops to the visible mark.
import React from 'react'

export const L = 'M614 940 H105 Q69 940 69 904 V256 Q69 220 105 220 H260 Q296 220 296 256 V795 H433 V633 Q433 597 469 597 H614 Q650 597 650 633 V904 Q650 940 614 940 Z'
export const ARROW = 'M30 228 L182.5 35 L335 228 Z'
export const E = 'M632.6 567.0H447.0Q432.6 567.0 432.6 552.6V293.4Q432.6 279.0 447.0 279.0H632.6Q647.0 279.0 647.0 293.4V340.2Q647.0 354.6 632.6 354.6H522.2V385.4H600.2Q614.6 385.4 614.6 399.79999999999995V442.6Q614.6 457.0 600.2 457.0H522.2V491.4H632.6Q647.0 491.4 647.0 505.8V552.6Q647.0 567.0 632.6 567.0Z'
export const V = 'M876.6 567.0H772.6Q765.0 567.0 760.2 564.2Q755.4000000000001 561.4 752.2 553.8L713.0 455.8Q708.2 443.8 705.4000000000001 435.79999999999995Q702.6 427.79999999999995 701.4000000000001 419.59999999999997Q700.2 411.4 700.2 399.0V293.4Q700.2 279.0 714.6 279.0H778.2Q793.8000000000001 279.0 793.8000000000001 293.4V403.79999999999995Q793.8000000000001 407.79999999999995 794.6000000000001 411.79999999999995Q795.4000000000001 415.79999999999995 797.0 420.2L815.8000000000001 476.2Q817.8000000000001 483.0 823.4000000000001 483.0H827.8000000000001Q833.4000000000001 483.0 835.4000000000001 476.2L854.2 419.79999999999995Q855.8000000000001 415.4 856.6000000000001 411.4Q857.4000000000001 407.4 857.4000000000001 403.4V293.4Q857.4000000000001 279.0 871.8000000000001 279.0H934.6Q949.0 279.0 949.0 293.4V399.0Q949.0 411.4 947.8 419.59999999999997Q946.6 427.79999999999995 943.8 435.79999999999995Q941.0 443.8 936.2 455.8L897.0 553.8Q894.2 561.4 889.4000000000001 564.2Q884.6 567.0 876.6 567.0Z'

/** size = height in px. L uses --brand-l, EV uses --brand-ev (both set by the theme). */
export function LevloMark({ size = 24, className = '' }) {
  return (
    <svg
      className={`levlo-mark ${className}`}
      viewBox="8 13 942 927"
      height={size}
      width={(size * 942) / 927}
      aria-hidden="true"
    >
      <path d={L} fill="var(--brand-l)" />
      <path d={ARROW} fill="var(--brand-l)" stroke="var(--brand-l)" strokeWidth="44" strokeLinejoin="round" />
      <path d={E} fill="var(--brand-ev)" />
      <path d={V} fill="var(--brand-ev)" />
    </svg>
  )
}

/** The pixel XP bar: three trailing pixels, then 5 segments with `filled` lit. */
export function XpBar({ filled = 3, total = 5, className = '' }) {
  return (
    <span className={`xp-bar ${className}`} aria-hidden="true">
      <i className="px s1" />
      <i className="px s2" />
      <i className="px s3" />
      {Array.from({ length: total }, (_, i) => (
        <b key={i} className={i < filled ? 'on' : ''} />
      ))}
    </span>
  )
}

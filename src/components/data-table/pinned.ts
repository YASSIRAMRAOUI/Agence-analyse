/**
 * Classes of a first column pinned while the others scroll sideways. A pinned
 * cell needs an opaque background: the opaque equivalent of its row's tint.
 */
export const PINNED = "sticky left-0 z-10";
/** Header rows (`bg-muted/40` over the card). */
export const PINNED_HEAD_TINT = "bg-[color-mix(in_srgb,var(--muted)_40%,var(--card))]";
/** Footer rows and hovered rows (`bg-muted/50` over the card). */
export const PINNED_HALF_TINT = "bg-[color-mix(in_srgb,var(--muted)_50%,var(--card))]";

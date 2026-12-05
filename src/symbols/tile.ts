/**
 * Proportions of a tile symbol (a colored rounded square with the icon
 * inside), as fractions of the symbol's size. Shared by the sheet and the
 * palette so both draw the same thing.
 */
export const TILE = {
  /** Corner radius. */
  corner: 0.2,
  /** Icon size inside the tile. */
  icon: 0.74,
  /** Outline width. */
  outline: 0.045,
};

/** Device tag text size on paper, in points ("SPK-01" under the symbol). */
export const TAG_SIZE = 6;
/**
 * Attribute letters (M, T, X, T2) on paper, in points. ANSI/J-STD-710 asks for
 * text at least 3/32" tall, which is about 9 pt.
 */
export const ATTR_SIZE = 9;

/** Dark ink for icons on colored tiles, and the tile outline. */
export const TILE_INK = '#212529';
/** Tile fill for a category with no color set. */
export const TILE_DEFAULT_FILL = '#dee2e6';

/**
 * Paint behind a device's attribute letters and tag, so the small text stays
 * readable on top of dimensions, hatching and wall tags. The tile keeps its color.
 */
export const LABEL_BACKING = '#ffffff';
/** Padding around backed text, as a fraction of its font size. */
export const LABEL_BACKING_PAD = 0.12;

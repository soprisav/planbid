/**
 * Small line icons drawn as SVG. Text glyphs like × − + sit at different heights in every
 * font, so a button using them never looks centered; these are centered by construction.
 */

function Icon({ size, children }: { size: number; children: React.ReactNode }) {
  return (
    <svg
      className="ui-icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** ✕ for delete / remove / close. */
export function CloseIcon({ size = 14 }: { size?: number }) {
  return (
    <Icon size={size}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </Icon>
  );
}

export function PlusIcon({ size = 16 }: { size?: number }) {
  return (
    <Icon size={size}>
      <path d="M8 3v10M3 8h10" />
    </Icon>
  );
}

export function MinusIcon({ size = 16 }: { size?: number }) {
  return (
    <Icon size={size}>
      <path d="M3 8h10" />
    </Icon>
  );
}

/** A question mark in a circle, for help. */
export function HelpIcon({ size = 16 }: { size?: number }) {
  return (
    <Icon size={size}>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M6.2 6.3a1.9 1.9 0 0 1 3.65.55c0 1.2-1.85 1.5-1.85 2.65" />
      <circle cx="8" cy="11.6" r="0.35" fill="currentColor" />
    </Icon>
  );
}

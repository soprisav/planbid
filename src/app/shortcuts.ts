/**
 * Every keyboard shortcut, for the cheat sheet (press ?). The handlers live in
 * App.tsx (useKeyboardShortcuts); keep this list in step when adding one.
 * "Mod" is shown as ⌘ on Apple devices and Ctrl elsewhere.
 */

export interface Shortcut {
  keys: string[][]; // alternatives, each a key combination: [['Mod', 'Z']]
  does: string;
}

export interface ShortcutGroup {
  title: string;
  items: Shortcut[];
}

export const SHORTCUTS: ShortcutGroup[] = [
  {
    title: 'Tools',
    items: [
      { keys: [['V']], does: 'Select' },
      { keys: [['S']], does: 'Symbols (the last one you used)' },
      { keys: [['W']], does: 'Cable run (Connect on schematic pages)' },
      { keys: [['M']], does: 'Markup' },
      { keys: [['K']], does: 'Cloud' },
      { keys: [['T']], does: 'Text' },
      { keys: [['H']], does: 'Highlight' },
      { keys: [['F']], does: 'Freehand pen' },
      { keys: [['L']], does: 'Length' },
      { keys: [['P']], does: 'Polyline' },
      { keys: [['A']], does: 'Area' },
      { keys: [['C']], does: 'Calibrate the scale' },
    ],
  },
  {
    title: 'Drawing',
    items: [
      { keys: [['Enter']], does: 'Finish a cable run, polyline or area' },
      { keys: [['Backspace']], does: 'Remove the last point while drawing' },
      { keys: [['Shift']], does: 'Hold: straight lines (0/45/90°), square boxes' },
      { keys: [['Esc']], does: 'Cancel what you’re drawing or placing, then clear the selection' },
    ],
  },
  {
    title: 'Editing',
    items: [
      { keys: [['Mod', 'Z']], does: 'Undo' },
      {
        keys: [
          ['Shift', 'Mod', 'Z'],
          ['Ctrl', 'Y'],
        ],
        does: 'Redo',
      },
      { keys: [['Delete'], ['Backspace']], does: 'Delete the selection' },
      {
        keys: [['Shift', 'click']],
        does: 'Add to or take from the selection (drag one to move all)',
      },
      { keys: [['Mod', 'A']], does: 'Select everything on this sheet' },
      { keys: [['Mod', 'C']], does: 'Copy the selection' },
      { keys: [['Mod', 'X']], does: 'Cut the selection' },
      { keys: [['Mod', 'V']], does: 'Paste where the mouse is (works on any sheet)' },
      { keys: [['Mod', 'D']], does: 'Duplicate the selection' },
      { keys: [['←', '↑', '→', '↓']], does: 'Nudge the selection (hold Shift for 10×)' },
      { keys: [['R'], ['Shift', 'R']], does: 'Rotate the selected device 90°' },
      { keys: [['G']], does: 'Snap symbols to the grid, on/off (size in the Symbols panel)' },
      { keys: [['Alt']], does: 'Hold: place or drag a symbol off the grid' },
    ],
  },
  {
    title: 'View',
    items: [
      { keys: [['+'], ['−']], does: 'Zoom in / out' },
      { keys: [['0']], does: 'Fit the sheet' },
      { keys: [['←', '↑', '→', '↓']], does: 'Pan (with nothing selected)' },
      { keys: [['Space', 'drag']], does: 'Pan with any tool, even the pen' },
      { keys: [['Page Up'], ['Page Down']], does: 'Previous / next sheet' },
      { keys: [['?']], does: 'Show this list' },
    ],
  },
];

export function isApplePlatform(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
}

/** "Mod" becomes ⌘ on Apple devices, Ctrl elsewhere. */
export function keyLabel(key: string, apple = isApplePlatform()): string {
  if (key === 'Mod') return apple ? '⌘' : 'Ctrl';
  if (key === 'Shift' && apple) return '⇧';
  if (key === 'Alt' && apple) return '⌥';
  return key;
}

/**
 * The `accept` filter for "Open" file pickers.
 *
 * iPhone/iPad Safari turns each accepted extension into a system file type, and it has no type
 * for ".planbid", so .planbid files show greyed out and can't be picked. There we pass no filter
 * at all; `openFile` recognizes a project by its contents (a zip) and names anything else it can't
 * open. Desktop browsers keep the filter, which just narrows what the dialog shows.
 */
function isAppleTouchDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // iPadOS 13+ Safari reports itself as a Mac; a Mac has no touch points.
  return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
}

export const OPEN_FILE_ACCEPT: string | undefined = isAppleTouchDevice()
  ? undefined
  : 'application/pdf,.pdf,.planbid';

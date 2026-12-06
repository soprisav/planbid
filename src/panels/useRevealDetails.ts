import { useEffect, useRef } from 'react';
import { useUiStore } from '../store/uiStore';

/** The last details request already shown (kept outside React: forms remount per selection). */
let handled = 0;

/**
 * For a "Selected …" panel: when something on the plan is double-clicked (`revealDetails`),
 * scroll the panel into view and flash its outline once. Attach the ref to the panel's section.
 */
export function useRevealDetails<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const request = useUiStore((s) => s.detailsRequest);
  useEffect(() => {
    const el = ref.current;
    if (!el || request <= handled) return;
    handled = request;
    el.scrollIntoView({ block: 'nearest' });
    el.classList.remove('flash');
    void el.offsetWidth; // restart the animation on a repeat double-click
    el.classList.add('flash');
  }, [request]);
  return ref;
}

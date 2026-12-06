/**
 * Light / dark / auto (follow the system). A browser preference kept in localStorage, not
 * project data. The resolved theme goes on <html data-theme="light|dark">, which styles.css
 * keys its dark colors off. index.html applies the saved choice before the app loads, so a
 * dark-mode user never sees a white flash; this module keeps it current after that.
 */

import { create } from 'zustand';

export type ThemePref = 'auto' | 'light' | 'dark';

/** Keep in step with the inline script in index.html. */
const KEY = 'planbid.theme';

const dark = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;

function load(): ThemePref {
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function resolveTheme(pref: ThemePref, systemDark: boolean): 'light' | 'dark' {
  return pref === 'auto' ? (systemDark ? 'dark' : 'light') : pref;
}

function apply(pref: ThemePref): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = resolveTheme(pref, dark());
}

export const useTheme = create<{ pref: ThemePref; setPref: (p: ThemePref) => void }>((set) => ({
  pref: load(),
  setPref: (pref) => {
    try {
      if (pref === 'auto') globalThis.localStorage?.removeItem(KEY);
      else globalThis.localStorage?.setItem(KEY, pref);
    } catch {
      // Private browsing can refuse storage; the choice still holds for this visit.
    }
    apply(pref);
    set({ pref });
  },
}));

/** The next choice when the toolbar button is pressed: Auto → Light → Dark → Auto. */
export function nextTheme(pref: ThemePref): ThemePref {
  return pref === 'auto' ? 'light' : pref === 'light' ? 'dark' : 'auto';
}

/** Apply the saved choice and follow the system setting while on Auto. Call once at startup. */
export function startTheme(): void {
  apply(useTheme.getState().pref);
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
  const onChange = () => {
    if (useTheme.getState().pref === 'auto') apply('auto');
  };
  // Safari 13 and older only have addListener.
  if (mq?.addEventListener) mq.addEventListener('change', onChange);
  else mq?.addListener?.(onChange);
}

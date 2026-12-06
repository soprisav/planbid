import './polyfills'; // first: fallbacks for older Safari (iPadOS 16)
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { ErrorBoundary } from './app/ErrorBoundary';
import { startTheme } from './app/theme';
import { startAutosave } from './persistence/autosave';
import './styles.css';

startTheme();
startAutosave();

// Development only (or a build with VITE_PERF_HOOK=1; never the deployed app): lets test scripts reach the stores,
// e.g. to load a 1,000-device sheet and time panning.
if (import.meta.env.DEV || import.meta.env.VITE_PERF_HOOK) {
  void Promise.all([import('./store/projectStore'), import('./store/uiStore')]).then(([p, u]) => {
    (window as unknown as Record<string, unknown>).__planbid = {
      project: p.useProjectStore,
      ui: u.useUiStore,
    };
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // PDF.js alone is ~1 MB; split chunks later if load time becomes an issue.
  // The PDF.js worker is an ES module (pdf/pdf.worker.ts).
  worker: { format: 'es' },
  build: {
    chunkSizeWarningLimit: 1500,
    // Two pages: the app, and the symbol catalog (app.planbid.io/symbols.html).
    rollupOptions: { input: { main: 'index.html', symbols: 'symbols.html' } },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});

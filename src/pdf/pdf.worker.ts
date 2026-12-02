/**
 * PDF.js's background worker, with our fallbacks for older Safari loaded first.
 * Vite builds this into its own file; pdfjs.ts points PDF.js at it.
 */
import '../polyfills';
import 'pdfjs-dist/legacy/build/pdf.worker.mjs';

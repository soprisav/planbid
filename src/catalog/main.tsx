/**
 * The symbol catalog (symbols.html): every symbol in every library, at palette
 * size and at its real size on a plan, with its id, tag and starting letters.
 * Contributors use it to check a new symbol before sending it in; anyone can
 * use it as a legend reference.
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CatalogPage } from './Catalog';
import './catalog.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CatalogPage />
  </StrictMode>,
);

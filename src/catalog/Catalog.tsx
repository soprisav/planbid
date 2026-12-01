import { useEffect, useState } from 'react';
import type { DeviceAttrs } from '../model/types';
import { ICON_FRAME, SymbolIcon } from '../panels/SymbolIcon';
import type { LoadedLibrary, LoadedSymbol } from '../symbols/library';

/** 1 pt on paper is 4/3 CSS px at 100% zoom. */
const PX_PER_PT = 4 / 3;

const LETTERS: [keyof DeviceAttrs, string][] = [
  ['mount', 'M'],
  ['tech', 'T'],
  ['ref', 'X'],
  ['tech2', 'T2'],
];

export function Catalog({ libraries }: { libraries: LoadedLibrary[] }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const matches = (s: LoadedSymbol) =>
    !q ||
    [s.name, s.id, s.category, s.tagPrefix, ...s.techOptions].some((t) =>
      t.toLowerCase().includes(q),
    );
  const total = libraries.reduce((n, l) => n + l.symbols.length, 0);

  return (
    <main className="catalog">
      <header className="catalog-header">
        <div>
          <h1>
            <img src="/favicon.svg" alt="" width="28" height="28" /> PlanBid symbol catalog
          </h1>
          <p>
            {total} symbols in {libraries.length} libraries, following ANSI/J-STD-710. Each is shown
            as it looks in the palette, at its real size on a plan at 100% zoom, and enlarged.
            Symbols are data in <code>libraries/</code>: see <code>libraries/README.md</code> to add
            one.
          </p>
        </div>
        <input
          type="search"
          placeholder="Search name, id, tag or code…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search symbols"
        />
      </header>

      {libraries.map((lib) => {
        const symbols = lib.symbols.filter(matches);
        if (!symbols.length) return null;
        const categories = [...new Set(symbols.map((s) => s.category))];
        return (
          <section key={lib.id}>
            <h2>
              {lib.name} <span className="muted">({lib.symbols.length})</span>
            </h2>
            {categories.map((cat) => (
              <div key={cat} className="catalog-category">
                <h3>{cat}</h3>
                <div className="catalog-grid">
                  {symbols
                    .filter((s) => s.category === cat)
                    .map((s) => (
                      <SymbolCard key={s.id} s={s} />
                    ))}
                </div>
              </div>
            ))}
          </section>
        );
      })}
    </main>
  );
}

function SymbolCard({ s }: { s: LoadedSymbol }) {
  // The icon includes room for corner letters; scale it so the symbol itself is true size.
  const planPx = Math.round(s.paperSize * PX_PER_PT * ICON_FRAME);
  const letters = LETTERS.filter(([k]) => s.defaultAttrs[k]).map(
    ([k, l]) => `${l} ${s.defaultAttrs[k]}`,
  );
  return (
    <article className="catalog-card" id={s.id}>
      <div className="catalog-previews">
        <figure title="Palette">
          <SymbolIcon symbol={s} size={32} />
          <figcaption>palette</figcaption>
        </figure>
        <figure className="on-plan" title="Real size on a plan at 100% zoom">
          <SymbolIcon symbol={s} size={planPx} />
          <figcaption>on plan</figcaption>
        </figure>
        <figure title="Enlarged">
          <SymbolIcon symbol={s} size={96} />
          <figcaption>4×</figcaption>
        </figure>
      </div>
      <div className="catalog-info">
        <strong>{s.name}</strong>
        <code>{s.id}</code>
        <span>
          Tag <code>{s.tagPrefix}-01</code>
          {letters.length > 0 && <> · letters {letters.join(', ')}</>}
        </span>
        <span className="muted">
          {`${s.paperSize} pt on paper`}
          {s.defaultLaborHours != null && ` · ${s.defaultLaborHours} h labor`}
          {s.defaultSystem && ` · ${s.defaultSystem}`}
        </span>
        {s.techOptions.length > 0 && (
          <details>
            <summary>{s.techOptions.length} technology codes</summary>
            <ul>
              {s.techOptions.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </article>
  );
}

/** Loads the libraries; a broken symbol shows its error here instead of a blank page. */
export function CatalogPage() {
  const [state, setState] = useState<{ libs?: LoadedLibrary[]; error?: string }>({});
  useEffect(() => {
    // Libraries are checked as they load: a broken symbol shows its error here
    // instead of a blank page.
    import('../symbols/library').then(
      (m) => setState({ libs: m.LIBRARIES }),
      (e: unknown) => setState({ error: e instanceof Error ? e.message : String(e) }),
    );
  }, []);
  if (state.error) {
    return (
      <main className="catalog">
        <h1>Symbol catalog</h1>
        <div className="catalog-error" role="alert">
          <strong>A symbol library didn’t load:</strong> {state.error}
          <p>Fix the file named above, then reload. See libraries/README.md for the rules.</p>
        </div>
      </main>
    );
  }
  return state.libs ? <Catalog libraries={state.libs} /> : null;
}

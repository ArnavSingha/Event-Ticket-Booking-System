export function BrandSwatchesPage() {
  const tokens = [
    { name: 'Ground (--bg-page)', hex: '#EFEEE9', ratio: '15.84:1 vs Ink' },
    { name: 'Surface (--bg-surface)', hex: '#FBFBF9', ratio: '17.76:1 vs Ink' },
    { name: 'Subtle (--bg-subtle)', hex: '#E7E5E0', ratio: 'Wash / Wells' },
    { name: 'Ink (--text-primary)', hex: '#141416', ratio: 'Primary Copy' },
    { name: 'Muted (--text-secondary)', hex: '#55554F', ratio: '6.46:1 on Ground' },
    { name: 'Accent (--accent-primary)', hex: '#2B36FF', ratio: '6.83:1 vs White' },
  ];

  return (
    <main className="page container">
      <div className="page-header">
        <div>
          <span className="page-eyebrow">
            <span className="page-eyebrow-dot" aria-hidden="true" />
            Quiet Paper System
          </span>
          <h1 className="page-title">StagePass Brand Kit</h1>
          <p className="page-subtitle">
            Verified tokens, self-hosted Geist &amp; Geist Mono typography, and WCAG AA contrast checks.
          </p>
        </div>
      </div>

      <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tokens.map((t) => (
          <div key={t.name} className="card flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span
                className="h-11 w-11 shrink-0 rounded-lg border border-hairline"
                style={{ backgroundColor: t.hex }}
                aria-hidden="true"
              />
              <div>
                <div className="text-sm font-semibold">{t.name}</div>
                <div className="font-mono text-xs text-ink-muted">{t.hex}</div>
              </div>
            </div>
            <span className="badge badge-neutral font-mono">{t.ratio}</span>
          </div>
        ))}
      </section>

      <section className="card grid gap-6 md:grid-cols-2">
        <div>
          <h2 className="mt-0 text-base font-semibold">Interactive Controls</h2>
          <div className="flex flex-wrap items-center gap-2.5">
            <button type="button" className="btn btn-primary">
              Primary Action
            </button>
            <button type="button" className="btn btn-ink">
              Ink Action
            </button>
            <button type="button" className="btn btn-secondary">
              Secondary
            </button>
            <button type="button" className="btn btn-danger">
              Destructive
            </button>
            <button type="button" className="btn btn-primary" disabled>
              Disabled
            </button>
          </div>
        </div>

        <div className="field">
          <label htmlFor="swatch-input">Sample Input Field</label>
          <input
            id="swatch-input"
            className="input"
            placeholder="EVT-86938C44A6508897"
            readOnly
            value="SYNTH-2027"
          />
          <span className="font-mono text-xs text-ink-muted">
            Geist Variable + Geist Mono Variable
          </span>
        </div>
      </section>
    </main>
  );
}

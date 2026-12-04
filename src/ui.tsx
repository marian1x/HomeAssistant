import { useEffect, useState } from 'react';

/** Strip diacritics for forgiving Romanian search ("lumina" matches "Lumină"). */
export const norm = (text: string) =>
  text.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Lightweight accessible placeholder used by Suspense and async panels. */
export function PageSkeleton({ label = 'Se încarcă...', rows = 3 }: { label?: string; rows?: number }) {
  return (
    <section className="page-skeleton" role="status" aria-live="polite" aria-label={label}>
      <div className="sk-head">
        <span className="sk-bar sk-eyebrow" />
        <span className="sk-bar sk-title" />
      </div>
      <div className="sk-grid">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="sk-card">
            <span className="sk-bar sk-short" />
            <span className="sk-bar sk-big" />
            <span className="sk-bar sk-mid" />
          </div>
        ))}
      </div>
    </section>
  );
}

/** Isolated topbar connection & freshness indicator; ticks every 10s without re-rendering App. */
export function Freshness({
  connected,
  loading,
  hasData,
  lastUpdate,
}: {
  connected: boolean;
  loading: boolean;
  hasData: boolean;
  lastUpdate?: number;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!connected || !lastUpdate) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(timer);
  }, [connected, lastUpdate]);

  const ageSec = lastUpdate ? Math.max(0, Math.round(now / 1000 - lastUpdate)) : null;
  const stale = connected && ageSec !== null && ageSec >= 120;
  const ageText =
    ageSec === null
      ? ''
      : ageSec < 10
        ? 'acum'
        : ageSec < 60
          ? `${ageSec}s`
          : ageSec < 3600
            ? `${Math.floor(ageSec / 60)}m`
            : `${Math.floor(ageSec / 3600)}h`;
  const title =
    connected && lastUpdate
      ? `Ultima actualizare HA: ${new Date(lastUpdate * 1000).toLocaleTimeString('ro-RO', { timeZone: 'Europe/Bucharest' })}`
      : connected
        ? 'Conexiune live cu Home Assistant'
        : hasData
          ? 'Conexiune întreruptă cu Home Assistant'
          : 'Neconectat';

  return (
    <span className={'connection ' + (connected ? (stale ? 'live stale' : 'live') : '')} title={title}>
      <i className="status-dot" />
      {loading ? (
        'Conectare...'
      ) : connected ? (
        <>
          HA Live{ageText && <small className="conn-age"> · {ageText}</small>}
        </>
      ) : hasData ? (
        'Offline'
      ) : (
        'Neconectat'
      )}
    </span>
  );
}

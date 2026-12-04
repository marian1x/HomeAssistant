import { useEffect, useState } from 'react';
import type { State } from './model';

/** Strip diacritics for forgiving Romanian search ("lumina" matches "Lumină"). */
export const norm = (text: string) =>
  text.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export type PendingConfirm = {
  entity_id: string;
  deviceName: string;
  summary: string;
  match: (s?: State) => boolean;
  sentAt: number;
};

/** Build a real-confirmation matcher for a sent HA command (never mutates state optimistically). */
export function makePending(
  entity_id: string,
  deviceName: string,
  action: string,
  value?: any,
): PendingConfirm | null {
  const sentAt = Date.now();
  if (action === 'set_fan_mode' && value !== undefined)
    return { entity_id, deviceName, summary: `ventilator ${value}`, match: (s) => s?.attributes.fan_mode === String(value), sentAt };
  if (action === 'set_temperature' && value !== undefined)
    return { entity_id, deviceName, summary: `${value} °C`, match: (s) => typeof s?.attributes.temperature === 'number' && Math.abs(s.attributes.temperature - Number(value)) < 0.05, sentAt };
  if ((action === 'set_hvac_mode' || action === 'set_operation_mode') && value !== undefined)
    return { entity_id, deviceName, summary: `mod ${value}`, match: (s) => s?.state === String(value), sentAt };
  if (action === 'set_value' && value !== undefined)
    return { entity_id, deviceName, summary: String(value), match: (s) => s !== undefined && Math.abs(Number(s.state) - Number(value)) < 0.05, sentAt };
  if (action === 'set_volume' && value !== undefined)
    return { entity_id, deviceName, summary: `volum ${value}%`, match: (s) => typeof s?.attributes.volume_level === 'number' && Math.abs(Math.round(s.attributes.volume_level * 100) - Number(value)) <= 2, sentAt };
  if (action === 'set_mute' && value !== undefined)
    return { entity_id, deviceName, summary: value === 'on' ? 'fără sunet' : 'sunet pornit', match: (s) => s?.attributes.is_volume_muted === (value === 'on'), sentAt };
  if (action === 'set_brightness' && value !== undefined)
    return { entity_id, deviceName, summary: `luminozitate ${value}%`, match: (s) => typeof s?.attributes.brightness === 'number' && Math.abs(Math.round((s.attributes.brightness / 255) * 100) - Number(value)) <= 3, sentAt };
  if (action === 'turn_on' || action === 'turn_off') {
    const goal = action === 'turn_on' ? 'on' : 'off';
    return { entity_id, deviceName, summary: goal === 'on' ? 'pornit' : 'oprit', match: (s) => s?.state === goal, sentAt };
  }
  return null;
}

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

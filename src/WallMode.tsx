import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowUpRight, Battery, CloudSun, House, Minimize2, Sun, Zap } from 'lucide-react';
import { type Device, type Snapshot, type State, controllable, deviceReading, format, number, valid } from './model';
import { type Layout, pick } from './arrange';
import { energyFlow } from './energy-flow';
import { brief } from './brief';
import { Num } from './motion';

type Props = {
  data: Snapshot | null;
  devices: Device[];
  layout: Layout;
  control: (state: State) => ReactNode;
  onExit: () => void;
};

export default function WallMode({ data, devices, layout, control, onExit }: Props) {
  const [now, setNow] = useState(() => new Date());
  const [wakeOn, setWakeOn] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onExit();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onExit]);

  // Keep tablet screen awake while Wall Mode is open (progressive enhancement).
  useEffect(() => {
    let sentinel: any = null;
    let alive = true;
    const acquire = async () => {
      try {
        const wl = (navigator as any).wakeLock;
        if (!wl || document.hidden || !alive) return;
        sentinel = await wl.request('screen');
        if (alive) setWakeOn(true);
      } catch {
        if (alive) setWakeOn(false);
      }
    };
    acquire();
    const onVis = () => { if (!document.hidden) acquire(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVis);
      try { sentinel?.release?.(); } catch { /* ignore */ }
    };
  }, []);

  const flow = useMemo(() => energyFlow(data, devices), [data, devices]);
  const summary = useMemo(() => brief(flow), [flow]);
  const clock = new Intl.DateTimeFormat('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' }).format(now);
  const date = new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Bucharest' }).format(now);

  const weather = Object.values(data?.states || {}).find((s) => s.entity_id.startsWith('weather.') && valid(s));
  const outdoorTemp = typeof weather?.attributes.temperature === 'number'
    ? weather.attributes.temperature
    : number(data?.states['sensor.home_energy_outdoor_temperature']);

  const favs = pick(devices, layout.favorites || []);
  const tiles = (favs.length ? favs : devices.filter(controllable).filter((d) => valid(d.primary))).slice(0, 8);
  const gridOut = (flow.gridExport ?? 0) > (flow.gridImport ?? 0);
  const batOut = (flow.discharge ?? 0) > (flow.charge ?? 0);

  return (
    <div className="wall-mode" role="region" aria-label="Mod Tabletă">
      <header className="wall-head">
        <div className="wall-clock">
          <strong>{clock}</strong>
          <span>{date}</span>
        </div>
        <div className="wall-status">
          <p className="wall-brief">{summary.headline}</p>
          <div className="wall-meta">
            <span><CloudSun size={18} />{format(outdoorTemp, 1)} °C</span>
            {summary.autarky !== null && <span><Zap size={16} />{summary.autarky}% independență azi</span>}
            {wakeOn && <span className="wall-wake">Ecran activ</span>}
          </div>
        </div>
        <button type="button" className="button" onClick={onExit}>
          <Minimize2 size={16} />Ieșire
        </button>
      </header>

      <section className="wall-metrics" aria-label="Puteri live">
        <div className="wall-metric solar">
          <span><Sun size={20} />Solar</span>
          <strong><Num value={flow.pv} /><small> kW</small></strong>
          <small>{format(flow.solarToday, 1)} kWh azi</small>
        </div>
        <div className="wall-metric load">
          <span><House size={20} />Consum casă</span>
          <strong><Num value={flow.house} /><small> kW</small></strong>
          <small>{format(flow.loadToday, 1)} kWh azi</small>
        </div>
        <div className="wall-metric battery">
          <span><Battery size={20} />{batOut ? 'Din baterie' : 'În baterie'}</span>
          <strong><Num value={flow.soc} digits={0} /><small>%</small></strong>
          <small>{format(batOut ? flow.discharge : flow.charge, 2)} kW</small>
        </div>
        <div className="wall-metric grid">
          <span>{gridOut ? <ArrowUpRight size={20} /> : <ArrowDownLeft size={20} />}{gridOut ? 'Export rețea' : 'Import rețea'}</span>
          <strong><Num value={gridOut ? flow.gridExport : flow.gridImport} /><small> kW</small></strong>
          <small>Import azi {format(flow.importToday, 1)} kWh</small>
        </div>
      </section>

      <section className="wall-devices" aria-label="Control rapid">
        <h2>{favs.length ? 'Favorite' : 'Control rapid'}</h2>
        <div className="wall-device-grid">
          {tiles.map((d) => {
            const on = ['on', 'heat', 'cool', 'auto', 'playing'].includes(d.primary.state);
            return (
              <article key={d.id} className={'wall-tile' + (on ? ' active' : '')}>
                <div>
                  <h3>{d.name}</h3>
                  <small>{d.area} · {deviceReading(d)}</small>
                </div>
                {control(d.primary)}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

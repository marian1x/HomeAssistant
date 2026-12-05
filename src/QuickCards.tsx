import { useState } from 'react';
import { ArrowUpRight, Battery, Car, Gauge, ShieldCheck } from 'lucide-react';
import type { QuickCardId } from './arrange';
import { type Snapshot, format, number, valid } from './model';
import { Num } from './motion';

type Props = {
  data: Snapshot | null;
  cards: QuickCardId[];
  canConfigure: boolean;
  navigate: (tab: string) => void;
  onNotify: (msg: string) => void;
};

export default function QuickCards({ data, cards, canConfigure, navigate, onNotify }: Props) {
  const [busyProfile, setBusyProfile] = useState('');
  if (!data || !cards.length) return null;

  const st = (id: string) => data.states[id];
  const n = (id: string) => number(st(id));

  // Tesla snapshot
  const carSoc = n('sensor.salavat_t3_battery');
  const carRange = n('sensor.salavat_t3_range');
  const carIn = n('sensor.salavat_t3_temperature_inside');
  const carCharging = st('binary_sensor.salavat_t3_charging')?.state === 'on';
  const carAsleep = st('binary_sensor.salavat_t3_asleep')?.state === 'on';
  const telemetryLive = !!st('sensor.home_energy_policy_status')?.attributes?.telemetry?.live;
  const carStatus = telemetryLive ? 'Live' : carCharging ? 'Se încarcă' : carAsleep ? 'Adormită' : 'Online';

  // Battery & native BLE sensors
  const batSoc = n('sensor.deye_battery');
  const batMinCell = n('sensor.home_energy_battery_min_cell_temperature');
  const batTemp = batMinCell ?? n('sensor.deye_battery_temperature');
  const batSpread = n('sensor.home_energy_battery_cell_spread');
  const batPower = n('sensor.deye_battery_power');

  // Policy & profiles
  const policyStatus = st('sensor.home_energy_policy_status');
  const phase = policyStatus?.attributes?.phase || policyStatus?.state || 'Politica Energie';
  const profiles = data.profiles || [];
  const activeProfileId = data.active_profile?.id;

  const activateProfile = async (id: string, title: string, count: number) => {
    if (!canConfigure || busyProfile) return;
    if (!window.confirm(`Aplici profilul „${title}”? Se schimbă până la ${count} parametri.`)) return;
    setBusyProfile(id);
    try {
      const r = await fetch(import.meta.env.BASE_URL + 'api/v1/energy-profiles/' + id + '/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': data.csrf },
        body: '{}',
      });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(res.error || 'Profilul nu a fost aplicat.');
      onNotify(`Profilul ${title} a fost aplicat (${res.changed?.length ?? 0} modificări).`);
    } catch (e: any) {
      onNotify(e.message);
    } finally {
      setBusyProfile('');
    }
  };

  return (
    <section className="quick-cards" aria-label="Carduri rapide">
      {cards.includes('tesla') && (
        <button type="button" className="quick-card tesla" onClick={() => navigate('tesla')}>
          <header>
            <span><Car size={16} />Tesla</span>
            <small className="qc-badge">{carStatus}</small>
          </header>
          <strong><Num value={carSoc} digits={0} /><small>%</small></strong>
          <footer>
            <span>{carRange !== null ? format(carRange, 0) + ' km' : 'Autonomie --'}</span>
            <span>{carIn !== null ? 'Interior ' + format(carIn, 1) + ' °C' : ''}<ArrowUpRight size={14} /></span>
          </footer>
        </button>
      )}
      {cards.includes('battery') && (
        <button type="button" className="quick-card battery" onClick={() => navigate('battery')}>
          <header>
            <span><Battery size={16} />Baterie & BMS</span>
            <small className="qc-badge">{batSpread !== null ? format(batSpread, 0) + ' mV' : 'BLE'}</small>
          </header>
          <strong><Num value={batSoc} digits={0} /><small>%</small></strong>
          <footer>
            <span>{batTemp !== null ? (batMinCell !== null ? 'Celulă ' : '') + format(batTemp, 1) + ' °C' : 'Temp --'}</span>
            <span>{batPower !== null ? format(Math.abs(batPower) / 1000, 2) + ' kW' : ''}<ArrowUpRight size={14} /></span>
          </footer>
        </button>
      )}
      {cards.includes('profiles') && (
        <article className="quick-card profiles">
          <header>
            <button type="button" className="qc-link" onClick={() => navigate('policy')}>
              <Gauge size={16} />Politica Energie <ArrowUpRight size={14} />
            </button>
            <small className="qc-badge">{valid(policyStatus) ? phase : 'Offline'}</small>
          </header>
          <div className="qc-profiles">
            {profiles.slice(0, 4).map((p) => {
              const active = activeProfileId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={'qc-profile-btn' + (active ? ' active' : '')}
                  disabled={!canConfigure || !!busyProfile}
                  title={canConfigure ? `Aplică profilul ${p.name}` : 'Necesită modul Admin'}
                  onClick={() => activateProfile(p.id, p.name, Object.keys(p.values).length)}
                >
                  {active && <ShieldCheck size={13} />}
                  {p.name}
                </button>
              );
            })}
            {!profiles.length && <span className="subtle">Fără profile salvate.</span>}
          </div>
        </article>
      )}
    </section>
  );
}

import { Suspense, lazy } from 'react';
import {
  Activity,
  Check,
  Droplets,
  Fan,
  Flame,
  LoaderCircle,
  Minus,
  Plus,
  Power,
  Snowflake,
  Sparkles,
  Thermometer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  type Device,
  type Snapshot,
  bindings,
  format,
  helpers,
  label,
  name,
  number,
} from './model';
import type { PendingConfirm } from './ui';

const LocalLogin = lazy(() => import('./LocalLogin'));

const hvacModes: Record<string, [string, any]> = {
  off: ['Oprit', Power],
  heat: ['Încălzire', Flame],
  cool: ['Răcire', Snowflake],
  dry: ['Uscare', Droplets],
  fan_only: ['Ventilație', Fan],
  auto: ['Automat', Sparkles],
  heat_cool: ['Încălzire / răcire', Sparkles],
};

const pointerFine = () => {
  try {
    return matchMedia('(pointer: fine)').matches;
  } catch {
    return true;
  }
};

type Props = {
  dialog: any;
  setDialog: (next: any) => void;
  pending: boolean;
  setPending: (next: boolean) => void;
  data: Snapshot | null;
  allDevices: Device[];
  ask: (entity_id: string, action: string, v: any, title: string) => void;
  confirm: () => Promise<void>;
  post: (path: string, body: any) => Promise<any>;
  setNotice: (text: string) => void;
  awaiting: Record<string, PendingConfirm>;
  track: (entity_id: string, action: string, value?: any) => void;
};

export default function Dialogs({
  dialog,
  setDialog,
  pending,
  setPending,
  data,
  allDevices,
  ask,
  confirm,
  post,
  setNotice,
  awaiting,
  track,
}: Props) {
  if (!dialog) return null;
  const d = dialog;
  if (d.kind === 'local-login') {
    return (
      <Suspense fallback={null}>
        <LocalLogin onClose={() => setDialog(null)} />
      </Suspense>
    );
  }
  // Always read the live entity state from SSE so cloud/polling echoes update inside the open dialog.
  const entity = (d.entity?.entity_id && data?.states[d.entity.entity_id]) || d.entity;
  const waiting = entity?.entity_id ? awaiting[entity.entity_id] : undefined;
  const set = (patch: any) => setDialog({ ...d, ...patch });
  const setForm = (patch: any) => set({ form: { ...d.form, ...patch } });
  return (
    <div
      className="modal-shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !pending) setDialog(null);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        className="modal"
        onKeyDown={(e) => {
          if (e.key !== 'Tab') return;
          const items = [
            ...e.currentTarget.querySelectorAll<HTMLElement>(
              'button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]',
            ),
          ];
          if (!items.length) return;
          if (e.shiftKey && document.activeElement === items[0]) {
            e.preventDefault();
            items.at(-1)?.focus();
          } else if (!e.shiftKey && document.activeElement === items.at(-1)) {
            e.preventDefault();
            items[0]?.focus();
          }
        }}
      >
        <header>
          <h2 id="modal-title">{d.title}</h2>
          <button
            className="icon-button"
            title="Închide"
            aria-label="Închide"
            disabled={pending}
            onClick={() => setDialog(null)}
          >
            <X size={20} />
          </button>
        </header>
        <div className="modal-body">
          {d.kind === 'sessions' ? (
            <p>
              Se închid toate sesiunile Casa ale contului tău: telefon, tabletă și browsere, inclusiv aceasta. Home
              Assistant, aplicația HA și automatizările nu sunt afectate. Te conectezi din nou cu contul HA.
            </p>
          ) : d.kind === 'group_off' ? (
            <>
              <p>Oprești următoarele {(d.entities || []).length} lumini aprinse?</p>
              <ul className="dialog-entity-list">
                {(d.entities || []).map((e: any) => (
                  <li key={e.entity_id}>{name(e)}</li>
                ))}
              </ul>
            </>
          ) : d.kind === 'command' ? (
            <p>
              {d.entity_id === bindings.pause
                ? d.action === 'turn_on'
                  ? 'Se opresc automatizările casei. Backupurile continuă. Dispozitivele rămân în starea actuală.'
                  : 'După un restart, automatizările trebuie activate individual.'
                : d.value !== undefined
                  ? `${name(data?.states[d.entity_id])}: ${d.value} ${data?.states[d.entity_id]?.attributes.unit_of_measurement || ''}`
                  : name(data?.states[d.entity_id])}
            </p>
          ) : d.kind === 'volume' ? (
            <>
              <label className="field">
                Volum <output>{d.value}%</output>
                <input
                  type="range"
                  aria-label="Volum media"
                  min="0"
                  max="100"
                  step="1"
                  value={d.value}
                  onChange={(event) => set({ value: Number(event.target.value) })}
                />
              </label>
              {(Number(entity.attributes.supported_features || 0) & 8) !== 0 && (
                <button
                  className="button media-mute"
                  onClick={() =>
                    ask(
                      entity.entity_id,
                      'set_mute',
                      entity.attributes.is_volume_muted ? 'off' : 'on',
                      `${entity.attributes.is_volume_muted ? 'Reactivezi' : 'Oprești'} sunetul pe ${name(entity)}?`,
                    )
                  }
                >
                  {entity.attributes.is_volume_muted ? <Volume2 size={17} /> : <VolumeX size={17} />}{' '}
                  {entity.attributes.is_volume_muted ? 'Reactivează sunetul' : 'Fără sunet'}
                </button>
              )}
              {waiting && <p className="pending-confirm" role="status">Aștept confirmarea aparatului ({waiting.summary})…</p>}
            </>
          ) : d.kind === 'parameter' || d.kind === 'temperature' ? (
            (() => {
              const attrs = entity.attributes;
              const step = Number(attrs.step || attrs.target_temp_step || 0.5) || 0.5;
              const limit = (v: any) =>
                v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
              const min = limit(d.kind === 'temperature' ? attrs.min_temp : attrs.min);
              const max = limit(d.kind === 'temperature' ? attrs.max_temp : attrs.max);
              const unitText = d.kind === 'temperature' ? '°C' : attrs.unit_of_measurement || '';
              const current = Number(d.value);
              const nudge = (direction: number) => {
                const base = Number.isFinite(current) && String(d.value).trim() !== '' ? current : min ?? 0;
                let next = Math.round((base + direction * step) / step) * step;
                if (min !== null) next = Math.max(min, next);
                if (max !== null) next = Math.min(max, next);
                set({ value: String(Number(next.toFixed(3))) });
              };
              const mode = hvacModes[entity.state]?.[0];
              return (
                <>
                  {d.kind === 'temperature' && (
                    <p className="dialog-context">
                      {attrs.current_temperature !== undefined && attrs.current_temperature !== null && (
                        <span>
                          <Thermometer size={15} />
                          Acum {format(limit(attrs.current_temperature), 1)} °C
                        </span>
                      )}
                      <span>
                        <Activity size={15} />
                        {mode || label(entity)}
                      </span>
                    </p>
                  )}
                  {waiting && <p className="pending-confirm" role="status">Aștept confirmarea aparatului ({waiting.summary})…</p>}
                  <label className="field">
                    {d.kind === 'temperature' ? 'Temperatura dorită' : helpers[entity.entity_id] || name(entity)}
                    <div className="stepper">
                      <button
                        type="button"
                        className="stepper-button"
                        aria-label="Scade valoarea"
                        title="Scade valoarea"
                        disabled={min !== null && Number.isFinite(current) && current <= min}
                        onClick={() => nudge(-1)}
                      >
                        <Minus size={20} />
                      </button>
                      <div className="input-unit">
                        <input
                          autoFocus={pointerFine()}
                          aria-label="Valoare"
                          type="number"
                          inputMode="decimal"
                          step={step}
                          min={min ?? undefined}
                          max={max ?? undefined}
                          value={d.value}
                          onChange={(e) => set({ value: e.target.value })}
                        />
                        <span>{unitText}</span>
                      </div>
                      <button
                        type="button"
                        className="stepper-button"
                        aria-label="Crește valoarea"
                        title="Crește valoarea"
                        disabled={max !== null && Number.isFinite(current) && current >= max}
                        onClick={() => nudge(1)}
                      >
                        <Plus size={20} />
                      </button>
                    </div>
                    {(min !== null || max !== null) && (
                      <small className="field-hint">
                        Interval permis {min !== null ? format(min, 2) : '--'} - {max !== null ? format(max, 2) : '--'}{' '}
                        {unitText}, pas {format(step, 2)}
                      </small>
                    )}
                  </label>
                  {d.kind === 'temperature' &&
                    entity.entity_id.startsWith('climate.') &&
                    (attrs.hvac_modes || []).length > 0 && (
                      <div className="mode-options" role="group" aria-label="Mod de funcționare">
                        {(attrs.hvac_modes || []).map((m: string) => {
                          const [title, ModeIcon] = hvacModes[m] || [m, Activity];
                          return (
                            <button
                              key={m}
                              className={'mode-chip ' + m + (entity.state === m ? ' selected' : '')}
                              aria-pressed={entity.state === m}
                              onClick={() =>
                                ask(
                                  entity.entity_id,
                                  'set_hvac_mode',
                                  m,
                                  `Setezi ${name(entity)} pe ${title.toLowerCase()}?`,
                                )
                              }
                            >
                              <ModeIcon size={17} />
                              {title}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  {d.kind === 'temperature' &&
                    entity.entity_id.startsWith('climate.') &&
                    entity.attributes.fan_modes?.length > 0 && (
                      <label className="field">
                        Ventilator
                        <select
                          aria-label="Treaptă ventilator"
                          value={entity.attributes.fan_mode || ''}
                          onChange={(event) =>
                            ask(
                              entity.entity_id,
                              'set_fan_mode',
                              event.target.value,
                              `Setezi ventilatorul ${name(entity)} pe ${event.target.value}?`,
                            )
                          }
                        >
                          {!entity.attributes.fan_mode && (
                            <option value="" disabled>
                              Neconfirmat
                            </option>
                          )}
                          {entity.attributes.fan_modes.map((fan: string) => (
                            <option key={fan} value={fan}>
                              {fan}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  {d.kind === 'temperature' && entity.entity_id.startsWith('water_heater.') && (
                    <label className="field boiler-mode-field">
                      Mod boiler
                      <select
                        aria-label="Mod boiler"
                        value={entity.state}
                        onChange={(event) =>
                          ask(
                            entity.entity_id,
                            'set_operation_mode',
                            event.target.value,
                            `Setezi ${name(entity)} pe ${event.target.value}?`,
                          )
                        }
                      >
                        {(entity.attributes.operation_list || []).map((operation: string) => (
                          <option key={operation} value={operation}>
                            {operation}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              );
            })()
          ) : d.kind === 'rule' ? (
            <div className="form-grid">
              <label className="field full">
                Nume
                <input value={d.form.name} onChange={(e) => setForm({ name: e.target.value })} />
              </label>
              <label className="field">
                Declanșator
                <select value={d.form.trigger} onChange={(e) => setForm({ trigger: e.target.value })}>
                  <option value="time">Oră</option>
                  <option value="sun">Răsărit / apus</option>
                  <option value="numeric">Prag senzor</option>
                </select>
              </label>
              {d.form.trigger === 'time' ? (
                <label className="field">
                  Oră
                  <input type="time" value={d.form.at} onChange={(e) => setForm({ at: e.target.value })} />
                </label>
              ) : d.form.trigger === 'sun' ? (
                <>
                  <label className="field">
                    Eveniment
                    <select value={d.form.event} onChange={(e) => setForm({ event: e.target.value })}>
                      <option value="sunset">Apus</option>
                      <option value="sunrise">Răsărit</option>
                    </select>
                  </label>
                  <label className="field">
                    Decalaj (minute)
                    <input
                      type="number"
                      min="-180"
                      max="180"
                      value={d.form.offset}
                      onChange={(e) => setForm({ offset: Number(e.target.value) })}
                    />
                  </label>
                </>
              ) : (
                <>
                  <label className="field">
                    Senzor
                    <select value={d.form.source} onChange={(e) => setForm({ source: e.target.value })}>
                      <option value="">Selectează</option>
                      {Object.values(data?.states || {})
                        .filter((s) => s.entity_id.startsWith('sensor.') && number(s) !== null)
                        .map((s) => (
                          <option key={s.entity_id} value={s.entity_id}>
                            {name(s)}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="field">
                    Comparație
                    <select value={d.form.comparator} onChange={(e) => setForm({ comparator: e.target.value })}>
                      <option value="above">Mai mare decât</option>
                      <option value="below">Mai mic decât</option>
                    </select>
                  </label>
                  <label className="field">
                    Prag
                    <input
                      type="number"
                      value={d.form.threshold}
                      onChange={(e) => setForm({ threshold: Number(e.target.value) })}
                    />
                  </label>
                  <label className="field">
                    Durată stabilă (secunde)
                    <input
                      type="number"
                      min="0"
                      max="3600"
                      value={d.form.hold}
                      onChange={(e) => setForm({ hold: Number(e.target.value) })}
                    />
                  </label>
                </>
              )}
              <label className="field full">
                Dispozitiv
                <select
                  value={d.form.entity_id}
                  onChange={(e) =>
                    setForm({
                      entity_id: e.target.value,
                      action: ['climate.', 'water_heater.'].some((p) => e.target.value.startsWith(p))
                        ? 'set_temperature'
                        : 'turn_on',
                    })
                  }
                >
                  <option value="">Selectează</option>
                  {allDevices
                    .filter((dev) =>
                      ['light', 'switch', 'fan', 'climate', 'water_heater'].includes(
                        dev.primary.entity_id.split('.')[0],
                      ),
                    )
                    .map((dev) => (
                      <option key={dev.id} value={dev.primary.entity_id}>
                        {dev.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="field">
                Acțiune
                <select value={d.form.action} onChange={(e) => setForm({ action: e.target.value })}>
                  {['climate.', 'water_heater.'].some((p) => d.form.entity_id.startsWith(p)) ? (
                    <option value="set_temperature">Setează temperatura</option>
                  ) : (
                    <>
                      <option value="turn_on">Pornește</option>
                      <option value="turn_off">Oprește</option>
                    </>
                  )}
                </select>
              </label>
              {d.form.action === 'set_temperature' && (
                <label className="field">
                  Temperatură
                  <input
                    type="number"
                    value={d.form.value}
                    onChange={(e) => setForm({ value: Number(e.target.value) })}
                  />
                </label>
              )}
            </div>
          ) : null}
        </div>
        <footer>
          <button className="button" disabled={pending} onClick={() => setDialog(null)}>
            Anulează
          </button>
          <button
            className="button primary"
            disabled={pending}
            onClick={async () => {
              if (d.kind === 'command') {
                await confirm();
                return;
              }
              setPending(true);
              try {
                if (d.kind === 'sessions') {
                  await post('logout-all', {});
                  location.reload();
                  return;
                }
                if (d.kind === 'group_off') {
                  for (const e of d.entities || []) {
                    await post('command', { entity_id: e.entity_id, action: 'turn_off' });
                    track(e.entity_id, 'turn_off');
                  }
                  setNotice(`Trimisă comanda de oprire pentru ${(d.entities || []).length} lumini.`);
                } else if (d.kind === 'rule') {
                  await post('rules', d.form);
                  setNotice('Regula a fost salvată oprită în HA.');
                } else {
                  const action =
                    d.kind === 'volume'
                      ? 'set_volume'
                      : d.kind === 'temperature'
                        ? 'set_temperature'
                        : 'set_value';
                  await post('command', {
                    entity_id: entity.entity_id,
                    action,
                    value: Number(d.value),
                  });
                  track(entity.entity_id, action, Number(d.value));
                  setNotice('Comandă trimisă la HA. Aștept confirmarea aparatului…');
                }
                setDialog(null);
              } catch (e: any) {
                setNotice(e.message);
              } finally {
                setPending(false);
              }
            }}
          >
            {pending ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}{' '}
            {d.kind === 'rule' ? 'Salvează oprită' : d.kind === 'sessions' ? 'Deconectează tot' : 'Confirmă'}
          </button>
        </footer>
      </div>
    </div>
  );
}

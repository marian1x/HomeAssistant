import { useEffect } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Maximize2,
  Moon,
  Palette,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react';
import {
  type Accent,
  DEFAULT_PREFS,
  type Density,
  type DockTab,
  type Layout,
  type QuickCardId,
  type StartPage,
  type Surface,
  type UserPrefs,
  type WidgetId,
  resolvedPrefs,
} from './arrange';
import { type Device, controllable } from './model';

const ACCENTS: { id: Accent; label: string; color: string }[] = [
  { id: 'emerald', label: 'Smarald', color: '#287b65' },
  { id: 'ocean', label: 'Ocean', color: '#226b9a' },
  { id: 'amber', label: 'Chihlimbar', color: '#b87414' },
  { id: 'indigo', label: 'Indigo', color: '#4d58b8' },
  { id: 'terracotta', label: 'Teracotă', color: '#b4533c' },
  { id: 'graphite', label: 'Grafit', color: '#4f5d66' },
];

const DENSITIES: { id: Density; label: string; hint: string }[] = [
  { id: 'compact', label: 'Compact', hint: 'Mai multe carduri pe ecran' },
  { id: 'comfort', label: 'Confort', hint: 'Echilibrat (implicit)' },
  { id: 'spacious', label: 'Tactil mare', hint: 'Butoane mari pentru telefon' },
];

const SURFACES: { id: Surface; label: string }[] = [
  { id: 'glass', label: 'Sticlă (Nova)' },
  { id: 'matte', label: 'Mat (rapid)' },
  { id: 'contrast', label: 'Contrast ridicat' },
];

const WIDGET_META: Record<WidgetId, { label: string; desc: string }> = {
  welcome: { label: 'Salut & „Casa acum”', desc: 'Rezumatul live, chip-uri active și independență' },
  energy: { label: 'Energie & flux live', desc: 'Banda de puteri cu mini-grafice și schema Deye' },
  quick_cards: { label: 'Carduri rapide', desc: 'Tesla, Baterie BMS și Profile Energie direct pe Acasă' },
  devices: { label: 'Control direct dispozitive', desc: 'Favorite, vederi, camere și comutatoare' },
  history: { label: 'Grafic 24h / istoric', desc: 'Curbele de putere și energie de jos' },
};
const ALL_WIDGETS: WidgetId[] = ['welcome', 'energy', 'quick_cards', 'devices', 'history'];

const QUICK_META: { id: QuickCardId; label: string }[] = [
  { id: 'tesla', label: 'Tesla (SOC, autonomie, interior)' },
  { id: 'battery', label: 'Baterie & celule BLE' },
  { id: 'profiles', label: 'Profile Energie (comutare rapidă)' },
];

const DOCK_OPTIONS: { id: DockTab; label: string }[] = [
  { id: 'overview', label: 'Acasă' },
  { id: 'energy', label: 'Energie' },
  { id: 'tesla', label: 'Tesla' },
  { id: 'policy', label: 'Politica' },
  { id: 'devices', label: 'Dispozitive' },
  { id: 'battery', label: 'Baterie' },
  { id: 'economics', label: 'Costuri' },
  { id: 'rules', label: 'Reguli' },
  { id: 'settings', label: 'Setări' },
];

const START_PAGES: { id: StartPage; label: string }[] = [
  { id: 'overview', label: 'Acasă' },
  { id: 'energy', label: 'Energie' },
  { id: 'economics', label: 'Costuri și prognoză' },
  { id: 'policy', label: 'Politica Energie' },
  { id: 'tesla', label: 'Tesla' },
  { id: 'battery', label: 'Baterie' },
  { id: 'devices', label: 'Dispozitive' },
];

type Props = {
  layout: Layout;
  devices: Device[];
  theme: string;
  calmBg: boolean;
  onTheme: (next: string, origin: { clientX: number; clientY: number } | null) => void;
  onCalmBg: (next: boolean) => void;
  onLayout: (change: Partial<Layout>) => void;
  onWallMode: () => void;
  onClose: () => void;
};

export default function CustomizeStudio({
  layout,
  devices,
  theme,
  calmBg,
  onTheme,
  onCalmBg,
  onLayout,
  onWallMode,
  onClose,
}: Props) {
  const prefs = resolvedPrefs(layout);
  const update = (patch: Partial<UserPrefs>) => onLayout({ prefs: { ...prefs, ...patch } });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const orderedWidgets: WidgetId[] = [
    ...prefs.widgets,
    ...ALL_WIDGETS.filter((id) => !prefs.widgets.includes(id)),
  ];

  const toggleWidget = (id: WidgetId) => {
    const active = prefs.widgets.includes(id);
    if (active && prefs.widgets.length <= 1) return;
    update({
      widgets: active ? prefs.widgets.filter((w) => w !== id) : [...prefs.widgets, id],
    });
  };

  const moveWidget = (id: WidgetId, dir: -1 | 1) => {
    const list = [...prefs.widgets];
    const i = list.indexOf(id);
    const to = i + dir;
    if (i < 0 || to < 0 || to >= list.length) return;
    [list[i], list[to]] = [list[to], list[i]];
    update({ widgets: list });
  };

  const toggleQuickCard = (id: QuickCardId) => {
    const has = prefs.quick_cards.includes(id);
    update({
      quick_cards: has ? prefs.quick_cards.filter((c) => c !== id) : [...prefs.quick_cards, id],
    });
  };

  const toggleDock = (id: DockTab) => {
    const has = prefs.mobile_dock.includes(id);
    if (has && prefs.mobile_dock.length <= 3) return;
    if (!has && prefs.mobile_dock.length >= 5) return;
    update({
      mobile_dock: has ? prefs.mobile_dock.filter((t) => t !== id) : [...prefs.mobile_dock, id],
    });
  };

  const setPreset = (kind: 'climate_presets' | 'water_presets', index: number, raw: string) => {
    const n = Math.round(Number(raw));
    const [lo, hi] = kind === 'climate_presets' ? [16, 30] : [35, 80];
    if (!Number.isFinite(n) || n < lo || n > hi) return;
    const next = [...prefs[kind]];
    next[index] = n;
    const unique = [...new Set(next)].sort((a, b) => a - b);
    if (unique.length >= 2) update({ [kind]: unique });
  };

  const controllableDevices = devices.filter(controllable);
  const toggleHidden = (id: string) => {
    const has = prefs.hidden.includes(id);
    update({ hidden: has ? prefs.hidden.filter((x) => x !== id) : [...prefs.hidden, id].slice(0, 200) });
  };

  return (
    <div
      className="studio-shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="studio-drawer" role="dialog" aria-modal="true" aria-label="Personalizare interfață">
        <header className="studio-head">
          <div>
            <span className="eyebrow">STUDIO PERSONALIZARE</span>
            <h2><Palette size={18} />Interfața ta</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Închide personalizarea" onClick={onClose}>
            <X size={20} />
          </button>
        </header>

        <div className="studio-body">
          <section className="studio-section">
            <h3>Temă și accent</h3>
            <div className="studio-row">
              <span>Aspect</span>
              <div className="theme-toggle" role="group" aria-label="Temă studio">
                <button type="button" aria-pressed={theme === 'light'} onClick={(e) => onTheme('light', e)}>
                  <Sun size={15} />
                </button>
                <button type="button" aria-pressed={theme === 'dark'} onClick={(e) => onTheme('dark', e)}>
                  <Moon size={15} />
                </button>
              </div>
            </div>
            <div className="accent-grid" role="radiogroup" aria-label="Culoare de accent">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={prefs.accent === a.id}
                  className={'accent-swatch' + (prefs.accent === a.id ? ' on' : '')}
                  onClick={() => update({ accent: a.id })}
                >
                  <i style={{ background: a.color }} />
                  <span>{a.label}</span>
                </button>
              ))}
            </div>
            <div className="studio-chips" role="radiogroup" aria-label="Densitate">
              {DENSITIES.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  role="radio"
                  aria-checked={prefs.density === d.id}
                  className={'studio-chip' + (prefs.density === d.id ? ' on' : '')}
                  title={d.hint}
                  onClick={() => update({ density: d.id })}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <div className="studio-chips" role="radiogroup" aria-label="Stil suprafețe">
              {SURFACES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={prefs.surface === s.id}
                  className={'studio-chip' + (prefs.surface === s.id ? ' on' : '')}
                  onClick={() => update({ surface: s.id })}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="studio-row">
              <span>Fundal static (economie baterie)</span>
              <button type="button" className="toggle" role="switch" aria-label="Fundal static studio" aria-checked={calmBg} onClick={() => onCalmBg(!calmBg)} />
            </div>
          </section>

          <section className="studio-section">
            <h3>Dashboard „Acasă” (ordine și module)</h3>
            <p className="studio-hint">Activează și ordonează blocurile pe care le vrei pe pagina principală.</p>
            <div className="studio-widgets">
              {orderedWidgets.map((id) => {
                const active = prefs.widgets.includes(id);
                const idx = prefs.widgets.indexOf(id);
                return (
                  <div key={id} className={'studio-widget-row' + (active ? ' on' : '')}>
                    <label>
                      <input type="checkbox" checked={active} onChange={() => toggleWidget(id)} />
                      <span>
                        <strong>{WIDGET_META[id].label}</strong>
                        <small>{WIDGET_META[id].desc}</small>
                      </span>
                    </label>
                    {active && (
                      <span className="studio-steps">
                        <button type="button" aria-label={`Mută ${WIDGET_META[id].label} sus`} disabled={idx === 0} onClick={() => moveWidget(id, -1)}>
                          <ArrowUp size={14} />
                        </button>
                        <button type="button" aria-label={`Mută ${WIDGET_META[id].label} jos`} disabled={idx === prefs.widgets.length - 1} onClick={() => moveWidget(id, 1)}>
                          <ArrowDown size={14} />
                        </button>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            {prefs.widgets.includes('quick_cards') && (
              <div className="studio-sublist">
                <span className="eyebrow">CARDURI RAPIDE AFIȘATE</span>
                {QUICK_META.map((c) => (
                  <label key={c.id} className="studio-check">
                    <input type="checkbox" checked={prefs.quick_cards.includes(c.id)} onChange={() => toggleQuickCard(c.id)} />
                    <span>{c.label}</span>
                  </label>
                ))}
              </div>
            )}
          </section>

          <section className="studio-section">
            <h3>Navigare și pornire</h3>
            <label className="studio-field">
              <span>Pagină de start implicită</span>
              <select value={prefs.start_page} onChange={(e) => update({ start_page: e.target.value as StartPage })}>
                {START_PAGES.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </label>
            <label className="studio-field">
              <span>Colecție implicită pe Acasă</span>
              <select value={prefs.home_collection} onChange={(e) => update({ home_collection: e.target.value })}>
                <option value="auto">Automat (Favorite dacă există)</option>
                <option value="all">Toate camerele</option>
                <option value="fav">Favorite</option>
                {(layout.views || []).map((v) => (
                  <option key={v.id} value={v.id}>Vedere: {v.name}</option>
                ))}
              </select>
            </label>
            <div className="studio-sublist">
              <span className="eyebrow">BARA DE JOS PE MOBIL ({prefs.mobile_dock.length}/5)</span>
              <div className="studio-dock-picks">
                {DOCK_OPTIONS.map((t) => {
                  const on = prefs.mobile_dock.includes(t.id);
                  const disabled = (!on && prefs.mobile_dock.length >= 5) || (on && prefs.mobile_dock.length <= 3);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className={'studio-chip' + (on ? ' on' : '')}
                      disabled={disabled}
                      aria-pressed={on}
                      onClick={() => toggleDock(t.id)}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="studio-section">
            <h3>Preseturi rapide temperatură (°C)</h3>
            <div className="studio-presets-row">
              <span>Climatizare</span>
              <div>
                {[0, 1, 2].map((i) => (
                  <input
                    key={i}
                    type="number"
                    min={16}
                    max={30}
                    aria-label={`Preset climatizare ${i + 1}`}
                    defaultValue={prefs.climate_presets[i] ?? 21 + i * 2}
                    onBlur={(e) => setPreset('climate_presets', i, e.target.value)}
                  />
                ))}
              </div>
            </div>
            <div className="studio-presets-row">
              <span>Boiler</span>
              <div>
                {[0, 1, 2].map((i) => (
                  <input
                    key={i}
                    type="number"
                    min={35}
                    max={80}
                    aria-label={`Preset boiler ${i + 1}`}
                    defaultValue={prefs.water_presets[i] ?? [43, 47, 80][i]}
                    onBlur={(e) => setPreset('water_presets', i, e.target.value)}
                  />
                ))}
              </div>
            </div>
          </section>

          <section className="studio-section">
            <h3>Dispozitive pe Acasă ({prefs.hidden.length} ascunse)</h3>
            <p className="studio-hint">Ascunderea este doar vizuală pentru contul tău; dispozitivele rămân în Inventar.</p>
            <div className="studio-hidden-list">
              {controllableDevices.map((d) => {
                const hidden = prefs.hidden.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    className={'studio-hide-item' + (hidden ? ' hidden' : '')}
                    aria-pressed={hidden}
                    onClick={() => toggleHidden(d.id)}
                  >
                    {hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                    <span>{d.name}</span>
                    <small>{d.area}</small>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <footer className="studio-foot">
          <button
            type="button"
            className="button"
            onClick={() => {
              onClose();
              onWallMode();
            }}
          >
            <Maximize2 size={15} />Mod Tabletă
          </button>
          <button
            type="button"
            className="button"
            onClick={() => {
              onLayout({ prefs: DEFAULT_PREFS });
              onCalmBg(false);
            }}
          >
            <RotateCcw size={15} />Implicit
          </button>
        </footer>
      </aside>
    </div>
  );
}

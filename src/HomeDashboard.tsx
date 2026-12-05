import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Baby,
  BedDouble,
  Briefcase,
  Car,
  Check,
  CloudSun,
  Droplets,
  Flame,
  House,
  LayoutGrid,
  Lightbulb,
  Minus,
  Moon,
  Palette,
  Pencil,
  Plug,
  Plus,
  Power,
  Search,
  Shield,
  SlidersHorizontal,
  Sofa,
  Star,
  Sun,
  Thermometer,
  Trash2,
  UtensilsCrossed,
  Volume2,
  Wind,
  X,
} from 'lucide-react';
import { type Device, type Snapshot, type State, controllable, controlCategory, deviceReading, format, houseFloors, houseRooms, inLocation, number, valid } from './model';
import EnergyFlow from './EnergyFlow';
import QuickCards from './QuickCards';
import { energyFlow } from './energy-flow';
import { brief } from './brief';
import { Num } from './motion';
import { type PendingConfirm, norm } from './ui';
import { type Layout, type View, arrange, groupOrder, move, moveGroup, pick, resolvedPrefs, uses } from './arrange';
import { ArrangeBar, Sortable, useSortable } from './ArrangeMode';
import './home-control.css';

type Props = {
  data: Snapshot | null;
  devices: Device[];
  history: any;
  canControl: boolean;
  canConfigure: boolean;
  control: (state: State) => ReactNode;
  temperature: (state: State, target: number) => void;
  brightness: (state: State, percent: number) => void;
  groupTurnOff: (entities: State[], scopeLabel: string) => void;
  navigate: (tab: string, area?: string, floor?: string) => void;
  room: string;
  floor: string;
  onLocation: (floor: string, room: string) => void;
  layout: Layout;
  onLayout: (change: Partial<Layout>) => void;
  onArrange: () => void;
  onCustomize: () => void;
  onNotify: (msg: string) => void;
  awaiting?: Record<string, PendingConfirm>;
  historySlot?: ReactNode;
};

const groups = [
  { id: 'lights', name: 'Iluminat', icon: Lightbulb },
  { id: 'climate', name: 'Climatizare', icon: Wind },
  { id: 'water', name: 'Apă caldă', icon: Flame },
  { id: 'power', name: 'Prize și relee', icon: Plug },
  { id: 'media', name: 'Media', icon: Volume2 },
  { id: 'mobility', name: 'Mobilitate', icon: Car },
];

const VIEW_ICONS = [
  ['star', 'Stea'], ['home', 'Acasă'], ['sofa', 'Living'], ['bed', 'Dormitor'], ['kitchen', 'Bucătărie'],
  ['light', 'Lumini'], ['climate', 'Climă'], ['power', 'Prize'], ['car', 'Mașină'], ['sun', 'Zi'],
  ['moon', 'Seară'], ['shield', 'Securitate'], ['water', 'Apă'], ['media', 'Media'], ['child', 'Copii'], ['work', 'Birou'],
] as const;

const VIEW_ICON_MAP: Record<string, any> = {
  star: Star, home: House, sofa: Sofa, bed: BedDouble, kitchen: UtensilsCrossed,
  light: Lightbulb, climate: Wind, power: Plug, car: Car, sun: Sun,
  moon: Moon, shield: Shield, water: Droplets, media: Volume2, child: Baby, work: Briefcase,
};

const BRIGHTNESS_PRESETS = [25, 60, 100] as const;

function slugViewId(name: string, existing: string[]) {
  const base = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'vedere';
  let id = base, n = 2;
  while (existing.includes(id) || id === 'all' || id === 'fav') id = `${base.slice(0, 28)}-${n++}`;
  return id;
}

const isDeviceWorking = (d: Device) =>
  valid(d.primary) && !['off', 'idle', 'standby', 'paused'].includes(d.primary.state);

const DeviceCommand = memo(function DeviceCommand({
  device: d,
  control,
  canControl,
  temperature,
  brightness,
  favorite,
  onFavorite,
  pendingConfirm,
  climatePresets,
  waterPresets,
}: {
  device: Device;
  control: Props['control'];
  canControl: boolean;
  temperature: Props['temperature'];
  brightness: Props['brightness'];
  favorite: boolean;
  onFavorite: () => void;
  pendingConfirm?: PendingConfirm;
  climatePresets: number[];
  waterPresets: number[];
}) {
  const state = d.primary, category = controlCategory(d), Icon = groups.find(g => g.id === category)?.icon || Plug;
  const [lightDraft, setLightDraft] = useState<number | null>(null);
  const actual = state.state === 'off' ? 0 : typeof state.attributes.brightness === 'number' ? Math.round(state.attributes.brightness / 255 * 100) : null;
  const adjustable = state.entity_id.startsWith('light.') && (state.attributes.supported_color_modes || []).some((m: string) => !['onoff', 'unknown'].includes(m));
  useEffect(() => setLightDraft(null), [state.entity_id, actual]);
  // A boiler mode (e.g. MANUAL) is not proof that the element heats, so it stays neutral.
  const on = ['on', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only', 'playing'].includes(state.state);
  const tone = !valid(state) ? 'offline' : on ? 'on' : 'off';
  const toggle = ['switch.', 'light.', 'fan.'].some(p => state.entity_id.startsWith(p));
  const thermal = category === 'climate' || category === 'water';
  const temp = (n: any) => format(typeof n === 'number' ? n : null);
  const reading = category === 'lights' && actual !== null ? 'Luminozitate ' + actual + '%' : category === 'media' && state.attributes.volume_level != null ? 'Volum ' + Math.round(state.attributes.volume_level * 100) + '%' : d.manufacturer || 'Home Assistant';
  const targetNum = typeof state.attributes.temperature === 'number' ? state.attributes.temperature : null;
  const minTemp = state.attributes.min_temp ?? 0;
  const maxTemp = state.attributes.max_temp ?? 100;
  const stepTemp = Number(state.attributes.target_temp_step || state.attributes.step || 1) || 1;
  const presets = (category === 'water' ? waterPresets : climatePresets).filter(n => n >= minTemp && n <= maxTemp);
  const nudgeTemp = (dir: -1 | 1) => {
    if (targetNum === null) return;
    const next = Math.max(minTemp, Math.min(maxTemp, Math.round((targetNum + dir * stepTemp) * 10) / 10));
    temperature(state, next);
  };
  return (
    <article className={'home-device ' + category + (!valid(state) ? ' offline' : '') + (on ? ' active' : '')} data-device={d.id} data-room={d.area}>
      <div className="home-device-top">
        <span className="home-device-icon"><Icon size={20} /></span>
        <div className="home-device-name"><h3>{d.name}</h3><span>{d.floor} / {d.area}</span></div>
        <button type="button" className={'favorite-toggle' + (favorite ? ' on' : '')} aria-pressed={favorite} title={favorite ? 'Scoate din favorite' : 'Adaugă la favorite'} aria-label={(favorite ? 'Scoate din favorite ' : 'Adaugă la favorite ') + d.name} onClick={onFavorite}><Star size={15} fill={favorite ? 'currentColor' : 'none'} /></button>
        {toggle ? control(state) : <span className={'state-chip ' + tone}>{deviceReading(d)}</span>}
      </div>
      {toggle
        ? <div className="home-device-meta"><span className={'state-chip ' + tone}>{deviceReading(d)}</span><span>{reading}</span></div>
        : <div className="home-device-bottom">
            <div className="home-device-reading">
              {thermal
                ? <><strong>{temp(state.attributes.current_temperature)}<small> °C</small></strong><span>Țintă {temp(state.attributes.temperature)}°{state.attributes.fan_mode ? ' · Ventilator ' + state.attributes.fan_mode : ''}</span></>
                : <span>{reading}</span>}
            </div>
            <div className="home-device-ctrl-group">
              {category === 'climate' && targetNum !== null && (
                <span className="mini-stepper" role="group" aria-label={'Ajustare rapidă ' + d.name}>
                  <button type="button" className="icon-button" aria-label={'Scade temperatura ' + d.name} disabled={!canControl || !valid(state) || targetNum <= minTemp} onClick={() => nudgeTemp(-1)}><Minus size={14} /></button>
                  <button type="button" className="icon-button" aria-label={'Crește temperatura ' + d.name} disabled={!canControl || !valid(state) || targetNum >= maxTemp} onClick={() => nudgeTemp(1)}><Plus size={14} /></button>
                </span>
              )}
              {control(state)}
            </div>
          </div>}
      {adjustable && on && (
        <>
          <div className="home-brightness">
            <Sun size={16} />
            <input type="range" aria-label={'Luminozitate ' + d.name} min="1" max="100" value={lightDraft ?? actual ?? 1} disabled={!canControl || !valid(state)} onChange={e => setLightDraft(Number(e.target.value))} />
            <output>{lightDraft ?? actual ?? '--'}%</output>
            <button className="apply-button" title={'Aplică luminozitatea ' + d.name} aria-label={'Aplică luminozitatea ' + d.name} disabled={!canControl || !valid(state) || lightDraft === null || lightDraft === actual} onClick={() => lightDraft !== null && brightness(state, lightDraft)}><Check size={15} />Aplică</button>
          </div>
          <div className="home-brightness-presets" role="group" aria-label={'Luminozitate rapidă ' + d.name}>
            {BRIGHTNESS_PRESETS.map(p => (
              <button key={p} type="button" className={'temperature-preset' + (actual !== null && Math.abs(actual - p) <= 3 ? ' current' : '')} disabled={!canControl || !valid(state)} aria-label={d.name + ' · ' + p + '%'} onClick={() => brightness(state, p)}>{p}%</button>
            ))}
          </div>
        </>
      )}
      {thermal && (
        <div className="home-temperature-preset" role="group" aria-label={'Temperaturi rapide ' + d.name}>
          {presets.map(n => (
            <button key={n} className={'temperature-preset ' + (state.attributes.temperature === n ? 'current' : '')} aria-pressed={state.attributes.temperature === n} disabled={!canControl || !valid(state)} onClick={() => temperature(state, n)} aria-label={d.name + ' · setează ' + n + ' grade'}><Thermometer size={13} />{n}°</button>
          ))}
        </div>
      )}
      {pendingConfirm && (
        <p className="pending-confirm" role="status">
          Aștept confirmarea aparatului ({pendingConfirm.summary})…
        </p>
      )}
    </article>
  );
});

export default function HomeDashboard({
  data,
  devices,
  history,
  canControl,
  canConfigure,
  control,
  temperature,
  brightness,
  groupTurnOff,
  navigate,
  room,
  floor,
  onLocation,
  layout,
  onLayout,
  onArrange,
  onCustomize,
  onNotify,
  awaiting,
  historySlot,
}: Props) {
  const prefs = useMemo(() => resolvedPrefs(layout), [layout]);
  const [arranging, setArranging] = useState(false);
  const [collection, setCollection] = useState(() => {
    const pref = prefs.home_collection;
    if (pref && pref !== 'auto') return pref;
    return layout.favorites?.length ? 'fav' : 'all';
  });
  const [editingView, setEditingView] = useState<{ id: string | null; name: string; icon: string; items: string[]; filter: string } | null>(null);
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [showOffline, setShowOffline] = useState(false);
  const [activeOnly, setActiveOnly] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!editingView) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setEditingView(null); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [!!editingView]);

  const hiddenSet = useMemo(() => new Set(prefs.hidden), [prefs.hidden]);
  const controllableDevices = useMemo(
    () => devices.filter(d => controllable(d) && !hiddenSet.has(d.id)),
    [devices, hiddenSet],
  );
  const visibleAllCount = useMemo(
    () => controllableDevices.filter(d => showOffline || valid(d.primary)).length,
    [controllableDevices, showOffline],
  );

  const view = layout.views?.find(v => v.id === collection);
  const picked = useMemo(
    () => collection === 'fav' ? pick(devices, layout.favorites || []) : view ? pick(devices, view.items) : null,
    [collection, devices, layout.favorites, view],
  );
  const isFavorite = (d: Device) => (layout.favorites || []).includes(d.id);
  const toggleFavorite = (d: Device) => onLayout({ favorites: isFavorite(d) ? layout.favorites.filter(id => id !== d.id) : [...(layout.favorites || []), d.id].slice(0, 100) });

  const openNewView = () => setEditingView({ id: null, name: '', icon: 'star', items: [], filter: '' });
  const openEditView = (v: View) => setEditingView({ id: v.id, name: v.name, icon: v.icon || 'star', items: [...v.items], filter: '' });
  const saveView = () => {
    if (!editingView) return;
    const cleanName = editingView.name.trim().slice(0, 40);
    if (!cleanName) return;
    const views = layout.views || [];
    const items = [...new Set(editingView.items)].slice(0, 200);
    if (editingView.id) {
      onLayout({ views: views.map(v => v.id === editingView.id ? { ...v, name: cleanName, icon: editingView.icon, items } : v) });
      setCollection(editingView.id);
    } else {
      const id = slugViewId(cleanName, views.map(v => v.id));
      onLayout({ views: [...views, { id, name: cleanName, icon: editingView.icon, items }].slice(0, 12) });
      setCollection(id);
    }
    setEditingView(null);
  };
  const deleteView = (v: View) => {
    if (!window.confirm(`Ștergi vederea „${v.name}”? Dispozitivele nu sunt afectate.`)) return;
    onLayout({ views: (layout.views || []).filter(x => x.id !== v.id) });
    setEditingView(null);
    setCollection('all');
  };

  const rooms = useMemo(
    () => [...new Set([...houseRooms(data, floor), ...devices.filter(d => floor === 'all' || d.floor === floor).map(d => d.area)])].filter(r => r !== 'Fără cameră' && r !== 'Fara camera'),
    [data, devices, floor],
  );
  const scoped = useMemo(
    () => controllableDevices.filter(d => inLocation(d, floor, room) && (showOffline || valid(d.primary))),
    [controllableDevices, floor, room, showOffline],
  );
  const qNorm = norm(query);
  const shown = useMemo(
    () => scoped.filter(d =>
      (category === 'all' || controlCategory(d) === category) &&
      (!activeOnly || isDeviceWorking(d)) &&
      (!qNorm || norm(`${d.name} ${d.area} ${d.manufacturer}`).includes(qNorm)),
    ),
    [scoped, category, activeOnly, qNorm],
  );

  // Weather with fallback to Home Energy outdoor sensor so header rarely displays "-- °C"
  const weather = useMemo(
    () => Object.values(data?.states || {}).find(s => s.entity_id.startsWith('weather.') && valid(s)),
    [data?.states],
  );
  const outdoorTemp = typeof weather?.attributes.temperature === 'number'
    ? weather.attributes.temperature
    : number(data?.states['sensor.home_energy_outdoor_temperature']);
  const outdoorUnit = weather?.attributes.temperature_unit || '°C';

  const date = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', timeZone: 'Europe/Bucharest' }).format(now);
  const counts = (id: string) => scoped.filter(d => controlCategory(d) === id).length;
  const houseCounts = (id: string) => controllableDevices.filter(d => (showOffline || valid(d.primary)) && controlCategory(d) === id).length;
  const placeCount = (f: string, r: string) => controllableDevices.filter(d => inLocation(d, f, r) && (showOffline || valid(d.primary))).length;
  const roomTabs = ['all', ...rooms.filter(r => r === room || placeCount(floor, r) > 0)];
  const ordered = useMemo(() => groupOrder(layout).map(id => groups.find(g => g.id === id)!).filter(Boolean), [layout]);
  const visibleCategoryTabs = ordered.filter(g => category === g.id || houseCounts(g.id) > 0);
  const sorted = useMemo(() => arrange(shown, layout), [shown, layout]);
  const sorter = useSortable((ids, id, to) => onLayout({ sort: 'manual', order: move(layout.sort === 'manual' ? layout.order : arrange(devices, layout).map(d => d.id), ids, id, to) }));
  const toggleArrange = () => { if (!arranging) onArrange(); setArranging(!arranging); };

  const flow = useMemo(() => energyFlow(data, devices), [data, devices]);
  const summary = useMemo(() => brief(flow), [flow]);
  const working = (id: string) => controllableDevices.filter(d => controlCategory(d) === id && isDeviceWorking(d)).length;
  const lit = working('lights'), cooling = working('climate'), ring = 2 * Math.PI * 30;

  // Lights currently ON in the visible scope (for 1-click confirmed group turn-off)
  const visibleLightsOn = useMemo(() => {
    const list = picked || shown;
    return list
      .filter(d => controlCategory(d) === 'lights' && valid(d.primary) && d.primary.state === 'on' && ['light.', 'switch.'].some(p => d.primary.entity_id.startsWith(p)))
      .map(d => d.primary);
  }, [picked, shown]);

  const filterActiveCategory = (cat: 'lights' | 'climate') => {
    const already = activeOnly && category === cat && collection === 'all' && floor === 'all' && room === 'all';
    if (already) {
      setActiveOnly(false);
      setCategory('all');
      return;
    }
    setCollection('all');
    setEditingView(null);
    setArranging(false);
    onLocation('all', 'all');
    setQuery('');
    setCategory(cat);
    setActiveOnly(true);
    document.querySelector('.room-command-center')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const scopeTitle = picked ? (view ? view.name : 'Favorite') : room === 'all' ? (floor === 'all' ? 'Toată casa' : floor) : room;

  const sections: Record<string, ReactNode> = {
    welcome: (
      <header key="welcome" className={'home-welcome tone-' + summary.tone}>
        <div className="home-hello">
          <span className="eyebrow">CASA SALAVAT</span>
          <h1>{data ? 'Bună, ' + data.user.name.split(' ')[0] + '.' : 'Bine ai venit acasă.'}</h1>
          {data && <p className="home-brief" key={summary.headline}><i aria-hidden="true" />{summary.headline}</p>}
          {data && (
            <div className="home-facts">
              {lit > 0 && (
                <button type="button" className={'fact-chip' + (activeOnly && category === 'lights' ? ' active' : '')} aria-pressed={activeOnly && category === 'lights'} onClick={() => filterActiveCategory('lights')}>
                  <Lightbulb size={14} />{lit} {lit === 1 ? 'lumină aprinsă' : 'lumini aprinse'}
                </button>
              )}
              {cooling > 0 && (
                <button type="button" className={'fact-chip' + (activeOnly && category === 'climate' ? ' active' : '')} aria-pressed={activeOnly && category === 'climate'} onClick={() => filterActiveCategory('climate')}>
                  <Wind size={14} />{cooling} {cooling === 1 ? 'climatizare activă' : 'climatizări active'}
                </button>
              )}
              {flow.solarToday !== null && <span><Sun size={14} />Solar azi {format(flow.solarToday, 1)} kWh</span>}
            </div>
          )}
        </div>
        <div className="home-side">
          {data && summary.autarky !== null && (
            <div className="autarky" role="img" aria-label={'Independență energetică azi: ' + summary.autarky + '%'}>
              <svg viewBox="0 0 72 72" aria-hidden="true">
                <defs>
                  <linearGradient id="autarky-stroke" x1="0" y1="1" x2="1" y2="0">
                    <stop offset="0" stopColor="var(--energy-load)" />
                    <stop offset="1" stopColor="var(--energy-solar)" />
                  </linearGradient>
                </defs>
                <circle cx="36" cy="36" r="30" className="autarky-track" />
                <circle cx="36" cy="36" r="30" className="autarky-value" strokeDasharray={ring} strokeDashoffset={ring * (1 - summary.autarky / 100)} />
              </svg>
              <strong><Num value={summary.autarky} digits={0} /><small>%</small></strong>
              <span>independență<br />energetică azi</span>
            </div>
          )}
          <div className="home-context">
            <span>{date}</span>
            <span><CloudSun size={19} />{format(outdoorTemp, 1)} {outdoorUnit}</span>
            {data && <button className="icon-button" title="Personalizează interfața" aria-label="Personalizează interfața" onClick={onCustomize}><Palette size={18} /></button>}
            <button className="icon-button" title="Setările casei" aria-label="Setările casei" onClick={() => navigate('settings')}><SlidersHorizontal size={19} /></button>
          </div>
        </div>
      </header>
    ),
    energy: <EnergyFlow key="energy" data={data} devices={devices} navigate={navigate} history={history} />,
    quick_cards: <QuickCards key="quick_cards" data={data} cards={prefs.quick_cards} canConfigure={canConfigure} navigate={navigate} onNotify={onNotify} />,
    devices: (
      <section key="devices" className="room-command-center" aria-label="Controlul camerelor">
        <header className="room-command-heading">
          <div>
            <span className="eyebrow">CONTROL DIRECT</span>
            <h2>{room === 'all' ? (floor === 'all' ? 'Dispozitivele casei' : floor) : room}</h2>
            <span className="room-device-count">{scoped.length} dispozitive integrate pentru control</span>
          </div>
          <div className="room-command-actions">
            {canControl && visibleLightsOn.length >= 2 && (
              <button type="button" className="button group-off-btn" onClick={() => groupTurnOff(visibleLightsOn, scopeTitle)}>
                <Power size={15} />Stinge luminile ({visibleLightsOn.length})
              </button>
            )}
            {data && <button className={'button arrange-toggle' + (arranging ? ' selected' : '')} aria-pressed={arranging} onClick={toggleArrange}><ArrowUpDown size={16} />Aranjează</button>}
            <button className="text-button" onClick={() => navigate('devices', room, floor)}>Inventar dispozitive <ArrowUpRight size={16} /></button>
          </div>
        </header>

        {arranging && <ArrangeBar sort={layout.sort} days={layout.usage_days || 30} onSort={sort => onLayout({ sort })} onDone={() => setArranging(false)} />}

        <div className="home-nav-row">
          {data && (
            <div className="room-tabs collection-tabs" role="tablist" aria-label="Colecții">
              {[{ id: 'all', name: 'Toate', icon: '' }, { id: 'fav', name: 'Favorite', icon: 'star' }, ...(layout.views || [])].map(c => {
                const VIcon = c.id === 'fav' ? Star : c.icon ? VIEW_ICON_MAP[c.icon] || Star : null;
                return (
                  <button role="tab" key={c.id} aria-selected={collection === c.id} onClick={() => { setCollection(c.id); setArranging(false); setEditingView(null); setActiveOnly(false); }}>
                    {VIcon && <VIcon size={14} />}
                    {c.name}
                    <small className="tab-count" aria-hidden="true">{c.id === 'all' ? visibleAllCount : c.id === 'fav' ? (layout.favorites || []).length : (c as any).items.length}</small>
                  </button>
                );
              })}
              {(layout.views || []).length < 12 && <button type="button" className="view-add-tab" title="Creează o vedere personalizată" onClick={openNewView}><Plus size={14} />Vedere</button>}
            </div>
          )}
          {!picked && !editingView && (
            <div className="floor-tabs" role="tablist" aria-label="Nivel">
              {['all', ...houseFloors(data)].map(f => (
                <button role="tab" key={f} aria-label={f === 'all' ? 'Toată casa' : f} aria-selected={floor === f} onClick={() => { onLocation(f, 'all'); setQuery(''); }}>
                  {f === 'all' ? <><House size={15} />Toată casa</> : f}
                  <small className="tab-count" aria-hidden="true">{placeCount(f, 'all')}</small>
                </button>
              ))}
            </div>
          )}
        </div>

        {editingView && (
          <section className="view-editor" aria-label={editingView.id ? 'Editează vederea' : 'Vedere nouă'}>
            <header>
              <h3>{editingView.id ? 'Editează vederea' : 'Vedere nouă'}</h3>
              <button type="button" className="icon-button" aria-label="Închide editorul" onClick={() => setEditingView(null)}><X size={16} /></button>
            </header>
            <div className="view-editor-fields">
              <input aria-label="Nume vedere" placeholder="ex. Seară, Copii, Plecare" maxLength={40} value={editingView.name} onChange={e => setEditingView({ ...editingView, name: e.target.value })} />
              <select aria-label="Iconiță vedere" value={editingView.icon} onChange={e => setEditingView({ ...editingView, icon: e.target.value })}>{VIEW_ICONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
              <input type="search" aria-label="Filtrează dispozitive" placeholder="Filtrează dispozitive..." value={editingView.filter} onChange={e => setEditingView({ ...editingView, filter: e.target.value })} />
            </div>
            <div className="view-editor-devices">
              {devices.filter(controllable).filter(d => !editingView.filter || norm(`${d.name} ${d.area} ${d.floor}`).includes(norm(editingView.filter))).map(d => {
                const checked = editingView.items.includes(d.id);
                return (
                  <label key={d.id} className={'view-device-opt' + (checked ? ' on' : '')}>
                    <input type="checkbox" checked={checked} onChange={e => setEditingView({ ...editingView, items: e.target.checked ? [...editingView.items, d.id] : editingView.items.filter(x => x !== d.id) })} />
                    <span><strong>{d.name}</strong><small>{d.floor} / {d.area}</small></span>
                  </label>
                );
              })}
            </div>
            <footer className="view-editor-actions">
              <small>{editingView.items.length} dispozitive selectate · se sincronizează cu aplicația Android</small>
              <div>
                {editingView.id && view && <button type="button" className="button" onClick={() => deleteView(view)}><Trash2 size={14} />Șterge</button>}
                <button type="button" className="button" onClick={() => setEditingView(null)}>Renunță</button>
                <button type="button" className="button primary" disabled={!editingView.name.trim()} onClick={saveView}><Check size={15} />Salvează</button>
              </div>
            </footer>
          </section>
        )}

        {picked && !editingView && (
          <section className="home-device-group" aria-label={view ? view.name : 'Favorite'}>
            <header>
              <h3>{(() => { const VIcon = view ? VIEW_ICON_MAP[view.icon] || Star : Star; return <VIcon size={17} />; })()}{view ? view.name : 'Favorite'}</h3>
              <div className="view-head-actions">
                <small>{picked.length} dispozitive</small>
                {view && <>
                  <button type="button" className="icon-button" title={'Editează ' + view.name} aria-label={'Editează ' + view.name} onClick={() => openEditView(view)}><Pencil size={15} /></button>
                  <button type="button" className="icon-button" title={'Șterge ' + view.name} aria-label={'Șterge ' + view.name} onClick={() => deleteView(view)}><Trash2 size={15} /></button>
                </>}
              </div>
            </header>
            {picked.length
              ? <div className="home-device-grid">{picked.map(d => <DeviceCommand key={d.id} device={d} control={control} canControl={canControl} temperature={temperature} brightness={brightness} favorite={isFavorite(d)} onFavorite={() => toggleFavorite(d)} pendingConfirm={awaiting?.[d.primary.entity_id]} climatePresets={prefs.climate_presets} waterPresets={prefs.water_presets} />)}</div>
              : <div className="home-control-empty"><Star size={24} /><span>{view ? 'Vederea este goală. Apasă Editează pentru a alege dispozitive.' : 'Nicio favorită încă. Atinge steaua unui dispozitiv.'}</span></div>}
          </section>
        )}

        {!picked && !editingView && (
          <>
            <div className="room-tabs" role="tablist" aria-label="Camere">
              {roomTabs.map(r => (
                <button role="tab" key={r} aria-label={r === 'all' ? 'Toate camerele' : r} aria-selected={room === r} onClick={() => { onLocation(floor, r); setQuery(''); }}>
                  {r === 'all' ? 'Toate camerele' : r}
                  <small className="tab-count" aria-hidden="true">{placeCount(floor, r)}</small>
                </button>
              ))}
            </div>
            <label className="home-category-select">
              <LayoutGrid size={17} />
              <select aria-label="Tip dispozitiv" value={category} onChange={e => { setCategory(e.target.value); setActiveOnly(false); }}>
                {[{ id: 'all', name: 'Toate dispozitivele' }, ...visibleCategoryTabs].map(g => <option key={g.id} value={g.id}>{g.name} ({g.id === 'all' ? scoped.length : counts(g.id)})</option>)}
              </select>
            </label>
            <div className="home-control-toolbar">
              <div className="control-categories" role="tablist" aria-label="Tip dispozitiv">
                {[{ id: 'all', name: 'Toate', icon: LayoutGrid }, ...visibleCategoryTabs].map(g => (
                  <button key={g.id} role="tab" aria-selected={category === g.id} onClick={() => { setCategory(g.id); setActiveOnly(false); }}>
                    <g.icon size={16} />{g.name}<small>{g.id === 'all' ? scoped.length : counts(g.id)}</small>
                  </button>
                ))}
              </div>
              <div className="home-device-options">
                {activeOnly && (
                  <button type="button" className="active-filter-chip" onClick={() => setActiveOnly(false)}>
                    Doar pornite <X size={13} />
                  </button>
                )}
                <label className="offline-option"><input type="checkbox" checked={showOffline} onChange={e => setShowOffline(e.target.checked)} />Indisponibile</label>
                <label className="home-device-search">
                  <Search size={17} />
                  <input type="search" aria-label="Caută în cameră" placeholder="Caută dispozitiv" value={query} onChange={e => setQuery(e.target.value)} />
                  {query && <button title="Șterge căutarea" aria-label="Șterge căutarea" onClick={() => setQuery('')}><X size={15} /></button>}
                </label>
              </div>
            </div>
            {ordered.filter(g => category === 'all' || g.id === category).map((g, gi, visibleGroups) => {
              const items = sorted.filter(d => controlCategory(d) === g.id);
              if (!items.length) return null;
              const card = (d: Device) => <DeviceCommand key={d.id} device={d} control={control} canControl={canControl && !arranging} temperature={temperature} brightness={brightness} favorite={isFavorite(d)} onFavorite={() => toggleFavorite(d)} pendingConfirm={awaiting?.[d.primary.entity_id]} climatePresets={prefs.climate_presets} waterPresets={prefs.water_presets} />;
              const ids = items.map(d => d.id), previewIds = arranging ? sorter.preview(g.id, ids) : ids, byId = new Map(items.map(d => [d.id, d]));
              return (
                <section className={'home-device-group' + (arranging ? ' arranging' : '')} key={g.id} aria-label={g.name}>
                  <header>
                    <h3><g.icon size={17} />{g.name}</h3>
                    {arranging && category === 'all' && (
                      <span className="group-steps">
                        <button type="button" aria-label={'Mută grupul ' + g.name + ' mai sus'} disabled={gi === 0} onClick={() => onLayout({ groups: moveGroup(layout, g.id, -1) })}><ArrowUp size={15} /></button>
                        <button type="button" aria-label={'Mută grupul ' + g.name + ' mai jos'} disabled={gi === visibleGroups.length - 1} onClick={() => onLayout({ groups: moveGroup(layout, g.id, 1) })}><ArrowDown size={15} /></button>
                      </span>
                    )}
                    <small>{items.length} dispozitive</small>
                  </header>
                  <div className="home-device-grid">
                    {arranging
                      ? previewIds.map(id => {
                          const d = byId.get(id)!;
                          return <Sortable key={id} sorter={sorter} scope={g.id} ids={ids} id={id} name={d.name} uses={layout.sort === 'usage' ? uses(d, layout.usage) : null}>{card(d)}</Sortable>;
                        })
                      : items.map(card)}
                  </div>
                </section>
              );
            })}
            {!shown.length && <div className="home-control-empty"><Plug size={24} /><span>{data ? (activeOnly ? 'Niciun dispozitiv pornit pentru această selecție.' : 'Niciun dispozitiv de control pentru această selecție.') : 'Autentifică-te pentru dispozitivele casei.'}</span></div>}
          </>
        )}
      </section>
    ),
    history: historySlot ? <div key="history">{historySlot}</div> : null,
  };

  return (
    <section className="home-command-center">
      {prefs.widgets.map(id => sections[id])}
    </section>
  );
}

/* Device order chosen by each user (owner request 2026-11-10). Display preference only:
   saved per account on the server (/casa/api/layout) so phone, browser and APK agree.
   "usage" ranks by the user's accepted commands of the last 30 days (audit log). */

export type Sort = 'manual' | 'usage' | 'default';
export type View = { id: string; name: string; icon: string; items: string[] };
export type Density = 'compact' | 'comfort' | 'spacious';
export type Accent = 'emerald' | 'ocean' | 'amber' | 'indigo' | 'terracotta' | 'graphite';
export type Surface = 'glass' | 'matte' | 'contrast';
export type WidgetId = 'welcome' | 'energy' | 'quick_cards' | 'devices' | 'history';
export type QuickCardId = 'tesla' | 'battery' | 'profiles';
export type DockTab = 'overview' | 'energy' | 'economics' | 'policy' | 'tesla' | 'battery' | 'devices' | 'rules' | 'settings';
export type StartPage = 'overview' | 'energy' | 'economics' | 'policy' | 'tesla' | 'battery' | 'devices';
export type UserPrefs = {
  density: Density;
  accent: Accent;
  surface: Surface;
  start_page: StartPage;
  home_collection: string;
  widgets: WidgetId[];
  quick_cards: QuickCardId[];
  mobile_dock: DockTab[];
  hidden: string[];
  climate_presets: number[];
  water_presets: number[];
};
export const DEFAULT_PREFS: UserPrefs = {
  density: 'comfort',
  accent: 'emerald',
  surface: 'glass',
  start_page: 'overview',
  home_collection: 'auto',
  widgets: ['welcome', 'energy', 'devices', 'history'],
  quick_cards: ['tesla', 'battery', 'profiles'],
  mobile_dock: ['overview', 'energy', 'tesla', 'policy', 'devices'],
  hidden: [],
  climate_presets: [21, 23, 25],
  water_presets: [43, 47, 80],
};
export type Layout = { sort: Sort; order: string[]; groups: string[]; favorites: string[]; views: View[]; prefs?: Partial<UserPrefs>; usage: Record<string, number>; usage_days?: number };
export const EMPTY: Layout = { sort: 'default', order: [], groups: [], favorites: [], views: [], prefs: DEFAULT_PREFS, usage: {} };

export function resolvedPrefs(layout?: Layout | null): UserPrefs {
  const p = layout?.prefs;
  return {
    ...DEFAULT_PREFS,
    ...(p || {}),
    widgets: p?.widgets?.length ? p.widgets : DEFAULT_PREFS.widgets,
    quick_cards: p?.quick_cards ? p.quick_cards : DEFAULT_PREFS.quick_cards,
    mobile_dock: p?.mobile_dock && p.mobile_dock.length >= 3 ? p.mobile_dock : DEFAULT_PREFS.mobile_dock,
    hidden: p?.hidden || DEFAULT_PREFS.hidden,
    climate_presets: p?.climate_presets?.length ? p.climate_presets : DEFAULT_PREFS.climate_presets,
    water_presets: p?.water_presets?.length ? p.water_presets : DEFAULT_PREFS.water_presets,
  };
}

/** Favorites / a named view (created in the browser or the APK), in the saved order. */
export function pick<T extends Item>(items: T[], ids: string[]): T[] {
  const byId = new Map(items.map((d) => [d.id, d]));
  return ids.map((id) => byId.get(id)).filter((d): d is T => !!d);
}
export const GROUPS = ['lights', 'climate', 'water', 'power', 'media', 'mobility'];
type Item = { id: string; primary: { entity_id: string }; entries?: { entity_id: string }[] };

/** Commands this user sent to any entity of the device. */
export function uses(d: Item, usage: Record<string, number>) {
  const ids = new Set([d.primary.entity_id, ...(d.entries || []).map((e) => e.entity_id)]);
  let total = 0;
  ids.forEach((id) => { total += usage[id] || 0; });
  return total;
}

/** Items in the chosen order; unknown items keep their default order after the known ones. */
export function arrange<T extends Item>(items: T[], layout: Layout): T[] {
  if (layout.sort === 'default') return items;
  const rank = new Map(layout.order.map((id, i) => [id, i]));
  return items
    .map((d, i) => ({ d, place: rank.get(d.id) ?? layout.order.length + i, score: layout.sort === 'usage' ? uses(d, layout.usage) : 0 }))
    .sort((a, b) => b.score - a.score || a.place - b.place)
    .map((row) => row.d);
}

/** Moves one id to position `to` among the ids currently shown, keeping every other
    id (other rooms, other groups) where it was in the full order. */
export function move(order: string[], shown: string[], id: string, to: number): string[] {
  const visible = shown.filter((x) => x !== id);
  visible.splice(Math.max(0, Math.min(to, visible.length)), 0, id);
  const showing = new Set(shown);
  const base = [...order, ...shown.filter((x) => !order.includes(x))];
  let next = 0;
  return base.map((x) => (showing.has(x) ? visible[next++] : x));
}

/** Category groups in the user's order; new categories follow at the end. */
export function groupOrder(layout: Layout) {
  return [...layout.groups.filter((g) => GROUPS.includes(g)), ...GROUPS.filter((g) => !layout.groups.includes(g))];
}

export function moveGroup(layout: Layout, group: string, step: number): string[] {
  const groups = groupOrder(layout), from = groups.indexOf(group), to = from + step;
  if (from < 0 || to < 0 || to >= groups.length) return groups;
  groups.splice(from, 1);
  groups.splice(to, 0, group);
  return groups;
}

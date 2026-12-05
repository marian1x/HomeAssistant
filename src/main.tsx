import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Gauge,
  Settings,
  ExternalLink,
  House,
  Sun,
  Battery,
  Zap,
  Car,
  SlidersHorizontal,
  LayoutGrid,
  Workflow,
  ShieldCheck,
  ArrowUpRight,
  ArrowDownLeft,
  LogIn,
  LogOut,
  X,
  Search,
  Power,
  Thermometer,
  Lightbulb,
  Plug,
  ChevronRight,
  CirclePause,
  CircleStop,
  LockKeyhole,
  RefreshCw,
  History,
  Menu,
  Plus,
  CloudSun,
  Cable,
  WifiOff,
  Moon,
  UserRound,
  Volume2,
  Printer,
  Server,
  ShieldAlert,
  DoorOpen,
  PanelsTopLeft,
  Flame,
  Scale,
  Bot,
  Play,
  Pause,
  Wallet,
  Command,
  ArrowUpDown,
  Palette,
  Maximize2,
} from "lucide-react";
import HomeDashboard from "./HomeDashboard";
import Dialogs from "./Dialogs";
import { EMPTY, type Layout, arrange, move, resolvedPrefs } from "./arrange";
import { ArrangeBar, Sortable, useSortable } from "./ArrangeMode";
import {
  Snapshot,
  State,
  Device,
  bindings,
  value,
  number,
  format,
  valid,
  label,
  name,
  devices,
  helpers,
  houseFloors,
  houseRooms,
  inLocation,
  deviceReading,
  controllable,
  controlCategory,
} from "./model";
import Aurora from "./Aurora";
import { auroraMix } from "./aurora-mix";
import type { PaletteItem } from "./CommandPalette";
import { energyFlow } from "./energy-flow";
import { morph, reveal, useSpotlight } from "./motion";
import { Freshness, PageSkeleton, type PendingConfirm, makePending, norm } from "./ui";
import "./fonts.css";
import "./style.css";
import "./spatial.css";
import "./theme.css";
import "./nova.css";

const EnergyPolicy = lazy(() => import("./EnergyPolicy"));
const EnergyEconomics = lazy(() => import("./EnergyEconomics"));
const EnergyHistory = lazy(() => import("./EnergyHistory"));
const Tesla = lazy(() => import("./Tesla"));
const BatteryPanel = lazy(() => import("./Battery"));
const CommandPalette = lazy(() => import("./CommandPalette"));
const CustomizeStudio = lazy(() => import("./CustomizeStudio"));
const WallMode = lazy(() => import("./WallMode"));
const LocalUsers = lazy(() => import("./LocalUsers").then((m) => ({ default: m.LocalUsers })));
const PasswordChange = lazy(() => import("./LocalUsers").then((m) => ({ default: m.PasswordChange })));
const LOCAL_ROLES: Record<string, string> = {
  viewer: "Vizualizare",
  control: "Control dispozitive",
  configure: "Parametri și control",
};

const BASE = import.meta.env.BASE_URL;
// Pages are addressed by hash so reload, links and the phone back button keep the page.
const routes: Record<string, string> = {
  overview: "",
  energy: "energie",
  economics: "costuri",
  policy: "politica",
  tesla: "tesla",
  battery: "baterie",
  devices: "dispozitive",
  rules: "automatizari",
  audit: "jurnal",
  settings: "setari",
};
const tabFromHash = () => {
  const slug = decodeURIComponent(location.hash.slice(1));
  return Object.keys(routes).find((key) => slug && routes[key] === slug) || "overview";
};
const titles: Record<string, string> = {
  overview: "Privire de ansamblu",
  energy: "Energie",
  policy: "Politica Energie",
  tesla: "Tesla",
  battery: "Baterie",
  economics: "Costuri și prognoză",
  devices: "Dispozitive",
  rules: "Automatizări",
  audit: "Jurnal de comenzi",
  settings: "Acces și configurare",
};
const parts: Record<string, { name: string; sub: string; icon: any }> = {
  battery: {
    name: "Bateria casei",
    sub: "Easyway Energy / 16 kWh",
    icon: Battery,
  },
  solar: {
    name: "Producție solară",
    sub: "15 kWp / toate panourile",
    icon: Sun,
  },
  house: { name: "Consum casă", sub: "Citire din Deye", icon: House },
  inverter: {
    name: "Invertor hibrid",
    sub: "Deye SUN-20K / trifazat",
    icon: Zap,
  },
  grid: { name: "Rețeaua electrică", sub: "Import și export", icon: Cable },
  tesla: { name: "Tesla", sub: "Salavat T3", icon: Car },
};
function App() {
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem("casa-theme");
      if (saved === "dark" || saved === "light") return saved;
      return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    } catch { return "light"; }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("casa-theme", theme); } catch { /* Storage may be disabled. */ }
  }, [theme]);
  const [calmBg, setCalmBg] = useState(() => {
    try { return localStorage.getItem("casa-calm-bg") === "1"; } catch { return false; }
  });
  useEffect(() => {
    document.documentElement.dataset.calmBg = calmBg ? "1" : "0";
    try { localStorage.setItem("casa-calm-bg", calmBg ? "1" : "0"); } catch { /* Storage may be disabled. */ }
  }, [calmBg]);
  const [data, setData] = useState<Snapshot | null>(null),
    [tab, setTab] = useState(tabFromHash),
    [mode, setMode] = useState<"control" | "configure">("control"),
    [selected, setSelected] = useState("battery"),
    [mobile, setMobile] = useState(false),
    [period, setPeriod] = useState("day"),
    [resumeTick, setResumeTick] = useState(0);
  const [history, setHistory] = useState<any>(null),
    [historyLoading, setHistoryLoading] = useState(false),
    [chartError, setChartError] = useState(""),
    [loading, setLoading] = useState(true),
    [notice, setNotice] = useState(""),
    [pending, setPending] = useState(false),
    [dialog, setDialog] = useState<any>(null),
    [filter, setFilter] = useState(""),
    [quickQuery, setQuickQuery] = useState(""),
    [area, setArea] = useState("all"),
    [deviceFloor, setDeviceFloor] = useState("all"),
    [audit, setAudit] = useState<any[]>([]),
    [users, setUsers] = useState<any[]>([]),
    [palette, setPalette] = useState(false),
    [studio, setStudio] = useState(false),
    [wallMode, setWallMode] = useState(false),
    [layout, setLayout] = useState<Layout>(EMPTY),
    [arrangeInventory, setArrangeInventory] = useState(false),
    [updateAvailable, setUpdateAvailable] = useState(false);
  const initialBuild = useRef<string>("");
  const appliedStart = useRef<boolean>(false);
  const hiddenAt = useRef<number>(0);
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) hiddenAt.current = Date.now();
      else if (hiddenAt.current && Date.now() - hiddenAt.current > 120000) {
        hiddenAt.current = 0;
        setResumeTick((n) => n + 1);
        window.dispatchEvent(new Event("casa:resume"));
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  const userId = data?.user?.id || "";
  const layoutKey = "casa-layout:" + userId;
  const layoutTimer = React.useRef<number>(0);
  // Order is cached per account for an instant first paint; the server copy wins.
  useEffect(() => {
    if (!userId) return;
    try { const cached = localStorage.getItem(layoutKey); if (cached) setLayout({ ...EMPTY, ...JSON.parse(cached) }); } catch { /* storage off */ }
    fetch(BASE + "api/layout").then((r) => (r.ok ? r.json() : null)).then((saved) => saved && setLayout({ ...EMPTY, ...saved })).catch(() => {});
  }, [userId]);
  useEffect(() => { if (userId) try { localStorage.setItem(layoutKey, JSON.stringify(layout)); } catch { /* storage off */ } }, [layout, userId]);
  // The server pushes the saved layout in every snapshot: changes made in the APK (or another
  // tab) appear here at once. A local edit still waiting to be saved is not overwritten.
  const serverLayout = JSON.stringify(data?.layout || null);
  useEffect(() => {
    if (data?.layout && !layoutTimer.current) setLayout((now) => ({ ...now, ...data.layout }));
  }, [serverLayout]);
  const prefs = useMemo(() => resolvedPrefs(layout), [layout]);
  useEffect(() => {
    document.documentElement.dataset.accent = prefs.accent;
    document.documentElement.dataset.density = prefs.density;
    document.documentElement.dataset.surface = prefs.surface;
  }, [prefs.accent, prefs.density, prefs.surface]);
  useEffect(() => {
    if (appliedStart.current || !data || !layout.prefs?.start_page) return;
    appliedStart.current = true;
    if (!location.hash && prefs.start_page !== "overview" && routes[prefs.start_page] !== undefined) {
      go(prefs.start_page, true);
    }
  }, [data, layout.prefs?.start_page, prefs.start_page]);
  const refreshUsage = () => fetch(BASE + "api/layout").then((r) => (r.ok ? r.json() : null)).then((saved) => saved && setLayout((now) => ({ ...now, usage: saved.usage || {}, usage_days: saved.usage_days }))).catch(() => {});
  const changeLayout = (change: Partial<Layout>) => setLayout((now) => {
    const next = { ...now, ...change };
    clearTimeout(layoutTimer.current);
    layoutTimer.current = window.setTimeout(() => {
      layoutTimer.current = 0;
      post("layout", { sort: next.sort, order: next.order, groups: next.groups, favorites: next.favorites, views: next.views, ...(next.prefs ? { prefs: next.prefs } : {}) }).catch((e) => setNotice(e.message));
    }, 400);
    return next;
  });
  useSpotlight();
  // The theme opens as a circle from the pressed control (View Transitions, where available).
  const switchTheme = (next: string, origin: { clientX: number; clientY: number } | null) => {
    if (next === theme) return;
    reveal(origin, () => { document.documentElement.dataset.theme = next; setTheme(next); });
  };
  useEffect(() => {
    const quickPages = ["overview", "energy", "economics", "policy", "tesla", "devices"];
    const keys = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPalette((open) => !open);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (dialog || palette || studio || wallMode) return;
      const t = event.target as HTMLElement | null;
      if (t && (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || t.isContentEditable)) return;
      if (event.key === "/" && data) {
        event.preventDefault();
        setPalette(true);
      } else if (event.key >= "1" && event.key <= "6" && data) {
        const dest = quickPages[Number(event.key) - 1];
        if (dest) go(dest);
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [!!data, !!dialog, palette, studio, wallMode]);
  const role = data?.user?.role || "viewer";
  const canControl = !!data?.connected && role !== "viewer",
    canConfigure =
      !!data?.connected && role === "configure" && mode === "configure";
  const paused = data?.states[bindings.pause]?.state === "on";
  const adminMode = role === "configure" && mode === "configure";
  // Casa-only accounts can have the Parametri role (configure) but never HA administration.
  const localAccount = !!data?.user?.local;
  const haAdmin = data?.user?.admin ?? (role === "configure" && !localAccount);
  const roleName = localAccount ? LOCAL_ROLES[role] || "Vizualizare" : role === "configure" ? "Administrator" : role === "control" ? "User" : "Vizualizare";
  const go = (view: string, replace = false) => {
    if (view !== tab) morph(() => setTab(view)); else setTab(view);
    const url = routes[view] ? "#" + routes[view] : location.pathname + location.search;
    if (tabFromHash() !== view || (!routes[view] && location.hash))
      window.history[replace ? "replaceState" : "pushState"](null, "", url);
  };
  useEffect(() => {
    const sync = () => { morph(() => setTab(tabFromHash())); setMobile(false); };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [tab]);
  useEffect(() => {
    if (role !== "configure") {
      setMode("control");
      setUsers([]);
    }
    if ((role !== "configure" || !haAdmin) && tab === "audit") go("overview", true);
  }, [role, tab, haAdmin]);
  useEffect(() => {
    let source: EventSource | undefined;
    let alive = true;
    fetch(BASE + "api/session")
      .then(async (r) => {
        if (r.status === 401) return;
        if (!r.ok) throw Error("Conectarea la HA nu este disponibilă.");
        const initial = await r.json();
        if (!alive) return;
        if (initial.build) initialBuild.current = initial.build;
        setData(initial);
        let authProbe = 0;
        source = new EventSource(BASE + "api/events");
        source.onmessage = (e) => {
          if (!alive) return;
          if (authProbe) { clearTimeout(authProbe); authProbe = 0; }
          const packet = JSON.parse(e.data);
          if (packet.type === "delta")
            setData((previous) => {
              if (!previous) return previous;
              const states = { ...previous.states };
              for (const [id, state] of Object.entries(packet.states)) {
                if (state === null) delete states[id];
                else states[id] = state as State;
              }
              return {
                ...previous,
                states,
                connected: packet.connected,
                last_update: packet.last_update,
              };
            });
          else {
            if (packet.build && initialBuild.current && packet.build !== initialBuild.current)
              setUpdateAvailable(true);
            else if (packet.build && !initialBuild.current)
              initialBuild.current = packet.build;
            setData(packet);
          }
        };
        source.onerror = () => {
          if (!alive) return;
          setData((d) => (d ? { ...d, connected: false } : null));
          if (!authProbe) {
            authProbe = window.setTimeout(() => {
              authProbe = 0;
              fetch(BASE + "api/session").then((res) => {
                if (alive && res.status === 401) {
                  source?.close();
                  setData(null);
                  setNotice("Sesiunea a expirat. Conectează-te din nou.");
                }
              }).catch(() => {});
            }, 2000);
          }
        };
      })
      .catch((e) => setNotice(e.message))
      .finally(() => setLoading(false));
    return () => {
      alive = false;
      source?.close();
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!data) return;
    const control = new AbortController();
    // The previous chart stays visible, dimmed, until the new period arrives.
    setHistoryLoading(true);
    setChartError("");
    fetch(BASE + "api/history?period=" + period, { signal: control.signal })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw Error(body.error || "Istoricul nu este disponibil.");
        return body;
      })
      .then((body) => setHistory({ ...body, period: body.period || period }))
      .catch((e) => {
        if (e.name !== "AbortError") {
          setHistory(null);
          setChartError(e.message);
        }
      })
      .finally(() => {
        if (!control.signal.aborted) setHistoryLoading(false);
      });
    return () => control.abort();
  }, [period, !!data, resumeTick]);
  useEffect(() => {
    if (!data || role !== "configure" || mode !== "configure" || !haAdmin) return;
    if (tab === "audit")
      fetch(BASE + "api/audit")
        .then((r) => (r.ok ? r.json() : []))
        .then(setAudit);
    if (tab === "settings")
      fetch(BASE + "api/users")
        .then((r) => (r.ok ? r.json() : []))
        .then(setUsers);
  }, [tab, role, mode, !!data, haAdmin]);
  useEffect(() => {
    if (!dialog) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pending) setDialog(null);
    };
    window.addEventListener("keydown", close);
    const previous = document.activeElement as HTMLElement;
    const timer = setTimeout(
      () => {
        const modal = document.querySelector<HTMLElement>('[role="dialog"]');
        if (modal && !modal.contains(document.activeElement))
          modal.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), button:not(:disabled)')?.focus();
      },
      30,
    );
    return () => {
      window.removeEventListener("keydown", close);
      clearTimeout(timer);
      previous?.focus();
    };
  }, [!!dialog, pending]);
  async function post(path: string, body: any) {
    const r = await fetch(BASE + "api/" + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": data?.csrf || "",
      },
      body: JSON.stringify(body),
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.error || "Cererea a fost refuzată.");
    return result;
  }
  const navigate = (view: string, room?: string, floor?: string) => {
    go(view);
    setMobile(false);
    if (room !== undefined) { setArea(room); setFilter(""); }
    if (floor !== undefined) setDeviceFloor(floor);
  };
  const s = (key: string) => data?.states[(data?.bindings || bindings)[key]];
  const ask = (entity_id: string, action: string, v: any, title: string) =>
    setDialog({ kind: "command", entity_id, action, value: v, title });
  // Owner decision 2026-11-10: lights act on the first press, without a confirmation
  // dialog. Climate, boiler, sockets and everything else still ask. The switch moves only
  // when HA reports the new state (no optimistic state); the server checks role and limits.
  const [sending, setSending] = useState<Record<string, true>>({});
  const [awaiting, setAwaiting] = useState<Record<string, PendingConfirm>>({});
  const track = (entity_id: string, action: string, v?: any) => {
    const item = makePending(entity_id, name(data?.states[entity_id]), action, v);
    if (!item) return;
    if (item.match(data?.states[entity_id])) return;
    setAwaiting((now) => ({ ...now, [entity_id]: item }));
  };
  useEffect(() => {
    const entries = Object.values(awaiting);
    if (!entries.length) return;
    const confirmed: PendingConfirm[] = [];
    for (const item of entries) {
      if (item.match(data?.states[item.entity_id])) confirmed.push(item);
    }
    if (confirmed.length) {
      setAwaiting((now) => {
        const next = { ...now };
        for (const item of confirmed) delete next[item.entity_id];
        return next;
      });
      const last = confirmed[confirmed.length - 1];
      setNotice(`Confirmat de aparat: ${last.deviceName} → ${last.summary}.`);
    }
  }, [data?.states, awaiting]);
  useEffect(() => {
    const entries = Object.values(awaiting);
    if (!entries.length) return;
    const timer = setInterval(() => {
      const expired = entries.filter((item) => Date.now() - item.sentAt >= 45000);
      if (!expired.length) return;
      setAwaiting((now) => {
        const next = { ...now };
        for (const item of expired) delete next[item.entity_id];
        return next;
      });
      const last = expired[expired.length - 1];
      setNotice(`${last.deviceName}: comanda (${last.summary}) a fost trimisă la HA, dar aparatul nu a confirmat încă noua stare.`);
    }, 3000);
    return () => clearInterval(timer);
  }, [awaiting]);
  const isLight = (entity_id: string) => entity_id.startsWith("light.") || allDevices.some((d) => d.primary.entity_id === entity_id && controlCategory(d) === "lights");
  async function send(entity_id: string, action: string, v?: any) {
    if (sending[entity_id]) return;
    setSending((now) => ({ ...now, [entity_id]: true }));
    try {
      await post("command", { entity_id, action, ...(v !== undefined ? { value: v } : {}) });
      track(entity_id, action, v);
      try { navigator.vibrate?.(12); } catch { /* no haptics */ }
    } catch (e: any) {
      setNotice(e.message);
    } finally {
      setSending((now) => { const next = { ...now }; delete next[entity_id]; return next; });
    }
  }
  async function confirm() {
    setPending(true);
    try {
      await post("command", {
        entity_id: dialog.entity_id,
        action: dialog.action,
        ...(dialog.value !== undefined ? { value: dialog.value } : {}),
      });
      track(dialog.entity_id, dialog.action, dialog.value);
      setNotice(
        "Comandă trimisă la HA. Aștept confirmarea aparatului…",
      );
      setDialog(null);
    } catch (e: any) {
      setNotice(e.message);
    } finally {
      setPending(false);
    }
  }
  const entityControl = (state: State) => {
    const domain = state.entity_id.split(".")[0],
      unavailable = !canControl || !valid(state) || pending;
    if (["switch", "light", "fan"].includes(domain))
      return (
        <button
          className={"toggle" + (sending[state.entity_id] ? " busy" : "")}
          role="switch"
          aria-label={name(state)}
          aria-checked={state.state === "on"}
          aria-busy={!!sending[state.entity_id]}
          disabled={unavailable}
          onClick={() =>
            isLight(state.entity_id) ? send(state.entity_id, state.state === "on" ? "turn_off" : "turn_on") : ask(
              state.entity_id,
              state.state === "on" ? "turn_off" : "turn_on",
              undefined,
              `${state.state === "on" ? "Oprești" : "Pornești"} ${name(state)}?`,
            )
          }
        />
      );
    if (["climate", "water_heater"].includes(domain))
      return (
        <span className="inline-controls">
        {state.entity_id === "water_heater.boiler" && data?.states["switch.boiler_ariston_power"] && entityControl(data.states["switch.boiler_ariston_power"])}
        <button
          className="icon-button"
          title="Temperatură"
          aria-label={"Temperatură " + name(state)}
          disabled={
            unavailable ||
            ["climate.heat", "climate.bedroom_heat"].includes(state.entity_id)
          }
          onClick={() =>
            setDialog({
              kind: "temperature",
              entity: state,
              value:
                state.attributes.temperature ||
                state.attributes.current_temperature,
              title: name(state),
            })
          }
        >
          <SlidersHorizontal size={18} />
        </button>
        </span>
      );
    if (domain === "media_player") {
      const features = Number(state.attributes.supported_features || 0), playing = state.state === "playing", off = state.state === "off";
      return <span className="inline-controls">
        {(features & (off ? 128 : 256)) !== 0 && <button className="icon-button" title={off ? "Pornește media" : "Oprește media"} aria-label={(off ? "Pornește " : "Oprește ") + name(state)} disabled={unavailable} onClick={() => ask(state.entity_id, off ? "turn_on" : "turn_off", undefined, `${off ? "Pornești" : "Oprești"} ${name(state)}?`)}><Power size={17}/></button>}
        {(features & (playing ? 1 : 16384)) !== 0 && <button className="icon-button" title={playing ? "Pauză" : "Redare"} aria-label={(playing ? "Pauză " : "Redare ") + name(state)} disabled={unavailable} onClick={() => ask(state.entity_id, playing ? "media_pause" : "media_play", undefined, `${playing ? "Pui pe pauză" : "Reiei redarea pe"} ${name(state)}?`)}>{playing ? <Pause size={17}/> : <Play size={17}/>}</button>}
        {(features & 4) !== 0 && <button className="icon-button" title="Volum" aria-label={"Volum " + name(state)} disabled={unavailable} onClick={() => setDialog({kind:"volume",entity:state,value:Math.round(Math.max(0, Math.min(1, Number(state.attributes.volume_level) || 0)) * 100),title:name(state)})}><Volume2 size={17}/></button>}
      </span>;
    }
    return null;
  };
  const stats = (energy = false) => (
    <div className="metrics">
      {(energy
        ? [
            ["solarToday", "Solar astăzi", Sun, "kWh", "solar"],
            ["loadToday", "Consum astăzi", House, "kWh", "load"],
            ["forecast", "Prognoză mâine", CloudSun, "kWh", "battery"],
            ["soc", "Nivel baterie", Battery, "%", "battery"],
          ]
        : [
            ["solar", "Producție solară", Sun, "kW", "solar"],
            ["load", "Consum casă", House, "kW", "load"],
            ["soc", "Baterie", Battery, "%", "battery"],
            ["import", "Import rețea", ArrowDownLeft, "kW", "grid"],
          ]
      ).map(([key, title, Icon, u, color]: any) => (
        <button
          key={key}
          className={"metric " + color}
          onClick={() =>
            setSelected(
              key === "soc"
                ? "battery"
                : key === "import"
                  ? "grid"
                  : key === "load"
                    ? "house"
                    : "solar",
            )
          }
        >
          <span className="metric-label">
            <Icon size={17} />
            {title}
          </span>
          <strong>
            {format(value(data, key))}
            <small>{u}</small>
          </strong>
          <span className="metric-detail">
            {key === "soc"
              ? `${format(value(data, "discharge"))} kW descărcare`
              : key === "import"
                ? `${format(value(data, "export"))} kW export`
                : key === "solar"
                  ? `${format(value(data, "solarToday"))} kWh astăzi`
                  : key === "load"
                    ? `${format(value(data, "loadToday"))} kWh astăzi`
                    : "Home Assistant"}
          </span>
        </button>
      ))}
    </div>
  );
  const field = (id: string) => {
    const state = data?.states[id];
    return (
      <div key={id} className="setting-row">
        <div>
          <span>{helpers[id] || name(state)}</span>
          <small>{state ? label(state) : "Fără date"}</small>
        </div>
        <button
          className="icon-button"
          title={"Modifică " + (helpers[id] || name(state))}
          aria-label={"Modifică " + (helpers[id] || name(state))}
          disabled={!canConfigure || !valid(state)}
          onClick={() =>
            setDialog({
              kind: "parameter",
              entity: state,
              value: state!.state,
              title: helpers[id] || name(state),
            })
          }
        >
          <SlidersHorizontal size={17} />
        </button>
      </div>
    );
  };
  function inspector() {
    const part = parts[selected] || parts.battery,
      Icon = part.icon;
    const rows =
      selected === "battery"
        ? [
            ["soc", "Nivel încărcare", "%"],
            ["batteryTemp", "Temperatură", "°C"],
            ["charge", "Putere încărcare", "kW"],
            ["discharge", "Putere descărcare", "kW"],
            ["limit", "Limită recomandată", "kW"],
            ["reserve", "Rezervă recomandată", "%"],
          ]
        : selected === "grid"
          ? [
              ["import", "Din rețea", "kW"],
              ["export", "Injecție", "kW"],
            ]
          : selected === "solar"
            ? [
                ["solar", "Producție totală", "kW"],
                ["solarToday", "Produs astăzi", "kWh"],
                ["forecast", "Prognoză mâine", "kWh"],
              ]
            : selected === "tesla"
              ? [["tesla", "Putere încărcare", "kW"]]
              : [
                  ["load", "Consum casă", "kW"],
                  ["solar", "Producție totală", "kW"],
                  ["import", "Din rețea", "kW"],
                ];
    return (
      <aside className="inspector">
        <div className="inspector-title">
          <span className="object-icon">
            <Icon size={25} />
          </span>
          <span>
            <h2>{part.name}</h2>
            <small>{part.sub}</small>
          </span>
        </div>
        <div className={"status-label " + (data?.connected ? "good" : "muted")}>
          <span className="status-dot" />
          {data?.connected
            ? "Conexiune HA activă"
            : data
              ? "HA deconectat"
              : "Autentificare necesară"}
        </div>
        {selected === "battery" && (
          <div className="battery-readout">
            <strong>
              {format(value(data, "soc"), 0)}
              <small>%</small>
            </strong>
            <div className="charge-bar">
              <span
                style={{
                  width:
                    Math.max(0, Math.min(100, value(data, "soc") || 0)) + "%",
                }}
              />
            </div>
          </div>
        )}
        <dl className="readouts">
          {rows.map(([key, title, u]) => (
            <div key={key}>
              <dt>{title}</dt>
              <dd>
                {format(value(data, key))}
                <small>{u}</small>
              </dd>
            </div>
          ))}
        </dl>
        {selected === "battery" && (
          <>
            <div className="section-title">
              <h3>Politica bateriei</h3>
              <ShieldCheck size={16} />
            </div>
            <div className="policy-status">
              <span className="status-dot" />
              {paused
                ? "Automatizări în pauză"
                : s("manager")?.state === "on"
                  ? "Management automat"
                  : "Control manual"}
            </div>
            {[
              "input_number.deye_battery_min_soc",
              "input_number.deye_battery_max_discharge_kw",
            ].map(field)}
            <button
              className="text-button"
              onClick={() => navigate("settings")}
            >
              Toate setările <ArrowUpRight size={16} />
            </button>
          </>
        )}
        {selected === "solar" && (
          <div className="technical-note">
            15 kWp instalați<span>9 kWp SV / 6 kWp NE</span>
            <span>Înclinație estimată: 30°</span>
          </div>
        )}
        {selected === "grid" && (
          <div className="technical-note">
            Tarife actuale<span>Import: {format(number(data?.states['sensor.home_energy_import_price']),2)} lei/kWh</span>
            <span>Export: {format(number(data?.states['sensor.home_energy_export_price']),2)} lei/kWh</span>
          </div>
        )}
        {selected === "tesla" && (
          <button className="text-button" onClick={() => navigate("devices")}>
            Dispozitive Tesla <ChevronRight size={16} />
          </button>
        )}
      </aside>
    );
  }
  const chart = () => (
    <Suspense fallback={<PageSkeleton label="Se încarcă istoricul energetic..." rows={2} />}>
      <EnergyHistory
        authenticated={!!data}
        history={history}
        loading={historyLoading}
        error={chartError}
        period={period}
        onPeriod={setPeriod}
      />
    </Suspense>
  );
  const allDevices = useMemo(() => devices(data), [data]);
  const filterNorm = norm(filter);
  const shown = useMemo(
    () =>
      allDevices.filter(
        (d) =>
          inLocation(d, deviceFloor, area) &&
          (!filterNorm || norm(`${d.name} ${d.manufacturer} ${d.floor} ${d.area}`).includes(filterNorm)),
      ),
    [allDevices, deviceFloor, area, filterNorm],
  );
  const bgMix = useMemo(() => auroraMix(energyFlow(data, allDevices)), [data, allDevices]);
  const inventorySorter = useSortable((ids, id, to) => changeLayout({ sort: "manual", order: move(layout.sort === "manual" ? layout.order : arrange(allDevices, layout).map((d) => d.id), ids, id, to) }));
  const usesOf = (d: Device) => Object.entries(layout.usage).reduce((n, [entity, count]) => n + (d.primary.entity_id === entity || d.entries.some((e) => e.entity_id === entity) ? count : 0), 0);
  const loginButton = (
    <div className="login-choices">
      <a className="button primary" href={BASE + "auth/login"}>
        <LogIn size={17} />
        Conectare cu Home Assistant
      </a>
      <button className="button" onClick={() => setDialog({ kind: "local-login", title: "Conectare cu cont Casa" })}>
        <UserRound size={17} />
        Cont Casa
      </button>
    </div>
  );
  function deviceCard(d: Device) {
    const p = d.primary,
      dom = p.entity_id.split(".")[0],
      Icon = ({light: Lightbulb, climate: Thermometer, water_heater: Flame, media_player: Volume2, printer: Printer, nas: Server, vacuum: Bot, alarm_control_panel: ShieldAlert, door: DoorOpen, window: PanelsTopLeft, smoke: Flame, weight: Scale, car: Car, charger: Cable, energy: Zap, battery: Battery} as Record<string, any>)[d.kind] || Plug;
    const corrected =
      p.entity_id === "climate.bedroom_heat"
        ? data?.states["sensor.hvac_upstairs_temperature"]
        : p.entity_id === "climate.heat"
          ? data?.states["sensor.hvac_downstairs_temperature"]
          : undefined;
    return (
      <article
        className={"device-card " + (d.pending ? "pending-device" : !valid(p) ? "unavailable" : ((d.kind === "smoke" && p.state === "on") || p.state === "triggered") ? "device-alert" : "")}
        key={d.id}
      >
        <div className="device-top">
          <span
            className={
              "device-icon " +
              (p.state === "on" || p.attributes.hvac_action === "heating"
                ? "active"
                : "")
            }
          >
            <Icon size={23} />
          </span>
          <small>{d.floor}<br/>{d.area}</small>
        </div>
        <h3>{d.name}</h3>
        <span className="device-description">{d.manufacturer || dom}</span>
        {d.note && <span className="device-note">{d.note}</span>}
        {d.ratedPower !== undefined && <span className="device-note">Putere nominală: {format(d.ratedPower)} kW</span>}
        {d.id === "boiler" && <dl className="device-live-details"><div><dt>Rezistență</dt><dd>{data?.states["binary_sensor.boiler_ariston_is_heating"]?.state === "on" ? "Încălzește" : data?.states["binary_sensor.boiler_ariston_is_heating"]?.state === "off" ? "În repaus" : "Fără date"}</dd></div><div><dt>Consum estimat</dt><dd>{format(value(data, "boiler"))} kW</dd></div><div><dt>Temperatură țintă</dt><dd>{p.attributes.temperature ?? "--"} °C</dd></div></dl>}
        <div className="device-bottom">
          <span>
            <i className={"status-dot " + (!valid(p) ? "offline" : "")} />
            {d.pending ? deviceReading(d) : corrected
              ? label(corrected)
              : p.attributes.current_temperature !== undefined
                ? `${format(number({ state: String(p.attributes.current_temperature), entity_id: "", attributes: {} }))} °C`
                : deviceReading(d)}
          </span>
          {!d.pending && entityControl(p)}
        </div>
        {awaiting[p.entity_id] && (
          <p className="pending-confirm" role="status">
            Aștept confirmarea aparatului ({awaiting[p.entity_id].summary})…
          </p>
        )}
      </article>
    );
  }
  function rules() {
    const rules = Object.values(data?.states || {}).filter(
      (s) =>
        s.entity_id.startsWith("automation.") &&
        s.entity_id !== "automation.ha_global_automation_killswitch_controller",
    );
    return (
      <section className="page-section">
        <div className="section-top">
          <div>
            <span className="eyebrow">HOME ASSISTANT</span>
            <h2>Regulile casei</h2>
          </div>
          {canConfigure && (
            <button
              className="button primary"
              onClick={() =>
                setDialog({
                  kind: "rule",
                  title: "Regulă nouă",
                  form: {
                    name: "",
                    trigger: "time",
                    at: "18:00",
                    event: "sunset",
                    offset: 15,
                    entity_id: "",
                    action: "turn_on",
                    value: 0,
                    source: "",
                    threshold: 2,
                    comparator: "above",
                    hold: 60,
                  },
                })
              }
            >
              <Plus size={17} />
              Regulă nouă
            </button>
          )}
        </div>
        {!data ? (
          <div className="empty-state">
            <LockKeyhole />
            {loginButton}
          </div>
        ) : (
          <div className="rule-list">
            {rules.map((r) => (
              <div className="rule-row" key={r.entity_id}>
                <span
                  className={"rule-icon " + (r.state === "on" ? "active" : "")}
                >
                  <Workflow size={19} />
                </span>
                <div>
                  <strong>{name(r)}</strong>
                  <small>
                    {r.attributes.last_triggered
                      ? "Ultima execuție: " +
                        new Date(r.attributes.last_triggered).toLocaleString(
                          "ro-RO",
                          { timeZone: "Europe/Bucharest" },
                        )
                      : "Fără execuții înregistrate"}
                  </small>
                </div>
                <button
                  className="toggle"
                  role="switch"
                  aria-label={name(r)}
                  aria-checked={r.state === "on"}
                  disabled={!canConfigure || pending}
                  onClick={() =>
                    ask(
                      r.entity_id,
                      r.state === "on" ? "turn_off" : "turn_on",
                      undefined,
                      `${r.state === "on" ? "Oprești" : "Activezi"} ${name(r)}?`,
                    )
                  }
                />
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }
  // Pages, devices and actions offered by the command palette (Ctrl/Cmd+K).
  const paletteItems = (): PaletteItem[] => [
    ...([["overview", "Acasă", House], ["energy", "Energie", Zap], ["economics", "Costuri și prognoză", Wallet], ["policy", "Politica Energie", Gauge], ["tesla", "Tesla", Car], ["battery", "Baterie", Battery],
      ["devices", "Dispozitive", LayoutGrid], ["rules", "Automatizări", Workflow], ["settings", "Setări", Settings],
      ...(adminMode && haAdmin ? [["audit", "Jurnal", History]] : [])] as any[]).map(([key, title, icon]) => (
      { id: "page-" + key, group: "Pagini", title, icon, always: true, run: () => navigate(key) })),
    { id: "studio", group: "Acțiuni", title: "Personalizează interfața", hint: "accent, densitate, dashboard", icon: Palette,
      keywords: "studio culori tema widget dock layout custom", always: true, run: () => setStudio(true) },
    { id: "wall-mode", group: "Acțiuni", title: "Mod Tabletă (ecran complet)", hint: "ceas, puteri, favorite", icon: Maximize2,
      keywords: "wall kiosk tableta perete ecran complet", always: true, run: () => setWallMode(true) },
    { id: "theme", group: "Acțiuni", title: theme === "dark" ? "Aspect luminos" : "Aspect întunecat", icon: theme === "dark" ? Sun : Moon,
      keywords: "tema dark light noapte zi culori", always: true, run: () => switchTheme(theme === "dark" ? "light" : "dark", null) },
    { id: "calm-bg", group: "Acțiuni", title: calmBg ? "Activează fundalul animat" : "Fundal static (economie baterie)", icon: RefreshCw,
      keywords: "aurora animatie gpu baterie performanta static", always: true, run: () => setCalmBg((v) => !v) },
    ...(role === "configure" ? [{ id: "mode", group: "Acțiuni", title: adminMode ? "Revino la modul User" : "Activează modul Admin", icon: ShieldCheck,
      keywords: "administrare configurare", always: true, run: () => { setMode(adminMode ? "control" : "configure"); if (tab === "audit") go("overview", true); } }] : []),
    ...(data?.profiles || []).map((p): PaletteItem => ({
      id: "profile-" + p.id, group: "Profile Energie", title: p.name, hint: data?.active_profile?.id === p.id ? "activ acum" : "Politica Energie",
      icon: Gauge, keywords: "profil energie politica", run: () => navigate("policy"),
    })),
    ...allDevices.filter(controllable).flatMap((d): PaletteItem[] => {
      const state = d.primary, domain = state.entity_id.split(".")[0], on = state.state === "on";
      const placed = !!d.area && d.area !== "Fără cameră" && d.area !== "Fara camera", place = placed ? d.floor + " / " + d.area : "Fără cameră";
      const show: PaletteItem = { id: "device-" + d.id, group: "Dispozitive", title: d.name, hint: place + " · " + deviceReading(d), icon: ({ lights: Lightbulb, climate: Thermometer, water: Flame, media: Volume2, mobility: Car } as Record<string, any>)[controlCategory(d)] || Plug,
        keywords: d.manufacturer, run: () => navigate("overview", placed ? d.area : "all", placed ? d.floor : "all") };
      // Same behaviour as the switch on the page: lights act directly, the rest ask.
      return ["switch", "light", "fan"].includes(domain) && canControl && valid(state) && !pending
        ? [show, { id: "command-" + d.id, group: "Comenzi", title: (on ? "Oprește " : "Pornește ") + d.name, hint: isLight(state.entity_id) ? "direct" : "cere confirmare", icon: Power,
            run: () => isLight(state.entity_id) ? send(state.entity_id, on ? "turn_off" : "turn_on") : ask(state.entity_id, on ? "turn_off" : "turn_on", undefined, (on ? "Oprești " : "Pornești ") + d.name + "?") }]
        : [show];
    }),
  ];
  return (
    <>
    <Aurora mix={bgMix} dark={theme === "dark"} calmBg={calmBg} />
    <div className="app-shell">
      <aside className={"sidebar " + (mobile ? "open" : "")}>
        <a href={BASE} className="brand">
          <span>
            <House size={24} />
          </span>
          <div>
            CASA SALAVAT<small>HOME CONTROL</small>
          </div>
        </a>
        <span className="nav-caption">SPAȚIUL TĂU</span>
        <nav>
          {[
            ["overview", "Acasă", "Acasă", House],
            ["energy", "Energie", "Energie", Zap],
            ["economics", "Costuri și prognoză", "Costuri", Wallet],
            ["policy", "Politica Energie", "Politica", Gauge],
            ["tesla", "Tesla", "Tesla", Car],
            ["devices", "Dispozitive", "Dispozitive", LayoutGrid],
            ["rules", "Automatizări", "Reguli", Workflow],
            ...(adminMode && haAdmin ? [["audit", "Jurnal", "Jurnal", History]] : []),
          ].map(([key, title, short, Icon]: any) => (
            <button
              key={key}
              title={title}
              aria-label={title}
              aria-current={tab === key ? "page" : undefined}
              className={tab === key ? "active" : ""}
              onClick={() => navigate(key)}
            >
              <Icon size={20} />
              <span className="nav-short" aria-hidden="true">{short}</span>
              <span className="nav-label">{title}</span>
              {tab === key && <span className="nav-mark" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button
            title="Setări"
            aria-label="Setări"
            aria-current={tab === "settings" ? "page" : undefined}
            className={
              "sidebar-setting " + (tab === "settings" ? "active" : "")
            }
            onClick={() => navigate("settings")}
          >
            <Settings size={20} />
            <span className="nav-short" aria-hidden="true">Setări</span>
            <span className="nav-label">Setări</span>
          </button>
          {!localAccount && <a
            className="ha-link"
            title="Home Assistant (fereastră nouă)"
            aria-label="Home Assistant"
            href="/home-assistant/"
            target="_blank"
            rel="noreferrer"
          >
            <span className="ha-symbol">
              <ExternalLink size={18} />
            </span>
            <span className="nav-short" aria-hidden="true">HA</span>
            <span className="nav-label">Home Assistant</span>
            <ArrowUpRight size={15} />
          </a>}
          <div className="account">
            <span className="avatar">
              {data?.user.name?.slice(0, 1) || "S"}
            </span>
            <span>
              <strong>{data?.user.name || "Casa Salavat"}</strong>
              <small>{roleName}</small>
            </span>
            {data ? (
              <button
                className="icon-button"
                title="Deconectare"
                aria-label="Deconectare"
                onClick={async () => {
                  try {
                    await post("logout", {});
                    location.reload();
                  } catch (e: any) {
                    setNotice(e.message);
                  }
                }}
              >
                <LogOut size={17} />
              </button>
            ) : (
              <a
                className="icon-button"
                title="Conectare"
                href={BASE + "auth/login"}
              >
                <LogIn size={17} />
              </a>
            )}
          </div>
        </div>
      </aside>
      {mobile && (
        <button
          className="sidebar-shade"
          aria-label="Închide meniul"
          onClick={() => setMobile(false)}
        />
      )}
      <main>
        <header className="topbar">
          <div className="page-identity">
            <button
              className="icon-button mobile-menu"
              aria-label="Meniu"
              onClick={() => setMobile(true)}
            >
              <Menu size={21} />
            </button>
            <span className="breadcrumb">
              Casa Salavat <ChevronRight size={13} />
            </span>
            <strong>{titles[tab]}</strong>
          </div>
          <form className="quick-search" onSubmit={event => { event.preventDefault(); setFilter(quickQuery.trim()); setArea("all"); setDeviceFloor("all"); navigate("devices"); }}>
            <Search size={15}/><input type="search" aria-label="Căutare rapidă" placeholder="Caută un dispozitiv..." value={quickQuery} disabled={!data} onChange={event => setQuickQuery(event.target.value)}/><button type="submit" title="Caută" aria-label="Caută" disabled={!data}><ArrowUpRight size={15}/></button>
          </form>
          <div className="top-tools">
            <button className="palette-trigger" title="Comenzi rapide (Ctrl+K sau /)" aria-label="Comenzi rapide" aria-haspopup="dialog" disabled={!data} onClick={() => setPalette(true)}>
              <Command size={15}/><kbd>K</kbd>
            </button>
            <button className="icon-button studio-trigger" title="Personalizează interfața" aria-label="Personalizează interfața" aria-haspopup="dialog" disabled={!data} onClick={() => setStudio(true)}>
              <Palette size={16}/>
            </button>
            <div className="theme-toggle" role="group" aria-label="Aspect">
              <button title="Aspect luminos" aria-label="Aspect luminos" aria-pressed={theme === "light"} onClick={(event) => switchTheme("light", event)}><Sun size={15}/></button>
              <button title="Aspect întunecat" aria-label="Aspect întunecat" aria-pressed={theme === "dark"} onClick={(event) => switchTheme("dark", event)}><Moon size={15}/></button>
            </div>
            <Freshness connected={!!data?.connected} loading={loading} hasData={!!data} lastUpdate={data?.last_update} />
            {role === "configure" && (
              <button
                className={
                  "button mode-button " +
                  (mode === "configure" ? "selected" : "")
                }
                aria-pressed={mode === "configure"}
                aria-label={adminMode ? "Revino la modul User" : "Activează modul Admin"}
                title={adminMode ? "Revino la modul User" : "Activează modul Admin"}
                onClick={() => {
                  setMode(adminMode ? "control" : "configure");
                  if (tab === "audit") go("overview", true);
                }}
              >
                {adminMode ? <ShieldCheck size={16}/> : <UserRound size={16}/>}
                <span>{adminMode ? "Admin" : "User"}</span>
              </button>
            )}
            {data && role !== "configure" && <span className="access-chip"><UserRound size={14}/><span>{localAccount ? roleName : role === "control" ? "User" : "Vizualizare"}</span></span>}
            <button
              className={"pause-button " + (paused ? "paused" : "")}
              title={
                paused
                  ? "Dezactivează pauza globală"
                  : "Oprește toate automatizările"
              }
              aria-label={
                paused
                  ? "Dezactivează pauza globală"
                  : "Oprește toate automatizările"
              }
              disabled={!canControl || (paused && !canConfigure)}
              onClick={() =>
                ask(
                  bindings.pause,
                  paused ? "turn_off" : "turn_on",
                  undefined,
                  paused
                    ? "Dezactivezi pauza globală?"
                    : "Oprești toate automatizările?",
                )
              }
            >
              {paused ? <CirclePause size={19} /> : <CircleStop size={19} />}
              <span>{paused ? "În pauză" : "Oprire globală"}</span>
            </button>
          </div>
        </header>
        {!data && !loading && (
          <div className="auth-band">
            <LockKeyhole size={18} />
            <span>Conectează-te pentru starea și controlul casei.</span>
            {loginButton}
          </div>
        )}
        {updateAvailable && (
          <div className="auth-band update-band" role="status">
            <RefreshCw size={18} />
            <span>Este disponibilă o versiune nouă a aplicației.</span>
            <button className="button primary" onClick={() => location.reload()}>Reîncarcă</button>
          </div>
        )}
        {data && !data.connected && (
          <div className="offline-band">
            <WifiOff size={18} />
            Conexiunea cu HA este întreruptă. Comenzile sunt blocate.
          </div>
        )}
        {data && data.connected && (paused || data.states["sensor.home_energy_policy_status"]?.attributes.last_error || data.states["sensor.home_energy_policy_status"]?.state === "Eroare, control suspendat") && (
          <div className="offline-band alert-band" role="status">
            <ShieldAlert size={18} />
            <span>
              {paused
                ? "Pauza globală a automatizărilor este activă. Controlul manual rămâne disponibil."
                : "Politica Energie raportează o eroare: " + (data.states["sensor.home_energy_policy_status"]?.attributes.last_error || "control suspendat") + "."}
            </span>
            {tab !== "policy" && <button className="text-button" onClick={() => navigate("policy")}>Deschide Politica</button>}
          </div>
        )}
        {tab === "overview" ? (
          <HomeDashboard data={data} devices={allDevices} history={history}
            room={area} floor={deviceFloor} onLocation={(floor,room)=>{setDeviceFloor(floor);setArea(room);}}
            canControl={canControl && !pending} canConfigure={canConfigure} control={entityControl}
            temperature={(entity, target) => setDialog({kind: "temperature", entity, value: target, title: name(entity)})}
            brightness={(entity, percent) => send(entity.entity_id, "set_brightness", percent)}
            groupTurnOff={(entities, scopeLabel) => setDialog({ kind: "group_off", entities, title: "Oprești luminile din " + scopeLabel + "?" })}
            navigate={navigate} layout={layout} onLayout={changeLayout} onArrange={refreshUsage}
            onCustomize={() => setStudio(true)} onNotify={setNotice} awaiting={awaiting} historySlot={chart()}/>
        ) : tab === "tesla" ? (
          <Suspense fallback={<PageSkeleton label="Se încarcă datele Tesla..." rows={3} />}>
            <Tesla data={data} />
          </Suspense>
        ) : tab === "battery" ? (
          <Suspense fallback={<PageSkeleton label="Se încarcă panoul bateriei..." rows={3} />}>
            <BatteryPanel data={data} />
          </Suspense>
        ) : tab === "energy" ? (
          <>
            {stats(true)}
            <div className="energy-workspace">
              <section className="scene-section">
                <div className="scene-heading">
                  <div>
                    <span className="eyebrow">ENERGIE / STOCARE / CONSUM</span>
                    <h1>Fluxuri energetice</h1>
                  </div>
                  <button className="button" onClick={() => navigate('economics')}><Wallet size={16}/>Costuri și prognoză</button>
                </div>
                <div className="energy-instruments">
                  {[
                    ["solar", "solar", "Panouri", Sun, "kW", `${format(value(data, "solarToday"))} kWh astăzi`],
                    ["house", "load", "Casă", House, "kW", `${format(value(data, "loadToday"))} kWh astăzi`],
                    ["battery", "soc", "Baterie", Battery, "%", (value(data, "charge") || 0) > 0.03 ? `Încărcare ${format(value(data, "charge"), 2)} kW` : (value(data, "discharge") || 0) > 0.03 ? `Descărcare ${format(value(data, "discharge"), 2)} kW` : value(data, "charge") === null && value(data, "discharge") === null ? "Fără citire" : "În repaus"],
                    ["grid", "import", "Import", Cable, "kW", `Export ${format(value(data, "export"), 2)} kW`],
                    ["tesla", "tesla", "Tesla", Car, "kW", "Putere încărcare"],
                  ].map(([id, key, title, Icon, unit, detail]: any) => (
                    <button key={id} className={"energy-instrument " + id + (selected === id ? " selected" : "")} onClick={() => id === "battery" ? navigate("battery") : setSelected(id)} aria-pressed={selected === id}>
                      <span className="instrument-icon"><Icon size={24} /></span>
                      <span className="instrument-name">{title}</span>
                      <strong>{format(value(data, key))}<small> {unit}</small></strong>
                      <small className="instrument-detail">{detail}</small>
                      {id === "battery" && <span className="instrument-meter" aria-hidden="true"><i style={{ width: Math.max(0, Math.min(100, value(data, "soc") || 0)) + "%" }} /></span>}
                    </button>
                  ))}
                </div>
              </section>
              {inspector()}
            </div>
            {chart()}
          </>
        ) : tab === "devices" ? (
          <section className="page-section">
            <div className="section-top">
              <div>
                <span className="eyebrow">{allDevices.filter(d => !d.pending).length} INTEGRATE / {allDevices.filter(d => d.pending && !d.external).length} DE INTEGRAT</span>
                <h1>Dispozitivele casei</h1>
              </div>
              <div className="device-filters">
                <label className="search">
                  <Search size={17} />
                  <input
                    type="search"
                    aria-label="Caută dispozitive"
                    placeholder="Caută dispozitive"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  />
                </label>
                {data && <button className={"button arrange-toggle" + (arrangeInventory ? " selected" : "")} aria-pressed={arrangeInventory} onClick={() => { if (!arrangeInventory) refreshUsage(); setArrangeInventory(!arrangeInventory); }}><ArrowUpDown size={16} />Aranjează</button>}
                <select
                  aria-label="Cameră"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                >
                  <option value="all">Toate camerele</option>
                  {[...new Set([...houseRooms(data, deviceFloor), ...allDevices.filter(d => deviceFloor === "all" || d.floor === deviceFloor).map((d) => d.area)])]
                    .sort()
                    .map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                </select>
              </div>
            </div>
            {data && <div className="floor-tabs device-floor-tabs" role="tablist" aria-label="Nivel dispozitive">{["all", ...houseFloors(data), ...(allDevices.some(d => d.floor === "Neatribuite") ? ["Neatribuite"] : [])].map(f => <button role="tab" key={f} aria-selected={deviceFloor === f} onClick={() => { setDeviceFloor(f); setArea("all"); }}>{f === "all" ? "Toate nivelurile" : f}</button>)}</div>}
            {!data ? (
              <div className="empty-state">
                <LockKeyhole />
                {loginButton}
              </div>
            ) : shown.length ? (
              <>
              {arrangeInventory && <ArrangeBar sort={layout.sort} days={layout.usage_days || 30} onSort={(sort) => changeLayout({ sort })} onDone={() => setArrangeInventory(false)} />}
              <div className={"device-grid" + (arrangeInventory ? " arranging" : "")}>{arrangeInventory
                ? inventorySorter.preview("inventory", arrange(shown, layout).map((d) => d.id)).map((id) => { const d = shown.find((x) => x.id === id)!; const ids = arrange(shown, layout).map((x) => x.id);
                    return <Sortable key={id} sorter={inventorySorter} scope="inventory" ids={ids} id={id} name={d.name} uses={layout.sort === "usage" ? usesOf(d) : null}>{deviceCard(d)}</Sortable>; })
                : arrange(shown, layout).map(deviceCard)}</div>
              </>
            ) : (
              <div className="empty-state">
                <Search />
                <span>Niciun dispozitiv pentru filtrele alese.</span>
              </div>
            )}
          </section>
        ) : tab === "economics" ? (
          data && (
            <Suspense fallback={<PageSkeleton label="Se încarcă costurile și prognoza..." rows={3} />}>
              <EnergyEconomics snapshot={data} canConfigure={canConfigure} openPolicy={() => navigate('policy')} />
            </Suspense>
          )
        ) : tab === "policy" ? (
          data && (
            <Suspense fallback={<PageSkeleton label="Se încarcă Politica Energie..." rows={3} />}>
              <EnergyPolicy snapshot={data} canConfigure={canConfigure} canControl={canControl} />
            </Suspense>
          )
        ) : tab === "rules" ? (
          rules()
        ) : tab === "audit" && adminMode && haAdmin ? (
          <section className="page-section">
            <div className="section-top">
              <h1>Jurnal de comenzi</h1>
              <ShieldCheck size={21} />
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Dată</th>
                    <th>Utilizator</th>
                    <th>Acțiune</th>
                    <th>Entitate</th>
                    <th>Rezultat</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.map((r, i) => (
                    <tr key={i}>
                      <td>
                        {new Date(r.at * 1000).toLocaleString("ro-RO", {
                          timeZone: "Europe/Bucharest",
                        })}
                      </td>
                      <td>{r.name || "Utilizator"}</td>
                      <td>{r.action}</td>
                      <td>{r.entity}</td>
                      <td>{r.result}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!audit.length && (
                <div className="empty-state">
                  <History />
                  <span>Nu există comenzi înregistrate în aplicație.</span>
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="page-section">
            <div className="section-top">
              <div>
                <span className="eyebrow">POLITICI ȘI ACCES</span>
                <h1>Setările casei</h1>
              </div>
              <ShieldCheck size={22} />
            </div>
            {!data ? (
              <div className="empty-state">
                <LockKeyhole />
                {loginButton}
              </div>
            ) : !adminMode ? (
              <section className="account-settings">
                <div className="account-profile"><span className="avatar">{data.user.name.slice(0, 1)}</span><div><h2>{data.user.name}</h2><span className="role-badge">{localAccount ? "Cont Casa / " + roleName.toLowerCase() : role === "configure" ? "Administrator Home Assistant / mod User" : role === "control" ? "User / control dispozitive" : "Doar vizualizare"}</span></div></div>
                <div className="setting-row"><span>Autentificare</span><strong>{localAccount ? "Cont Casa, parolă și cod din aplicație" : "Cont Home Assistant"}</strong></div>
                <div className="setting-row"><span>Sesiune pe acest dispozitiv</span><strong>Rămâi conectat 30 de zile de la ultima folosire</strong></div>
                <div className="setting-row"><span>Configurare și automatizări</span><strong>{role === "configure" ? (localAccount ? "Parametri în modul Admin" : "Disponibile în modul Admin") : "Doar administrator"}</strong></div>
                <div className="setting-row"><span>Aspect</span><div className="theme-toggle" role="group" aria-label="Aspect cont"><button title="Luminos" aria-label="Luminos" aria-pressed={theme === "light"} onClick={(event) => switchTheme("light", event)}><Sun size={15}/></button><button title="Întunecat" aria-label="Întunecat" aria-pressed={theme === "dark"} onClick={(event) => switchTheme("dark", event)}><Moon size={15}/></button></div></div>
                <div className="setting-row"><div><span>Fundal static (economie baterie)</span><small>Oprește animația WebGL și reduce blur-ul pe acest dispozitiv</small></div><button className="toggle" role="switch" aria-label="Fundal static" aria-checked={calmBg} onClick={() => setCalmBg((v) => !v)} /></div>
                <div className="account-actions">
                  <button className="button" onClick={() => setStudio(true)}><Palette size={16}/>Personalizează interfața</button>
                  <button className="button" onClick={() => setWallMode(true)}><Maximize2 size={16}/>Mod Tabletă</button>
                  {role === "configure" && <button className="button primary" onClick={() => setMode("configure")}><ShieldCheck size={16}/>Deschide administrarea</button>}
                  <button className="button" onClick={() => setDialog({ kind: "sessions", title: "Deconectezi toate dispozitivele?" })}><LogOut size={16}/>Deconectează toate dispozitivele</button>
                </div>
                {localAccount && <Suspense fallback={null}><PasswordChange post={post} notify={setNotice} /></Suspense>}
                {haAdmin && <p className="field-hint">Conturile Casa (fără HA) se administrează din modul Admin, la Setări.</p>}
              </section>
            ) : (
              <div className="settings-grid">
                <section>
                  <h2>Baterie și prognoză</h2>
                  <div className="priority-line">
                    <House size={15} />
                    Casă
                    <ChevronRight size={12} />
                    <Battery size={15} />
                    Baterie
                    <ChevronRight size={12} />
                    <Car size={15} />
                    Tesla
                  </div>
                  {Object.keys(helpers)
                    .filter((id) => id === 'input_number.deye_battery_min_soc' || id === 'input_number.deye_battery_max_discharge_kw')
                    .map(field)}
                  <div className="setting-row">
                    <span>Management automat baterie</span>
                    <button
                      className="toggle"
                      role="switch"
                      aria-label="Management automat baterie"
                      aria-checked={s("manager")?.state === "on"}
                      disabled={!canConfigure || pending}
                      onClick={() =>
                        ask(
                          bindings.manager,
                          s("manager")?.state === "on" ? "turn_off" : "turn_on",
                          undefined,
                          "Modifici managementul automat al bateriei?",
                        )
                      }
                    />
                  </div>
                  <div className="setting-row">
                    <span>Încărcare din rețea</span>
                    <strong>Dezactivată în politica HA</strong>
                  </div>
                  <div className="setting-row">
                    <div><span>Fundal static (economie baterie)</span><small>Oprește animația WebGL pe acest dispozitiv</small></div>
                    <button className="toggle" role="switch" aria-label="Fundal static" aria-checked={calmBg} onClick={() => setCalmBg((v) => !v)} />
                  </div>
                  <div className="account-actions">
                    <button className="button" onClick={() => setStudio(true)}><Palette size={16}/>Personalizează interfața</button>
                    <button className="button" onClick={() => setWallMode(true)}><Maximize2 size={16}/>Mod Tabletă</button>
                  </div>
                </section>
                <section>
                  <h2>Confort și consumatori</h2>
                  {data.states['sensor.home_energy_policy_status'] ? <button className="button" onClick={() => navigate('policy')}><SlidersHorizontal size={16}/>Politica Energie</button> : [["input_boolean.ariston_solar_boost_enabled", "Program automat boiler"], ["input_boolean.hvac_solar_climate_enabled", "Program automat climatizare"]].map(([id, title]) => <div className="setting-row" key={id}><span>{title}</span><button className="toggle" role="switch" aria-label={title} aria-checked={data.states[id]?.state === "on"} disabled={!canConfigure || !valid(data.states[id]) || pending} onClick={() => ask(id, data.states[id]?.state === "on" ? "turn_off" : "turn_on", undefined, `${data.states[id]?.state === "on" ? "Oprești" : "Pornești"} ${title.toLowerCase()}?`)}/></div>)}
                  {!localAccount && <a className="text-button" href="/home-assistant/config/integrations/integration/tesla_custom" target="_blank" rel="noreferrer">Reautentificare Tesla în HA<ArrowUpRight size={16}/></a>}
                  {Object.keys(helpers)
                    .filter((id) => !id.includes("deye") && !data.states['sensor.home_energy_policy_status'])
                    .map(field)}
                  {haAdmin && (
                    <>
                      <h2 className="users-title">Acces utilizatori</h2>
                      {users.map((user) => (
                        <div className="setting-row" key={user.id}>
                          <span>{user.name}</span>
                          {user.is_admin || user.role === "configure" ? (
                            <span className="role-badge"><ShieldCheck size={14}/>Admin HA</span>
                          ) : (
                            <select
                              aria-label={"Acces " + user.name}
                              value={user.role}
                              disabled={!canConfigure}
                              onChange={async (e) => {
                                const next = e.target.value;
                                try {
                                  await post("users/" + user.id, {
                                    role: next,
                                  });
                                  setUsers(
                                    users.map((u) =>
                                      u.id === user.id
                                        ? { ...u, role: next }
                                        : u,
                                    ),
                                  );
                                  setNotice("Acces actualizat.");
                                } catch (e: any) {
                                  setNotice(e.message);
                                }
                              }}
                            >
                              <option value="viewer">Vizualizare</option>
                              <option value="control">User - control</option>
                            </select>
                          )}
                        </div>
                      ))}
                      <a className="text-button" href="/home-assistant/config/users" target="_blank" rel="noreferrer">Conturi Home Assistant<ArrowUpRight size={16}/></a>
                      <Suspense fallback={null}>
                        <LocalUsers post={post} notify={setNotice} enabled={canConfigure} />
                      </Suspense>
                    </>
                  )}
                </section>
              </div>
            )}
          </section>
        )}
        <footer className="page-footer">
          <span>
            <ShieldCheck size={13} />
            Conexiune locală prin Home Assistant
          </span>
          <span>
            Casa Salavat <span className="footer-dot">/</span> v0.1
          </span>
        </footer>
      </main>
      <nav className="mobile-nav" aria-label="Navigare mobilă" style={{ gridTemplateColumns: `repeat(${prefs.mobile_dock.length}, minmax(0, 1fr))` }}>
        {prefs.mobile_dock.map((key) => {
          const entry = ({
            overview: ["Acasă", House],
            energy: ["Energie", Zap],
            economics: ["Costuri", Wallet],
            policy: ["Politica", Gauge],
            tesla: ["Tesla", Car],
            battery: ["Baterie", Battery],
            devices: ["Dispozitive", LayoutGrid],
            rules: ["Reguli", Workflow],
            settings: ["Setări", Settings],
          } as Record<string, [string, any]>)[key];
          if (!entry) return null;
          const [title, Icon] = entry;
          return (
            <button
              key={key}
              className={tab === key ? "active" : ""}
              aria-current={tab === key ? "page" : undefined}
              onClick={() => navigate(key)}
            >
              {tab === key && <span className="dock-mark" aria-hidden="true" />}
              <Icon size={19} />
              {title}
            </button>
          );
        })}
      </nav>
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button
            className="icon-button"
            title="Închide mesajul"
            aria-label="Închide mesajul"
            onClick={() => setNotice("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      <Dialogs
        dialog={dialog}
        setDialog={setDialog}
        pending={pending}
        setPending={setPending}
        data={data}
        allDevices={allDevices}
        ask={ask}
        confirm={confirm}
        post={post}
        setNotice={setNotice}
        awaiting={awaiting}
        track={track}
      />
      {palette && data && (
        <Suspense fallback={null}>
          <CommandPalette items={paletteItems()} onClose={() => setPalette(false)} />
        </Suspense>
      )}
      {studio && data && (
        <Suspense fallback={null}>
          <CustomizeStudio
            layout={layout}
            devices={allDevices}
            theme={theme}
            calmBg={calmBg}
            onTheme={switchTheme}
            onCalmBg={setCalmBg}
            onLayout={changeLayout}
            onWallMode={() => setWallMode(true)}
            onClose={() => setStudio(false)}
          />
        </Suspense>
      )}
      {wallMode && data && (
        <Suspense fallback={null}>
          <WallMode
            data={data}
            devices={allDevices}
            layout={layout}
            control={entityControl}
            onExit={() => setWallMode(false)}
          />
        </Suspense>
      )}
    </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

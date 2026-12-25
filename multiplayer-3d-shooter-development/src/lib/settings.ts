export type CrosshairStyle = "cross" | "dot" | "circle" | "tcross" | "crossdot" | "chevron";

export interface CrosshairSettings {
  style: CrosshairStyle;
  color: string;
  size: number; // arm length px
  thickness: number;
  gap: number;
  opacity: number;
  outline: boolean;
  dynamic: boolean;
  dot: boolean;
}

export interface Settings {
  crosshair: CrosshairSettings;
  sens: number;
  adsSens: number;
  fov: number;
  invertY: boolean;
  volume: number;
  quality: "low" | "medium" | "high";
  aimAssist: boolean;
  touchScale: number;
  showFps: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  crosshair: { style: "cross", color: "#39ff88", size: 9, thickness: 2, gap: 4, opacity: 1, outline: true, dynamic: true, dot: false },
  sens: 1,
  adsSens: 0.7,
  fov: 80,
  invertY: false,
  volume: 0.7,
  quality: "medium",
  aimAssist: true,
  touchScale: 1,
  showFps: false,
};

const KEY = "fps.settings.v1";

export function loadSettings(): Settings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, quality: isTouch() ? "low" : "medium" };
    const p = JSON.parse(raw) as Partial<Settings>;
    return { ...DEFAULT_SETTINGS, ...p, crosshair: { ...DEFAULT_SETTINGS.crosshair, ...(p.crosshair ?? {}) } };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function isTouch(): boolean {
  if (typeof window === "undefined") return false;
  return "ontouchstart" in window || navigator.maxTouchPoints > 0;
}

export function getPlayerId(): string {
  if (typeof window === "undefined") return "";
  let id = localStorage.getItem("fps.pid");
  if (!id || id.length < 8) {
    id = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()).replace(/[^a-zA-Z0-9-]/g, "");
    localStorage.setItem("fps.pid", id);
  }
  return id;
}

export function getSavedName(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("fps.name") || "";
}

export function saveName(n: string) {
  localStorage.setItem("fps.name", n);
}

"use client";
import { Crosshair } from "./Crosshair";
import { DEFAULT_SETTINGS, type CrosshairStyle, type Settings } from "@/lib/settings";

const STYLES: { id: CrosshairStyle; name: string }[] = [
  { id: "cross", name: "กากบาท" },
  { id: "crossdot", name: "กากบาท+จุด" },
  { id: "dot", name: "จุด" },
  { id: "circle", name: "วงกลม" },
  { id: "tcross", name: "ตัว T" },
  { id: "chevron", name: "หัวลูกศร" },
];
const COLORS = ["#39ff88", "#ffffff", "#ff3b3b", "#ffe14d", "#22d3ee", "#c084fc", "#ff8a00", "#ff5ccf"];
const PRESETS: { name: string; c: Partial<Settings["crosshair"]> }[] = [
  { name: "คลาสสิก", c: { style: "cross", color: "#39ff88", size: 9, thickness: 2, gap: 4, dot: false } },
  { name: "จุดแดง", c: { style: "dot", color: "#ff3b3b", size: 4, thickness: 3, gap: 0, dot: false } },
  { name: "วงฟ้า", c: { style: "circle", color: "#22d3ee", size: 8, thickness: 2, gap: 4, dot: true } },
  { name: "สไนเปอร์", c: { style: "tcross", color: "#ffffff", size: 14, thickness: 1, gap: 3, dot: true } },
  { name: "ทางการ", c: { style: "chevron", color: "#ffe14d", size: 10, thickness: 2, gap: 2, dot: false } },
];

function Slider({ label, value, min, max, step = 1, onChange, unit = "" }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <label className="block">
      <div className="mb-1 flex justify-between text-sm text-slate-300">
        <span>{label}</span>
        <span className="font-mono text-emerald-300">
          {Number.isInteger(step) ? value : value.toFixed(2)}
          {unit}
        </span>
      </div>
      <input type="range" className="w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!value)} className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm hover:bg-white/10">
      <span>{label}</span>
      <span className={`h-5 w-9 rounded-full p-0.5 transition ${value ? "bg-emerald-400" : "bg-slate-600"}`}>
        <span className={`block h-4 w-4 rounded-full bg-white transition ${value ? "translate-x-4" : ""}`} />
      </span>
    </button>
  );
}

export function SettingsPanel({ settings, onChange, compact = false }: { settings: Settings; onChange: (s: Settings) => void; compact?: boolean }) {
  const c = settings.crosshair;
  const setC = (p: Partial<Settings["crosshair"]>) => onChange({ ...settings, crosshair: { ...c, ...p } });
  const set = (p: Partial<Settings>) => onChange({ ...settings, ...p });
  return (
    <div className={`grid gap-5 ${compact ? "" : "lg:grid-cols-2"}`}>
      <div className="panel p-4">
        <h3 className="mb-3 text-lg font-bold text-emerald-300">🎯 ปรับแต่งเป้าเล็ง (Crosshair)</h3>
        <div className="relative mb-4 h-44 overflow-hidden rounded-xl border border-white/10" style={{ background: "linear-gradient(135deg,#25384f,#0f1a28 60%,#33503f)" }}>
          <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.1) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.1) 1px,transparent 1px)", backgroundSize: "24px 24px" }} />
          <Crosshair s={c} scale={1.6} />
          <span className="absolute bottom-2 right-3 text-xs text-slate-400">ตัวอย่าง</span>
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button key={p.name} className="btn !px-3 !py-1.5 text-xs" onClick={() => setC(p.c)}>
              {p.name}
            </button>
          ))}
          <button className="btn !px-3 !py-1.5 text-xs" onClick={() => onChange({ ...settings, crosshair: DEFAULT_SETTINGS.crosshair })}>
            รีเซ็ต
          </button>
        </div>
        <div className="mb-3 grid grid-cols-3 gap-2">
          {STYLES.map((s) => (
            <button key={s.id} onClick={() => setC({ style: s.id })} className={`rounded-lg border px-2 py-1.5 text-sm ${c.style === s.id ? "border-emerald-400 bg-emerald-400/15 text-emerald-200" : "border-white/10 bg-white/5 hover:bg-white/10"}`}>
              {s.name}
            </button>
          ))}
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {COLORS.map((col) => (
            <button key={col} aria-label={col} onClick={() => setC({ color: col })} className={`h-7 w-7 rounded-full border-2 ${c.color === col ? "border-white" : "border-transparent"}`} style={{ background: col }} />
          ))}
          <input type="color" value={c.color} onChange={(e) => setC({ color: e.target.value })} className="h-8 w-10 cursor-pointer rounded border-0 bg-transparent" />
        </div>
        <div className="grid gap-3">
          <Slider label="ความยาว" value={c.size} min={2} max={30} onChange={(v) => setC({ size: v })} unit="px" />
          <Slider label="ความหนา" value={c.thickness} min={1} max={8} onChange={(v) => setC({ thickness: v })} unit="px" />
          <Slider label="ช่องว่างกลาง" value={c.gap} min={0} max={24} onChange={(v) => setC({ gap: v })} unit="px" />
          <Slider label="ความโปร่งใส" value={c.opacity} min={0.2} max={1} step={0.05} onChange={(v) => setC({ opacity: v })} />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Toggle label="ขอบดำ" value={c.outline} onChange={(v) => setC({ outline: v })} />
            <Toggle label="ขยายตามแรงสะท้อน" value={c.dynamic} onChange={(v) => setC({ dynamic: v })} />
            <Toggle label="จุดกลาง" value={c.dot} onChange={(v) => setC({ dot: v })} />
          </div>
        </div>
      </div>
      <div className="panel p-4">
        <h3 className="mb-3 text-lg font-bold text-sky-300">🎮 การควบคุมและกราฟิก</h3>
        <div className="grid gap-3">
          <Slider label="ความไวเมาส์/สัมผัส" value={settings.sens} min={0.2} max={3} step={0.05} onChange={(v) => set({ sens: v })} />
          <Slider label="ความไวขณะเล็ง (ADS)" value={settings.adsSens} min={0.2} max={1.5} step={0.05} onChange={(v) => set({ adsSens: v })} />
          <Slider label="มุมมอง (FOV)" value={settings.fov} min={60} max={110} onChange={(v) => set({ fov: v })} unit="°" />
          <Slider label="ระดับเสียง" value={settings.volume} min={0} max={1} step={0.05} onChange={(v) => set({ volume: v })} />
          <Slider label="ขนาดปุ่มบนมือถือ" value={settings.touchScale} min={0.7} max={1.4} step={0.05} onChange={(v) => set({ touchScale: v })} />
          <div>
            <div className="mb-1 text-sm text-slate-300">คุณภาพกราฟิก</div>
            <div className="grid grid-cols-3 gap-2">
              {(["low", "medium", "high"] as const).map((q) => (
                <button key={q} onClick={() => set({ quality: q })} className={`rounded-lg border px-2 py-1.5 text-sm ${settings.quality === q ? "border-sky-400 bg-sky-400/15 text-sky-200" : "border-white/10 bg-white/5 hover:bg-white/10"}`}>
                  {q === "low" ? "ต่ำ (ลื่น)" : q === "medium" ? "ปานกลาง" : "สูง"}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-500">เปลี่ยนคุณภาพกราฟิกมีผลเมื่อเริ่มเกมใหม่</p>
          </div>
          <Toggle label="ช่วยเล็งอัตโนมัติ (มือถือ)" value={settings.aimAssist} onChange={(v) => set({ aimAssist: v })} />
          <Toggle label="กลับด้านแกน Y" value={settings.invertY} onChange={(v) => set({ invertY: v })} />
          <Toggle label="แสดง FPS" value={settings.showFps} onChange={(v) => set({ showFps: v })} />
        </div>
      </div>
    </div>
  );
}

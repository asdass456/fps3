"use client";
import { useState } from "react";
import Link from "next/link";
import { useProfile, postJson } from "@/lib/client";
import { WEAPONS, WEAPON_MAP, type WeaponType } from "@/lib/weapons";
import type { ProfileDto } from "@/lib/profile";
import { WeaponPreview } from "./WeaponPreview";

const FILTERS: { id: string; name: string; types: WeaponType[] }[] = [
  { id: "all", name: "ทั้งหมด", types: [] },
  { id: "pistol", name: "ปืนพก", types: ["pistol", "revolver"] },
  { id: "smg", name: "ปืนกลมือ", types: ["smg"] },
  { id: "rifle", name: "ไรเฟิล", types: ["rifle", "lmg"] },
  { id: "shotgun", name: "ลูกซอง", types: ["shotgun"] },
  { id: "sniper", name: "สไนเปอร์", types: ["sniper"] },
  { id: "launcher", name: "หนัก", types: ["launcher"] },
];

function Bar({ label, v, color }: { label: string; v: number; color: string }) {
  return (
    <div className="grid grid-cols-[86px_1fr] items-center gap-2 text-xs">
      <span className="text-slate-400">{label}</span>
      <div className="h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full" style={{ width: `${Math.max(4, Math.min(100, v * 100))}%`, background: color }} />
      </div>
    </div>
  );
}

export default function ShopApp() {
  const { profile, setProfile, pid } = useProfile();
  const [sel, setSel] = useState("raven");
  const [filter, setFilter] = useState("all");
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const w = WEAPON_MAP[sel];
  const owned = profile?.owned.includes(w.id) ?? false;
  const lvl = profile?.level ?? 1;
  const list = WEAPONS.filter((x) => {
    const f = FILTERS.find((y) => y.id === filter)!;
    return f.types.length === 0 || f.types.includes(x.type);
  });

  const act = async (action: "buy" | "equip", slot = 0) => {
    setBusy(true);
    const r = await postJson<{ profile: ProfileDto }>("/api/shop", { id: pid, action, weaponId: w.id, slot });
    setBusy(false);
    if (r.profile) {
      setProfile(r.profile);
      setMsg({ ok: true, text: action === "buy" ? `ซื้อ ${w.name} สำเร็จ!` : `ใส่ ${w.name} ที่ช่อง ${slot + 1} แล้ว` });
    } else setMsg({ ok: false, text: r.error || "ไม่สำเร็จ" });
    setTimeout(() => setMsg(null), 2500);
  };

  const dmgShot = w.damage * w.pellets;
  return (
    <div className="bg-hero min-h-screen pb-10">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#070b13]/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="btn !py-1.5 text-sm">
            ← เมนูหลัก
          </Link>
          <h1 className="title-glow text-xl font-black">🛒 ร้านอาวุธ</h1>
          <div className="flex items-center gap-2">
            <span className="chip">LV.{lvl}</span>
            <div className="rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 font-bold text-amber-200">🪙 {profile?.coins ?? "…"}</div>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-5 px-4 pt-5 lg:grid-cols-[1fr_400px]">
        <section>
          {/* loadout */}
          <div className="panel mb-4 p-3">
            <div className="mb-2 text-sm font-bold text-emerald-300">ชุดอาวุธของคุณ (กด 1 / 2 / 3 ในเกม)</div>
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2].map((i) => {
                const id = profile?.loadout[i];
                const d = id ? WEAPON_MAP[id] : null;
                return (
                  <button key={i} onClick={() => d && setSel(d.id)} className="rounded-xl border border-white/10 bg-white/5 p-2 text-left hover:bg-white/10">
                    <div className="text-[10px] text-slate-400">ช่อง {i + 1}</div>
                    <div className="truncate text-sm font-bold" style={{ color: d?.color }}>
                      {d?.name ?? "—"}
                    </div>
                    <div className="text-[10px] text-slate-500">{d?.typeTh}</div>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="mb-3 flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button key={f.id} onClick={() => setFilter(f.id)} className={`rounded-full border px-3 py-1 text-sm ${filter === f.id ? "border-emerald-300 bg-emerald-400/15 text-emerald-200" : "border-white/10 bg-white/5"}`}>
                {f.name}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {list.map((x) => {
              const has = profile?.owned.includes(x.id);
              const eq = profile?.loadout.includes(x.id);
              const locked = !has && lvl < x.level;
              return (
                <button
                  key={x.id}
                  onClick={() => setSel(x.id)}
                  className={`panel relative overflow-hidden p-3 text-left transition hover:-translate-y-0.5 ${sel === x.id ? "!border-emerald-300 ring-2 ring-emerald-300/40" : ""}`}
                >
                  <div className="absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-30 blur-2xl" style={{ background: x.color }} />
                  <div className="text-[10px] uppercase tracking-wider" style={{ color: x.color }}>
                    {x.typeTh}
                  </div>
                  <div className="font-bold leading-tight">{x.name}</div>
                  <div className="mt-2 text-xs text-slate-400">
                    ดาเมจ {x.damage}
                    {x.pellets > 1 ? `×${x.pellets}` : ""} · {x.mag} นัด
                  </div>
                  <div className="mt-2 text-sm font-bold">
                    {eq ? <span className="text-emerald-300">✔ ใช้งานอยู่</span> : has ? <span className="text-sky-300">เป็นเจ้าของ</span> : locked ? <span className="text-rose-300">🔒 LV.{x.level}</span> : <span className="text-amber-200">🪙 {x.price}</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <aside className="lg:sticky lg:top-20 lg:self-start">
          <div className="panel overflow-hidden">
            <div className="relative h-60" style={{ background: `radial-gradient(circle at 50% 40%, ${w.color}33, transparent 65%), #0b1220` }}>
              <WeaponPreview weaponId={sel} className="h-full w-full" />
              <div className="absolute left-3 top-3">
                <div className="text-[11px] uppercase tracking-widest" style={{ color: w.color }}>
                  {w.typeTh}
                </div>
                <div className="text-2xl font-black">{w.name}</div>
              </div>
              <div className="absolute bottom-2 right-3 text-[10px] text-slate-500">โมเดล 3D หมุนอัตโนมัติ</div>
            </div>
            <div className="p-4">
              <p className="mb-3 text-sm text-slate-300">{w.desc}</p>
              <div className="grid gap-1.5">
                <Bar label="ความแรง" v={dmgShot / 160} color="#f87171" />
                <Bar label="อัตรายิง" v={w.rpm / 800} color="#fbbf24" />
                <Bar label="ความแม่น" v={1 - w.adsSpread / 6} color="#34d399" />
                <Bar label="ระยะยิง" v={w.range / 320} color="#38bdf8" />
                <Bar label="การเคลื่อนที่" v={w.speed / 1.1} color="#c084fc" />
                <Bar label="ความจุแม็ก" v={w.mag / 100} color="#94a3b8" />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs text-slate-400">
                <div className="rounded-lg bg-white/5 p-2">
                  <div className="text-base font-bold text-white">{w.mag}</div>แม็ก
                </div>
                <div className="rounded-lg bg-white/5 p-2">
                  <div className="text-base font-bold text-white">{w.reserve}</div>สำรอง
                </div>
                <div className="rounded-lg bg-white/5 p-2">
                  <div className="text-base font-bold text-white">{w.reload}s</div>รีโหลด
                </div>
              </div>
              <div className="mt-4">
                {!owned ? (
                  <button className="btn btn-primary w-full !py-3 text-lg" disabled={busy || !profile || lvl < w.level || (profile?.coins ?? 0) < w.price} onClick={() => void act("buy")}>
                    {lvl < w.level ? `🔒 ต้องการเลเวล ${w.level}` : (profile?.coins ?? 0) < w.price ? `เหรียญไม่พอ (🪙 ${w.price})` : `ซื้อ 🪙 ${w.price}`}
                  </button>
                ) : (
                  <div>
                    <div className="mb-1 text-xs text-slate-400">ใส่ในช่องอาวุธ:</div>
                    <div className="grid grid-cols-3 gap-2">
                      {[0, 1, 2].map((i) => (
                        <button key={i} disabled={busy} onClick={() => void act("equip", i)} className={`btn !px-2 !py-2 text-sm ${profile?.loadout[i] === w.id ? "!border-emerald-300 !bg-emerald-400/20" : ""}`}>
                          ช่อง {i + 1}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {msg && <p className={`mt-2 text-center text-sm ${msg.ok ? "text-emerald-300" : "text-rose-300"}`}>{msg.text}</p>}
              </div>
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-slate-500">โมเดลปืน: Quaternius & Kenney (CC0) · หาเหรียญและ XP จากการเล่นเกม</p>
        </aside>
      </main>
    </div>
  );
}

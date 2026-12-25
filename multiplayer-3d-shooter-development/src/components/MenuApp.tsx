"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useProfile, postJson } from "@/lib/client";
import { CHAPTERS } from "@/lib/story";
import { DIFFICULTIES, MAPS, MODES, type MapDef } from "@/lib/maps";
import { WEAPON_MAP } from "@/lib/weapons";
import { loadSettings, saveSettings, saveName, type Settings } from "@/lib/settings";
import { SettingsPanel } from "./SettingsPanel";

type Screen = "home" | "play" | "story" | "online" | "settings" | "ranks" | "howto";

function MapCard({ m, active, onClick }: { m: MapDef; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`overflow-hidden rounded-2xl border text-left transition hover:-translate-y-0.5 ${active ? "border-emerald-300 ring-2 ring-emerald-300/50" : "border-white/10"}`}>
      <div className="h-20" style={{ background: `linear-gradient(135deg, ${m.thumb[0]}, ${m.thumb[1]})` }}>
        <div className="flex h-full items-end justify-between p-2 text-[10px] text-white/80">
          <span>{m.sub}</span>
          <span>{m.night ? "🌙 กลางคืน" : "☀️ กลางวัน"}</span>
        </div>
      </div>
      <div className="bg-black/30 p-2.5">
        <div className="font-bold">{m.name}</div>
        <div className="line-clamp-2 text-xs text-slate-400">{m.desc}</div>
      </div>
    </button>
  );
}

function DiffPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex gap-2">
      {DIFFICULTIES.map((d) => (
        <button key={d.id} onClick={() => onChange(d.id)} className={`rounded-lg border px-4 py-1.5 text-sm font-bold ${value === d.id ? "border-emerald-300 bg-emerald-400/20 text-emerald-200" : "border-white/10 bg-white/5"}`}>
          {d.name}
        </button>
      ))}
    </div>
  );
}

export default function MenuApp() {
  const router = useRouter();
  const { profile, pid, refresh } = useProfile();
  const [screen, setScreen] = useState<Screen>("home");
  const [mode, setMode] = useState("survival");
  const [map, setMap] = useState("harbor");
  const [diff, setDiff] = useState("normal");
  const [name, setName] = useState("");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [rooms, setRooms] = useState<{ code: string; mode: string; map: string; players: { id: string; name: string }[]; maxPlayers: number }[]>([]);
  const [joinCode, setJoinCode] = useState("");
  const [ranks, setRanks] = useState<{ id: string; name: string; level: number; kills: number; deaths: number; wins: number; headshots: number }[]>([]);
  const [onMode, setOnMode] = useState("tdm");
  const [onMap, setOnMap] = useState("arena");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSettings(loadSettings());
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (profile) setName((n) => n || profile.name);
  }, [profile]);

  useEffect(() => {
    if (screen !== "online") return;
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/rooms", { cache: "no-store" });
        const j = await r.json();
        if (alive) setRooms(j.rooms ?? []);
      } catch {
        /* ignore */
      }
    };
    void load();
    const t = setInterval(load, 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [screen]);

  useEffect(() => {
    if (screen !== "ranks") return;
    fetch("/api/leaderboard", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setRanks(j.players ?? []))
      .catch(() => {});
  }, [screen]);

  const commitName = async () => {
    const n = name.trim().slice(0, 16);
    if (!n) return;
    saveName(n);
    await refresh(n);
  };

  const createRoom = async () => {
    setBusy(true);
    setMsg("");
    const r = await postJson<{ room: { code: string } }>("/api/rooms", { pid, name: profile?.name, mode: onMode, map: onMap, diff });
    setBusy(false);
    if (r.room) router.push(`/lobby/${r.room.code}`);
    else setMsg(r.error || "สร้างห้องไม่สำเร็จ");
  };

  const goPlay = (m: string) => router.push(`/play?mode=${m}&map=${map}&diff=${diff}`);

  const unlocked = (profile?.storyProgress ?? 0) + 1;

  return (
    <div className="bg-hero min-h-screen pb-12">
      {/* top bar */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#070b13]/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <button onClick={() => setScreen("home")} className="text-left">
            <div className="title-glow text-xl font-black tracking-wider sm:text-2xl">
              SHADOW<span className="text-emerald-300">SUN</span>
            </div>
            <div className="-mt-1 text-[10px] tracking-[0.3em] text-slate-400">ปฏิบัติการเงาตะวัน</div>
          </button>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5">
              <span className="text-lg">🪖</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => void commitName()}
                onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
                maxLength={16}
                className="w-28 bg-transparent text-sm font-bold outline-none"
                placeholder="ชื่อผู้เล่น"
              />
              {profile && (
                <div className="w-24">
                  <div className="text-[10px] text-slate-400">LV.{profile.level}</div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full bg-gradient-to-r from-emerald-400 to-sky-400" style={{ width: `${(profile.levelInto / profile.levelNeed) * 100}%` }} />
                  </div>
                </div>
              )}
            </div>
            <div className="rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 font-bold text-amber-200">🪙 {profile?.coins ?? "…"}</div>
            <Link href="/shop" className="btn !py-1.5">
              🛒 ร้านค้า
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6">
        {screen !== "home" && (
          <button className="btn mb-4 !py-1.5 text-sm" onClick={() => setScreen("home")}>
            ← กลับ
          </button>
        )}

        {screen === "home" && (
          <div className="fade-up">
            <section className="relative mb-6 overflow-hidden rounded-3xl border border-white/10 p-6 sm:p-10" style={{ background: "linear-gradient(120deg, rgba(8,20,35,.9), rgba(10,40,45,.6))" }}>
              <div className="absolute -right-10 -top-10 h-64 w-64 rounded-full bg-emerald-400/20 blur-3xl" />
              <div className="absolute -bottom-16 left-10 h-56 w-56 rounded-full bg-sky-400/20 blur-3xl" />
              <div className="relative max-w-2xl">
                <div className="mb-2 inline-block rounded-full border border-emerald-300/40 px-3 py-1 text-xs text-emerald-200">FPS 3D · เล่นได้ทั้งมือถือและคอม</div>
                <h1 className="title-glow text-4xl font-black leading-tight sm:text-6xl">
                  ปฏิบัติการ <span className="text-emerald-300">เงาตะวัน</span>
                </h1>
                <p className="mt-3 text-slate-300 sm:text-lg">เกมยิงปืนบุคคลที่หนึ่ง มีเนื้อเรื่อง 6 ภารกิจ โหมด PvE เอาชีวิตรอด PvP ออนไลน์กับเพื่อน ร้านค้าอาวุธ 15 กระบอก และแมพ 6 แบบ</p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button className="btn btn-primary !px-8 !py-3 text-lg" onClick={() => setScreen("story")}>
                    📖 เล่นเนื้อเรื่อง
                  </button>
                  <button className="btn !px-6 !py-3 text-lg" onClick={() => setScreen("online")}>
                    🌐 เล่นกับเพื่อน
                  </button>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {[
                { s: "play", icon: "🎮", t: "เล่นเดี่ยว / ฝึกซ้อม", d: "เอาชีวิตรอด · ทีมดัธแมตช์ · FFA · สนามฝึก" },
                { s: "story", icon: "📖", t: "โหมดเนื้อเรื่อง", d: "6 บท พร้อมบอสสุดท้าย" },
                { s: "online", icon: "🌐", t: "ออนไลน์กับเพื่อน", d: "สร้างห้อง / ใส่รหัสห้อง" },
                { s: "shop", icon: "🛒", t: "ร้านอาวุธ", d: "ซื้อปืน ดูโมเดล 3D จัดชุดอาวุธ" },
                { s: "settings", icon: "🎯", t: "ปรับเป้าเล็ง & ตั้งค่า", d: "ครอสแฮร์ ความไว กราฟิก" },
                { s: "ranks", icon: "🏅", t: "อันดับผู้เล่น", d: "ตารางผู้นำ" },
                { s: "howto", icon: "❓", t: "วิธีเล่น", d: "ปุ่มควบคุม PC / มือถือ" },
              ].map((t) => (
                <button
                  key={t.s}
                  onClick={() => (t.s === "shop" ? router.push("/shop") : setScreen(t.s as Screen))}
                  className="panel group p-4 text-left transition hover:-translate-y-1 hover:border-emerald-300/40"
                >
                  <div className="text-3xl">{t.icon}</div>
                  <div className="mt-2 font-bold group-hover:text-emerald-300">{t.t}</div>
                  <div className="text-xs text-slate-400">{t.d}</div>
                </button>
              ))}
              <div className="panel p-4">
                <div className="text-xs text-slate-400">สถิติของคุณ</div>
                {profile ? (
                  <div className="mt-1 grid grid-cols-2 gap-x-3 text-sm">
                    <span>สังหาร {profile.kills}</span>
                    <span>ตาย {profile.deaths}</span>
                    <span>ยิงหัว {profile.headshots}</span>
                    <span>ชนะ {profile.wins}</span>
                    <span className="col-span-2 mt-1 text-xs text-slate-400">ชุดอาวุธ: {profile.loadout.map((l) => WEAPON_MAP[l]?.name).join(" · ")}</span>
                  </div>
                ) : (
                  <div className="text-sm text-slate-500">กำลังโหลด…</div>
                )}
              </div>
            </div>
          </div>
        )}

        {screen === "play" && (
          <div className="fade-up">
            <h2 className="mb-4 text-2xl font-black">เลือกโหมดและแมพ</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {MODES.filter((m) => m.id !== "story").map((m) => (
                <button key={m.id} onClick={() => setMode(m.id)} className={`panel p-4 text-left ${mode === m.id ? "!border-emerald-300 ring-2 ring-emerald-300/40" : ""}`}>
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">{m.icon}</span>
                    <span className="font-bold">{m.name}</span>
                    <span className="chip ml-auto">{m.tag}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-400">{m.desc}</p>
                </button>
              ))}
            </div>
            <h3 className="mb-2 mt-6 font-bold">แมพ</h3>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {MAPS.map((m) => (
                <MapCard key={m.id} m={m} active={map === m.id} onClick={() => setMap(m.id)} />
              ))}
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              {mode !== "range" && (
                <div>
                  <div className="mb-1 text-sm text-slate-400">ความยาก</div>
                  <DiffPicker value={diff} onChange={setDiff} />
                </div>
              )}
              <button className="btn btn-primary ml-auto !px-10 !py-3 text-lg" onClick={() => goPlay(mode)}>
                ▶ เริ่มเกม
              </button>
            </div>
          </div>
        )}

        {screen === "story" && (
          <div className="fade-up">
            <h2 className="mb-1 text-2xl font-black">📖 ปฏิบัติการเงาตะวัน</h2>
            <p className="mb-4 text-slate-400">เรน สมาชิกคนสุดท้ายของหน่วยฟีนิกซ์ ต้องหยุดโปรเจกต์โนวาก่อนจะสายเกินไป</p>
            <div className="mb-4">
              <div className="mb-1 text-sm text-slate-400">ความยาก</div>
              <DiffPicker value={diff} onChange={setDiff} />
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {CHAPTERS.map((c) => {
                const open = c.id <= unlocked;
                const done = c.id <= (profile?.storyProgress ?? 0);
                const m = MAPS.find((x) => x.id === c.map)!;
                return (
                  <div key={c.id} className={`panel overflow-hidden ${open ? "" : "opacity-55"}`}>
                    <div className="h-16 p-3" style={{ background: `linear-gradient(135deg, ${m.thumb[0]}, ${m.thumb[1]})` }}>
                      <div className="flex items-center justify-between text-sm font-bold text-white drop-shadow">
                        <span>CHAPTER {c.id}</span>
                        <span>{done ? "✅ สำเร็จ" : open ? "🔓 พร้อมเล่น" : "🔒 ล็อก"}</span>
                      </div>
                    </div>
                    <div className="p-4">
                      <div className="text-lg font-bold">{c.title}</div>
                      <div className="text-xs text-emerald-300">{c.sub} · {m.name}</div>
                      <p className="mt-2 text-sm text-slate-300">{c.brief}</p>
                      <div className="mt-3 flex items-center justify-between">
                        <span className="text-xs text-amber-200">🪙 {c.reward.coins} · ✨ {c.reward.xp} XP</span>
                        <button disabled={!open} className="btn btn-primary !py-1.5" onClick={() => router.push(`/play?mode=story&chapter=${c.id}&diff=${diff}`)}>
                          {done ? "เล่นซ้ำ" : "เริ่มภารกิจ"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {screen === "online" && (
          <div className="fade-up grid gap-5 lg:grid-cols-2">
            <div className="panel p-5">
              <h2 className="mb-3 text-xl font-black">🌐 สร้างห้องใหม่</h2>
              <div className="mb-3 grid gap-2">
                {MODES.filter((m) => m.online).map((m) => (
                  <button key={m.id} onClick={() => setOnMode(m.id)} className={`rounded-xl border p-3 text-left ${onMode === m.id ? "border-emerald-300 bg-emerald-400/10" : "border-white/10 bg-white/5"}`}>
                    <span className="mr-2">{m.icon}</span>
                    <b>{m.name}</b>
                    <div className="text-xs text-slate-400">{m.desc}</div>
                  </button>
                ))}
              </div>
              <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {MAPS.map((m) => (
                  <button key={m.id} onClick={() => setOnMap(m.id)} className={`rounded-lg border px-2 py-2 text-sm ${onMap === m.id ? "border-emerald-300 bg-emerald-400/15" : "border-white/10 bg-white/5"}`}>
                    {m.name}
                  </button>
                ))}
              </div>
              <div className="mb-4">
                <div className="mb-1 text-sm text-slate-400">ความยาก (บอท)</div>
                <DiffPicker value={diff} onChange={setDiff} />
              </div>
              <button disabled={busy || !profile} className="btn btn-primary w-full !py-3" onClick={() => void createRoom()}>
                สร้างห้องและเชิญเพื่อน
              </button>
              {msg && <p className="mt-2 text-sm text-rose-300">{msg}</p>}
            </div>
            <div className="grid gap-5">
              <div className="panel p-5">
                <h2 className="mb-3 text-xl font-black">🔑 เข้าร่วมด้วยรหัสห้อง</h2>
                <div className="flex gap-2">
                  <input
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5))}
                    placeholder="รหัส 4 ตัว"
                    className="w-full rounded-xl border border-white/15 bg-black/30 px-4 py-2 text-center text-2xl font-black tracking-[0.4em] outline-none focus:border-emerald-300"
                  />
                  <button className="btn btn-primary" disabled={joinCode.length < 4} onClick={() => router.push(`/lobby/${joinCode}`)}>
                    เข้าห้อง
                  </button>
                </div>
                <p className="mt-2 text-xs text-slate-400">ส่งรหัสห้องให้เพื่อน แล้วให้เพื่อนเปิดเกมนี้ใส่รหัส ก็จะมาเล่นด้วยกันได้ทันที</p>
              </div>
              <div className="panel p-5">
                <h2 className="mb-3 text-xl font-black">ห้องที่เปิดอยู่</h2>
                {rooms.length === 0 ? (
                  <p className="text-sm text-slate-400">ยังไม่มีห้องที่เปิดอยู่ — สร้างห้องแรกเลย!</p>
                ) : (
                  <div className="grid gap-2">
                    {rooms.map((r) => (
                      <div key={r.code} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                        <div>
                          <div className="font-bold">
                            <span className="font-mono text-emerald-300">{r.code}</span> · {MODES.find((m) => m.id === r.mode)?.name}
                          </div>
                          <div className="text-xs text-slate-400">
                            {MAPS.find((m) => m.id === r.map)?.name} · {r.players.length}/{r.maxPlayers} คน
                          </div>
                        </div>
                        <button className="btn !py-1.5" onClick={() => router.push(`/lobby/${r.code}`)}>
                          เข้าร่วม
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {screen === "settings" && settings && (
          <div className="fade-up">
            <h2 className="mb-4 text-2xl font-black">ตั้งค่า & เป้าเล็ง</h2>
            <SettingsPanel
              settings={settings}
              onChange={(s) => {
                setSettings(s);
                saveSettings(s);
              }}
            />
          </div>
        )}

        {screen === "ranks" && (
          <div className="fade-up panel overflow-x-auto p-4">
            <h2 className="mb-3 text-2xl font-black">🏅 อันดับผู้เล่น (ตามจำนวนสังหาร)</h2>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-400">
                <tr>
                  <th className="py-2">#</th>
                  <th>ชื่อ</th>
                  <th>LV</th>
                  <th>สังหาร</th>
                  <th>ตาย</th>
                  <th>ยิงหัว</th>
                  <th>ชนะ</th>
                </tr>
              </thead>
              <tbody>
                {ranks.map((r, i) => (
                  <tr key={r.id + i} className="border-t border-white/5">
                    <td className="py-2">{i < 3 ? ["🥇", "🥈", "🥉"][i] : i + 1}</td>
                    <td className="font-bold">{r.name}</td>
                    <td>{r.level}</td>
                    <td>{r.kills}</td>
                    <td>{r.deaths}</td>
                    <td>{r.headshots}</td>
                    <td>{r.wins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {ranks.length === 0 && <p className="py-4 text-slate-400">ยังไม่มีข้อมูล</p>}
          </div>
        )}

        {screen === "howto" && (
          <div className="fade-up grid gap-5 md:grid-cols-2">
            <div className="panel p-5">
              <h3 className="mb-2 text-lg font-bold text-emerald-300">🖥 คอมพิวเตอร์</h3>
              <ul className="space-y-1 text-sm text-slate-300">
                <li><b>W A S D</b> — เดิน · <b>Shift</b> วิ่ง · <b>C</b> ย่อตัว · <b>Space</b> กระโดด</li>
                <li><b>เมาส์ซ้าย</b> — ยิง · <b>เมาส์ขวา</b> — เล็ง (ซูม)</li>
                <li><b>R</b> — รีโหลด · <b>G</b> — ขว้างระเบิด · <b>Q</b> — สลับปืนล่าสุด</li>
                <li><b>1 / 2 / 3</b> หรือลูกกลิ้งเมาส์ — เปลี่ยนอาวุธ</li>
                <li><b>Tab</b> — ดูคะแนน · <b>Esc</b> — เมนู / ปรับเป้าเล็ง</li>
              </ul>
            </div>
            <div className="panel p-5">
              <h3 className="mb-2 text-lg font-bold text-sky-300">📱 มือถือ</h3>
              <ul className="space-y-1 text-sm text-slate-300">
                <li>จอยสติ๊กซ้าย — เดิน (ดันสุดเพื่อวิ่ง)</li>
                <li>ลากนิ้วที่หน้าจอฝั่งขวา — หมุนมุมมอง</li>
                <li>🔫 ยิง (ลากนิ้วค้างเพื่อเล็งไปด้วย) · 🎯 เล็ง · ⤒ กระโดด · ⇩ ย่อตัว</li>
                <li>↻ รีโหลด · 💣 ระเบิด · ⇄ สลับปืน</li>
              </ul>
            </div>
            <div className="panel p-5 md:col-span-2">
              <h3 className="mb-2 text-lg font-bold text-amber-300">💡 เคล็ดลับ</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-300">
                <li>ยิงโดนหัวได้ดาเมจ 2 เท่า · ยิงตอนหยุดนิ่งหรือย่อตัวจะแม่นกว่า</li>
                <li>เก็บกล่องสีแดง (เลือด) สีเหลือง (กระสุน) สีน้ำเงิน (เกราะ) ตามแมพและที่ศัตรูดรอป</li>
                <li>เล่นจบเกมได้เหรียญและ XP นำไปซื้อปืนใหม่ในร้านค้า แล้วจัดชุดอาวุธ 3 ช่อง</li>
                <li>เล่นกับเพื่อน: สร้างห้อง → ส่งรหัส 4 ตัวให้เพื่อน → เจ้าของห้องกดเริ่มเกม</li>
              </ul>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

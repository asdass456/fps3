"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/client";
import { getPlayerId, getSavedName } from "@/lib/settings";
import { DIFFICULTIES, MAPS, MODES } from "@/lib/maps";
import type { RoomInfo } from "@/game/types";

export default function LobbyApp({ code }: { code: string }) {
  const router = useRouter();
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const pidRef = useRef("");
  const started = useRef(false);
  const baseMatch = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    const pid = getPlayerId();
    pidRef.current = pid;
    const name = getSavedName() || "นักสู้" + Math.floor(100 + Math.random() * 900);
    (async () => {
      const j = await postJson<{ room: RoomInfo }>(`/api/rooms/${code}`, { action: "join", pid, name });
      if (!alive) return;
      if (!j.room) {
        setErr(j.error || "ไม่พบห้อง");
        return;
      }
      if (baseMatch.current === null) baseMatch.current = j.room.matchNo;
      setRoom(j.room);
    })();
    const t = setInterval(async () => {
      try {
        const r = await fetch(`/api/rooms/${code}?pid=${pid}`, { cache: "no-store" });
        if (r.status === 404) {
          if (alive) setErr("ห้องถูกปิดแล้ว");
          return;
        }
        const j = await r.json();
        if (!alive) return;
        if (j.room) {
          if (baseMatch.current === null) baseMatch.current = j.room.matchNo;
          setRoom(j.room);
          if (j.room.status === "playing" && j.room.matchNo > (baseMatch.current ?? 0) && !started.current && j.room.players.some((p: { id: string }) => p.id === pid)) {
            started.current = true;
            router.push(`/play?room=${code}`);
          }
        }
      } catch {
        /* ignore */
      }
    }, 1000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [code, router]);

  const pid = pidRef.current;
  const isHost = room?.hostId === pid;
  const config = async (p: Record<string, unknown>) => {
    const j = await postJson<{ room: RoomInfo }>(`/api/rooms/${code}`, { action: "config", pid, ...p });
    if (j.room) setRoom(j.room);
  };
  const start = async () => {
    started.current = true;
    const j = await postJson<{ room: RoomInfo }>(`/api/rooms/${code}`, { action: "start", pid });
    if (j.room) router.push(`/play?room=${code}`);
    else started.current = false;
  };
  const leave = async () => {
    started.current = true;
    await postJson(`/api/rooms/${code}`, { action: "leave", pid });
    router.push("/");
  };
  const copy = async () => {
    const url = `${window.location.origin}/lobby/${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };

  if (err) {
    return (
      <div className="bg-hero grid min-h-screen place-items-center p-6">
        <div className="panel max-w-md p-8 text-center">
          <div className="mb-3 text-5xl">🚪</div>
          <p className="mb-5 text-lg">{err}</p>
          <button className="btn btn-primary" onClick={() => router.push("/")}>
            กลับเมนูหลัก
          </button>
        </div>
      </div>
    );
  }
  if (!room) {
    return (
      <div className="bg-hero grid min-h-screen place-items-center">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-emerald-400 border-t-transparent" />
      </div>
    );
  }

  const mode = MODES.find((m) => m.id === room.mode);
  const isTdm = room.mode === "tdm";
  const hosts = room.players.find((p) => p.id === room.hostId);

  return (
    <div className="bg-hero min-h-screen pb-10">
      <div className="mx-auto max-w-5xl px-4 pt-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <button className="btn !py-1.5 text-sm" onClick={() => void leave()}>
            ← ออกจากห้อง
          </button>
          <div className="text-center">
            <div className="text-xs tracking-[0.3em] text-slate-400">รหัสห้อง</div>
            <div className="title-glow font-mono text-5xl font-black tracking-[0.3em] text-emerald-300">{room.code}</div>
          </div>
          <button className="btn !py-1.5 text-sm" onClick={() => void copy()}>
            {copied ? "✔ คัดลอกแล้ว" : "🔗 คัดลอกลิงก์เชิญเพื่อน"}
          </button>
        </div>

        <div className="grid gap-5 md:grid-cols-[1.2fr_1fr]">
          <div className="panel p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xl font-black">
                ผู้เล่นในห้อง ({room.players.length}/{room.maxPlayers})
              </h2>
              {isTdm && (
                <button className="btn !py-1 text-xs" onClick={() => void postJson(`/api/rooms/${code}`, { action: "team", pid })}>
                  สลับทีม
                </button>
              )}
            </div>
            <div className="grid gap-2">
              {room.players.map((p) => (
                <div key={p.id} className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${p.id === pid ? "border-emerald-300/50 bg-emerald-400/10" : "border-white/10 bg-white/5"}`}>
                  <div className="grid h-9 w-9 place-items-center rounded-full bg-white/10">🪖</div>
                  <div className="font-bold">{p.name}</div>
                  {p.id === room.hostId && <span className="chip text-amber-200">👑 เจ้าของห้อง</span>}
                  {p.id === pid && <span className="chip">คุณ</span>}
                  {isTdm && <span className={`chip ml-auto ${p.team === 0 ? "text-sky-300" : "text-rose-300"}`}>{p.team === 0 ? "ทีมน้ำเงิน" : "ทีมแดง"}</span>}
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs text-slate-400">รอเพื่อนเข้าห้อง — บอกรหัสห้อง <b className="font-mono text-emerald-300">{room.code}</b> หรือส่งลิงก์ให้เพื่อน</p>
          </div>

          <div className="panel p-5">
            <h2 className="mb-3 text-xl font-black">ตั้งค่าเกม</h2>
            <div className="space-y-4 text-sm">
              <div>
                <div className="mb-1 text-slate-400">โหมด</div>
                <div className="grid gap-1.5">
                  {MODES.filter((m) => m.online).map((m) => (
                    <button key={m.id} disabled={!isHost} onClick={() => void config({ mode: m.id })} className={`rounded-lg border px-3 py-2 text-left ${room.mode === m.id ? "border-emerald-300 bg-emerald-400/10" : "border-white/10 bg-white/5"} disabled:opacity-70`}>
                      {m.icon} {m.name}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1 text-slate-400">แมพ</div>
                <select disabled={!isHost} value={room.map} onChange={(e) => void config({ map: e.target.value })} className="w-full rounded-lg border border-white/15 bg-[#0d1524] px-3 py-2">
                  {MAPS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.sub})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="mb-1 text-slate-400">ความยากบอท</div>
                  <select disabled={!isHost} value={room.diff} onChange={(e) => void config({ diff: e.target.value })} className="w-full rounded-lg border border-white/15 bg-[#0d1524] px-3 py-2">
                    {DIFFICULTIES.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="mb-1 text-slate-400">บอทเติมทีม</div>
                  <button disabled={!isHost} onClick={() => void config({ botsOn: !room.botsOn })} className={`w-full rounded-lg border px-3 py-2 ${room.botsOn ? "border-emerald-300 bg-emerald-400/10" : "border-white/15 bg-white/5"}`}>
                    {room.botsOn ? "เปิด" : "ปิด"}
                  </button>
                </div>
              </div>
              {room.mode !== "survival" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="mb-1 text-slate-400">จำนวนคิลที่ชนะ</div>
                    <select disabled={!isHost} value={room.killLimit} onChange={(e) => void config({ killLimit: Number(e.target.value) })} className="w-full rounded-lg border border-white/15 bg-[#0d1524] px-3 py-2">
                      {[10, 20, 30, 50].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="mb-1 text-slate-400">เวลา</div>
                    <select disabled={!isHost} value={room.timeLimit} onChange={(e) => void config({ timeLimit: Number(e.target.value) })} className="w-full rounded-lg border border-white/15 bg-[#0d1524] px-3 py-2">
                      {[180, 300, 600].map((n) => (
                        <option key={n} value={n}>
                          {n / 60} นาที
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>
            <p className="mt-3 text-xs text-slate-400">{mode?.desc}</p>
            {isHost ? (
              <button className="btn btn-primary mt-5 w-full !py-3 text-lg" onClick={() => void start()}>
                ▶ เริ่มเกม
              </button>
            ) : (
              <div className="mt-5 rounded-xl bg-white/5 p-3 text-center text-sm text-slate-300">⏳ รอ {hosts?.name ?? "เจ้าของห้อง"} กดเริ่มเกม…</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

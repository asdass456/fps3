"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Game } from "@/game/engine";
import type { HudState, MatchResult, RoomInfo } from "@/game/types";
import { Crosshair } from "./Crosshair";
import { SettingsPanel } from "./SettingsPanel";
import { CHAPTERS, type Line } from "@/lib/story";
import { MAP_MAP, MODES, type ModeId } from "@/lib/maps";
import { WEAPON_MAP } from "@/lib/weapons";
import { getPlayerId, getSavedName, isTouch, loadSettings, saveSettings, type Settings } from "@/lib/settings";
import { postJson } from "@/lib/client";
import type { ProfileDto } from "@/lib/profile";

export interface PlayQuery {
  mode?: string;
  map?: string;
  diff?: string;
  chapter?: string;
  room?: string;
}

interface Cfg {
  mode: ModeId;
  map: string;
  diff: string;
  chapter: number;
  room: { code: string; info: RoomInfo } | null;
  loadout: string[];
  name: string;
  pid: string;
}

const PORTRAIT: Record<string, string> = { "เรน (คุณ)": "🪖", "พ.อ.ธารา": "🎖️", ฟ้า: "👩‍💻", แบล็กวูลฟ์: "🐺", "ดร.เวกา": "🧪" };

export default function GameView({ q }: { q: PlayQuery }) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const radarRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [err, setErr] = useState("");
  const [briefDone, setBriefDone] = useState(false);
  const [briefIdx, setBriefIdx] = useState(0);
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [locked, setLocked] = useState(false);
  const [touch] = useState(() => isTouch());
  const [touchPaused, setTouchPaused] = useState(false);
  const [hud, setHud] = useState<HudState | null>(null);
  const [fx, setFx] = useState<{ kind: string; id: number }>({ kind: "", id: 0 });
  const [hurt, setHurt] = useState(0);
  const [heal, setHeal] = useState(0);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [reward, setReward] = useState<{ coins: number; xp: number; leveledUp?: boolean } | null>(null);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [showSettings, setShowSettings] = useState(false);
  const [showScores, setShowScores] = useState(false);
  const fxId = useRef(0);
  const startedRef = useRef(false);
  const settingsRef = useRef(settings);

  const chapter = cfg?.mode === "story" ? CHAPTERS.find((c) => c.id === cfg.chapter) ?? CHAPTERS[0] : null;

  // ---- resolve configuration
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const pid = getPlayerId();
      const name = getSavedName() || "นักสู้";
      const pr = await postJson<{ profile: ProfileDto }>("/api/profile", { id: pid, name });
      const loadout = pr.profile?.loadout ?? ["raven", "p9", "hornet"];
      const pname = pr.profile?.name ?? name;
      if (q.room) {
        const code = q.room.toUpperCase();
        const j = await postJson<{ room: RoomInfo }>(`/api/rooms/${code}`, { action: "join", pid, name: pname });
        if (cancelled) return;
        if (!j.room) {
          setErr(j.error || "ไม่พบห้อง");
          return;
        }
        setCfg({ mode: j.room.mode as ModeId, map: j.room.map, diff: j.room.diff, chapter: 0, room: { code, info: j.room }, loadout, name: pname, pid });
      } else {
        const mode = (MODES.find((m) => m.id === q.mode)?.id ?? "survival") as ModeId;
        const chap = Math.max(1, Number(q.chapter) || 1);
        const ch = CHAPTERS.find((c) => c.id === chap) ?? CHAPTERS[0];
        const map = mode === "story" ? ch.map : MAP_MAP[q.map ?? ""] ? (q.map as string) : "harbor";
        if (cancelled) return;
        setCfg({ mode, map, diff: q.diff ?? "normal", chapter: mode === "story" ? ch.id : 0, room: null, loadout, name: pname, pid });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [q.room, q.mode, q.map, q.diff, q.chapter]);

  const needBrief = cfg?.mode === "story" && !briefDone;

  // ---- create game
  useEffect(() => {
    if (!cfg || needBrief || !containerRef.current) return;
    let disposed = false;
    let game: Game | null = null;
    (async () => {
      const { Game } = await import("@/game/engine");
      if (disposed) return;
      game = new Game({
        container: containerRef.current as HTMLElement,
        mode: cfg.mode,
        map: cfg.map,
        difficulty: cfg.diff,
        chapter: cfg.chapter,
        playerId: cfg.pid,
        playerName: cfg.name,
        loadout: cfg.loadout,
        settings: settingsRef.current,
        touch,
        room: cfg.room,
        cb: {
          onHud: (h) => setHud(h),
          onFx: (kind) => {
            const id = ++fxId.current;
            if (kind === "hurt") setHurt(id);
            else if (kind === "heal") setHeal(id);
            else setFx({ kind, id });
          },
          onEnd: (r) => setResult(r),
          onLock: (l) => {
            setLocked(l);
            if (!touch) {
              game?.setPaused(!l);
              if (l) {
                startedRef.current = true;
                setStarted(true);
              }
            }
          },
          onReady: () => setReady(true),
          onRoomGone: () => setErr("ห้องถูกปิดหรือขาดการเชื่อมต่อ"),
        },
      });
      gameRef.current = game;
      (window as unknown as { __game?: Game }).__game = game;
      game.radar = radarRef.current;
      try {
        await game.init();
      } catch (e) {
        console.error(e);
        setErr("เริ่มเกมไม่สำเร็จ: เบราว์เซอร์อาจไม่รองรับ WebGL");
      }
    })();
    return () => {
      disposed = true;
      game?.dispose();
      gameRef.current = null;
    };
  }, [cfg, needBrief, touch]);

  // ---- results -> server
  const posted = useRef(false);
  useEffect(() => {
    if (!result || !cfg || posted.current) return;
    posted.current = true;
    (async () => {
      const r = await postJson<{ reward: { coins: number; xp: number }; leveledUp: boolean }>("/api/match", {
        id: cfg.pid,
        mode: cfg.mode,
        kills: result.kills,
        deaths: result.deaths,
        headshots: result.headshots,
        wave: result.wave,
        duration: result.duration,
        won: result.won,
        difficulty: cfg.diff,
        chapter: cfg.chapter,
      });
      if (r.reward) setReward({ ...r.reward, leveledUp: r.leveledUp });
    })();
  }, [result, cfg]);

  // ---- scoreboard key
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.code === "Tab") {
        e.preventDefault();
        setShowScores(true);
      }
      if (e.code === "Escape" && gameRef.current?.compat && startedRef.current) {
        gameRef.current.setPaused(true);
        setLocked(false);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Tab") setShowScores(false);
    };
    window.addEventListener("keydown", dn);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", dn);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const startPlay = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    g.requestLock();
    if (touch) {
      g.setPaused(false);
      startedRef.current = true;
      setStarted(true);
      setTouchPaused(false);
      const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
      try {
        if (el.requestFullscreen) void el.requestFullscreen().catch(() => {});
        else el.webkitRequestFullscreen?.();
      } catch {
        /* ignore */
      }
    }
  }, [touch]);

  const updateSettings = (s: Settings) => {
    setSettings(s);
    settingsRef.current = s;
    saveSettings(s);
    const g = gameRef.current;
    if (g) {
      g.opts.settings = s;
      g.applySettings();
    }
  };

  const pauseTouch = () => {
    gameRef.current?.setPaused(true);
    setTouchPaused(true);
  };
  const resumeTouch = () => {
    gameRef.current?.setPaused(false);
    setTouchPaused(false);
    setShowSettings(false);
  };

  const leave = async () => {
    if (cfg?.room) await postJson(`/api/rooms/${cfg.room.code}`, { action: "leave", pid: cfg.pid });
    router.push("/");
  };

  const backToLobby = async () => {
    if (!cfg?.room) return;
    if (cfg.room.info.hostId === cfg.pid || gameRef.current?.isHost) await postJson(`/api/rooms/${cfg.room.code}`, { action: "back", pid: cfg.pid });
    router.push(`/lobby/${cfg.room.code}`);
  };

  const getSpread = useCallback(() => gameRef.current?.spreadPx ?? 20, []);

  // ---- render
  if (err) {
    return (
      <div className="bg-hero grid min-h-screen place-items-center p-6">
        <div className="panel max-w-md p-8 text-center">
          <div className="mb-3 text-5xl">⚠️</div>
          <p className="mb-5 text-lg">{err}</p>
          <button className="btn btn-primary" onClick={() => router.push("/")}>
            กลับสู่เมนูหลัก
          </button>
        </div>
      </div>
    );
  }

  if (needBrief && chapter) {
    const lines: Line[] = chapter.intro;
    const line = lines[Math.min(briefIdx, lines.length - 1)];
    return (
      <div className="bg-hero relative flex min-h-screen flex-col justify-end p-4 sm:p-10" onClick={() => (briefIdx + 1 >= lines.length ? setBriefDone(true) : setBriefIdx(briefIdx + 1))}>
        <div className="absolute left-0 right-0 top-10 text-center fade-up">
          <div className="text-sm tracking-[0.3em] text-emerald-300">CHAPTER {chapter.id}</div>
          <h1 className="title-glow mt-2 text-3xl font-black sm:text-5xl">{chapter.title}</h1>
          <p className="mt-2 text-slate-300">{chapter.sub}</p>
          <p className="mx-auto mt-4 max-w-xl text-sm text-slate-400">ภารกิจ: {chapter.brief}</p>
        </div>
        <div className="panel fade-up mx-auto w-full max-w-3xl p-5" key={briefIdx}>
          <div className="flex items-start gap-4">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white/10 text-4xl">{PORTRAIT[line.who] ?? "👤"}</div>
            <div>
              <div className="font-bold text-emerald-300">{line.who}</div>
              <p className="mt-1 text-lg leading-relaxed">{line.text}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
            <span>
              {briefIdx + 1}/{lines.length} — แตะเพื่อไปต่อ
            </span>
            <button
              className="btn !py-1 text-xs"
              onClick={(e) => {
                e.stopPropagation();
                setBriefDone(true);
              }}
            >
              ข้ามบทสนทนา
            </button>
          </div>
        </div>
      </div>
    );
  }

  const paused = started && !result && (touch ? touchPaused : !locked);
  const g = gameRef.current;
  const cur = hud ? WEAPON_MAP[hud.slots[hud.slot]?.id] : null;
  const isTeam = cfg?.mode === "tdm";

  return (
    <div className="no-select fixed inset-0 overflow-hidden bg-black">
      <div ref={containerRef} className="absolute inset-0" />

      {/* HUD */}
      {hud && started && !result && (
        <div className="pointer-events-none absolute inset-0">
          {/* vignette on low hp */}
          {hud.hp < 35 && !hud.dead && <div className="absolute inset-0 animate-pulse" style={{ boxShadow: "inset 0 0 160px rgba(255,0,30,0.45)" }} />}
          {hurt > 0 && <div key={"u" + hurt} className="hurt-flash absolute inset-0" style={{ boxShadow: "inset 0 0 200px rgba(255,0,30,0.75)" }} />}
          {heal > 0 && <div key={"h" + heal} className="hurt-flash absolute inset-0" style={{ boxShadow: "inset 0 0 160px rgba(60,255,160,0.45)" }} />}

          {/* hit direction */}
          {hud.hitDirs.map((d) => (
            <div key={"d" + d.id} className="dir-arc absolute left-1/2 top-1/2 h-0 w-0" style={{ transform: `rotate(${d.ang}deg)` }}>
              <div className="absolute" style={{ left: -70, top: -190, width: 140, height: 26, borderRadius: "50%", background: "radial-gradient(ellipse at center, rgba(255,40,60,0.95), rgba(255,40,60,0) 70%)" }} />
            </div>
          ))}

          {/* scope */}
          {hud.scope && (
            <div className="absolute inset-0" style={{ background: "radial-gradient(circle at center, transparent 0, transparent 30vmin, rgba(0,0,0,0.96) 30.6vmin)" }}>
              <div className="absolute left-1/2 top-1/2 h-px w-[61vmin] -translate-x-1/2 bg-black/80" />
              <div className="absolute left-1/2 top-1/2 h-[61vmin] w-px -translate-y-1/2 bg-black/80" />
              <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" />
            </div>
          )}

          {/* crosshair */}
          {!hud.scope && !hud.dead && (
            <div className="absolute left-1/2 top-1/2 h-0 w-0">
              <div className="absolute" style={{ left: 0, top: 0, width: 0, height: 0 }}>
                <div className="absolute" style={{ left: 0, top: 0 }}>
                  <div className="relative h-0 w-0">
                    <Crosshair s={settings.crosshair} getSpread={getSpread} />
                  </div>
                </div>
              </div>
            </div>
          )}
          {fx.id > 0 && (fx.kind === "hit" || fx.kind === "headshot" || fx.kind === "kill") && (
            <div key={"f" + fx.id} className="hm absolute left-1/2 top-1/2" style={{ width: 34, height: 34, color: fx.kind === "headshot" ? "#ff3b3b" : fx.kind === "kill" ? "#ffd23b" : "#ffffff" }}>
              {[0, 90, 180, 270].map((r) => (
                <div key={r} className="absolute left-1/2 top-1/2" style={{ transform: `rotate(${45 + r}deg)` }}>
                  <div style={{ width: fx.kind === "kill" ? 10 : 7, height: 2.5, background: "currentColor", transform: "translateX(8px)", boxShadow: "0 0 3px #000" }} />
                </div>
              ))}
            </div>
          )}

          {/* top center */}
          <div className="absolute left-1/2 top-2 w-[min(92vw,640px)] -translate-x-1/2 text-center">
            <div className="inline-flex items-center gap-3 rounded-full border border-white/10 bg-black/45 px-4 py-1.5 text-sm backdrop-blur">
              {isTeam && (
                <span className="font-black">
                  <span className="text-sky-400">{hud.teamScore[0]}</span> <span className="text-slate-400">:</span> <span className="text-rose-400">{hud.teamScore[1]}</span>
                </span>
              )}
              <span className="font-mono text-emerald-300">{hud.timer}</span>
              {hud.wave > 0 && (cfg?.mode === "survival" || cfg?.mode === "story") && <span className="text-amber-300">คลื่น {hud.wave}</span>}
              {hud.net && <span className="text-xs text-slate-400">📡 {hud.net.ping}ms{hud.net.host ? " (โฮสต์)" : ""}</span>}
            </div>
            <div className="mt-1 text-shadow text-base font-bold drop-shadow-[0_2px_2px_rgba(0,0,0,0.9)] sm:text-lg">{hud.objective}</div>
            {hud.sub && <div className="text-xs text-slate-300 drop-shadow-[0_2px_2px_rgba(0,0,0,0.9)] sm:text-sm">{hud.sub}</div>}
            {hud.boss && (
              <div className="mx-auto mt-2 w-full max-w-md">
                <div className="mb-0.5 text-xs font-bold text-rose-300">☠ {hud.boss.name}</div>
                <div className="h-3 overflow-hidden rounded-full border border-rose-400/50 bg-black/60">
                  <div className="h-full bg-gradient-to-r from-rose-600 to-orange-400 transition-all" style={{ width: `${(hud.boss.hp / hud.boss.max) * 100}%` }} />
                </div>
              </div>
            )}
          </div>

          {/* notice */}
          {hud.notice && (
            <div key={"n" + hud.notice.id} className="notice-pop absolute left-1/2 top-[22%] -translate-x-1/2 px-4 text-center">
              <span
                className={`title-glow text-3xl font-black sm:text-5xl ${hud.notice.kind === "danger" ? "text-rose-400" : hud.notice.kind === "good" ? "text-emerald-300" : hud.notice.kind === "wave" ? "text-amber-300" : "text-white"}`}
              >
                {hud.notice.text}
              </span>
            </div>
          )}

          {/* radar */}
          <div className="absolute left-2 top-2">
            <canvas
              ref={(el) => {
                radarRef.current = el;
                if (gameRef.current) gameRef.current.radar = el;
              }}
              width={touch ? 104 : 140} height={touch ? 104 : 140} className="rounded-full border border-white/20 shadow-lg" />
            {settings.showFps && <div className="mt-1 text-xs text-slate-300">{hud.fps} FPS</div>}
          </div>

          {/* kill feed */}
          <div className={`absolute right-2 flex w-[min(60vw,300px)] flex-col items-end gap-1 ${touch ? "top-12" : "top-2"}`}>
            {hud.feed.map((f) => (
              <div key={f.id} className={`fade-up flex items-center gap-1.5 rounded-md bg-black/55 px-2 py-1 text-xs ${f.mine ? "ring-1 ring-amber-300/70" : ""}`}>
                {f.killer && <span style={{ color: f.kc }} className="font-bold">{f.killer}</span>}
                <span className="text-slate-300">{f.killer ? (WEAPON_MAP[f.weapon]?.name ?? (f.weapon === "claw" ? "🧟" : "💥")) : "เสียชีวิต"}</span>
                {f.hs && <span className="text-red-400">🎯</span>}
                {f.killer && <span className="text-slate-400">→</span>}
                <span style={{ color: f.vc }} className="font-bold">{f.victim}</span>
              </div>
            ))}
          </div>

          {/* streak / points */}
          <div className={`absolute text-xs text-slate-200 drop-shadow ${touch ? "left-[118px] top-2" : "left-2 top-[155px]"}`}>
            <div>
              ⭐ <b>{hud.points}</b> คะแนน
            </div>
            <div>
              💀 {hud.kills} / ☠ {hud.deaths} {hud.streak >= 2 && <span className="text-amber-300">🔥x{hud.streak}</span>}
            </div>
          </div>

          {/* health */}
          <div className={`absolute ${touch ? "bottom-[172px] left-4 w-44" : "bottom-4 left-4 w-72"}`}>
            <div className="mb-1 flex items-center gap-2">
              <span className="text-2xl font-black drop-shadow">{hud.hp}</span>
              <span className="text-xs text-slate-300">HP</span>
              {hud.armor > 0 && (
                <span className="ml-2 text-sm font-bold text-sky-300">
                  🛡 {hud.armor}
                </span>
              )}
            </div>
            <div className="h-3 overflow-hidden rounded-full border border-white/20 bg-black/55">
              <div className={`h-full transition-all ${hud.hp < 35 ? "bg-red-500" : "bg-gradient-to-r from-emerald-400 to-lime-300"}`} style={{ width: `${(hud.hp / hud.maxHp) * 100}%` }} />
            </div>
            {hud.armor > 0 && (
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/55">
                <div className="h-full bg-sky-400" style={{ width: `${Math.min(100, hud.armor)}%` }} />
              </div>
            )}
          </div>

          {/* ammo & weapons */}
          <div className={`absolute flex flex-col items-end gap-1.5 ${touch ? "bottom-3 right-[250px]" : "bottom-4 right-4"}`}>
            <div className="flex gap-1.5">
              {hud.slots.map((s, i) => (
                <button
                  key={i}
                  onClick={() => g?.switchTo(i)}
                  className={`pointer-events-auto rounded-lg border px-2.5 py-1 text-[11px] ${i === hud.slot ? "border-emerald-300 bg-emerald-400/25 font-bold" : "border-white/15 bg-black/45 text-slate-300"}`}
                >
                  <span className="mr-1 text-slate-400">{i + 1}</span>
                  {s.name}
                </button>
              ))}
            </div>
            <div className="rounded-xl border border-white/15 bg-black/50 px-4 py-2 text-right backdrop-blur">
              <div className="text-xs text-slate-300">
                {hud.weaponName} · {hud.weaponType}
              </div>
              <div className="flex items-end justify-end gap-2">
                <span className={`text-4xl font-black leading-none ${hud.lowAmmo ? "text-red-400" : "text-white"}`}>{hud.mag}</span>
                <span className="text-lg text-slate-400">/ {hud.reserve}</span>
                <span className="ml-2 text-sm text-amber-300">💣{hud.grenades}</span>
              </div>
              {hud.reloading > 0 && (
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/15">
                  <div className="h-full bg-amber-300" style={{ width: `${hud.reloading * 100}%` }} />
                </div>
              )}
              {hud.mag === 0 && hud.reloading === 0 && <div className="text-xs font-bold text-red-400">กด R เพื่อรีโหลด</div>}
            </div>
            {cur && <div className="hidden text-[10px] text-slate-400 sm:block">ดาเมจ {cur.damage}{cur.pellets > 1 ? `×${cur.pellets}` : ""} · {cur.rpm} rpm</div>}
          </div>

          {/* dead */}
          {hud.dead && (
            <div className="absolute inset-0 grid place-items-center bg-black/40">
              <div className="text-center">
                <div className="title-glow text-5xl font-black text-rose-400">คุณถูกสังหาร</div>
                <div className="mt-2 text-lg text-slate-200">{hud.respawn > 0 && cfg?.mode !== "story" ? `เกิดใหม่ใน ${hud.respawn}` : cfg?.mode === "survival" ? "รอเพื่อนร่วมทีมหรือคลื่นถัดไป…" : "…"}</div>
              </div>
            </div>
          )}

          {(showScores || (touch && false)) && <Scoreboard hud={hud} isTeam={isTeam} />}
        </div>
      )}

      {/* touch controls */}
      {touch && started && !result && !paused && g && (
        <TouchControls
          game={g}
          scale={settings.touchScale}
          onScores={() => setShowScores((s) => !s)}
        />
      )}

      {/* loading */}
      {!ready && (
        <div className="bg-hero absolute inset-0 grid place-items-center">
          <div className="text-center">
            <div className="mx-auto mb-4 h-14 w-14 animate-spin rounded-full border-4 border-emerald-400 border-t-transparent" />
            <div className="text-lg font-bold">กำลังโหลดแมพและโมเดล 3D…</div>
            <div className="mt-1 text-sm text-slate-400">{cfg ? MAP_MAP[cfg.map]?.name : ""}</div>
          </div>
        </div>
      )}

      {/* click to start */}
      {ready && !started && !result && (
        <div className="absolute inset-0 grid cursor-pointer place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={startPlay}>
          <div className="panel fade-up max-w-xl p-6 text-center">
            <div className="text-sm tracking-[0.3em] text-emerald-300">{cfg ? MODES.find((m) => m.id === cfg.mode)?.tag : ""}</div>
            <h2 className="title-glow my-2 text-3xl font-black">{cfg ? MAP_MAP[cfg.map]?.name : ""}</h2>
            {cfg?.room && <p className="mb-2 text-sm text-slate-300">ห้อง {cfg.room.code} · ผู้เล่น {cfg.room.info.players.length} คน</p>}
            {!touch ? (
              <div className="mx-auto my-4 grid grid-cols-2 gap-x-6 gap-y-1 text-left text-sm text-slate-300">
                <span>WASD — เดิน</span>
                <span>เมาส์ซ้าย — ยิง (ถ้าเมาส์ไม่ล็อก: ลากเมาส์เพื่อหันมุมมอง)</span>
                <span>Shift — วิ่ง</span>
                <span>เมาส์ขวา — เล็ง (ADS)</span>
                <span>Space — กระโดด</span>
                <span>R — รีโหลด</span>
                <span>C — ย่อตัว</span>
                <span>G — ขว้างระเบิด</span>
                <span>1/2/3 หรือ ลูกกลิ้ง — เปลี่ยนปืน</span>
                <span>Tab — กระดานคะแนน</span>
              </div>
            ) : (
              <p className="my-4 text-sm text-slate-300">จอยซ้าย = เดิน · ลากขวา = หมุนมุมมอง · ปุ่มขวา = ยิง/เล็ง/กระโดด/รีโหลด</p>
            )}
            <button className="btn btn-primary !px-10 !py-3 text-lg">{touch ? "แตะเพื่อเริ่มเล่น" : "คลิกเพื่อเริ่มเล่น"}</button>
          </div>
        </div>
      )}

      {/* touch pause button */}
      {touch && started && !result && !paused && (
        <button className="absolute right-2 top-2 z-30 grid h-10 w-10 place-items-center rounded-full border border-white/20 bg-black/50 text-lg" onClick={pauseTouch}>
          ⏸
        </button>
      )}

      {/* pause */}
      {paused && (
        <div className="absolute inset-0 z-40 overflow-y-auto bg-black/70 p-4 backdrop-blur-sm">
          <div className="mx-auto my-auto max-w-4xl">
            <div className="panel fade-up mx-auto max-w-md p-6 text-center">
              <h2 className="mb-4 text-2xl font-black">⏸ หยุดเกมชั่วคราว</h2>
              <div className="grid gap-2">
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    if (touch) resumeTouch();
                    else gameRef.current?.requestLock();
                  }}
                >
                  ▶ เล่นต่อ
                </button>
                <button className="btn" onClick={() => setShowSettings((s) => !s)}>
                  🎯 เป้าเล็ง / การตั้งค่า
                </button>
                {cfg?.mode === "range" && (
                  <button className="btn" onClick={() => gameRef.current?.endMatch(true, "จบการฝึก", "ขอบคุณที่ฝึกซ้อม")}>
                    จบการฝึก
                  </button>
                )}
                <button className="btn btn-danger" onClick={() => void leave()}>
                  ออกจากเกม
                </button>
              </div>
              {cfg?.room && !touch && <p className="mt-3 text-xs text-slate-400">เกมออนไลน์ไม่หยุดเมื่อกด Esc</p>}
            </div>
            {showSettings && (
              <div className="mt-4">
                <SettingsPanel settings={settings} onChange={updateSettings} compact />
              </div>
            )}
          </div>
        </div>
      )}

      {/* result */}
      {result && (
        <div className="absolute inset-0 z-50 overflow-y-auto bg-black/80 p-4 backdrop-blur-sm">
          <div className="panel fade-up mx-auto my-6 max-w-2xl p-6">
            <div className="text-center">
              <div className="text-6xl">{result.won ? "🏆" : "💀"}</div>
              <h2 className={`title-glow mt-2 text-4xl font-black ${result.won ? "text-emerald-300" : "text-rose-400"}`}>{result.title}</h2>
              <p className="mt-1 text-slate-300">{result.sub}</p>
            </div>
            <div className="my-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["สังหาร", result.kills],
                ["ตาย", result.deaths],
                ["ยิงหัว", result.headshots],
                ["คะแนน", result.points],
              ].map(([k, v]) => (
                <div key={String(k)} className="rounded-xl bg-white/5 p-3 text-center">
                  <div className="text-2xl font-black">{v}</div>
                  <div className="text-xs text-slate-400">{k}</div>
                </div>
              ))}
            </div>
            {cfg?.mode !== "range" && (
              <div className="mb-4 rounded-xl border border-amber-300/30 bg-amber-300/10 p-3 text-center">
                {reward ? (
                  <div className="text-lg font-bold text-amber-200">
                    🪙 +{reward.coins} เหรียญ · ✨ +{reward.xp} XP {reward.leveledUp && <span className="ml-2 text-emerald-300">LEVEL UP!</span>}
                  </div>
                ) : (
                  <div className="text-slate-300">กำลังคำนวณรางวัล…</div>
                )}
              </div>
            )}
            {result.won && chapter && (
              <div className="mb-4 space-y-2 rounded-xl bg-white/5 p-3 text-sm">
                {chapter.outro.map((l, i) => (
                  <div key={i}>
                    <b className="text-emerald-300">{l.who}:</b> {l.text}
                  </div>
                ))}
              </div>
            )}
            <Scoreboard hud={null} rows={result.scores} isTeam={isTeam} inline />
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {cfg?.room ? (
                <button className="btn btn-primary" onClick={() => void backToLobby()}>
                  กลับล็อบบี้
                </button>
              ) : (
                <>
                  {result.won && chapter && CHAPTERS.find((c) => c.id === chapter.id + 1) && (
                    <button className="btn btn-primary" onClick={() => router.push(`/play?mode=story&chapter=${chapter.id + 1}&diff=${cfg?.diff}`)}>
                      บทถัดไป ▶
                    </button>
                  )}
                  <button className="btn" onClick={() => window.location.reload()}>
                    เล่นอีกครั้ง
                  </button>
                </>
              )}
              <button className="btn" onClick={() => void leave()}>
                เมนูหลัก
              </button>
              <button className="btn" onClick={() => router.push("/shop")}>
                🛒 ร้านค้า
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ scoreboard
function Scoreboard({ hud, rows, isTeam, inline = false }: { hud: HudState | null; rows?: HudState["scores"]; isTeam: boolean; inline?: boolean }) {
  const list = rows ?? hud?.scores ?? [];
  const body = (
    <div className={`${inline ? "" : "panel w-[min(94vw,560px)] p-4"}`}>
      {!inline && <h3 className="mb-2 text-center text-lg font-black">กระดานคะแนน</h3>}
      <table className="w-full text-sm">
        <thead className="text-xs text-slate-400">
          <tr>
            <th className="py-1 text-left">ผู้เล่น</th>
            <th>คิล</th>
            <th>ตาย</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id} className={`${r.me ? "bg-emerald-400/15 font-bold" : ""}`}>
              <td className="py-1">
                <span className={`mr-2 inline-block h-2 w-2 rounded-full ${isTeam ? (r.team === 0 ? "bg-sky-400" : "bg-rose-400") : "bg-amber-300"}`} />
                {r.name}
                {r.bot && <span className="ml-1 text-[10px] text-slate-500">BOT</span>}
              </td>
              <td className="text-center">{r.k}</td>
              <td className="text-center">{r.d}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  if (inline) return body;
  return <div className="absolute inset-0 grid place-items-center bg-black/40">{body}</div>;
}

// ------------------------------------------------------------------ touch controls
function TouchControls({ game, scale, onScores }: { game: Game; scale: number; onScores: () => void }) {
  const joyRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const lookId = useRef<number | null>(null);
  const last = useRef({ x: 0, y: 0 });
  const fireLast = useRef({ x: 0, y: 0 });
  const joySize = 132 * scale;

  const joyUpdate = (e: React.PointerEvent) => {
    const el = joyRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const max = r.width / 2;
    const d = Math.hypot(dx, dy);
    if (d > max) {
      dx = (dx / d) * max;
      dy = (dy / d) * max;
    }
    if (knobRef.current) knobRef.current.style.transform = `translate(${dx}px, ${dy}px)`;
    game.input.moveX = dx / max;
    game.input.moveY = -dy / max;
  };
  const joyEnd = () => {
    if (knobRef.current) knobRef.current.style.transform = "translate(0,0)";
    game.input.moveX = 0;
    game.input.moveY = 0;
  };

  const btn = (size: number) => ({ width: size * scale, height: size * scale });

  return (
    <div className="absolute inset-0 z-20 touch-none">
      {/* look layer */}
      <div
        className="absolute inset-0"
        onPointerDown={(e) => {
          if (lookId.current !== null) return;
          lookId.current = e.pointerId;
          last.current = { x: e.clientX, y: e.clientY };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (lookId.current !== e.pointerId) return;
          game.touchLook(e.clientX - last.current.x, e.clientY - last.current.y);
          last.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          if (lookId.current === e.pointerId) lookId.current = null;
        }}
        onPointerCancel={(e) => {
          if (lookId.current === e.pointerId) lookId.current = null;
        }}
      />
      {/* joystick */}
      <div
        ref={joyRef}
        className="absolute rounded-full border-2 border-white/25 bg-white/10"
        style={{ left: 22, bottom: 22, width: joySize, height: joySize }}
        onPointerDown={(e) => {
          e.stopPropagation();
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          joyUpdate(e);
        }}
        onPointerMove={(e) => {
          if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) joyUpdate(e);
        }}
        onPointerUp={joyEnd}
        onPointerCancel={joyEnd}
      >
        <div ref={knobRef} className="absolute left-1/2 top-1/2 -ml-7 -mt-7 h-14 w-14 rounded-full border border-white/40 bg-white/30" />
      </div>
      {/* fire */}
      <div
        className="absolute grid place-items-center rounded-full border-2 border-red-300/60 bg-red-500/35 text-3xl active:bg-red-500/60"
        style={{ right: 26, bottom: 40, ...btn(92) }}
        onPointerDown={(e) => {
          e.stopPropagation();
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          fireLast.current = { x: e.clientX, y: e.clientY };
          game.input.fire = true;
        }}
        onPointerMove={(e) => {
          if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
          game.touchLook(e.clientX - fireLast.current.x, e.clientY - fireLast.current.y);
          fireLast.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (game.input.fire = false)}
        onPointerCancel={() => (game.input.fire = false)}
      >
        🔫
      </div>
      <RoundBtn style={{ right: 136, bottom: 120, ...btn(60) }} label="🎯" onDown={() => (game.input.ads = !game.input.ads)} />
      <RoundBtn style={{ right: 130, bottom: 34, ...btn(58) }} label="⤒" onDown={() => game.press("jump")} />
      <RoundBtn style={{ right: 28, bottom: 146, ...btn(50) }} label="⇩" onDown={() => game.press("crouch")} />
      <RoundBtn style={{ right: 200, bottom: 50, ...btn(48) }} label="↻" onDown={() => game.press("reload")} />
      <RoundBtn style={{ right: 210, bottom: 110, ...btn(46) }} label="💣" onDown={() => game.press("grenade")} />
      <RoundBtn style={{ right: 28, bottom: 204, ...btn(46) }} label="⇄" onDown={() => game.press("swap")} />
      <RoundBtn style={{ right: 60, top: 8, ...btn(36) }} label="📊" onDown={onScores} />
    </div>
  );
}

function RoundBtn({ label, onDown, style }: { label: string; onDown: () => void; style: React.CSSProperties }) {
  return (
    <div
      className="absolute grid place-items-center rounded-full border border-white/30 bg-white/15 text-xl active:bg-white/35"
      style={style}
      onPointerDown={(e) => {
        e.stopPropagation();
        onDown();
      }}
    >
      {label}
    </div>
  );
}

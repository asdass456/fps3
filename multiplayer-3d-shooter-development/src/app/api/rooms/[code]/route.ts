import { NextResponse } from "next/server";
import { getRoom, joinRoom, publicInfo } from "@/lib/rooms";
import { cleanName, validId } from "@/lib/profile";
import { MAP_MAP } from "@/lib/maps";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const { code } = await ctx.params;
  const room = getRoom(code);
  if (!room) return NextResponse.json({ error: "ไม่พบห้อง" }, { status: 404 });
  const pid = new URL(req.url).searchParams.get("pid");
  if (pid) {
    const p = room.players.get(pid);
    if (p) p.lastSeen = Date.now();
  }
  return NextResponse.json({ room: publicInfo(room) });
}

export async function POST(req: Request, ctx: Ctx) {
  const { code } = await ctx.params;
  const room = getRoom(code);
  if (!room) return NextResponse.json({ error: "ไม่พบห้อง" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  if (!validId(body.pid)) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const pid: string = body.pid;
  const isHost = room.hostId === pid;

  switch (body.action) {
    case "join": {
      if (room.status === "playing" && !room.players.has(pid)) {
        return NextResponse.json({ error: "ห้องนี้กำลังเล่นอยู่" }, { status: 400 });
      }
      const err = joinRoom(room, pid, cleanName(body.name));
      if (err) return NextResponse.json({ error: err }, { status: 400 });
      break;
    }
    case "leave": {
      room.players.delete(pid);
      break;
    }
    case "team": {
      const p = room.players.get(pid);
      if (p && room.status === "lobby") p.team = p.team === 0 ? 1 : 0;
      break;
    }
    case "config": {
      if (!isHost || room.status !== "lobby") break;
      if (["survival", "tdm", "ffa"].includes(body.mode)) room.mode = body.mode;
      if (MAP_MAP[body.map]) room.map = body.map;
      if (["easy", "normal", "hard"].includes(body.diff)) room.diff = body.diff;
      if (typeof body.botsOn === "boolean") room.botsOn = body.botsOn;
      if ([10, 20, 30, 50].includes(Number(body.killLimit))) room.killLimit = Number(body.killLimit);
      if ([180, 300, 600].includes(Number(body.timeLimit))) room.timeLimit = Number(body.timeLimit);
      break;
    }
    case "start": {
      if (!isHost) return NextResponse.json({ error: "เฉพาะเจ้าของห้อง" }, { status: 403 });
      room.status = "playing";
      room.startedAt = Date.now();
      room.seed = Math.floor(Math.random() * 1e6);
      room.matchNo++;
      room.events = [];
      room.bots = [];
      for (const p of room.players.values()) p.state = null;
      break;
    }
    case "back": {
      if (isHost) {
        room.status = "lobby";
        room.bots = [];
      }
      break;
    }
  }
  const p = room.players.get(pid);
  if (p) p.lastSeen = Date.now();
  return NextResponse.json({ room: publicInfo(getRoom(code) ?? room) });
}

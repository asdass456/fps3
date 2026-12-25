"use client";
import { useCallback, useEffect, useState } from "react";
import type { ProfileDto } from "@/lib/profile";
import { getPlayerId, getSavedName, saveName } from "@/lib/settings";

export async function postJson<T = Record<string, unknown>>(url: string, body: unknown): Promise<T & { error?: string }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await res.json()) as T & { error?: string };
  } catch {
    return { error: "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้" } as T & { error?: string };
  }
}

export function useProfile() {
  const [profile, setProfile] = useState<ProfileDto | null>(null);
  const [pid, setPid] = useState("");

  const refresh = useCallback(async (name?: string) => {
    const id = getPlayerId();
    setPid(id);
    const r = await postJson<{ profile: ProfileDto }>("/api/profile", { id, name: name ?? (getSavedName() || undefined) });
    if (r.profile) {
      setProfile(r.profile);
      saveName(r.profile.name);
    }
    return r.profile ?? null;
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  return { profile, setProfile, pid, refresh };
}

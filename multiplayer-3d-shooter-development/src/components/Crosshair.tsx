"use client";
import { useEffect, useRef } from "react";
import type { CrosshairSettings } from "@/lib/settings";

export function Crosshair({ s, getSpread, scale = 1 }: { s: CrosshairSettings; getSpread?: () => number; scale?: number }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!getSpread || !s.dynamic) {
      ref.current?.style.setProperty("--sp", "0");
      return;
    }
    let raf = 0;
    let cur = 0;
    const loop = () => {
      const target = Math.min(60, Math.max(0, getSpread() - 4));
      cur += (target - cur) * 0.35;
      ref.current?.style.setProperty("--sp", cur.toFixed(2));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [getSpread, s.dynamic]);

  const t = s.thickness * scale;
  const size = s.size * scale;
  const gap = s.gap * scale;
  const common: React.CSSProperties = {
    position: "absolute",
    left: "50%",
    top: "50%",
    background: s.color,
    boxShadow: s.outline ? "0 0 0 1px rgba(0,0,0,0.85)" : "none",
  };
  const off = `calc(${gap}px + var(--sp, 0) * 1px)`;
  const bar = (dir: "t" | "b" | "l" | "r") => {
    const horizontal = dir === "l" || dir === "r";
    const style: React.CSSProperties = { ...common, width: horizontal ? size : t, height: horizontal ? t : size };
    if (dir === "t") style.transform = `translate(-50%, calc(-100% - ${off}))`;
    if (dir === "b") style.transform = `translate(-50%, ${off})`;
    if (dir === "l") style.transform = `translate(calc(-100% - ${off}), -50%)`;
    if (dir === "r") style.transform = `translate(${off}, -50%)`;
    return <div key={dir} style={style} />;
  };
  const dot = <div key="dot" style={{ ...common, width: Math.max(2, t + 1), height: Math.max(2, t + 1), borderRadius: "50%", transform: "translate(-50%,-50%)" }} />;
  let content: React.ReactNode;
  switch (s.style) {
    case "dot":
      content = dot;
      break;
    case "circle":
      content = (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: `calc(${(gap + size) * 2}px + var(--sp, 0) * 2px)`,
            height: `calc(${(gap + size) * 2}px + var(--sp, 0) * 2px)`,
            borderRadius: "50%",
            border: `${t}px solid ${s.color}`,
            boxShadow: s.outline ? "0 0 0 1px rgba(0,0,0,0.85), inset 0 0 0 1px rgba(0,0,0,0.85)" : "none",
            transform: "translate(-50%,-50%)",
          }}
        />
      );
      break;
    case "tcross":
      content = ["b", "l", "r"].map((d) => bar(d as "b" | "l" | "r"));
      break;
    case "crossdot":
      content = [...["t", "b", "l", "r"].map((d) => bar(d as "t" | "b" | "l" | "r")), dot];
      break;
    case "chevron":
      content = (
        <>
          <div style={{ ...common, width: size, height: t, transformOrigin: "100% 50%", transform: `translate(-100%, calc(-50% + ${gap}px + var(--sp, 0) * 1px)) rotate(35deg)` }} />
          <div style={{ ...common, width: size, height: t, transformOrigin: "0% 50%", transform: `translate(0, calc(-50% + ${gap}px + var(--sp, 0) * 1px)) rotate(-35deg)` }} />
        </>
      );
      break;
    default:
      content = ["t", "b", "l", "r"].map((d) => bar(d as "t" | "b" | "l" | "r"));
  }
  return (
    <div ref={ref} className="pointer-events-none absolute inset-0" style={{ opacity: s.opacity }}>
      {content}
      {s.dot && s.style !== "dot" && s.style !== "crossdot" && dot}
    </div>
  );
}

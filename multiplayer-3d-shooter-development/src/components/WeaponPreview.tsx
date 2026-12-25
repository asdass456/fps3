"use client";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { makeEnv, makeGun } from "@/game/assets";
import { WEAPON_MAP } from "@/lib/weapons";

export function WeaponPreview({ weaponId, className = "" }: { weaponId: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    const def = WEAPON_MAP[weaponId];
    if (!el || !def) return;
    let disposed = false;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block";
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.environment = makeEnv(renderer);
    scene.environmentIntensity = 1.1;
    const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    cam.position.set(0, 0.35, 2.5);
    cam.lookAt(0, 0, 0);
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(2, 3, 3);
    const rim = new THREE.DirectionalLight(def.color, 2.2);
    rim.position.set(-3, 1, -2);
    scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.35));
    const pivot = new THREE.Group();
    scene.add(pivot);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.25, 0.04, 48), new THREE.MeshStandardMaterial({ color: 0x182235, metalness: 0.7, roughness: 0.35 }));
    disc.position.y = -0.55;
    scene.add(disc);
    void makeGun(def).then((g) => {
      if (disposed) return;
      const s = 1.7 / def.len;
      g.group.scale.setScalar(s);
      g.group.rotation.y = Math.PI / 2;
      pivot.add(g.group);
    });
    const resize = () => {
      const w = el.clientWidth || 300;
      const h = el.clientHeight || 220;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    let t = 0;
    renderer.setAnimationLoop(() => {
      t += 0.012;
      pivot.rotation.y = t;
      pivot.position.y = Math.sin(t * 2) * 0.03;
      renderer.render(scene, cam);
    });
    return () => {
      disposed = true;
      ro.disconnect();
      renderer.setAnimationLoop(null);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [weaponId]);

  return <div ref={ref} className={className} />;
}

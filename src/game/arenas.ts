import * as THREE from 'three';
import type { ArenaId } from './characters';

export interface ArenaBuild {
  group: THREE.Group;
  update: (time: number) => void;
  bgColor: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
}

const bgLoader = new THREE.TextureLoader();

// Per-arena vertical offset computed so camera ray through fighters' boots (Y=0, Z=0)
// hits the exact painted fighting floor/rails/asphalt on the background plane at Z=-5.2
const ARENA_LAYOUT: Record<ArenaId, { y: number; bgHex: number; floorOpacity: number }> = {
  tram: { y: 8.2, bgHex: 0x0c131c, floorOpacity: 0.14 },
  overpass: { y: 9.0, bgHex: 0x0b1018, floorOpacity: 0.12 },
  courtyard: { y: 9.1, bgHex: 0x0d1218, floorOpacity: 0.12 },
};

export function buildArena(id: ArenaId): ArenaBuild {
  const group = new THREE.Group();
  const animated: ((t: number) => void)[] = [];
  const cfg = ARENA_LAYOUT[id];

  const imgUrl = `./arenas/${id}.jpg`;
  const tex = bgLoader.load(imgUrl);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;

  // Extended 1440x1080 stage backdrop: original 16:9 art stays at identical world coordinates
  // while the extra bottom pavement fills cleanly behind the HUD footer with zero dark-blue gap
  const bgPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 25.5),
    new THREE.MeshBasicMaterial({ map: tex, depthWrite: false })
  );
  bgPlane.position.set(0, cfg.y - 3.1875, -5.2);
  group.add(bgPlane);

  // Subtle translucent wet-floor tint to anchor fighter contact shadows without covering artwork
  const floorMat = new THREE.MeshBasicMaterial({
    color: cfg.bgHex,
    transparent: true,
    opacity: cfg.floorOpacity,
    depthWrite: false,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(46, 12), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -0.02, -0.2);
  group.add(floor);

  // ---- ATMOSPHERIC WEATHER PER LOCATION ----
  if (id === 'overpass') {
    const count = 240;
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 30;
      positions[i * 3 + 1] = Math.random() * 14;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 6 + 0.5;
      speeds[i] = 14 + Math.random() * 10;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xbce3ff,
      size: 0.14,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const rain = new THREE.Points(geo, mat);
    group.add(rain);

    let lastT = 0;
    animated.push((t) => {
      const dt = Math.min(0.05, Math.max(0.001, t - lastT || 0.016));
      lastT = t;
      const arr = geo.attributes.position.array as Float32Array;
      for (let i = 0; i < count; i++) {
        arr[i * 3] -= 2.8 * dt;
        arr[i * 3 + 1] -= speeds[i] * dt;
        if (arr[i * 3 + 1] < 0) {
          arr[i * 3 + 1] = 12 + Math.random() * 3;
          arr[i * 3] = (Math.random() - 0.5) * 30 + 2;
        }
      }
      geo.attributes.position.needsUpdate = true;
    });
  } else if (id === 'tram') {
    const count = 90;
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 28;
      positions[i * 3 + 1] = Math.random() * 7;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 4 - 0.5;
      speeds[i] = 0.7 + Math.random() * 0.9;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xdbeafe,
      size: 0.4,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    const mist = new THREE.Points(geo, mat);
    group.add(mist);

    let lastT = 0;
    animated.push((t) => {
      const dt = Math.min(0.05, Math.max(0.001, t - lastT || 0.016));
      lastT = t;
      const arr = geo.attributes.position.array as Float32Array;
      for (let i = 0; i < count; i++) {
        arr[i * 3] += 0.9 * dt;
        arr[i * 3 + 1] += speeds[i] * dt;
        if (arr[i * 3 + 1] > 7.5 || arr[i * 3] > 14) {
          arr[i * 3 + 1] = 0.1 + Math.random() * 1.2;
          arr[i * 3] = (Math.random() - 0.5) * 28;
        }
      }
      geo.attributes.position.needsUpdate = true;
    });
  } else {
    const count = 130;
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 28;
      positions[i * 3 + 1] = Math.random() * 12;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 5 + 0.3;
      speeds[i] = 5.5 + Math.random() * 4.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 0.1,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const drizzle = new THREE.Points(geo, mat);
    group.add(drizzle);

    let lastT = 0;
    animated.push((t) => {
      const dt = Math.min(0.05, Math.max(0.001, t - lastT || 0.016));
      lastT = t;
      const arr = geo.attributes.position.array as Float32Array;
      for (let i = 0; i < count; i++) {
        arr[i * 3] -= 0.7 * dt;
        arr[i * 3 + 1] -= speeds[i] * dt;
        if (arr[i * 3 + 1] < 0) {
          arr[i * 3 + 1] = 11 + Math.random() * 2;
          arr[i * 3] = (Math.random() - 0.5) * 28;
        }
      }
      geo.attributes.position.needsUpdate = true;
    });
  }

  return {
    group,
    update: (t) => animated.forEach((fn) => fn(t)),
    bgColor: cfg.bgHex,
    fogColor: cfg.bgHex,
    fogNear: 30,
    fogFar: 65,
  };
}

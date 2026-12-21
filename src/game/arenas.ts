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

export function buildArena(id: ArenaId): ArenaBuild {
  const group = new THREE.Group();
  const animated: ((t: number) => void)[] = [];

  const imgUrl = `./arenas/${id}.jpg`;
  const tex = bgLoader.load(imgUrl);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;

  // Oversized crisp pixel-art stage backdrop so it fills 100% of ultrawide screens with zero bottom/side gaps
  const bgPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 24.75),
    new THREE.MeshBasicMaterial({ map: tex, depthWrite: false })
  );
  bgPlane.position.set(0, 5.1, -5.2);
  group.add(bgPlane);

  // Subtle wet floor plane that grounds shadows & reflects tint
  const floorMat = new THREE.MeshBasicMaterial({
    color: id === 'overpass' ? 0x0b1220 : id === 'tram' ? 0x0f1724 : 0x10141a,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(46, 12), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -0.01, -0.2);
  group.add(floor);

  // Ambient soft tint strip right on the fighting line
  const accentColor = id === 'tram' ? 0x38bdf8 : id === 'overpass' ? 0xf472b6 : 0xf5c542;
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 0.08),
    new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    })
  );
  line.rotation.x = -Math.PI / 2;
  line.position.set(0, 0.01, 0.65);
  group.add(line);

  // ---- ATMOSPHERIC WEATHER PER LOCATION ----
  if (id === 'overpass') {
    // Heavy slanted rain streaks
    const count = 240;
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 28;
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
      opacity: 0.65,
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
          arr[i * 3] = (Math.random() - 0.5) * 28 + 2;
        }
      }
      geo.attributes.position.needsUpdate = true;
    });
  } else if (id === 'tram') {
    // Rising steam / industrial night mist drifting across the tracks
    const count = 90;
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 26;
      positions[i * 3 + 1] = Math.random() * 7;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 4 - 0.5;
      speeds[i] = 0.7 + Math.random() * 0.9;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xdbeafe,
      size: 0.42,
      transparent: true,
      opacity: 0.22,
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
          arr[i * 3] = (Math.random() - 0.5) * 26;
        }
      }
      geo.attributes.position.needsUpdate = true;
    });
  } else {
    // Light courtyard drizzle & warm streetlamp dust
    const count = 130;
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 26;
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
      opacity: 0.45,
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
          arr[i * 3] = (Math.random() - 0.5) * 26;
        }
      }
      geo.attributes.position.needsUpdate = true;
    });
  }

  return {
    group,
    update: (t) => animated.forEach((fn) => fn(t)),
    bgColor: 0x0b1018,
    fogColor: 0x0b1018,
    fogNear: 28,
    fogFar: 60,
  };
}

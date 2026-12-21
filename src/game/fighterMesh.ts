import * as THREE from 'three';
import type { AttackKind, FighterSpec, FighterState } from './characters';

/**
 * Extended 16-frame sprite atlas layout (4 columns x 4 rows):
 *   0  (0,0): Idle stance A
 *   1  (1,0): Idle stance B (breathing)
 *   2  (2,0): Walk cycle frame 1
 *   3  (3,0): Walk cycle frame 2
 *   4  (0,1): Walk cycle frame 3
 *   5  (1,1): Walk cycle frame 4
 *   6  (2,1): Light attack (jab / slap)
 *   7  (3,1): Heavy attack (high kick / haymaker / wide hook)
 *   8  (0,2): Low crouch guard
 *   9  (1,2): Low sweep kick
 *   10 (2,2): Rising uppercut / anti-air
 *   11 (3,2): Mid-air flying kick
 *   12 (0,3): Defensive block
 *   13 (1,3): Hitstun reeling back
 *   14 (2,3): Knocked out lying flat on ground (true native KO pose!)
 *   15 (3,3): Signature special move pose
 */
const ATLAS_COLS = 4;
const ATLAS_ROWS = 4;

const textureCache = new Map<string, THREE.Texture>();
const loader = new THREE.TextureLoader();

function getAtlasTexture(url: string): THREE.Texture {
  const existing = textureCache.get(url);
  if (existing) return existing;
  const tex = loader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  textureCache.set(url, tex);
  return tex;
}

export interface FighterRig {
  root: THREE.Group;
  shadowMesh: THREE.Mesh;
  auraMesh: THREE.Mesh;
  spriteMesh: THREE.Mesh;
  applyPose: (
    state: FighterState,
    stateTime: number,
    attackKind: AttackKind | null,
    attackProgress: number,
    facing: 1 | -1,
    hitFlash: boolean,
    specialActive: boolean
  ) => void;
  dispose: () => void;
}

function selectFrame(
  state: FighterState,
  t: number,
  attackKind: AttackKind | null,
  ap: number
): { frame: number; squashX: number; squashY: number; rotZ: number; offsetY: number } {
  let frame = 0;
  let squashX = 1;
  let squashY = 1;
  let rotZ = 0;
  let offsetY = 0;

  if (state === 'idle') {
    // Authentic 2-frame breathing guard loop
    const step = Math.floor(t * 2.4) % 2;
    frame = step === 0 ? 0 : 1;
    const breath = Math.sin(t * 4.8);
    squashY = 1 + breath * 0.012;
  } else if (state === 'walk') {
    // Smooth 4-frame arcade walk cycle (frames 2, 3, 4, 5)
    const walkIdx = Math.floor(t * 10) % 4;
    frame = 2 + walkIdx;
    offsetY = Math.abs(Math.sin(t * 10 * (Math.PI / 2))) * 0.05;
  } else if (state === 'jump') {
    frame = 11;
    squashY = 1.03;
    squashX = 0.98;
  } else if (state === 'crouch') {
    frame = 8;
  } else if (state === 'block') {
    frame = 12;
    squashX = 1.02;
    squashY = 0.98;
  } else if (state === 'parry') {
    frame = 15;
    squashX = 1.03 + Math.sin(t * 24) * 0.018;
    squashY = 1.02;
  } else if (state === 'hitstun') {
    frame = 13;
    rotZ = -0.04;
  } else if (state === 'knockdown' || state === 'defeat') {
    // Dedicated flat-on-the-ground KO sprite! Zero rotation hacks, zero floor clipping!
    frame = 14;
    offsetY = 0.02;
  } else if (state === 'wakeup') {
    const k = Math.min(1, t * 3.0);
    frame = k < 0.45 ? 14 : k < 0.8 ? 8 : 0;
  } else if (state === 'victory') {
    frame = Math.sin(t * 3.4) > -0.15 ? 15 : 0;
    squashY = 1.02;
  } else if (state === 'attack' || state === 'special') {
    if (attackKind === 'light') {
      frame = ap < 0.14 ? 1 : ap < 0.78 ? 6 : 0;
      if (frame === 6) squashX = 1.05;
    } else if (attackKind === 'heavy') {
      frame = ap < 0.18 ? 1 : ap < 0.82 ? 7 : 0;
      if (frame === 7) squashX = 1.06;
    } else if (attackKind === 'uppercut') {
      frame = ap < 0.14 ? 8 : ap < 0.86 ? 10 : 0;
      if (frame === 10) {
        squashY = 1.05;
        offsetY = Math.sin(Math.min(1, ap * 1.15) * Math.PI) * 0.25;
      }
    } else if (attackKind === 'sweep') {
      frame = ap < 0.14 ? 8 : ap < 0.82 ? 9 : 8;
    } else if (attackKind === 'airKick') {
      frame = 11;
      squashX = 1.04;
    } else if (attackKind === 'special') {
      frame = ap < 0.12 ? 1 : 15;
      if (frame === 15) {
        squashX = 1.05 + Math.sin(t * 28) * 0.02;
        squashY = 1.02;
      }
    }
  }

  return { frame, squashX, squashY, rotZ, offsetY };
}

export function createFighterRig(spec: FighterSpec, isMirrorP2 = false): FighterRig {
  const root = new THREE.Group();

  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(1.18, 24),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.02;
  shadowMesh.scale.set(1.0, 0.34, 1.0);
  root.add(shadowMesh);

  const auraMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.32, 32),
    new THREE.MeshBasicMaterial({
      color: spec.accentColor,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  auraMesh.rotation.x = -Math.PI / 2;
  auraMesh.position.y = 0.04;
  root.add(auraMesh);

  const baseTex = getAtlasTexture(`./sprites/${spec.id}.png`);
  const tex = baseTex.clone();
  tex.needsUpdate = true;
  tex.repeat.set(1 / ATLAS_COLS, 1 / ATLAS_ROWS);

  // Dedicated neutral jump texture (so normal jumps never look like flying kicks!)
  const jumpTex = getAtlasTexture(`./sprites/${spec.id}_jump.png`);

  const spriteHeight = 3.72 * spec.scaleY;
  const spriteWidth = 3.72 * spec.scaleX;

  const geo = new THREE.PlaneGeometry(spriteWidth, spriteHeight);
  geo.translate(0, spriteHeight / 2 - 0.06, 0);

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.14,
    side: THREE.DoubleSide,
    color: isMirrorP2 ? 0xd8d8ff : 0xffffff,
  });

  const spriteMesh = new THREE.Mesh(geo, mat);
  spriteMesh.position.set(0, 0, 0);
  root.add(spriteMesh);

  let currentFrame = -1;

  const setAtlasFrame = (frameIndex: number) => {
    if (frameIndex === currentFrame) return;
    currentFrame = frameIndex;
    const col = frameIndex % ATLAS_COLS;
    const row = Math.floor(frameIndex / ATLAS_COLS);
    tex.offset.set(col / ATLAS_COLS, (ATLAS_ROWS - 1 - row) / ATLAS_ROWS);
  };

  setAtlasFrame(0);

  const baseTint = isMirrorP2 ? 0xcfd4ff : 0xffffff;

  const applyPose = (
    state: FighterState,
    stateTime: number,
    attackKind: AttackKind | null,
    ap: number,
    facing: 1 | -1,
    hitFlash: boolean,
    specialActive: boolean
  ) => {
    const pose = selectFrame(state, stateTime, attackKind, ap);
    if (state === 'jump') {
      if (mat.map !== jumpTex) {
        mat.map = jumpTex;
        mat.needsUpdate = true;
      }
    } else {
      if (mat.map !== tex) {
        mat.map = tex;
        mat.needsUpdate = true;
      }
      setAtlasFrame(pose.frame);
    }

    spriteMesh.scale.set(facing * pose.squashX, pose.squashY, 1);
    spriteMesh.rotation.z = facing * pose.rotZ;
    spriteMesh.position.y = pose.offsetY;

    if (hitFlash) {
      mat.color.setHex(0xff9999);
    } else if (specialActive) {
      mat.color.setHex(0xffffff);
    } else {
      mat.color.setHex(baseTint);
    }

    const auraMat = auraMesh.material as THREE.MeshBasicMaterial;
    if (state === 'parry' || specialActive) {
      auraMat.opacity = 0.72 + Math.sin(stateTime * 24) * 0.2;
      const pulse = 1.0 + Math.sin(stateTime * 18) * 0.14;
      auraMesh.scale.set(pulse, pulse * 0.42, 1);
    } else {
      auraMat.opacity = 0;
    }
  };

  const dispose = () => {
    geo.dispose();
    mat.dispose();
    tex.dispose();
    shadowMesh.geometry.dispose();
    (shadowMesh.material as THREE.Material).dispose();
    auraMesh.geometry.dispose();
    (auraMesh.material as THREE.Material).dispose();
  };

  return {
    root,
    shadowMesh,
    auraMesh,
    spriteMesh,
    applyPose,
    dispose,
  };
}

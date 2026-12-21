import * as THREE from 'three';
import type { AttackKind, FighterSpec, FighterState } from './characters';

/**
 * Sprite atlas layout (4 columns x 2 rows = 8 frames, generated per fighter):
 *   0 (col 0, row 0): Idle fighting stance
 *   1 (col 1, row 0): Walk / step forward
 *   2 (col 2, row 0): Light attack (jab / slap)
 *   3 (col 3, row 0): Heavy attack (kick / wide hook / haymaker)
 *   4 (col 0, row 1): Rising uppercut / anti-air
 *   5 (col 1, row 1): Defensive block
 *   6 (col 2, row 1): Hitstun / reeling back
 *   7 (col 3, row 1): Signature special move pose
 */
const ATLAS_COLS = 4;
const ATLAS_ROWS = 2;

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
    frame = 0;
    const breath = Math.sin(t * 5.2);
    squashY = 1 + breath * 0.025;
    squashX = 1 - breath * 0.018;
  } else if (state === 'walk') {
    const cycle = Math.floor(t * 8) % 2;
    frame = cycle === 0 ? 1 : 0;
    offsetY = Math.abs(Math.sin(t * 12)) * 0.1;
    rotZ = -0.04;
  } else if (state === 'jump') {
    frame = 4;
    squashY = 1.06;
    squashX = 0.96;
  } else if (state === 'crouch') {
    frame = 5;
    squashY = 0.78;
    squashX = 1.12;
  } else if (state === 'block') {
    frame = 5;
    squashX = 1.03;
    squashY = 0.97;
  } else if (state === 'parry') {
    frame = 7;
    squashX = 1.04 + Math.sin(t * 24) * 0.02;
    squashY = 1.02;
  } else if (state === 'hitstun') {
    frame = 6;
    rotZ = -0.08;
    squashX = 1.04;
    squashY = 0.96;
  } else if (state === 'knockdown' || state === 'defeat') {
    // Rotate sprite flat ON TOP of the floor (positive Y offset keeps body completely visible!)
    frame = 6;
    rotZ = 1.48;
    offsetY = 0.62;
    squashX = 0.96;
    squashY = 0.96;
  } else if (state === 'wakeup') {
    const k = Math.min(1, t * 2.8);
    frame = k < 0.5 ? 6 : 0;
    rotZ = (1 - k) * 1.3;
    offsetY = (1 - k) * 0.56;
  } else if (state === 'victory') {
    frame = Math.sin(t * 4) > 0 ? 7 : 0;
    offsetY = Math.abs(Math.sin(t * 6)) * 0.12;
    squashY = 1.03;
  } else if (state === 'attack' || state === 'special') {
    // Frame-by-frame anticipation -> active -> follow-through feel!
    if (attackKind === 'light') {
      frame = ap < 0.18 ? 0 : ap < 0.76 ? 2 : 0;
      if (frame === 2) {
        squashX = 1.08;
        squashY = 0.97;
      }
    } else if (attackKind === 'heavy') {
      frame = ap < 0.2 ? 0 : ap < 0.8 ? 3 : 0;
      if (frame === 3) {
        squashX = 1.1;
        squashY = 0.96;
      }
    } else if (attackKind === 'uppercut') {
      frame = ap < 0.16 ? 5 : ap < 0.84 ? 4 : 0;
      if (frame === 4) {
        squashY = 1.08;
        offsetY = Math.sin(Math.min(1, ap * 1.2) * Math.PI) * 0.28;
      }
    } else if (attackKind === 'sweep') {
      frame = ap < 0.15 ? 5 : ap < 0.8 ? 3 : 5;
      squashY = 0.74;
      squashX = 1.16;
      rotZ = -0.18;
    } else if (attackKind === 'airKick') {
      frame = 3;
      rotZ = -0.08;
      squashX = 1.06;
    } else if (attackKind === 'special') {
      frame = ap < 0.14 ? 0 : 7;
      if (frame === 7) {
        squashX = 1.08 + Math.sin(t * 30) * 0.03;
        squashY = 1.02;
      }
    }
  }

  return { frame, squashX, squashY, rotZ, offsetY };
}

export function createFighterRig(spec: FighterSpec, isMirrorP2 = false): FighterRig {
  const root = new THREE.Group();

  // Soft grounded contact shadow matching classic arcade depth
  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(1.18, 24),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.02;
  shadowMesh.scale.set(1.0, 0.36, 1.0);
  root.add(shadowMesh);

  // Subtle ground ring glow for active specials / parry stance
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

  // Clone texture handle so each fighter has independent UV offset / repeat
  const baseTex = getAtlasTexture(`./sprites/${spec.id}.png`);
  const tex = baseTex.clone();
  tex.needsUpdate = true;
  tex.repeat.set(1 / ATLAS_COLS, 1 / ATLAS_ROWS);

  const spriteHeight = 3.55 * spec.scaleY;
  const spriteWidth = 3.55 * spec.scaleX;

  const geo = new THREE.PlaneGeometry(spriteWidth, spriteHeight);
  // Shift geometry up so local Y = 0 is exactly the fighter's boots!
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
    setAtlasFrame(pose.frame);

    spriteMesh.scale.set(facing * pose.squashX, pose.squashY, 1);
    spriteMesh.rotation.z = facing * pose.rotZ;
    spriteMesh.position.y = pose.offsetY;

    // Sharp hit flash & subtle special accent tint
    if (hitFlash) {
      mat.color.setHex(0xff9999);
    } else if (specialActive) {
      mat.color.setHex(0xffffff);
    } else {
      mat.color.setHex(baseTint);
    }

    // Aura ring under feet during parry or special move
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

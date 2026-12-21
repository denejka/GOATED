import * as THREE from 'three';
import {
  type AiDifficulty,
  type ArenaId,
  type AttackKind,
  type AttackSpec,
  type FighterId,
  type FighterSpec,
  type FighterState,
  type GameMode,
  getFighter,
} from './characters';
import { buildArena, type ArenaBuild } from './arenas';
import { createFighterRig, type FighterRig } from './fighterMesh';
import { sfx } from '../audio/sfx';
import { DEFAULT_P1_KEYS, DEFAULT_P2_KEYS, type KeyBindings } from '../settings';
import type { InputSnapshot, NetFighterState, NetStatePayload } from '../net/p2p';

const STAGE_HALF_WIDTH = 9.4;
const GRAVITY = -32.0;
const ROUND_TIME = 99;
const ROUNDS_TO_WIN = 2;

export interface HudSnapshot {
  phase: 'intro' | 'fight' | 'ko' | 'matchOver';
  banner: string;
  bannerSub: string;
  timer: number;
  round: number;
  p1: {
    id: FighterId;
    name: string;
    portrait: string;
    hp: number;
    maxHp: number;
    energy: number;
    wins: number;
    combo: number;
    specialCooldown: number;
    specialMaxCooldown: number;
    specialName: string;
    accentHex: string;
  };
  p2: {
    id: FighterId;
    name: string;
    portrait: string;
    hp: number;
    maxHp: number;
    energy: number;
    wins: number;
    combo: number;
    specialCooldown: number;
    specialMaxCooldown: number;
    specialName: string;
    accentHex: string;
  };
  winner: 'p1' | 'p2' | null;
  noirActive: boolean;
  callout: string;
  calloutColor: string;
}

interface FighterRuntime {
  slot: 'p1' | 'p2';
  spec: FighterSpec;
  rig: FighterRig;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  energy: number;
  state: FighterState;
  stateTime: number;
  attackKind: AttackKind | null;
  attackHasHit: boolean;
  specialCooldown: number;
  combo: number;
  comboTimer: number;
  hitFlashTimer: number;
  stunLeft: number;
  slowTimer: number;
  wins: number;
  input: InputSnapshot;
  prevInput: InputSnapshot;
  // Special effect state
  parryActive: boolean;
  parryBonus: boolean;
  specialFired: boolean;
  blockHoldTime: number;
  attackLockout: number;
}

interface Projectile {
  owner: 'p1' | 'p2';
  mesh: THREE.Mesh;
  x: number;
  y: number;
  vx: number;
  life: number;
  damage: number;
  chipDamage: number;
  knockbackX: number;
  launchY: number;
  hitstun: number;
  blockstun: number;
  radius: number;
}

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  grow: number;
  vy: number;
}

interface Afterimage {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

function emptyInput(): InputSnapshot {
  return {
    left: false, right: false, up: false, down: false,
    block: false, light: false, heavy: false, special: false,
  };
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private arena: ArenaBuild | null = null;
  private noirOverlay: HTMLElement | null;
  private flashOverlay: HTMLElement | null;

  private p1: FighterRuntime | null = null;
  private p2: FighterRuntime | null = null;
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private rings: ShockRing[] = [];
  private afterimages: Afterimage[] = [];
  private ghostAccum = 0;

  public mode: GameMode = 'arcade';
  public aiDifficulty: AiDifficulty = 'extreme';
  public running = false;
  public isOnlineHost = true;

  private phase: 'intro' | 'fight' | 'ko' | 'matchOver' = 'intro';
  private phaseTimer = 0;
  private round = 1;
  private timer = ROUND_TIME;
  private banner = '';
  private bannerSub = '';
  private callout = '';
  private calloutColor = '#facc15';
  private calloutTimer = 0;
  private winner: 'p1' | 'p2' | null = null;

  private hitstop = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private noirTimer = 0;
  private flashTimer = 0;
  private globalTime = 0;
  private rafId = 0;
  private lastFrame = 0;

  private keys = new Set<string>();
  private p1Keys: KeyBindings = { ...DEFAULT_P1_KEYS };
  private p2Keys: KeyBindings = { ...DEFAULT_P2_KEYS };
  private remoteInput: InputSnapshot = emptyInput();
  private aiTimer = 0;
  private aiDecision: InputSnapshot = emptyInput();

  public onHudUpdate?: (snap: HudSnapshot) => void;
  public onNetState?: (state: NetStatePayload) => void;
  public onNetInput?: (input: InputSnapshot) => void;
  public onDamagePop?: (text: string, screenX: number, screenY: number, kind: 'normal' | 'crit' | 'block') => void;

  private netSyncAccum = 0;
  private particleGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);

  // Touch inputs for mobile comfort
  private touchP1: Partial<InputSnapshot> = {};

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.noirOverlay = document.getElementById('noir-overlay');
    this.flashOverlay = document.getElementById('flash-overlay');

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 100);
    this.camera.position.set(0, 3.3, 10.6);

    this.bindEvents();
    this.resize();
    this.showBackdrop('tram');
    this.lastFrame = performance.now();
    this.loop(this.lastFrame);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    sfx.unlock();
    const code = e.code;
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code) &&
      this.running
    ) {
      e.preventDefault();
    }
    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  public setTouchInput(patch: Partial<InputSnapshot>): void {
    sfx.unlock();
    Object.assign(this.touchP1, patch);
  }

  public resize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  public showBackdrop(arenaId: ArenaId): void {
    if (this.arena) {
      this.scene.remove(this.arena.group);
    }
    this.arena = buildArena(arenaId);
    this.scene.background = new THREE.Color(this.arena.bgColor);
    this.scene.fog = new THREE.Fog(this.arena.fogColor, this.arena.fogNear, this.arena.fogFar);
    this.scene.add(this.arena.group);
  }

  public startMatch(
    p1Id: FighterId,
    p2Id: FighterId,
    arenaId: ArenaId,
    mode: GameMode,
    isOnlineHost = true
  ): void {
    this.clearFighters();
    this.mode = mode;
    this.isOnlineHost = isOnlineHost;
    this.showBackdrop(arenaId);

    const spec1 = getFighter(p1Id);
    const spec2 = getFighter(p2Id);
    const mirror = p1Id === p2Id;

    this.p1 = this.createRuntime('p1', spec1, -2.15, 1, false);
    this.p2 = this.createRuntime('p2', spec2, 2.15, -1, mirror);
    this.scene.add(this.p1.rig.root, this.p2.rig.root);

    this.round = 1;
    this.winner = null;
    this.running = true;
    this.startRound();
  }

  public stopMatch(): void {
    this.running = false;
    this.clearFighters();
    this.noirTimer = 0;
    this.flashTimer = 0;
    this.updateOverlays();
  }

  public setRemoteInput(input: InputSnapshot): void {
    this.remoteInput = { ...input };
  }

  public applyNetState(payload: NetStatePayload): void {
    if (!this.p1 || !this.p2) return;
    const applyOne = (f: FighterRuntime, s: NetFighterState) => {
      f.x = s.x;
      f.y = s.y;
      f.vx = s.vx;
      f.vy = s.vy;
      f.facing = s.facing;
      f.hp = s.hp;
      f.energy = s.energy;
      f.state = s.state as FighterState;
      f.stateTime = s.stateTime;
      f.attackKind = (s.attackKind as AttackKind | null) ?? null;
      f.combo = s.combo;
      f.specialCooldown = s.specialCooldown;
      f.hitFlashTimer = s.hitFlash ? 0.08 : 0;
    };
    applyOne(this.p1, payload.p1);
    applyOne(this.p2, payload.p2);
    this.timer = payload.timer;
    this.round = payload.round;
    this.p1.wins = payload.p1Wins;
    this.p2.wins = payload.p2Wins;
    this.phase = payload.phase as 'intro' | 'fight' | 'ko' | 'matchOver';
    this.banner = payload.banner;
    this.bannerSub = payload.bannerSub ?? '';
    this.noirTimer = payload.noirTimer;
    this.emitHud();
  }

  private clearFighters(): void {
    if (this.p1) {
      this.scene.remove(this.p1.rig.root);
      this.p1.rig.dispose();
      this.p1 = null;
    }
    if (this.p2) {
      this.scene.remove(this.p2.rig.root);
      this.p2.rig.dispose();
      this.p2 = null;
    }
    for (const pr of this.projectiles) this.scene.remove(pr.mesh);
    this.projectiles = [];
    for (const pt of this.particles) this.scene.remove(pt.mesh);
    this.particles = [];
    for (const rg of this.rings) {
      this.scene.remove(rg.mesh);
      rg.mesh.geometry.dispose();
      (rg.mesh.material as THREE.Material).dispose();
    }
    this.rings = [];
    for (const ag of this.afterimages) {
      this.scene.remove(ag.mesh);
      (ag.mesh.material as THREE.Material).dispose();
    }
    this.afterimages = [];
  }

  private createRuntime(
    slot: 'p1' | 'p2',
    spec: FighterSpec,
    x: number,
    facing: 1 | -1,
    mirror: boolean
  ): FighterRuntime {
    const rig = createFighterRig(spec, mirror);
    rig.root.position.set(x, 0, 0);
    return {
      slot,
      spec,
      rig,
      x,
      y: 0,
      vx: 0,
      vy: 0,
      facing,
      hp: spec.maxHp,
      energy: 50,
      state: 'idle',
      stateTime: 0,
      attackKind: null,
      attackHasHit: false,
      specialCooldown: 0,
      combo: 0,
      comboTimer: 0,
      hitFlashTimer: 0,
      stunLeft: 0,
      slowTimer: 0,
      wins: 0,
      input: emptyInput(),
      prevInput: emptyInput(),
      parryActive: false,
      parryBonus: false,
      specialFired: false,
      blockHoldTime: 99,
      attackLockout: 0,
    };
  }

  private startRound(): void {
    if (!this.p1 || !this.p2) return;
    this.phase = 'intro';
    this.phaseTimer = 1.65;
    this.timer = ROUND_TIME;
    this.noirTimer = 0;
    this.flashTimer = 0;
    this.banner = `РАУНД ${this.round}`;
    this.bannerSub = 'ПРИГОТОВЬТЕСЬ';
    sfx.playAnnouncer('round');

    for (const pr of this.projectiles) this.scene.remove(pr.mesh);
    this.projectiles = [];

    const resetF = (f: FighterRuntime, x: number, facing: 1 | -1) => {
      f.x = x;
      f.y = 0;
      f.vx = 0;
      f.vy = 0;
      f.facing = facing;
      f.hp = f.spec.maxHp;
      f.energy = Math.max(40, f.energy);
      f.state = 'idle';
      f.stateTime = 0;
      f.attackKind = null;
      f.attackHasHit = false;
      f.specialCooldown = 0;
      f.combo = 0;
      f.comboTimer = 0;
      f.hitFlashTimer = 0;
      f.stunLeft = 0;
      f.slowTimer = 0;
      f.parryActive = false;
      f.parryBonus = false;
      f.specialFired = false;
      f.blockHoldTime = 99;
      f.attackLockout = 0;
    };
    resetF(this.p1, -2.15, 1);
    resetF(this.p2, 2.15, -1);
    this.emitHud();
  }

  public setKeyBindings(p1: KeyBindings, p2: KeyBindings): void {
    this.p1Keys = { ...p1 };
    this.p2Keys = { ...p2 };
  }

  private readP1Input(): InputSnapshot {
    const k = this.keys;
    const b = this.p1Keys;
    return {
      left: k.has(b.left) || Boolean(this.touchP1.left),
      right: k.has(b.right) || Boolean(this.touchP1.right),
      up: k.has(b.up) || Boolean(this.touchP1.up),
      down: k.has(b.down) || Boolean(this.touchP1.down),
      block: k.has(b.block) || Boolean(this.touchP1.block),
      light: k.has(b.light) || Boolean(this.touchP1.light),
      heavy: k.has(b.heavy) || Boolean(this.touchP1.heavy),
      special: k.has(b.special) || Boolean(this.touchP1.special),
    };
  }

  private readP2LocalInput(): InputSnapshot {
    const k = this.keys;
    const b = this.p2Keys;
    return {
      left: k.has(b.left),
      right: k.has(b.right),
      up: k.has(b.up),
      down: k.has(b.down),
      block: k.has(b.block),
      light: k.has(b.light),
      heavy: k.has(b.heavy),
      special: k.has(b.special),
    };
  }

  private computeAiInput(dt: number, self: FighterRuntime, foe: FighterRuntime): InputSnapshot {
    if (this.mode === 'training') return emptyInput();

    const cfg = {
      easy: { react: 0.34, blockChance: 0.16, perfectChance: 0.04, specialChance: 0.14, aggress: 0.36 },
      normal: { react: 0.22, blockChance: 0.35, perfectChance: 0.12, specialChance: 0.24, aggress: 0.56 },
      hard: { react: 0.14, blockChance: 0.58, perfectChance: 0.28, specialChance: 0.38, aggress: 0.78 },
      extreme: { react: 0.075, blockChance: 0.8, perfectChance: 0.48, specialChance: 0.55, aggress: 0.92 },
    }[this.aiDifficulty];

    const dist = Math.abs(foe.x - self.x);
    const dirToFoe = foe.x > self.x ? 1 : -1;

    // Instant reactive defense on Extreme / Hard!
    if ((foe.state === 'attack' || foe.state === 'special') && dist < 3.8 && self.state !== 'block') {
      if (Math.random() < (this.aiDifficulty === 'extreme' ? cfg.perfectChance * 0.45 : cfg.blockChance * 0.2)) {
        const snap = emptyInput();
        snap.block = true;
        this.aiDecision = snap;
        this.aiTimer = 0.22;
        return snap;
      }
    }

    this.aiTimer -= dt;
    if (this.aiTimer > 0) return this.aiDecision;

    this.aiTimer = cfg.react + Math.random() * (cfg.react * 0.7);
    const out = emptyInput();

    // Punish stunned player relentlessly
    if (foe.state === 'hitstun' && dist < 2.9) {
      out.heavy = Math.random() < 0.6;
      out.light = !out.heavy;
      if (self.specialCooldown <= 0 && self.energy >= 30 && Math.random() < cfg.specialChance) {
        out.special = true;
      }
      this.aiDecision = out;
      return out;
    }

    // Defensive block / anti-air
    if ((foe.state === 'attack' || foe.state === 'special') && dist < 3.8 && Math.random() < cfg.blockChance) {
      out.block = true;
      this.aiDecision = out;
      return out;
    }

    // Anti-air uppercut when opponent jumps in
    if (foe.y > 1.2 && dist < 2.8 && Math.random() < cfg.aggress * 0.6) {
      out.down = true;
      out.heavy = true;
      this.aiDecision = out;
      return out;
    }

    // Yulia likes to zone with camera flash
    if (self.spec.specialType === 'projectile' && dist > 3.6 && self.specialCooldown <= 0 && self.energy >= 25 && Math.random() < cfg.specialChance) {
      out.special = true;
      this.aiDecision = out;
      return out;
    }

    // Special attack opportunity
    if (self.specialCooldown <= 0 && self.energy >= 30 && dist < 3.6 && Math.random() < cfg.specialChance * 0.6) {
      out.special = true;
      this.aiDecision = out;
      return out;
    }

    if (dist > 2.35) {
      if (dirToFoe === 1) out.right = true;
      else out.left = true;
      if (Math.random() < (0.1 + cfg.aggress * 0.08) && self.y <= 0.01) out.up = true;
    } else {
      const r = Math.random();
      if (r < cfg.aggress * 0.34) out.light = true;
      else if (r < cfg.aggress * 0.66) out.heavy = true;
      else if (r < cfg.aggress * 0.84) {
        out.down = true;
        out.heavy = true; // uppercut
      } else if (r < 0.92) {
        out.block = true;
      } else {
        if (dirToFoe === 1) out.left = true;
        else out.right = true;
      }
    }

    this.aiDecision = out;
    return out;
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.globalTime += dt;

    this.arena?.update(this.globalTime);

    if (this.running && this.p1 && this.p2) {
      if (this.hitstop > 0) {
        this.hitstop -= dt;
      } else if (this.mode === 'online' && !this.isOnlineHost) {
        // Online guest sends local input and renders host-authoritative state
        const inp = this.readP1Input();
        this.netSyncAccum += dt;
        if (this.netSyncAccum >= 1 / 30) {
          this.netSyncAccum = 0;
          this.onNetInput?.(inp);
        }
        this.updateParticles(dt);
      } else {
        this.stepSimulation(dt);
        if (this.mode === 'online' && this.isOnlineHost) {
          this.netSyncAccum += dt;
          if (this.netSyncAccum >= 1 / 30) {
            this.netSyncAccum = 0;
            this.emitNetState();
          }
        }
      }

      this.syncVisuals(dt);
      this.updateCamera(dt);
      this.updateOverlays();
    } else {
      // Gentle idle camera sway on title / character select screen (kept squarely inside stage bounds)
      this.camera.position.x = Math.sin(this.globalTime * 0.22) * 0.75;
      this.camera.position.y = 3.8;
      this.camera.position.z = 10.4;
      this.camera.lookAt(0, 3.1, -3.2);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private stepSimulation(dt: number): void {
    const p1 = this.p1!;
    const p2 = this.p2!;

    if (this.noirTimer > 0) this.noirTimer = Math.max(0, this.noirTimer - dt);
    if (this.flashTimer > 0) this.flashTimer = Math.max(0, this.flashTimer - dt);
    if (this.calloutTimer > 0) {
      this.calloutTimer = Math.max(0, this.calloutTimer - dt);
      if (this.calloutTimer <= 0) this.callout = '';
    }

    if (this.phase === 'intro') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0.65 && this.banner !== 'БОЙ!') {
        this.banner = 'БОЙ!';
        this.bannerSub = '';
        sfx.playAnnouncer('fight');
      }
      if (this.phaseTimer <= 0) {
        this.phase = 'fight';
        this.banner = '';
        this.bannerSub = '';
      }
      this.updateParticles(dt);
      this.emitHud();
      return;
    }

    if (this.phase === 'ko') {
      this.phaseTimer -= dt;
      this.updatePhysicsOnly(p1, dt);
      this.updatePhysicsOnly(p2, dt);
      this.updateParticles(dt);
      if (this.phaseTimer <= 0) {
        if (p1.wins >= ROUNDS_TO_WIN || p2.wins >= ROUNDS_TO_WIN) {
          this.phase = 'matchOver';
          this.winner = p1.wins >= ROUNDS_TO_WIN ? 'p1' : 'p2';
          this.banner = this.winner === 'p1' ? `${p1.spec.name} ПОБЕДИЛ` : `${p2.spec.name} ПОБЕДИЛ`;
          this.bannerSub = 'БЕЗУПРЕЧНОЕ МАСТЕРСТВО';
        } else {
          this.round += 1;
          this.startRound();
        }
      }
      this.emitHud();
      return;
    }

    if (this.phase === 'matchOver') {
      this.updateParticles(dt);
      this.emitHud();
      return;
    }

    // Active fighting phase
    if (this.mode !== 'training') {
      this.timer = Math.max(0, this.timer - dt);
    } else {
      // Gentle auto-regen in training
      p2.hp = Math.min(p2.spec.maxHp, p2.hp + 95 * dt);
      p1.energy = Math.min(100, p1.energy + 18 * dt);
    }

    p1.prevInput = { ...p1.input };
    p2.prevInput = { ...p2.input };
    p1.input = this.readP1Input();
    p2.input =
      this.mode === 'versus'
        ? this.readP2LocalInput()
        : this.mode === 'online'
          ? { ...this.remoteInput }
          : this.computeAiInput(dt, p2, p1);

    // Update facing when grounded & neutral
    if (p1.y <= 0.01 && !['attack', 'special', 'knockdown', 'defeat'].includes(p1.state)) {
      p1.facing = p2.x >= p1.x ? 1 : -1;
    }
    if (p2.y <= 0.01 && !['attack', 'special', 'knockdown', 'defeat'].includes(p2.state)) {
      p2.facing = p1.x >= p2.x ? 1 : -1;
    }

    this.stepFighter(p1, p2, dt);
    this.stepFighter(p2, p1, dt);

    // Prevent fighters overlapping on the ground
    const minDist = 1.05;
    const dx = p2.x - p1.x;
    if (Math.abs(dx) < minDist && Math.abs(p1.y - p2.y) < 1.8) {
      const push = (minDist - Math.abs(dx)) * 0.5;
      const dir = dx >= 0 ? 1 : -1;
      p1.x = Math.max(-STAGE_HALF_WIDTH, p1.x - dir * push);
      p2.x = Math.min(STAGE_HALF_WIDTH, p2.x + dir * push);
    }

    // Spawn sleek afterimage ghosts during specials / dashes
    this.ghostAccum += dt;
    if (this.ghostAccum >= 0.055) {
      this.ghostAccum = 0;
      if (p1.state === 'special' || (p1.state === 'attack' && p1.attackKind === 'uppercut')) {
        this.spawnAfterimage(p1);
      }
      if (p2.state === 'special' || (p2.state === 'attack' && p2.attackKind === 'uppercut')) {
        this.spawnAfterimage(p2);
      }
    }

    this.updateProjectiles(dt);
    this.updateParticles(dt);

    // Check KO or Timeout
    if (p1.hp <= 0 || p2.hp <= 0 || (this.mode !== 'training' && this.timer <= 0)) {
      let roundWinner: 'p1' | 'p2';
      if (p1.hp <= 0 && p2.hp > 0) roundWinner = 'p2';
      else if (p2.hp <= 0 && p1.hp > 0) roundWinner = 'p1';
      else roundWinner = p1.hp / p1.spec.maxHp >= p2.hp / p2.spec.maxHp ? 'p1' : 'p2';

      const w = roundWinner === 'p1' ? p1 : p2;
      const l = roundWinner === 'p1' ? p2 : p1;
      w.wins += 1;
      w.state = 'victory';
      w.stateTime = 0;
      l.state = 'defeat';
      l.stateTime = 0;
      this.phase = 'ko';
      this.phaseTimer = 2.2;
      this.banner = this.timer <= 0 ? 'ВРЕМЯ!' : 'K.O.!';
      this.bannerSub = `${w.spec.name} ЗАБИРАЕТ РАУНД`;
      this.triggerShake(0.35, 0.45);
      sfx.playAnnouncer('ko');
    }

    this.emitHud();
  }

  private stepFighter(f: FighterRuntime, foe: FighterRuntime, rawDt: number): void {
    const dt = f.slowTimer > 0 ? rawDt * 0.38 : rawDt;
    if (f.slowTimer > 0) f.slowTimer = Math.max(0, f.slowTimer - rawDt);

    f.stateTime += dt;
    if (f.specialCooldown > 0) f.specialCooldown = Math.max(0, f.specialCooldown - rawDt);
    if (f.hitFlashTimer > 0) f.hitFlashTimer = Math.max(0, f.hitFlashTimer - rawDt);
    if (f.attackLockout > 0) f.attackLockout = Math.max(0, f.attackLockout - rawDt);
    if (f.comboTimer > 0) {
      f.comboTimer -= rawDt;
      if (f.comboTimer <= 0) f.combo = 0;
    }

    // Track fresh block press timing for Perfect Block!
    if (f.input.block) {
      if (!f.prevInput.block) f.blockHoldTime = 0;
      else f.blockHoldTime += rawDt;
    } else {
      f.blockHoldTime = 99;
    }

    // Passive energy trickle
    f.energy = Math.min(100, f.energy + rawDt * 4.5);

    const inp = f.input;
    const prev = f.prevInput;
    const justLight = inp.light && !prev.light;
    const justHeavy = inp.heavy && !prev.heavy;
    const justSpecial = inp.special && !prev.special;
    const grounded = f.y <= 0.01;

    if (f.state === 'hitstun') {
      f.stunLeft -= dt;
      f.vx *= Math.pow(0.08, dt);
      if (f.stunLeft <= 0 && grounded) {
        f.state = 'idle';
        f.stateTime = 0;
      }
      this.updatePhysicsOnly(f, dt);
      return;
    }

    if (f.state === 'knockdown') {
      f.vx *= Math.pow(0.04, dt);
      if (f.stateTime >= 0.62) {
        f.state = 'wakeup';
        f.stateTime = 0;
      }
      this.updatePhysicsOnly(f, dt);
      return;
    }

    if (f.state === 'wakeup') {
      if (f.stateTime >= 0.28) {
        f.state = 'idle';
        f.stateTime = 0;
      }
      this.updatePhysicsOnly(f, dt);
      return;
    }

    if (f.state === 'attack' || f.state === 'special' || f.state === 'parry') {
      const kind = f.attackKind!;
      const atk = f.spec.attacks[kind];
      const total = atk.startup + atk.active + atk.recovery;

      // Maxim's Cold Calculation parry window
      f.parryActive = kind === 'special' && f.spec.specialType === 'parry' && f.stateTime < atk.startup;

      // Active frames
      const inActive = f.stateTime >= atk.startup && f.stateTime <= atk.startup + atk.active;
      if (inActive && !f.specialFired) {
        if (kind === 'special' && f.spec.specialType === 'projectile') {
          f.specialFired = true;
          this.spawnProjectile(f, atk);
          this.spawnRing(f.x + f.facing * 1.1, f.y + 1.9, 0xf472b6, 0.35, 3.8, 0.34, false);
          this.flashTimer = 0.16;
          sfx.playSpecial('projectile');
        } else if (kind === 'special' && f.spec.specialType === 'flash') {
          f.specialFired = true;
          this.flashTimer = 0.28;
          this.spawnRing(f.x + f.facing * 0.9, f.y + 2.35, 0xfacc15, 0.4, 7.2, 0.42, false);
          this.spawnRing(f.x + f.facing * 1.5, f.y + 2.35, 0xfffbeb, 0.25, 5.2, 0.3, false);
          this.spawnBurst(f.x + f.facing * 1.4, f.y + 2.25, f.spec.accentColor, 22, 7.5);
          sfx.playSpecial('flash');
        } else if (kind === 'special' && f.spec.specialType === 'noir') {
          f.specialFired = true;
          this.noirTimer = 1.75;
          foe.slowTimer = 1.75;
          this.spawnRing(f.x, f.y + 1.65, 0xf8fafc, 0.5, 6.8, 0.45, false);
          this.spawnRing(foe.x, foe.y + 1.65, 0x94a3b8, 0.4, 4.5, 0.4, false);
          sfx.playSpecial('noir');
          this.spawnBurst(f.x, f.y + 1.8, 0xe2e8f0, 18, 6.0);
        } else if (kind === 'special' && f.spec.specialType === 'uppercut') {
          f.specialFired = true;
          f.vy = 12.2;
          f.vx = f.facing * 4.4;
          this.spawnRing(f.x, f.y + 0.35, 0xffffff, 0.6, 5.2, 0.38, true, 3.2);
          this.spawnRing(f.x, f.y + 0.9, 0x7dd3fc, 0.45, 4.2, 0.42, true, 4.6);
          sfx.playSpecial('uppercut');
          this.spawnBurst(f.x, f.y + 1.1, 0xffffff, 20, 6.5);
        } else if (kind === 'special' && f.spec.specialType === 'dash') {
          f.specialFired = true;
          this.spawnRing(f.x - f.facing * 0.4, f.y + 1.6, 0x22d3ee, 0.45, 5.4, 0.36, false);
          this.spawnRing(f.x + f.facing * 0.4, f.y + 1.6, 0x38bdf8, 0.25, 4.0, 0.26, false);
          sfx.playSpecial('dash');
          this.spawnBurst(f.x, f.y + 1.6, f.spec.accentColor, 20, 7.2);
        }
      }

      if (inActive && atk.lungeSpeed) {
        f.vx = f.facing * atk.lungeSpeed;
      } else if (!inActive) {
        f.vx *= Math.pow(0.06, dt);
      }

      // Melee hit check
      if (
        inActive &&
        !f.attackHasHit &&
        !(kind === 'special' && f.spec.specialType === 'projectile')
      ) {
        if (this.checkHit(f, foe, atk)) {
          f.attackHasHit = true;
          this.resolveHit(f, foe, atk, f.parryBonus);
        }
      }

      if (f.stateTime >= total) {
        f.state = grounded ? 'idle' : 'jump';
        f.stateTime = 0;
        f.attackKind = null;
        f.attackHasHit = false;
        f.parryActive = false;
        f.parryBonus = false;
        f.specialFired = false;
        f.attackLockout = 0.14; // anti-spam neutral gap
      }

      this.updatePhysicsOnly(f, dt);
      return;
    }

    // ---- Neutral / Movement / Attack Trigger ----
    if (justSpecial && f.specialCooldown <= 0) {
      const cost = f.spec.attacks.special.energyCost ?? 30;
      if (f.energy >= cost) {
        f.energy -= cost;
        f.specialCooldown = f.spec.specialCooldown;
        f.state = f.spec.specialType === 'parry' ? 'parry' : 'special';
        f.stateTime = 0;
        f.attackKind = 'special';
        f.attackHasHit = false;
        f.specialFired = false;
        f.parryBonus = false;
        this.updatePhysicsOnly(f, dt);
        return;
      }
    }

    if ((justLight || justHeavy) && f.attackLockout <= 0) {
      let chosen: AttackKind;
      if (!grounded) {
        chosen = 'airKick';
      } else if (inp.down && justHeavy) {
        chosen = 'uppercut'; // Classic Mortal Kombat Down+Heavy uppercut!
      } else if (inp.down && justLight) {
        chosen = 'sweep';
      } else if (justHeavy) {
        chosen = 'heavy';
      } else {
        chosen = 'light';
      }
      f.state = 'attack';
      f.stateTime = 0;
      f.attackKind = chosen;
      f.attackHasHit = false;
      f.specialFired = false;
      sfx.playWhoosh(chosen !== 'light');
      this.updatePhysicsOnly(f, dt);
      return;
    }

    if (grounded && inp.block) {
      f.state = 'block';
      f.vx = 0;
    } else if (grounded && inp.up) {
      f.vy = f.spec.jumpForce;
      f.state = 'jump';
      f.stateTime = 0;
    } else if (grounded && inp.down) {
      f.state = 'crouch';
      f.vx = 0;
    } else {
      let move = 0;
      if (inp.left) move -= 1;
      if (inp.right) move += 1;
      f.vx = move * f.spec.moveSpeed;
      if (grounded) {
        f.state = move !== 0 ? 'walk' : 'idle';
      }
    }

    this.updatePhysicsOnly(f, dt);
  }

  private updatePhysicsOnly(f: FighterRuntime, dt: number): void {
    f.x += f.vx * dt;
    f.x = Math.max(-STAGE_HALF_WIDTH, Math.min(STAGE_HALF_WIDTH, f.x));

    if (f.y > 0 || f.vy > 0) {
      f.vy += GRAVITY * f.spec.gravityScale * dt;
      f.y += f.vy * dt;
      if (f.y <= 0) {
        if (f.vy < -6) {
          this.spawnBurst(f.x, 0.12, 0xcbd5e1, 7, 3.0);
        }
        f.y = 0;
        f.vy = 0;
        if (f.state === 'jump') {
          f.state = 'idle';
          f.stateTime = 0;
        }
      }
    }
  }

  private checkHit(att: FighterRuntime, def: FighterRuntime, atk: AttackSpec): boolean {
    const hitX = att.x + att.facing * atk.reach * 0.62;
    const hitY = att.y + atk.heightOffset;
    const defCenterY = def.y + (def.state === 'crouch' ? 0.85 : 1.38);

    const dx = Math.abs(hitX - def.x);
    const dy = Math.abs(hitY - defCenterY);
    const rangeX = atk.reach * 0.52 + atk.hitRadius * 0.55;
    const rangeY = atk.hitRadius + (def.state === 'crouch' ? 0.45 : 0.95);
    return dx <= rangeX && dy <= rangeY;
  }

  private resolveHit(
    att: FighterRuntime,
    def: FighterRuntime,
    atk: AttackSpec,
    parryCrit = false
  ): void {
    // Defender's Maxim Cold Calculation parry check
    if (def.parryActive) {
      def.parryActive = false;
      def.parryBonus = true;
      def.stateTime = def.spec.attacks.special.startup; // Instant counter strike!
      def.energy = Math.min(100, def.energy + 25);
      att.stunLeft = 0.3;
      this.hitstop = 0.08;
      this.spawnBurst(def.x + def.facing * 0.6, def.y + 1.5, 0xf8fafc, 18, 7.0);
      this.triggerShake(0.18, 0.28);
      sfx.playParry();
      return;
    }

    const blocked =
      def.state === 'block' &&
      !atk.overhead &&
      !(atk.low && def.y <= 0.01 && !def.input.down);

    if (blocked) {
      // Perfect Block: pressed block right as the attack connected (<= 0.22s window)
      const isPerfect = def.blockHoldTime <= 0.22;
      if (isPerfect) {
        att.state = 'hitstun';
        att.stateTime = 0;
        att.stunLeft = 0.78;
        att.vx = -att.facing * 5.2;
        def.energy = Math.min(100, def.energy + 22);
        this.hitstop = 0.085;
        this.triggerShake(0.16, 0.24);
        this.spawnRing(def.x + def.facing * 0.65, def.y + 1.85, 0xfacc15, 0.35, 5.2, 0.34, false);
        this.spawnBurst(def.x + def.facing * 0.65, def.y + 1.85, 0xfef08a, 16, 6.2);
        this.callout = 'ИДЕАЛЬНЫЙ БЛОК!';
        this.calloutColor = '#facc15';
        this.calloutTimer = 0.95;
        this.emitDamagePop(def.x, def.y + 2.4, 'БЛОК!', 'crit');
        sfx.playParry();
        return;
      }

      const chip = Math.round(atk.chipDamage * def.spec.blockChipMult);
      def.hp = Math.max(1, def.hp - chip);
      def.vx = att.facing * atk.knockbackX * 0.5;
      def.stunLeft = atk.blockstun;
      att.energy = Math.min(100, att.energy + atk.energyGain * 0.5);
      this.hitstop = 0.04;
      this.spawnBurst(def.x - att.facing * 0.35, def.y + 1.5, 0x93c5fd, 8, 4.0);
      this.emitDamagePop(def.x, def.y + 2.2, `-${chip}`, 'block');
      sfx.playBlock();
      return;
    }

    // Anti-spam balance: diminishing damage & hitstun + growing pushback per combo hit
    const comboScale = Math.max(0.5, 1 - att.combo * 0.1);
    const hitstunScale = Math.max(0.55, 1 - att.combo * 0.09);
    const pushScale = 1 + Math.min(0.65, att.combo * 0.14);
    const critMult = parryCrit ? 1.45 : 1.0;
    const dmg = Math.round(atk.damage * att.spec.damageScale * comboScale * critMult);
    def.hp = Math.max(0, def.hp - dmg);
    def.vx = att.facing * atk.knockbackX * pushScale * (parryCrit ? 1.2 : 1.0);
    if (atk.launchY > 0) {
      def.vy = atk.launchY;
    }

    att.combo += 1;
    att.comboTimer = 1.45;
    att.energy = Math.min(100, att.energy + atk.energyGain);
    def.energy = Math.min(100, def.energy + 7);
    def.hitFlashTimer = 0.14;

    if (atk.low && atk.launchY > 3) {
      def.state = 'knockdown';
      def.stateTime = 0;
    } else {
      def.state = 'hitstun';
      def.stateTime = 0;
      def.stunLeft = atk.hitstun * hitstunScale;
    }

    const isHeavy = atk.damage >= 90 || parryCrit;
    this.hitstop = isHeavy ? 0.065 : 0.038;
    this.triggerShake(isHeavy ? 0.18 : 0.08, isHeavy ? 0.3 : 0.12);
    const impactX = (att.x + def.x) * 0.5;
    const impactY = def.y + Math.min(2.35, Math.max(0.7, atk.heightOffset + 0.2));
    if (isHeavy) {
      this.spawnRing(impactX, impactY, parryCrit ? 0xfacc15 : att.spec.accentColor, 0.25, 4.4, 0.26, false);
    }
    this.spawnBurst(
      impactX,
      impactY,
      parryCrit ? 0xfacc15 : att.spec.accentColor,
      isHeavy ? 18 : 10,
      isHeavy ? 6.8 : 4.5
    );
    this.emitDamagePop(def.x, def.y + 2.45, `-${dmg}`, parryCrit || isHeavy ? 'crit' : 'normal');
    sfx.playHit(isHeavy, att.combo);
  }

  private spawnProjectile(owner: FighterRuntime, atk: AttackSpec): void {
    const geo = new THREE.SphereGeometry(0.32, 12, 10);
    geo.scale(1.6, 0.72, 0.72);
    const mat = new THREE.MeshBasicMaterial({ color: 0xf472b6 });
    const mesh = new THREE.Mesh(geo, mat);
    const startX = owner.x + owner.facing * 1.1;
    const startY = owner.y + 1.68;
    mesh.position.set(startX, startY, 0);
    this.scene.add(mesh);

    this.projectiles.push({
      owner: owner.slot,
      mesh,
      x: startX,
      y: startY,
      vx: owner.facing * 14.5,
      life: 1.5,
      damage: atk.damage,
      chipDamage: atk.chipDamage,
      knockbackX: atk.knockbackX,
      launchY: atk.launchY,
      hitstun: atk.hitstun,
      blockstun: atk.blockstun,
      radius: 0.78,
    });
  }

  private updateProjectiles(dt: number): void {
    if (!this.p1 || !this.p2) return;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.mesh.position.set(pr.x, pr.y, 0);
      pr.mesh.rotation.x += dt * 12;

      const att = pr.owner === 'p1' ? this.p1 : this.p2;
      const def = pr.owner === 'p1' ? this.p2 : this.p1;
      const hit =
        Math.abs(pr.x - def.x) < pr.radius + 0.45 &&
        Math.abs(pr.y - (def.y + 1.35)) < 1.15;

      if (hit) {
        this.resolveHit(att, def, {
          id: 'special',
          name: 'ВСПЫШКА КАМЕРЫ',
          damage: pr.damage,
          chipDamage: pr.chipDamage,
          startup: 0, active: 0, recovery: 0,
          reach: 1, heightOffset: 1.6, hitRadius: pr.radius,
          knockbackX: pr.knockbackX, launchY: pr.launchY,
          hitstun: pr.hitstun, blockstun: pr.blockstun, energyGain: 0,
        });
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.life <= 0 || Math.abs(pr.x) > STAGE_HALF_WIDTH + 2) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private spawnBurst(x: number, y: number, color: number, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(x, y, (Math.random() - 0.5) * 0.6);
      this.scene.add(mesh);
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.7);
      this.particles.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + 1.5,
        vz: (Math.random() - 0.5) * 3.5,
        life: 0.28 + Math.random() * 0.22,
        maxLife: 0.5,
      });
    }
  }

  private emitDamagePop(wx: number, wy: number, text: string, kind: 'normal' | 'crit' | 'block'): void {
    if (!this.onDamagePop) return;
    const v = new THREE.Vector3(wx, wy, 0.2).project(this.camera);
    const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
    this.onDamagePop(text, sx, sy, kind);
  }

  private spawnAfterimage(f: FighterRuntime): void {
    const srcMat = f.rig.spriteMesh.material as THREE.MeshBasicMaterial;
    const mat = new THREE.MeshBasicMaterial({
      map: srcMat.map,
      transparent: true,
      alphaTest: 0.14,
      opacity: 0.48,
      color: f.spec.accentColor,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(f.rig.spriteMesh.geometry, mat);
    mesh.position.set(f.x, f.y + f.rig.spriteMesh.position.y, -0.08);
    mesh.scale.copy(f.rig.spriteMesh.scale);
    mesh.rotation.copy(f.rig.spriteMesh.rotation);
    this.scene.add(mesh);
    this.afterimages.push({ mesh, life: 0.26, maxLife: 0.26 });
  }

  private spawnRing(
    x: number,
    y: number,
    color: number,
    radius: number,
    grow: number,
    maxLife: number,
    horizontal: boolean,
    vy = 0
  ): void {
    const geo = new THREE.RingGeometry(radius, radius + 0.16, 28);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, 0.35);
    if (horizontal) mesh.rotation.x = -Math.PI / 2;
    this.scene.add(mesh);
    this.rings.push({ mesh, life: maxLife, maxLife, grow, vy });
  }

  private updateParticles(dt: number): void {
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const ag = this.afterimages[i];
      ag.life -= dt;
      const mat = ag.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (ag.life / ag.maxLife) * 0.46);
      if (ag.life <= 0) {
        this.scene.remove(ag.mesh);
        mat.dispose();
        this.afterimages.splice(i, 1);
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const rg = this.rings[i];
      rg.life -= dt;
      const t = 1 - Math.max(0, rg.life / rg.maxLife);
      rg.mesh.scale.setScalar(1 + t * rg.grow);
      rg.mesh.position.y += rg.vy * dt;
      const mat = rg.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (1 - t) * 0.9);
      if (rg.life <= 0) {
        this.scene.remove(rg.mesh);
        rg.mesh.geometry.dispose();
        mat.dispose();
        this.rings.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.vy -= 14 * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.rotation.x += dt * 8;
      pt.mesh.rotation.y += dt * 6;
      const mat = pt.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, pt.life / pt.maxLife);
      pt.mesh.scale.setScalar(Math.max(0.1, pt.life / pt.maxLife));
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        mat.dispose();
        this.particles.splice(i, 1);
      }
    }
  }

  private triggerShake(duration: number, intensity: number): void {
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  private syncVisuals(_dt: number): void {
    const sync = (f: FighterRuntime, zOffset: number) => {
      f.rig.root.position.set(f.x, f.y, zOffset);
      f.rig.shadowMesh.position.y = -f.y + 0.02;
      const sScale = Math.max(0.45, 1 - f.y * 0.08);
      f.rig.shadowMesh.scale.set(sScale, sScale * 0.36, 1);

      let ap = 0;
      if ((f.state === 'attack' || f.state === 'special' || f.state === 'parry') && f.attackKind) {
        const a = f.spec.attacks[f.attackKind];
        ap = f.stateTime / Math.max(0.01, a.startup + a.active + a.recovery);
      }
      f.rig.applyPose(
        f.state,
        f.stateTime,
        f.attackKind,
        ap,
        f.facing,
        f.hitFlashTimer > 0,
        f.state === 'special' || f.slowTimer > 0
      );
    };

    // Slightly separate z-planes so overlapping sprites never flicker
    const p1Front = this.p1?.state === 'attack' || this.p1?.state === 'special';
    if (this.p1) sync(this.p1, p1Front ? 0.12 : 0.0);
    if (this.p2) sync(this.p2, p1Front ? 0.0 : 0.12);
  }

  private updateCamera(dt: number): void {
    if (!this.p1 || !this.p2) return;
    const midX = (this.p1.x + this.p2.x) * 0.5;
    const clampedMidX = Math.max(-2.4, Math.min(2.4, midX));
    const dist = Math.abs(this.p1.x - this.p2.x);
    const targetZ = Math.min(12.0, Math.max(9.6, 9.0 + dist * 0.34));
    const targetY = 3.0 + Math.max(this.p1.y, this.p2.y) * 0.2;

    this.camera.position.x += (clampedMidX - this.camera.position.x) * Math.min(1, dt * 6);
    this.camera.position.y += (targetY - this.camera.position.y) * Math.min(1, dt * 5);
    this.camera.position.z += (targetZ - this.camera.position.z) * Math.min(1, dt * 5);

    let sx = 0;
    let sy = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      sx = (Math.random() - 0.5) * this.shakeIntensity;
      sy = (Math.random() - 0.5) * this.shakeIntensity;
    }
    this.camera.lookAt(clampedMidX + sx, 2.15 + sy, 0);
  }

  private updateOverlays(): void {
    if (this.noirOverlay) {
      this.noirOverlay.style.opacity = this.noirTimer > 0 ? '1' : '0';
    }
    if (this.flashOverlay) {
      this.flashOverlay.style.opacity = this.flashTimer > 0 ? String(Math.min(0.85, this.flashTimer * 4)) : '0';
    }
  }

  private emitHud(): void {
    if (!this.p1 || !this.p2 || !this.onHudUpdate) return;
    this.onHudUpdate({
      phase: this.phase,
      banner: this.banner,
      bannerSub: this.bannerSub,
      timer: Math.ceil(this.timer),
      round: this.round,
      p1: {
        id: this.p1.spec.id,
        name: this.p1.spec.name,
        portrait: this.p1.spec.portrait,
        hp: this.p1.hp,
        maxHp: this.p1.spec.maxHp,
        energy: this.p1.energy,
        wins: this.p1.wins,
        combo: this.p1.combo,
        specialCooldown: this.p1.specialCooldown,
        specialMaxCooldown: this.p1.spec.specialCooldown,
        specialName: this.p1.spec.specialName,
        accentHex: this.p1.spec.accentHex,
      },
      p2: {
        id: this.p2.spec.id,
        name: this.p2.spec.name,
        portrait: this.p2.spec.portrait,
        hp: this.p2.hp,
        maxHp: this.p2.spec.maxHp,
        energy: this.p2.energy,
        wins: this.p2.wins,
        combo: this.p2.combo,
        specialCooldown: this.p2.specialCooldown,
        specialMaxCooldown: this.p2.spec.specialCooldown,
        specialName: this.p2.spec.specialName,
        accentHex: this.p2.spec.accentHex,
      },
      winner: this.winner,
      noirActive: this.noirTimer > 0,
      callout: this.callout,
      calloutColor: this.calloutColor,
    });
  }

  private emitNetState(): void {
    if (!this.p1 || !this.p2 || !this.onNetState) return;
    const pack = (f: FighterRuntime): NetFighterState => ({
      x: f.x,
      y: f.y,
      vx: f.vx,
      vy: f.vy,
      facing: f.facing,
      hp: f.hp,
      energy: f.energy,
      state: f.state,
      stateTime: f.stateTime,
      attackKind: f.attackKind,
      combo: f.combo,
      specialCooldown: f.specialCooldown,
      hitFlash: f.hitFlashTimer > 0,
    });
    this.onNetState({
      p1: pack(this.p1),
      p2: pack(this.p2),
      timer: this.timer,
      round: this.round,
      p1Wins: this.p1.wins,
      p2Wins: this.p2.wins,
      phase: this.phase,
      banner: this.banner,
      bannerSub: this.bannerSub,
      noirTimer: this.noirTimer,
    });
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.clearFighters();
    this.renderer.dispose();
  }
}

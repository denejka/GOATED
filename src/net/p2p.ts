import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { ArenaId, FighterId } from '../game/characters';

export interface InputSnapshot {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  block: boolean;
  light: boolean;
  heavy: boolean;
  special: boolean;
}

export type NetMessage =
  | { type: 'hello'; room: string }
  | { type: 'welcome'; room: string }
  | { type: 'pick'; fighterId: FighterId }
  | { type: 'readyToggle'; ready: boolean }
  | { type: 'arena'; arenaId: ArenaId | 'random' }
  | { type: 'start'; p1: FighterId; p2: FighterId; arena: ArenaId }
  | { type: 'input'; input: InputSnapshot }
  | { type: 'state'; payload: NetStatePayload }
  | { type: 'rematch' }
  | { type: 'toLobby' };

export interface NetFighterState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  energy: number;
  state: string;
  stateTime: number;
  attackKind: string | null;
  combo: number;
  specialCooldown: number;
  hitFlash: boolean;
}

export interface NetStatePayload {
  p1: NetFighterState;
  p2: NetFighterState;
  timer: number;
  round: number;
  p1Wins: number;
  p2Wins: number;
  phase: string;
  banner: string;
  bannerSub: string;
  noirTimer: number;
}

export type ConnectionStatus = 'idle' | 'creating' | 'waiting' | 'connecting' | 'connected' | 'error';

const SUPABASE_URL = 'https://geycfrgxhhgvbbmjtdmt.supabase.co';
const SUPABASE_KEY = 'sb_publishable_LgjPNWUV3lP7T9g-IL2rPA_7Q8z17UQ';

/**
 * Low-latency WebSocket multiplayer via Supabase Realtime Broadcast.
 * Runs over standard HTTPS/WSS port 443 — works reliably across cities, NATs, and mobile carriers.
 */
export class P2PManager {
  private supabase: SupabaseClient;
  private channel: RealtimeChannel | null = null;
  private connected = false;
  private retryTimer: ReturnType<typeof setInterval> | null = null;
  private connTimer: ReturnType<typeof setTimeout> | null = null;

  public isHost = false;
  public roomCode = '';
  public status: ConnectionStatus = 'idle';
  public onStatus?: (status: ConnectionStatus, info?: string) => void;
  public onMessage?: (msg: NetMessage) => void;

  constructor() {
    this.supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
      realtime: {
        params: { eventsPerSecond: 40 },
      },
    });
  }

  private makeCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  private setupChannel(code: string, isHost: boolean): RealtimeChannel {
    const channel = this.supabase.channel(`goated-room-${code}`, {
      config: {
        broadcast: { self: false, ack: false },
      },
    });

    channel.on('broadcast', { event: 'msg' }, (ev) => {
      const msg = ev.payload as NetMessage | undefined;
      if (!msg) return;

      if (msg.type === 'hello' && isHost) {
        this.connected = true;
        this.sendRaw({ type: 'welcome', room: code });
        this.setStatus('connected', code);
        return;
      }

      if (msg.type === 'welcome' && !isHost) {
        this.clearTimers();
        this.connected = true;
        this.setStatus('connected', code);
        return;
      }

      this.onMessage?.(msg);
    });

    return channel;
  }

  public createRoom(): void {
    this.disconnect();
    this.isHost = true;
    this.connected = false;
    this.roomCode = this.makeCode();
    this.setStatus('creating', this.roomCode);

    const ch = this.setupChannel(this.roomCode, true);
    this.channel = ch;

    ch.subscribe((status) => {
      if (this.channel !== ch) return;
      if (status === 'SUBSCRIBED') {
        this.setStatus('waiting', this.roomCode);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        this.setStatus('error', 'Не удалось подключиться к серверу комнат');
      }
    });
  }

  public joinRoom(code: string): void {
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length < 3) {
      this.setStatus('error', 'Введите код комнаты');
      return;
    }
    this.disconnect();
    this.isHost = false;
    this.connected = false;
    this.roomCode = clean;
    this.setStatus('connecting', clean);

    const ch = this.setupChannel(clean, false);
    this.channel = ch;

    ch.subscribe((status) => {
      if (this.channel !== ch) return;
      if (status === 'SUBSCRIBED') {
        this.sendRaw({ type: 'hello', room: clean });
        this.retryTimer = setInterval(() => {
          if (!this.connected && this.channel === ch) {
            this.sendRaw({ type: 'hello', room: clean });
          }
        }, 1200);

        this.connTimer = setTimeout(() => {
          if (!this.connected && this.channel === ch) {
            this.clearTimers();
            this.setStatus('error', `Комната ${clean} не отвечает — проверьте код`);
          }
        }, 10000);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        this.setStatus('error', 'Не удалось подключиться к серверу комнат');
      }
    });
  }

  private sendRaw(msg: NetMessage): void {
    if (!this.channel) return;
    this.channel.send({
      type: 'broadcast',
      event: 'msg',
      payload: msg,
    });
  }

  public send(msg: NetMessage): void {
    if (this.connected) {
      this.sendRaw(msg);
    }
  }

  private setStatus(status: ConnectionStatus, info?: string): void {
    this.status = status;
    this.onStatus?.(status, info);
  }

  private clearTimers(): void {
    if (this.retryTimer) {
      clearInterval(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.connTimer) {
      clearTimeout(this.connTimer);
      this.connTimer = null;
    }
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public disconnect(): void {
    this.clearTimers();
    this.connected = false;
    if (this.channel) {
      const ch = this.channel;
      this.channel = null;
      try { this.supabase.removeChannel(ch); } catch {}
    }
    this.status = 'idle';
  }
}

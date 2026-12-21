import Peer, { type DataConnection } from 'peerjs';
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
  | { type: 'ready'; fighterId: FighterId; arenaId: ArenaId }
  | { type: 'start'; p1: FighterId; p2: FighterId; arena: ArenaId }
  | { type: 'input'; input: InputSnapshot }
  | { type: 'state'; payload: NetStatePayload }
  | { type: 'rematch' };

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
  noirTimer: number;
}

export type ConnectionStatus = 'idle' | 'creating' | 'waiting' | 'connecting' | 'connected' | 'error';

const PEER_CONFIG = {
  debug: 0,
  pingInterval: 5000,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
  },
};

export class P2PManager {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private retryCount = 0;
  public isHost = false;
  public roomCode = '';
  public status: ConnectionStatus = 'idle';
  public onStatus?: (status: ConnectionStatus, info?: string) => void;
  public onMessage?: (msg: NetMessage) => void;

  private makeCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  public createRoom(): void {
    this.disconnect();
    this.retryCount = 0;
    this.isHost = true;
    this.roomCode = this.makeCode();
    const peerId = `goated-mk-${this.roomCode}`;
    this.setStatus('creating', this.roomCode);

    this.peer = new Peer(peerId, PEER_CONFIG);
    this.peer.on('open', () => {
      this.retryCount = 0;
      this.setStatus('waiting', this.roomCode);
    });
    this.peer.on('connection', (connection) => {
      this.attachConnection(connection);
    });
    this.peer.on('disconnected', () => {
      if (this.peer && !this.peer.destroyed && this.retryCount < 3) {
        this.retryCount += 1;
        this.setStatus('creating', `переподключение (${this.retryCount}/3)...`);
        setTimeout(() => {
          try { this.peer?.reconnect(); } catch {}
        }, 1200);
      }
    });
    this.peer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        this.createRoom();
        return;
      }
      if (err.type === 'network' || err.type === 'server-error') {
        this.setStatus('error', 'Нет связи с сигнальным сервером');
        return;
      }
      this.setStatus('error', err.message || 'Ошибка P2P соединения');
    });
  }

  public joinRoom(code: string): void {
    const clean = code.trim().toUpperCase();
    if (clean.length < 3) {
      this.setStatus('error', 'Введите код комнаты');
      return;
    }
    this.disconnect();
    this.isHost = false;
    this.roomCode = clean;
    this.setStatus('connecting', clean);

    this.peer = new Peer(PEER_CONFIG);
    this.peer.on('open', () => {
      const connection = this.peer!.connect(`goated-mk-${clean}`, { reliable: true });
      this.attachConnection(connection);
    });
    this.peer.on('error', (err) => {
      if (err.type === 'network' || err.type === 'server-error') {
        this.setStatus('error', 'Не удалось связаться с сервером PeerJS');
        return;
      }
      this.setStatus('error', err.message || 'Комната не найдена');
    });
  }

  private attachConnection(connection: DataConnection): void {
    this.conn = connection;
    connection.on('open', () => {
      this.setStatus('connected', this.roomCode);
    });
    connection.on('data', (data) => {
      this.onMessage?.(data as NetMessage);
    });
    connection.on('close', () => {
      this.setStatus('idle', 'Соперник отключился');
      this.conn = null;
    });
    connection.on('error', () => {
      this.setStatus('error', 'Сбой канала данных');
    });
  }

  public send(msg: NetMessage): void {
    if (this.conn && this.conn.open) {
      this.conn.send(msg);
    }
  }

  private setStatus(status: ConnectionStatus, info?: string): void {
    this.status = status;
    this.onStatus?.(status, info);
  }

  public isConnected(): boolean {
    return !!(this.conn && this.conn.open);
  }

  public disconnect(): void {
    if (this.conn) {
      try { this.conn.close(); } catch {}
      this.conn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
    this.status = 'idle';
  }
}

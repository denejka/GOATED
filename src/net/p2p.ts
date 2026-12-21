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

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

const NTFY_BASE = 'https://ntfy.sh';
const NTFY_WSS = 'wss://ntfy.sh';

/**
 * Pure browser WebRTC DataChannel with ntfy.sh strictly for 2-message SDP signaling (offer/answer).
 * Zero PeerJS dependency, zero NAT/403 issues, full-speed P2P during fights.
 */
export class P2PManager {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private ws: WebSocket | null = null;
  private connTimer: ReturnType<typeof setTimeout> | null = null;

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

  private topic(code: string, role: 'offer' | 'answer'): string {
    return `goatedmk_${code.toLowerCase()}_${role}`;
  }

  private async postSignal(topic: string, data: unknown): Promise<void> {
    const res = await fetch(`${NTFY_BASE}/${topic}`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
  }

  private waitForIce(pc: RTCPeerConnection, timeoutMs = 4500): Promise<void> {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', onChange);
        resolve();
      };
      const onChange = () => {
        if (pc.iceGatheringState === 'complete') done();
      };
      const timer = setTimeout(done, timeoutMs);
      pc.addEventListener('icegatheringstatechange', onChange);
    });
  }

  private attachChannel(channel: RTCDataChannel): void {
    this.dc = channel;
    channel.onopen = () => {
      if (this.connTimer) {
        clearTimeout(this.connTimer);
        this.connTimer = null;
      }
      if (this.ws) {
        try { this.ws.close(); } catch {}
        this.ws = null;
      }
      this.setStatus('connected', this.roomCode);
    };
    channel.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as NetMessage;
        this.onMessage?.(msg);
      } catch {}
    };
    channel.onclose = () => {
      this.setStatus('idle', 'Соперник отключился');
      this.dc = null;
    };
    channel.onerror = () => {
      this.setStatus('error', 'Сбой канала данных');
    };
  }

  public async createRoom(): Promise<void> {
    this.disconnect();
    this.isHost = true;
    this.roomCode = this.makeCode();
    this.setStatus('creating', this.roomCode);

    try {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      this.pc = pc;
      const dc = pc.createDataChannel('goated', { ordered: true });
      this.attachChannel(dc);

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          this.setStatus('error', 'Не удалось установить P2P-канал');
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await this.waitForIce(pc);

      const offerTopic = this.topic(this.roomCode, 'offer');
      const answerTopic = this.topic(this.roomCode, 'answer');

      // Subscribe to guest's answer BEFORE publishing offer so we never miss it
      const ws = new WebSocket(`${NTFY_WSS}/${answerTopic}/ws`);
      this.ws = ws;
      ws.onmessage = async (ev) => {
        try {
          const envelope = JSON.parse(String(ev.data));
          if (envelope.event !== 'message' || !envelope.message) return;
          const answer = JSON.parse(envelope.message) as RTCSessionDescriptionInit;
          if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(answer);
          }
        } catch {}
      };
      ws.onerror = () => {
        if (this.status === 'creating' || this.status === 'waiting') {
          this.setStatus('error', 'Нет связи с сигнальным сервером');
        }
      };

      await this.postSignal(offerTopic, pc.localDescription);
      this.setStatus('waiting', this.roomCode);
    } catch {
      this.setStatus('error', 'Не удалось создать комнату. Проверьте сеть.');
    }
  }

  public async joinRoom(code: string): Promise<void> {
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length < 3) {
      this.setStatus('error', 'Введите код комнаты');
      return;
    }
    this.disconnect();
    this.isHost = false;
    this.roomCode = clean;
    this.setStatus('connecting', clean);

    const offerTopic = this.topic(clean, 'offer');
    const answerTopic = this.topic(clean, 'answer');

    try {
      // Fetch host's latest offer (since=all catches the offer posted a moment ago)
      const res = await fetch(`${NTFY_BASE}/${offerTopic}/json?poll=1&since=10m`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const lines = text.trim().split('\n').filter(Boolean);
      let offer: RTCSessionDescriptionInit | null = null;
      for (let i = lines.length - 1; i >= 0; i--) {
        try {
          const env = JSON.parse(lines[i]);
          if (env.event === 'message' && env.message) {
            offer = JSON.parse(env.message) as RTCSessionDescriptionInit;
            break;
          }
        } catch {}
      }

      if (!offer) {
        this.setStatus('error', `Комната ${clean} не найдена — проверьте код`);
        return;
      }

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      this.pc = pc;
      pc.ondatachannel = (ev) => this.attachChannel(ev.channel);
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          this.setStatus('error', 'Не удалось соединиться с хостом');
        }
      };

      await pc.setRemoteDescription(offer);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await this.waitForIce(pc);

      await this.postSignal(answerTopic, pc.localDescription);

      this.connTimer = setTimeout(() => {
        if (!this.isConnected()) {
          this.setStatus('error', 'Таймаут P2P. Попробуйте заново.');
        }
      }, 15000);
    } catch {
      this.setStatus('error', 'Нет связи с сигнальным сервером');
    }
  }

  public send(msg: NetMessage): void {
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(msg));
    }
  }

  private setStatus(status: ConnectionStatus, info?: string): void {
    this.status = status;
    this.onStatus?.(status, info);
  }

  public isConnected(): boolean {
    return !!(this.dc && this.dc.readyState === 'open');
  }

  public disconnect(): void {
    if (this.connTimer) {
      clearTimeout(this.connTimer);
      this.connTimer = null;
    }
    if (this.ws) {
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
    if (this.dc) {
      try { this.dc.close(); } catch {}
      this.dc = null;
    }
    if (this.pc) {
      try { this.pc.close(); } catch {}
      this.pc = null;
    }
    this.status = 'idle';
  }
}

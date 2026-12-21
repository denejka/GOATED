import { generateSecretKey, finalizeEvent } from 'nostr-tools';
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
  bannerSub: string;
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

// Public CORS-free WebSocket relays tested live with Origin: https://denejka.github.io
const RELAYS = [
  'wss://nos.lol',
  'wss://relay.primal.net',
];

const SIGNAL_KIND = 24133;

/**
 * Pure WebRTC DataChannel using dual public Nostr WebSocket relays strictly for
 * tiny ephemeral signaling events (join -> offer -> answer).
 * Zero PeerJS, zero CORS/HTTP 403 issues, full-speed P2P during fights.
 */
export class P2PManager {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private sockets: WebSocket[] = [];
  private sk: Uint8Array = generateSecretKey();
  private seenIds = new Set<string>();
  private retryTimer: ReturnType<typeof setInterval> | null = null;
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

  private tag(code: string, role: 'join' | 'offer' | 'answer'): string {
    return `goated-mk-${code.toLowerCase()}-${role}`;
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

  private openRelays(
    subscribeTags: string[],
    onEvent: (dTag: string, content: string) => void,
    onFirstOpen: () => void
  ): void {
    let openedOnce = false;
    let failedCount = 0;

    RELAYS.forEach((url, idx) => {
      const ws = new WebSocket(url);
      this.sockets.push(ws);

      ws.onopen = () => {
        ws.send(JSON.stringify([
          'REQ',
          `sub-${idx}`,
          { kinds: [SIGNAL_KIND], '#d': subscribeTags, limit: 10 },
        ]));
        if (!openedOnce) {
          openedOnce = true;
          onFirstOpen();
        }
      };

      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data));
          if (parsed[0] !== 'EVENT' || !parsed[2]) return;
          const event = parsed[2] as { id: string; tags: string[][]; content: string };
          if (this.seenIds.has(event.id)) return;
          this.seenIds.add(event.id);
          const dEntry = event.tags.find((t) => t[0] === 'd');
          if (dEntry && dEntry[1]) {
            onEvent(dEntry[1], event.content);
          }
        } catch {}
      };

      ws.onerror = () => {
        failedCount += 1;
        if (failedCount >= RELAYS.length && !openedOnce) {
          this.setStatus('error', 'Нет связи с сигнальными реле');
        }
      };
    });
  }

  private broadcast(dTag: string, content: string): void {
    const ev = finalizeEvent(
      {
        kind: SIGNAL_KIND,
        created_at: Math.floor(Date.now() / 1000),
        tags: [['d', dTag]],
        content,
      },
      this.sk
    );
    const frame = JSON.stringify(['EVENT', ev]);
    for (const ws of this.sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(frame);
      }
    }
  }

  private attachChannel(channel: RTCDataChannel): void {
    this.dc = channel;
    channel.onopen = () => {
      this.clearTimers();
      this.closeRelays();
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
    this.sk = generateSecretKey();
    this.setStatus('creating', this.roomCode);

    const joinTag = this.tag(this.roomCode, 'join');
    const offerTag = this.tag(this.roomCode, 'offer');
    const answerTag = this.tag(this.roomCode, 'answer');

    let offerSent = false;

    this.openRelays(
      [joinTag, answerTag],
      async (dTag, content) => {
        if (dTag === joinTag && !offerSent) {
          offerSent = true;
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
            this.broadcast(offerTag, JSON.stringify(pc.localDescription));
          } catch {
            offerSent = false;
            this.setStatus('error', 'Ошибка WebRTC при создании комнаты');
          }
          return;
        }

        if (dTag === answerTag && this.pc && this.pc.signalingState === 'have-local-offer') {
          try {
            const answer = JSON.parse(content) as RTCSessionDescriptionInit;
            await this.pc.setRemoteDescription(answer);
          } catch {}
        }
      },
      () => {
        this.setStatus('waiting', this.roomCode);
      }
    );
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
    this.sk = generateSecretKey();
    this.setStatus('connecting', clean);

    const joinTag = this.tag(clean, 'join');
    const offerTag = this.tag(clean, 'offer');
    const answerTag = this.tag(clean, 'answer');

    let handledOffer = false;

    this.openRelays(
      [offerTag],
      async (dTag, content) => {
        if (dTag !== offerTag || handledOffer) return;
        handledOffer = true;
        if (this.retryTimer) {
          clearInterval(this.retryTimer);
          this.retryTimer = null;
        }
        try {
          const offer = JSON.parse(content) as RTCSessionDescriptionInit;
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
          this.broadcast(answerTag, JSON.stringify(pc.localDescription));
        } catch {
          this.setStatus('error', 'Ошибка WebRTC при входе');
        }
      },
      () => {
        // Ping host immediately and retry every 1.4s until offer arrives
        this.broadcast(joinTag, 'join');
        this.retryTimer = setInterval(() => {
          if (!handledOffer) this.broadcast(joinTag, 'join');
        }, 1400);
      }
    );

    this.connTimer = setTimeout(() => {
      if (!this.isConnected()) {
        this.clearTimers();
        this.closeRelays();
        this.setStatus('error', `Комната ${clean} не отвечает — проверьте код`);
      }
    }, 15000);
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

  private closeRelays(): void {
    for (const ws of this.sockets) {
      try { ws.close(); } catch {}
    }
    this.sockets = [];
  }

  public isConnected(): boolean {
    return !!(this.dc && this.dc.readyState === 'open');
  }

  public disconnect(): void {
    this.clearTimers();
    this.closeRelays();
    this.seenIds.clear();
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

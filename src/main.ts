import './styles.css';
import {
  ARENAS,
  FIGHTERS,
  randomArenaId,
  type AiDifficulty,
  type ArenaId,
  type FighterId,
  type GameMode,
  getFighter,
} from './game/characters';
import { GameEngine, type HudSnapshot } from './game/engine';
import { P2PManager, type ConnectionStatus } from './net/p2p';
import { sfx } from './audio/sfx';

type Screen = 'title' | 'select' | 'game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

const engine = new GameEngine(canvas);
const net = new P2PManager();

let screen: Screen = 'title';
let mode: GameMode = 'arcade';
let aiDiff: AiDifficulty = 'extreme';
let p1Pick: FighterId = 'danya';
let p2Pick: FighterId = 'rustam';
let pickCursor: 'p1' | 'p2' = 'p1';
let arenaPick: ArenaId = 'tram';
let randomArenaMode = true;
let onlineModalOpen = false;
let onlineStatus: ConnectionStatus = 'idle';
let onlineInfo = '';
let joinCodeInput = '';
let latestHud: HudSnapshot | null = null;

net.onStatus = (status, info) => {
  onlineStatus = status;
  onlineInfo = info ?? '';
  if (status === 'connected' && !net.isHost) {
    net.send({ type: 'ready', fighterId: p1Pick, arenaId: arenaPick });
  }
  renderUI();
};

net.onMessage = (msg) => {
  if (msg.type === 'ready' && net.isHost) {
    p2Pick = msg.fighterId;
    const chosenArena = randomArenaMode ? randomArenaId() : arenaPick;
    arenaPick = chosenArena;
    net.send({ type: 'start', p1: p1Pick, p2: p2Pick, arena: chosenArena });
    onlineModalOpen = false;
    startBattle(true, chosenArena);
  } else if (msg.type === 'start' && !net.isHost) {
    p1Pick = msg.p1;
    p2Pick = msg.p2;
    arenaPick = msg.arena;
    onlineModalOpen = false;
    startBattle(false, msg.arena);
  } else if (msg.type === 'input' && net.isHost) {
    engine.setRemoteInput(msg.input);
  } else if (msg.type === 'state' && !net.isHost) {
    engine.applyNetState(msg.payload);
  } else if (msg.type === 'rematch') {
    if (net.isHost) {
      const chosenArena = randomArenaMode ? randomArenaId() : arenaPick;
      arenaPick = chosenArena;
      net.send({ type: 'start', p1: p1Pick, p2: p2Pick, arena: chosenArena });
      startBattle(true, chosenArena);
    }
  }
};

engine.onNetInput = (input) => net.send({ type: 'input', input });
engine.onNetState = (payload) => net.send({ type: 'state', payload });

engine.onDamagePop = (text, screenX, screenY, kind) => {
  const layer = document.getElementById('damage-layer');
  if (!layer) return;
  const el = document.createElement('div');
  el.className = `dmg-pop ${kind}`;
  el.textContent = text;
  el.style.left = `${screenX}px`;
  el.style.top = `${screenY}px`;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 680);
};

engine.onHudUpdate = (snap) => {
  latestHud = snap;
  if (screen === 'game') updateHudDom(snap);
};

function startBattle(isHost = true, forcedArena?: ArenaId): void {
  screen = 'game';
  latestHud = null;
  if (forcedArena) {
    arenaPick = forcedArena;
  } else if (isHost && randomArenaMode) {
    arenaPick = randomArenaId();
  }
  engine.aiDifficulty = aiDiff;
  engine.startMatch(p1Pick, p2Pick, arenaPick, mode, isHost);
  renderUI();
}

function goHome(): void {
  engine.stopMatch();
  net.disconnect();
  screen = 'title';
  onlineModalOpen = false;
  engine.showBackdrop(arenaPick);
  renderUI();
}

function openSelect(nextMode: GameMode): void {
  sfx.unlock();
  sfx.playAnnouncer('select');
  mode = nextMode;
  pickCursor = 'p1';
  screen = 'select';
  renderUI();
}

function segmentedStat(label: string, value: number): string {
  const segs = Array.from({ length: 5 }, (_, i) => `<span class="stat-seg ${i < value ? 'on' : ''}"></span>`).join('');
  return `
    <div class="stat-row">
      <span class="stat-label">${label}</span>
      <div class="stat-pips">${segs}</div>
    </div>
  `;
}

function renderFighterPanel(side: 'p1' | 'p2', id: FighterId): string {
  const f = getFighter(id);
  const label = side === 'p1' ? 'P1' : 'P2';
  return `
    <div class="fighter-panel ${side} interactive">
      <div class="panel-portrait-wrap">
        <img src="${f.portrait}" alt="${f.name}" />
        <span class="side-stamp">${label}</span>
      </div>
      <div>
        <div class="panel-name">${f.name}</div>
        <div class="panel-role">${f.title}</div>
      </div>
      <div class="stats-list">
        ${segmentedStat('Здоровье', f.ratings.hp)}
        ${segmentedStat('Скорость', f.ratings.speed)}
        ${segmentedStat('Сила', f.ratings.power)}
        ${segmentedStat('Дистанция', f.ratings.range)}
      </div>
      <div class="skill-line">
        <div class="skill-label">Спецприём</div>
        <div class="skill-name">${f.specialName}</div>
        <div class="skill-desc">${f.specialDesc}</div>
      </div>
    </div>
  `;
}

function statusText(status: ConnectionStatus, info: string): string {
  switch (status) {
    case 'creating':
      return info ? `Подключение: ${info}` : 'Создание комнаты...';
    case 'waiting':
      return `Комната ${info} готова. Ожидание соперника.`;
    case 'connecting':
      return `Подключение к комнате ${info}...`;
    case 'connected':
      return 'Соперник подключён. Запуск матча...';
    case 'error':
      return info || 'Ошибка соединения';
    default:
      return info || 'Готово к подключению';
  }
}

function renderUI(): void {
  if (screen === 'title') {
    uiRoot.innerHTML = `
      <div class="title-screen">
        <div class="logo-kicker">Arcade Versus · 2.5D Edition</div>
        <h1 class="game-logo">GOATED</h1>
        <div class="game-rule"></div>
        <div class="game-subtitle">6 бойцов &nbsp;/&nbsp; 3 арены &nbsp;/&nbsp; Онлайн</div>
        <nav class="menu-list">
          <button class="menu-item primary" data-mode="arcade"><span><span class="idx">01</span>Аркада (vs ИИ)</span><span>→</span></button>
          <button class="menu-item" data-mode="versus"><span><span class="idx">02</span>2 игрока локально</span><span>→</span></button>
          <button class="menu-item" data-mode="online"><span><span class="idx">03</span>Онлайн</span><span>→</span></button>
          <button class="menu-item" data-mode="training"><span><span class="idx">04</span>Тренировка</span><span>→</span></button>
        </nav>
        <div class="title-footer">
          <button class="ghost-btn" id="mute-btn">${sfx.isMuted() ? 'Звук: Выкл' : 'Звук: Вкл'}</button>
        </div>
      </div>
    `;
    uiRoot.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.onclick = () => openSelect(btn.dataset.mode as GameMode);
    });
    const muteBtn = document.getElementById('mute-btn');
    if (muteBtn) {
      muteBtn.onclick = () => {
        sfx.setMuted(!sfx.isMuted());
        renderUI();
      };
    }
    return;
  }

  if (screen === 'select') {
    const modeLabel =
      mode === 'arcade'
        ? 'Аркада'
        : mode === 'versus'
          ? 'Локальный бой'
          : mode === 'online'
            ? 'Онлайн'
            : 'Тренировка';

    uiRoot.innerHTML = `
      <div class="select-screen screen-scrim">
        <header class="select-header">
          <button class="ghost-btn" id="back-btn">← Меню</button>
          <div class="select-title">Выбор бойца <span>· ${modeLabel}</span></div>
          <div style="min-width:96px;display:flex;justify-content:flex-end">
            ${
              mode === 'versus'
                ? `<button class="ghost-btn" id="toggle-cursor">Выбирает: ${pickCursor.toUpperCase()}</button>`
                : ''
            }
          </div>
        </header>

        <div class="select-body">
          ${renderFighterPanel('p1', p1Pick)}

          <div class="roster-center interactive">
            <div class="roster-grid">
              ${FIGHTERS.map((f) => {
                const isP1 = p1Pick === f.id;
                const isP2 = p2Pick === f.id;
                return `
                  <div class="roster-tile ${isP1 ? 'sel-p1' : ''} ${isP2 ? 'sel-p2' : ''}" data-pick="${f.id}">
                    <img src="${f.portrait}" alt="${f.name}" />
                    ${isP1 ? '<span class="tile-tag p1">P1</span>' : ''}
                    ${isP2 ? '<span class="tile-tag p2">P2</span>' : ''}
                    <div class="tile-name">${f.name}</div>
                  </div>
                `;
              }).join('')}
            </div>

            <div class="selector-row">
              <button class="chip-btn ${randomArenaMode ? 'active' : ''}" data-arena="random">Случайная</button>
              ${ARENAS.map(
                (a) => `<button class="chip-btn ${!randomArenaMode && arenaPick === a.id ? 'active' : ''}" data-arena="${a.id}">${a.name}</button>`
              ).join('')}
            </div>

            ${
              mode === 'arcade'
                ? `
                  <div class="selector-row">
                    <button class="chip-btn ${aiDiff === 'easy' ? 'active' : ''}" data-diff="easy">ИИ: Лёгкий</button>
                    <button class="chip-btn ${aiDiff === 'normal' ? 'active' : ''}" data-diff="normal">Норма</button>
                    <button class="chip-btn ${aiDiff === 'hard' ? 'active' : ''}" data-diff="hard">Сложный</button>
                    <button class="chip-btn ${aiDiff === 'extreme' ? 'active' : ''}" data-diff="extreme">Оч. сложный</button>
                  </div>
                `
                : ''
            }
          </div>

          ${renderFighterPanel('p2', p2Pick)}
        </div>

        <footer class="select-footer">
          <div class="controls-hint">
            <b>P1:</b> A/D шаг · W прыжок · S присед · Shift блок (в тайминг = идеальный) · J/K удары · S+K апперкот · L скилл
            ${mode === 'versus' ? ' &nbsp;|&nbsp; <b>P2:</b> ←/→ · ↑/↓ · / блок · U/I/O' : ''}
          </div>
          ${
            mode === 'online'
              ? `<button class="cta-btn" id="online-lobby-btn">Комната P2P</button>`
              : `<button class="cta-btn" id="fight-btn">В бой</button>`
          }
        </footer>
      </div>

      ${
        onlineModalOpen
          ? `
            <div class="modal-backdrop" id="close-online">
              <div class="modal-card" onclick="event.stopPropagation()">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <div class="select-title">Комната P2P</div>
                  <button class="ghost-btn" id="close-online-btn">Закрыть</button>
                </div>
                ${
                  net.roomCode && net.isHost
                    ? `
                      <div style="display:flex;gap:8px;align-items:stretch">
                        <div class="room-code-box" style="flex:1">${net.roomCode}</div>
                        <button class="ghost-btn" id="copy-code-btn" style="padding:0 16px">Копировать</button>
                      </div>
                    `
                    : ''
                }
                <button class="cta-btn" id="create-room-btn" style="width:100%">Создать комнату</button>
                <div style="display:flex;gap:8px">
                  <input class="room-input" id="join-code" placeholder="КОД" maxlength="6" value="${joinCodeInput}" style="flex:1" />
                  <button class="ghost-btn" id="join-room-btn" style="padding:0 22px">Войти</button>
                </div>
                <div style="font-size:11px;color:${onlineStatus === 'error' ? '#f48b97' : '#d9b25f'};text-align:center;line-height:1.4">
                  ${statusText(onlineStatus, onlineInfo)}
                </div>
              </div>
            </div>
          `
          : ''
      }
    `;

    document.getElementById('back-btn')!.onclick = goHome;
    const toggleCursorBtn = document.getElementById('toggle-cursor');
    if (toggleCursorBtn) {
      toggleCursorBtn.onclick = () => {
        pickCursor = pickCursor === 'p1' ? 'p2' : 'p1';
        renderUI();
      };
    }

    uiRoot.querySelectorAll<HTMLElement>('[data-pick]').forEach((el) => {
      el.onclick = () => {
        const fid = el.dataset.pick as FighterId;
        sfx.playAnnouncer('select');
        if (mode === 'versus' && pickCursor === 'p2') {
          p2Pick = fid;
        } else if (mode === 'arcade' || mode === 'training') {
          p1Pick = fid;
          if (p2Pick === fid) {
            p2Pick = FIGHTERS.find((x) => x.id !== fid)!.id;
          }
        } else {
          p1Pick = fid;
        }
        renderUI();
      };
      el.oncontextmenu = (e) => {
        e.preventDefault();
        p2Pick = el.dataset.pick as FighterId;
        sfx.playAnnouncer('select');
        renderUI();
      };
    });

    uiRoot.querySelectorAll<HTMLButtonElement>('[data-arena]').forEach((btn) => {
      btn.onclick = () => {
        const val = btn.dataset.arena!;
        if (val === 'random') {
          randomArenaMode = true;
          arenaPick = randomArenaId();
        } else {
          randomArenaMode = false;
          arenaPick = val as ArenaId;
        }
        engine.showBackdrop(arenaPick);
        sfx.playAnnouncer('select');
        renderUI();
      };
    });

    uiRoot.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
      btn.onclick = () => {
        aiDiff = btn.dataset.diff as AiDifficulty;
        sfx.playAnnouncer('select');
        renderUI();
      };
    });

    const fightBtn = document.getElementById('fight-btn');
    if (fightBtn) fightBtn.onclick = () => startBattle(true);

    const onlineBtn = document.getElementById('online-lobby-btn');
    if (onlineBtn) {
      onlineBtn.onclick = () => {
        onlineModalOpen = true;
        renderUI();
      };
    }

    const closeOnline = document.getElementById('close-online');
    if (closeOnline) closeOnline.onclick = () => { onlineModalOpen = false; renderUI(); };
    const closeOnlineBtn = document.getElementById('close-online-btn');
    if (closeOnlineBtn) closeOnlineBtn.onclick = () => { onlineModalOpen = false; renderUI(); };

    const createBtn = document.getElementById('create-room-btn');
    if (createBtn) createBtn.onclick = () => net.createRoom();

    const copyBtn = document.getElementById('copy-code-btn');
    if (copyBtn) {
      copyBtn.onclick = () => {
        navigator.clipboard?.writeText(net.roomCode).catch(() => {});
        copyBtn.textContent = 'Скопировано';
        setTimeout(() => { copyBtn.textContent = 'Копировать'; }, 1200);
      };
    }

    const joinInput = document.getElementById('join-code') as HTMLInputElement | null;
    if (joinInput) {
      joinInput.oninput = () => {
        joinCodeInput = joinInput.value.toUpperCase();
      };
    }
    const joinBtn = document.getElementById('join-room-btn');
    if (joinBtn) {
      joinBtn.onclick = () => net.joinRoom(joinCodeInput);
    }
    return;
  }

  // ---- IN-GAME HUD ----
  uiRoot.innerHTML = `
    <div class="hud">
      <div class="hud-top">
        <div class="fighter-hud p1">
          <div class="hud-name-row">
            <img class="hud-portrait" id="hud-p1-img" src="" />
            <div class="hud-name" id="hud-p1-name"></div>
            <div class="round-pips" id="hud-p1-pips"></div>
          </div>
          <div class="hp-shell"><div class="hp-fill" id="hud-p1-hp" style="width:100%"></div></div>
          <div class="energy-shell"><div class="energy-fill" id="hud-p1-en" style="width:50%"></div></div>
          <div class="cd-pill ready" id="hud-p1-cd">СКИЛЛ ГОТОВ</div>
          <div class="combo-badge" id="hud-p1-combo"></div>
        </div>

        <div class="timer-box">
          <div class="timer-value" id="hud-timer">99</div>
          <div class="timer-round" id="hud-round">R1</div>
        </div>

        <div class="fighter-hud p2">
          <div class="hud-name-row">
            <img class="hud-portrait" id="hud-p2-img" src="" />
            <div class="hud-name" id="hud-p2-name"></div>
            <div class="round-pips" id="hud-p2-pips"></div>
          </div>
          <div class="hp-shell"><div class="hp-fill" id="hud-p2-hp" style="width:100%"></div></div>
          <div class="energy-shell"><div class="energy-fill" id="hud-p2-en" style="width:50%"></div></div>
          <div class="cd-pill ready" id="hud-p2-cd">СКИЛЛ ГОТОВ</div>
          <div class="combo-badge" id="hud-p2-combo"></div>
        </div>
      </div>

      <div class="damage-layer" id="damage-layer"></div>
      <div class="callout-banner" id="hud-callout"></div>

      <div class="hud-banner">
        <div class="banner-main" id="hud-banner"></div>
        <div class="banner-sub" id="hud-banner-sub"></div>
      </div>

      <div class="match-over-bar" id="match-over-bar" style="display:none">
        <button class="cta-btn" id="rematch-btn">Реванш</button>
        <button class="ghost-btn" id="select-return-btn" style="padding:13px 24px">К выбору</button>
      </div>

      <div class="hud-bottom">
        <div class="controls-hint">A/D · W прыжок · S присед · Shift блок · J/K удары · S+K апперкот · L скилл</div>
        <div style="display:flex;gap:8px">
          <button class="ghost-btn" id="hud-mute">${sfx.isMuted() ? 'Звук выкл' : 'Звук вкл'}</button>
          <button class="ghost-btn" id="hud-exit">Выход</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('hud-mute')!.onclick = () => {
    sfx.setMuted(!sfx.isMuted());
    document.getElementById('hud-mute')!.textContent = sfx.isMuted() ? 'Звук выкл' : 'Звук вкл';
  };
  document.getElementById('hud-exit')!.onclick = () => openSelect(mode);
  document.getElementById('select-return-btn')!.onclick = () => openSelect(mode);
  document.getElementById('rematch-btn')!.onclick = () => {
    if (mode === 'online') {
      net.send({ type: 'rematch' });
      startBattle(net.isHost);
    } else {
      startBattle(true);
    }
  };

  if (latestHud) updateHudDom(latestHud);
}

function updateHudDom(snap: HudSnapshot): void {
  const setText = (id: string, text: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  const setImg = (id: string, src: string) => {
    const el = document.getElementById(id) as HTMLImageElement | null;
    if (el && el.getAttribute('src') !== src) el.src = src;
  };
  const setWidth = (id: string, pct: number, color?: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      if (color) el.style.background = color;
    }
  };
  const setPips = (id: string, wins: number) => {
    const el = document.getElementById(id);
    if (el) {
      el.innerHTML = `<span class="pip ${wins >= 1 ? 'won' : ''}"></span><span class="pip ${wins >= 2 ? 'won' : ''}"></span>`;
    }
  };
  const setCd = (id: string, cd: number, energy: number) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (cd > 0.05) {
      el.textContent = `КД ${cd.toFixed(1)}с`;
      el.className = 'cd-pill';
    } else if (energy < 25) {
      el.textContent = 'МАЛО ЭНЕРГИИ';
      el.className = 'cd-pill';
    } else {
      el.textContent = 'СКИЛЛ ГОТОВ';
      el.className = 'cd-pill ready';
    }
  };

  setImg('hud-p1-img', snap.p1.portrait);
  setImg('hud-p2-img', snap.p2.portrait);
  setText('hud-p1-name', snap.p1.name);
  setText('hud-p2-name', snap.p2.name);
  setPips('hud-p1-pips', snap.p1.wins);
  setPips('hud-p2-pips', snap.p2.wins);

  setWidth('hud-p1-hp', (snap.p1.hp / snap.p1.maxHp) * 100);
  setWidth('hud-p2-hp', (snap.p2.hp / snap.p2.maxHp) * 100);
  setWidth('hud-p1-en', snap.p1.energy, snap.p1.accentHex);
  setWidth('hud-p2-en', snap.p2.energy, snap.p2.accentHex);
  setCd('hud-p1-cd', snap.p1.specialCooldown, snap.p1.energy);
  setCd('hud-p2-cd', snap.p2.specialCooldown, snap.p2.energy);

  const calloutEl = document.getElementById('hud-callout');
  if (calloutEl) {
    calloutEl.textContent = snap.callout;
    calloutEl.style.color = snap.calloutColor;
  }

  setText('hud-p1-combo', snap.p1.combo >= 2 ? `${snap.p1.combo} КОМБО!` : '');
  setText('hud-p2-combo', snap.p2.combo >= 2 ? `${snap.p2.combo} КОМБО!` : '');
  setText('hud-timer', String(snap.timer));
  setText('hud-round', `R${snap.round}`);
  setText('hud-banner', snap.banner);
  setText('hud-banner-sub', snap.bannerSub);

  const overBar = document.getElementById('match-over-bar');
  if (overBar) overBar.style.display = snap.phase === 'matchOver' ? 'flex' : 'none';
}

renderUI();

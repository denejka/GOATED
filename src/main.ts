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
import {
  ACTION_LABELS,
  formatKeyCode,
  loadSettings,
  resetSettings,
  saveSettings,
  type KeyBindings,
} from './settings';

type Screen = 'title' | 'onlineConnect' | 'select' | 'game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

const engine = new GameEngine(canvas);
const net = new P2PManager();

// Load saved settings (volume, mute, custom keybinds)
let settings = loadSettings();
sfx.setVolume(settings.volume);
sfx.setMuted(settings.muted);
engine.setKeyBindings(settings.p1, settings.p2);

let screen: Screen = 'title';
let mode: GameMode = 'arcade';
let aiDiff: AiDifficulty = 'extreme';

let p1Pick: FighterId = 'danya';
let p2Pick: FighterId = 'rustam';
let p1Ready = false;
let p2Ready = false;
let pickCursor: 'p1' | 'p2' = 'p1';

let arenaPick: ArenaId = 'tram';
let randomArenaMode = true;

let onlineStatus: ConnectionStatus = 'idle';
let onlineInfo = '';
let joinCodeInput = '';
let latestHud: HudSnapshot | null = null;

// Settings modal & key rebind state
let settingsOpen = false;
let rebinding: { player: 'p1' | 'p2'; action: keyof KeyBindings } | null = null;

window.addEventListener(
  'keydown',
  (e) => {
    if (!rebinding) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.code !== 'Escape') {
      settings[rebinding.player][rebinding.action] = e.code;
      saveSettings(settings);
      engine.setKeyBindings(settings.p1, settings.p2);
    }
    rebinding = null;
    renderUI();
  },
  true
);

function p1HintText(): string {
  const b = settings.p1;
  return `${formatKeyCode(b.left)}/${formatKeyCode(b.right)} шаг · ${formatKeyCode(b.up)} прыжок · ${formatKeyCode(b.down)} присед · ${formatKeyCode(b.block)} блок · ${formatKeyCode(b.light)}/${formatKeyCode(b.heavy)} удары · ${formatKeyCode(b.down)}+${formatKeyCode(b.heavy)} апперкот · ${formatKeyCode(b.special)} скилл`;
}

function maybeStartOnlineMatch(): void {
  if (mode !== 'online' || !net.isHost) return;
  if (!p1Ready || !p2Ready) return;
  if (p1Pick === p2Pick) return;
  const chosenArena = randomArenaMode ? randomArenaId() : arenaPick;
  arenaPick = chosenArena;
  net.send({ type: 'start', p1: p1Pick, p2: p2Pick, arena: chosenArena });
  startBattle(true, chosenArena);
}

function ensureDistinct(target: FighterId, other: FighterId): FighterId {
  if (target !== other) return target;
  return FIGHTERS.find((f) => f.id !== other)!.id;
}

net.onStatus = (status, info) => {
  onlineStatus = status;
  onlineInfo = info ?? '';

  if (status === 'connected' && mode === 'online' && screen === 'onlineConnect') {
    // Both players jump straight into the shared Character Select lobby!
    p1Ready = false;
    p2Ready = false;
    if (net.isHost) {
      p2Pick = ensureDistinct(p2Pick, p1Pick);
      net.send({ type: 'pick', fighterId: p1Pick });
      net.send({ type: 'arena', arenaId: randomArenaMode ? 'random' : arenaPick });
    } else {
      // Guest defaults to a distinct fighter and announces it
      p2Pick = ensureDistinct(p2Pick, p1Pick);
      net.send({ type: 'pick', fighterId: p2Pick });
    }
    screen = 'select';
  } else if (status === 'idle' && mode === 'online' && (screen === 'select' || screen === 'game')) {
    engine.stopMatch();
    screen = 'onlineConnect';
  }

  renderUI();
};

net.onMessage = (msg) => {
  if (msg.type === 'pick') {
    if (net.isHost) {
      if (msg.fighterId !== p1Pick) {
        p2Pick = msg.fighterId;
        p2Ready = false;
      }
    } else {
      if (msg.fighterId !== p2Pick) {
        p1Pick = msg.fighterId;
        p1Ready = false;
      } else {
        // Resolve simultaneous pick collision deterministically (host wins)
        p1Pick = msg.fighterId;
        p2Pick = ensureDistinct(p2Pick, p1Pick);
        p2Ready = false;
        net.send({ type: 'pick', fighterId: p2Pick });
      }
    }
    renderUI();
  } else if (msg.type === 'readyToggle') {
    if (net.isHost) {
      p2Ready = msg.ready;
      renderUI();
      maybeStartOnlineMatch();
    } else {
      p1Ready = msg.ready;
      renderUI();
    }
  } else if (msg.type === 'arena' && !net.isHost) {
    if (msg.arenaId === 'random') {
      randomArenaMode = true;
    } else {
      randomArenaMode = false;
      arenaPick = msg.arenaId;
      engine.showBackdrop(arenaPick);
    }
    renderUI();
  } else if (msg.type === 'start' && !net.isHost) {
    p1Pick = msg.p1;
    p2Pick = msg.p2;
    arenaPick = msg.arena;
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
  } else if (msg.type === 'toLobby') {
    returnToLobby(false);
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
  p1Ready = false;
  p2Ready = false;
  if (forcedArena) {
    arenaPick = forcedArena;
  } else if (isHost && randomArenaMode) {
    arenaPick = randomArenaId();
  }
  engine.aiDifficulty = aiDiff;
  engine.startMatch(p1Pick, p2Pick, arenaPick, mode, isHost);
  renderUI();
}

function returnToLobby(broadcast = true): void {
  engine.stopMatch();
  p1Ready = false;
  p2Ready = false;
  screen = 'select';
  engine.showBackdrop(arenaPick);
  if (mode === 'online' && broadcast) {
    net.send({ type: 'toLobby' });
  }
  renderUI();
}

function goHome(): void {
  engine.stopMatch();
  net.disconnect();
  p1Ready = false;
  p2Ready = false;
  screen = 'title';
  engine.showBackdrop(arenaPick);
  renderUI();
}

function openMode(nextMode: GameMode): void {
  sfx.unlock();
  sfx.playAnnouncer('select');
  mode = nextMode;
  pickCursor = 'p1';
  p1Ready = false;
  p2Ready = false;
  if (nextMode === 'online') {
    screen = 'onlineConnect';
  } else {
    p2Pick = ensureDistinct(p2Pick, p1Pick);
    screen = 'select';
  }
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

function renderFighterPanel(side: 'p1' | 'p2', id: FighterId, isReady: boolean): string {
  const f = getFighter(id);
  const label = side === 'p1' ? 'P1' : 'P2';
  const showReady = mode === 'online' && isReady;
  return `
    <div class="fighter-panel ${side} interactive">
      <div class="panel-portrait-wrap">
        <img src="${f.portrait}" alt="${f.name}" />
        <span class="side-stamp">${label}</span>
        ${showReady ? '<span class="ready-badge">ГОТОВ</span>' : ''}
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

function renderSettingsModal(): string {
  if (!settingsOpen) return '';
  const pct = Math.round(settings.volume * 100);
  const renderCol = (player: 'p1' | 'p2', title: string) => `
    <div>
      <div class="bind-col-title">${title}</div>
      ${ACTION_LABELS.map(({ key, label }) => {
        const isListening = rebinding?.player === player && rebinding?.action === key;
        return `
          <div class="bind-row">
            <span>${label}</span>
            <button class="bind-btn ${isListening ? 'listening' : ''}" data-bind-player="${player}" data-bind-action="${key}">
              ${isListening ? 'Нажмите...' : formatKeyCode(settings[player][key])}
            </button>
          </div>
        `;
      }).join('')}
    </div>
  `;

  return `
    <div class="modal-backdrop" id="settings-backdrop">
      <div class="modal-card settings-card" onclick="event.stopPropagation()">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div class="select-title">Настройки</div>
          <button class="ghost-btn" id="close-settings-btn">Закрыть</button>
        </div>

        <div class="vol-row">
          <span style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#a7a9b4;width:92px">Громкость</span>
          <input class="vol-slider" type="range" min="0" max="100" value="${pct}" id="vol-slider" />
          <span style="width:40px;text-align:right;font-weight:700" id="vol-val">${pct}%</span>
          <button class="ghost-btn" id="modal-mute-btn">${settings.muted ? 'Выкл' : 'Вкл'}</button>
        </div>

        <div class="binds-grid">
          ${renderCol('p1', 'Игрок 1')}
          ${renderCol('p2', 'Игрок 2 (локально)')}
        </div>

        <div style="display:flex;justify-content:space-between;margin-top:6px">
          <button class="ghost-btn" id="reset-binds-btn">Сбросить по умолчанию</button>
          <button class="cta-btn" id="save-settings-btn" style="padding:9px 22px;font-size:12px">Готово</button>
        </div>
      </div>
    </div>
  `;
}

function bindSettingsModal(): void {
  if (!settingsOpen) return;
  const close = () => {
    settingsOpen = false;
    rebinding = null;
    renderUI();
  };
  document.getElementById('settings-backdrop')?.addEventListener('click', close);
  document.getElementById('close-settings-btn')?.addEventListener('click', close);
  document.getElementById('save-settings-btn')?.addEventListener('click', close);

  const slider = document.getElementById('vol-slider') as HTMLInputElement | null;
  if (slider) {
    slider.oninput = () => {
      const v = Number(slider.value) / 100;
      settings.volume = v;
      sfx.setVolume(v);
      saveSettings(settings);
      const val = document.getElementById('vol-val');
      if (val) val.textContent = `${slider.value}%`;
    };
  }

  document.getElementById('modal-mute-btn')?.addEventListener('click', () => {
    settings.muted = !settings.muted;
    sfx.setMuted(settings.muted);
    saveSettings(settings);
    renderUI();
  });

  document.getElementById('reset-binds-btn')?.addEventListener('click', () => {
    settings = resetSettings();
    sfx.setVolume(settings.volume);
    sfx.setMuted(settings.muted);
    engine.setKeyBindings(settings.p1, settings.p2);
    rebinding = null;
    renderUI();
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-bind-action]').forEach((btn) => {
    btn.onclick = () => {
      rebinding = {
        player: btn.dataset.bindPlayer as 'p1' | 'p2',
        action: btn.dataset.bindAction as keyof KeyBindings,
      };
      renderUI();
    };
  });
}

function statusText(status: ConnectionStatus, info: string): string {
  switch (status) {
    case 'creating':
      return info ? `Создание комнаты ${info}...` : 'Создание комнаты...';
    case 'waiting':
      return `Комната ${info} готова. Ожидание соперника.`;
    case 'connecting':
      return `Подключение к комнате ${info}...`;
    case 'connected':
      return 'Подключено.';
    case 'error':
      return info || 'Ошибка соединения';
    default:
      return info || 'Создайте комнату или введите код друга.';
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
          <button class="menu-item" id="open-settings-btn"><span><span class="idx">05</span>Настройки</span><span>→</span></button>
        </nav>
      </div>
      ${renderSettingsModal()}
    `;
    uiRoot.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.onclick = () => openMode(btn.dataset.mode as GameMode);
    });
    document.getElementById('open-settings-btn')!.onclick = () => {
      sfx.unlock();
      settingsOpen = true;
      renderUI();
    };
    bindSettingsModal();
    return;
  }

  if (screen === 'onlineConnect') {
    uiRoot.innerHTML = `
      <div class="select-screen screen-scrim" style="justify-content:center;align-items:center">
        <div class="modal-card interactive" style="max-width:460px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <div class="select-title">Онлайн · Комната</div>
            <button class="ghost-btn" id="back-btn">← Меню</button>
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
      ${renderSettingsModal()}
    `;

    document.getElementById('back-btn')!.onclick = goHome;
    document.getElementById('create-room-btn')!.onclick = () => net.createRoom();
    const copyBtn = document.getElementById('copy-code-btn');
    if (copyBtn) {
      copyBtn.onclick = () => {
        navigator.clipboard?.writeText(net.roomCode).catch(() => {});
        copyBtn.textContent = 'Скопировано';
        setTimeout(() => { copyBtn.textContent = 'Копировать'; }, 1200);
      };
    }
    const joinInput = document.getElementById('join-code') as HTMLInputElement;
    joinInput.oninput = () => {
      joinCodeInput = joinInput.value.toUpperCase();
    };
    document.getElementById('join-room-btn')!.onclick = () => net.joinRoom(joinCodeInput);
    bindSettingsModal();
    return;
  }

  if (screen === 'select') {
    const modeLabel =
      mode === 'arcade'
        ? 'Аркада'
        : mode === 'versus'
          ? 'Локальный бой'
          : mode === 'online'
            ? `Лобби ${net.roomCode}`
            : 'Тренировка';

    const myReady = mode === 'online' ? (net.isHost ? p1Ready : p2Ready) : false;
    const foeReady = mode === 'online' ? (net.isHost ? p2Ready : p1Ready) : false;

    uiRoot.innerHTML = `
      <div class="select-screen screen-scrim">
        <header class="select-header">
          <button class="ghost-btn" id="back-btn">← Выйти</button>
          <div class="select-title">Выбор бойца <span>· ${modeLabel}</span></div>
          <div style="display:flex;gap:8px">
            ${
              mode === 'versus'
                ? `<button class="ghost-btn" id="toggle-cursor">Выбирает: ${pickCursor.toUpperCase()}</button>`
                : ''
            }
            <button class="ghost-btn" id="open-settings-btn">Настройки</button>
          </div>
        </header>

        <div class="select-body">
          ${renderFighterPanel('p1', p1Pick, p1Ready)}

          <div class="roster-center interactive">
            <div class="roster-grid">
              ${FIGHTERS.map((f) => {
                const isP1 = p1Pick === f.id;
                const isP2 = p2Pick === f.id;
                const lockedForMe =
                  mode === 'online'
                    ? (net.isHost ? isP2 : isP1)
                    : mode === 'versus'
                      ? (pickCursor === 'p1' ? isP2 : isP1)
                      : false;
                return `
                  <div class="roster-tile ${isP1 ? 'sel-p1' : ''} ${isP2 ? 'sel-p2' : ''} ${lockedForMe ? 'locked' : ''}" data-pick="${f.id}">
                    <img src="${f.portrait}" alt="${f.name}" />
                    ${isP1 ? '<span class="tile-tag p1">P1</span>' : ''}
                    ${isP2 ? '<span class="tile-tag p2">P2</span>' : ''}
                    <div class="tile-name">${lockedForMe ? 'ЗАНЯТ' : f.name}</div>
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

          ${renderFighterPanel('p2', p2Pick, p2Ready)}
        </div>

        <footer class="select-footer">
          <div class="controls-hint">${p1HintText()}</div>
          ${
            mode === 'online'
              ? `
                <div style="display:flex;align-items:center;gap:12px">
                  <span style="font-size:11px;color:#a7a9b4">${foeReady ? 'Соперник готов' : 'Соперник выбирает...'}</span>
                  <button class="cta-btn ${myReady ? 'ready-on' : ''}" id="ready-btn">${myReady ? 'Отменить готовность' : 'Готов'}</button>
                </div>
              `
              : `<button class="cta-btn" id="fight-btn">В бой</button>`
          }
        </footer>
      </div>
      ${renderSettingsModal()}
    `;

    document.getElementById('back-btn')!.onclick = goHome;
    document.getElementById('open-settings-btn')!.onclick = () => {
      settingsOpen = true;
      renderUI();
    };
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
        if (mode === 'online') {
          if (net.isHost) {
            if (fid === p2Pick) return; // locked!
            p1Pick = fid;
            p1Ready = false;
            net.send({ type: 'pick', fighterId: fid });
            net.send({ type: 'readyToggle', ready: false });
          } else {
            if (fid === p1Pick) return; // locked!
            p2Pick = fid;
            p2Ready = false;
            net.send({ type: 'pick', fighterId: fid });
            net.send({ type: 'readyToggle', ready: false });
          }
        } else if (mode === 'versus') {
          if (pickCursor === 'p1') {
            if (fid === p2Pick) return;
            p1Pick = fid;
          } else {
            if (fid === p1Pick) return;
            p2Pick = fid;
          }
        } else {
          // Arcade / Training — ensure rival is always a different fighter
          p1Pick = fid;
          p2Pick = ensureDistinct(p2Pick, p1Pick);
        }
        sfx.playAnnouncer('select');
        renderUI();
      };
      el.oncontextmenu = (e) => {
        e.preventDefault();
        if (mode === 'online') return;
        const fid = el.dataset.pick as FighterId;
        if (fid === p1Pick) return;
        p2Pick = fid;
        sfx.playAnnouncer('select');
        renderUI();
      };
    });

    uiRoot.querySelectorAll<HTMLButtonElement>('[data-arena]').forEach((btn) => {
      btn.onclick = () => {
        if (mode === 'online' && !net.isHost) return;
        const val = btn.dataset.arena!;
        if (val === 'random') {
          randomArenaMode = true;
          arenaPick = randomArenaId();
        } else {
          randomArenaMode = false;
          arenaPick = val as ArenaId;
        }
        if (mode === 'online' && net.isHost) {
          net.send({ type: 'arena', arenaId: val === 'random' ? 'random' : arenaPick });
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

    const readyBtn = document.getElementById('ready-btn');
    if (readyBtn) {
      readyBtn.onclick = () => {
        sfx.playAnnouncer('select');
        if (net.isHost) {
          p1Ready = !p1Ready;
          net.send({ type: 'readyToggle', ready: p1Ready });
          renderUI();
          maybeStartOnlineMatch();
        } else {
          p2Ready = !p2Ready;
          net.send({ type: 'readyToggle', ready: p2Ready });
          renderUI();
        }
      };
    }

    bindSettingsModal();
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
        <button class="ghost-btn" id="lobby-return-btn" style="padding:13px 24px">В лобби</button>
      </div>

      <div class="hud-bottom">
        <div class="controls-hint">${p1HintText()}</div>
        <div style="display:flex;gap:8px">
          <button class="ghost-btn" id="hud-settings">Настройки</button>
          <button class="ghost-btn" id="hud-exit">В лобби</button>
        </div>
      </div>
    </div>
    ${renderSettingsModal()}
  `;

  document.getElementById('hud-settings')!.onclick = () => {
    settingsOpen = true;
    renderUI();
  };
  document.getElementById('hud-exit')!.onclick = () => returnToLobby(true);
  document.getElementById('lobby-return-btn')!.onclick = () => returnToLobby(true);
  document.getElementById('rematch-btn')!.onclick = () => {
    if (mode === 'online') {
      if (net.isHost) {
        const chosenArena = randomArenaMode ? randomArenaId() : arenaPick;
        arenaPick = chosenArena;
        net.send({ type: 'start', p1: p1Pick, p2: p2Pick, arena: chosenArena });
        startBattle(true, chosenArena);
      } else {
        net.send({ type: 'rematch' });
      }
    } else {
      startBattle(true);
    }
  };

  bindSettingsModal();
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

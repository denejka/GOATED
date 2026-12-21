export interface KeyBindings {
  left: string;
  right: string;
  up: string;
  down: string;
  block: string;
  light: string;
  heavy: string;
  special: string;
}

export interface GameSettings {
  volume: number; // 0..1
  muted: boolean;
  p1: KeyBindings;
  p2: KeyBindings;
}

export const DEFAULT_P1_KEYS: KeyBindings = {
  left: 'KeyA',
  right: 'KeyD',
  up: 'KeyW',
  down: 'KeyS',
  block: 'ShiftLeft',
  light: 'KeyJ',
  heavy: 'KeyK',
  special: 'KeyL',
};

export const DEFAULT_P2_KEYS: KeyBindings = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
  block: 'Slash',
  light: 'KeyU',
  heavy: 'KeyI',
  special: 'KeyO',
};

const STORAGE_KEY = 'goated_settings_v1';

export const ACTION_LABELS: { key: keyof KeyBindings; label: string }[] = [
  { key: 'left', label: 'Влево' },
  { key: 'right', label: 'Вправо' },
  { key: 'up', label: 'Прыжок' },
  { key: 'down', label: 'Присед' },
  { key: 'block', label: 'Блок' },
  { key: 'light', label: 'Лёгкий удар' },
  { key: 'heavy', label: 'Тяжёлый удар' },
  { key: 'special', label: 'Спецприём' },
];

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num' + code.slice(6);
  const map: Record<string, string> = {
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ShiftLeft: 'L-Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'L-Ctrl',
    ControlRight: 'R-Ctrl',
    AltLeft: 'L-Alt',
    AltRight: 'R-Alt',
    Space: 'Space',
    Slash: '/',
    Backslash: '\\',
    Comma: ',',
    Period: '.',
    Enter: 'Enter',
  };
  return map[code] ?? code;
}

function defaultSettings(): GameSettings {
  return {
    volume: 0.75,
    muted: false,
    p1: { ...DEFAULT_P1_KEYS },
    p2: { ...DEFAULT_P2_KEYS },
  };
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultSettings();
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.75,
      muted: Boolean(parsed.muted),
      p1: { ...DEFAULT_P1_KEYS, ...(parsed.p1 ?? {}) },
      p2: { ...DEFAULT_P2_KEYS, ...(parsed.p2 ?? {}) },
    };
  } catch {
    return defaultSettings();
  }
}

export function saveSettings(s: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {}
}

export function resetSettings(): GameSettings {
  const s = defaultSettings();
  saveSettings(s);
  return s;
}

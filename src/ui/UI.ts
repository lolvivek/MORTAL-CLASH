import * as THREE from 'three';
import { settings, type Quality } from '../core/Settings';
import {
  DEFAULT_PLAYER_CHARACTER,
  PLAYER_CHARACTERS,
  isPlayerCharacterId,
  type PlayerCharacterId,
} from '../characters/identity';
import { getCharacterPreviewUrl, getWeaponPreviewUrl } from '../rendering/ModelPreview';
import type { WeaponId } from '../weapons/Weapons';

export interface UICallbacks {
  onPlay: () => void;
  onResume: () => void;
  onRestart: () => void;
  onQuit: () => void;
  onPause: () => void;
  onAbility: (id: string) => void;
  onCharacterChange: (id: PlayerCharacterId) => void;
}

export interface AbilityDisplay {
  id: string;
  cooldown: number; // 0 ready .. 1 full cooldown
  ready: boolean;
  active: boolean;
  hasEnergy: boolean;
}

export class UI {
  private els: Record<string, HTMLElement> = {};
  private abilityEls: HTMLElement[] = [];
  private callbacks: Partial<UICallbacks> = {};
  private settingsFrom: 'menu' | 'pause' = 'menu';
  private toastTimer = 0;
  private isTouch = false;
  private cameraRef: THREE.Camera | null = null;

  constructor() {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('[id]'))) {
      this.els[el.id] = el;
    }
    this.abilityEls = Array.from(document.querySelectorAll<HTMLElement>('#ability-bar .ability'));
    this.isTouch =
      window.matchMedia('(pointer: coarse)').matches ||
      'ontouchstart' in window ||
      new URLSearchParams(window.location.search).has('mobile');
    this.bindScreens();
    this.updateCharacterDescription(DEFAULT_PLAYER_CHARACTER);
    this.bindAbilityBar();
    this.bindSettings();
    this.syncSettingsUI();
    if (settings.value.showFps) this.els.fps?.classList.remove('hidden');
  }

  setCallbacks(cb: Partial<UICallbacks>): void {
    this.callbacks = { ...this.callbacks, ...cb };
  }

  private el(id: string): HTMLElement | null {
    return this.els[id] ?? null;
  }

  private bindScreens(): void {
    this.el('btn-play')?.addEventListener('click', () => this.callbacks.onPlay?.());
    this.el('btn-resume')?.addEventListener('click', () => this.callbacks.onResume?.());
    this.el('btn-restart')?.addEventListener('click', () => this.callbacks.onRestart?.());
    this.el('btn-quit')?.addEventListener('click', () => this.callbacks.onQuit?.());
    this.el('btn-retry')?.addEventListener('click', () => this.callbacks.onRestart?.());
    this.el('btn-go-menu')?.addEventListener('click', () => this.callbacks.onQuit?.());

    const characterSelect = this.el('character-select') as HTMLSelectElement | null;
    characterSelect?.addEventListener('change', () => {
      if (!isPlayerCharacterId(characterSelect.value)) return;
      this.updateCharacterDescription(characterSelect.value);
      this.callbacks.onCharacterChange?.(characterSelect.value);
    });

    this.el('btn-settings')?.addEventListener('click', () => {
      this.settingsFrom = 'menu';
      this.showSettings();
    });
    this.el('btn-pause-settings')?.addEventListener('click', () => {
      this.settingsFrom = 'pause';
      this.showSettings();
    });
    this.el('btn-settings-back')?.addEventListener('click', () => this.closeSettings());
    this.el('btn-controls')?.addEventListener('click', () => {
      this.hide(this.el('menu'));
      this.show(this.el('controls'));
    });
    this.el('btn-controls-back')?.addEventListener('click', () => {
      this.hide(this.el('controls'));
      this.show(this.el('menu'));
    });
  }

  /** Ability tiles stay on the HUD and double as touch buttons. */
  private bindAbilityBar(): void {
    for (const btn of Array.from(document.querySelectorAll<HTMLElement>('#ability-bar .ability'))) {
      btn.addEventListener('pointerdown', (e) => {
        // preventDefault also keeps the button from taking focus, so Space
        // still jumps instead of re-casting an ability.
        e.preventDefault();
        const id = btn.dataset.ability;
        if (id) this.callbacks.onAbility?.(id);
      });
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  private bindSettings(): void {
    document.querySelectorAll<HTMLElement>('.segmented').forEach((seg) => {
      const key = seg.dataset.setting;
      if (!key) return;
      seg.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          const value = btn.dataset.value ?? '';
          if (key === 'quality') settings.set({ quality: value as Quality });
          if (key === 'fps') settings.set({ showFps: value === 'on' });
          if (key === 'invert') settings.set({ invertY: value === 'on' });
          if (key === 'screen') settings.set({ browserView: value === 'browser' });
          this.syncSettingsUI();
        });
      });
    });

    const res = this.el('set-res') as HTMLInputElement | null;
    res?.addEventListener('input', () => {
      settings.set({ resolutionScale: Number(res.value) });
      const v = this.el('val-res');
      if (v) v.textContent = `${res.value}%`;
    });

    const cam = this.el('set-cam') as HTMLInputElement | null;
    cam?.addEventListener('input', () => {
      settings.set({ cameraSensitivity: Number(cam.value) / 100 });
      const v = this.el('val-cam');
      if (v) v.textContent = (Number(cam.value) / 100).toFixed(1);
    });

    const vol = this.el('set-vol') as HTMLInputElement | null;
    vol?.addEventListener('input', () => {
      settings.set({ volume: Number(vol.value) / 100 });
      const v = this.el('val-vol');
      if (v) v.textContent = `${vol.value}%`;
    });
  }

  private syncSettingsUI(): void {
    const s = settings.value;
    this.markSegment('quality', s.quality);
    this.markSegment('fps', s.showFps ? 'on' : 'off');
    this.markSegment('invert', s.invertY ? 'on' : 'off');
    this.markSegment('screen', s.browserView ? 'browser' : 'fullscreen');

    const res = this.el('set-res') as HTMLInputElement | null;
    if (res) res.value = String(s.resolutionScale);
    const resLabel = this.el('val-res');
    if (resLabel) resLabel.textContent = `${s.resolutionScale}%`;

    const cam = this.el('set-cam') as HTMLInputElement | null;
    if (cam) cam.value = String(Math.round(s.cameraSensitivity * 100));
    const camLabel = this.el('val-cam');
    if (camLabel) camLabel.textContent = s.cameraSensitivity.toFixed(1);

    const vol = this.el('set-vol') as HTMLInputElement | null;
    if (vol) vol.value = String(Math.round(s.volume * 100));
    const volLabel = this.el('val-vol');
    if (volLabel) volLabel.textContent = `${Math.round(s.volume * 100)}%`;
  }

  private markSegment(key: string, value: string): void {
    const seg = document.querySelector<HTMLElement>(`.segmented[data-setting="${key}"]`);
    if (!seg) return;
    seg.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      b.classList.toggle('active', b.dataset.value === value);
    });
  }

  private show(el: HTMLElement | null): void {
    el?.classList.remove('hidden');
  }

  private hide(el: HTMLElement | null): void {
    el?.classList.add('hidden');
  }

  showMenu(): void {
    for (const id of ['settings', 'controls', 'pause', 'gameover', 'hud', 'mobile']) {
      this.hide(this.el(id));
    }
    document.body.classList.remove('in-game');
    this.show(this.el('menu'));
  }

  enterGame(): void {
    // Drop focus from menu buttons so Space (jump) does not re-click them.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    for (const id of ['menu', 'settings', 'controls', 'pause', 'gameover']) {
      this.hide(this.el(id));
    }
    document.body.classList.add('in-game');
    this.show(this.el('hud'));
    if (this.isTouch) this.show(this.el('mobile'));
    this.els.fps?.classList.toggle('hidden', !settings.value.showFps);
  }

  showPause(): void {
    this.hide(this.el('settings'));
    this.show(this.el('pause'));
  }

  hidePause(): void {
    this.hide(this.el('pause'));
  }

  showSettings(): void {
    this.hide(this.el('menu'));
    this.hide(this.el('pause'));
    this.show(this.el('settings'));
  }

  private closeSettings(): void {
    this.hide(this.el('settings'));
    if (this.settingsFrom === 'pause') this.show(this.el('pause'));
    else this.show(this.el('menu'));
  }

  showGameOver(): void {
    this.show(this.el('gameover'));
  }

  hideGameOver(): void {
    this.hide(this.el('gameover'));
  }

  setBars(hp: number, maxHp: number, stamina: number, energy: number): void {
    const hp01 = Math.max(0, hp / maxHp);
    this.setFill('bar-health', hp01);
    this.setFill('bar-stamina', Math.max(0, stamina / 100));
    this.setFill('bar-energy', Math.max(0, energy / 100));
    const h = this.el('txt-health');
    if (h) h.textContent = String(Math.ceil(Math.max(0, hp)));
    const st = this.el('txt-stamina');
    if (st) st.textContent = String(Math.ceil(Math.max(0, stamina)));
    const en = this.el('txt-energy');
    if (en) en.textContent = String(Math.ceil(Math.max(0, energy)));
  }

  private setFill(id: string, ratio: number): void {
    const el = this.el(id);
    if (el) el.style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
  }

  setWeapon(name: string, glyph: string, id?: WeaponId): void {
    const n = this.el('weapon-name');
    if (n) n.textContent = name;
    const g = this.el('weapon-glyph');
    if (g) g.textContent = glyph;

    const img = this.el('weapon-icon-img') as HTMLImageElement | null;
    const preview = id ? getWeaponPreviewUrl(id) : undefined;
    if (img && preview) {
      img.src = preview;
      img.classList.remove('hidden');
      g?.classList.add('hidden');
    } else {
      img?.classList.add('hidden');
      g?.classList.remove('hidden');
    }
  }

  setPlayerCharacter(displayName: string, glyph: string, id?: PlayerCharacterId): void {
    const name = this.el('player-name');
    if (name) name.textContent = displayName;
    const portrait = this.el('player-glyph');
    if (portrait) portrait.textContent = glyph;

    const img = this.el('player-portrait-img') as HTMLImageElement | null;
    const preview = id ? getCharacterPreviewUrl(id) : undefined;
    if (img && preview) {
      img.src = preview;
      img.classList.remove('hidden');
      portrait?.classList.add('hidden');
    } else {
      img?.classList.add('hidden');
      portrait?.classList.remove('hidden');
    }
  }

  private updateCharacterDescription(id: PlayerCharacterId): void {
    const description = this.el('character-description');
    if (description) description.textContent = PLAYER_CHARACTERS[id].description;
  }

  setAbilities(states: AbilityDisplay[]): void {
    for (const el of this.abilityEls) {
      const id = el.dataset.ability;
      const st = states.find((s) => s.id === id);
      if (!st) continue;
      const fill = el.querySelector<HTMLElement>('.ability-cd');
      if (fill) fill.style.transform = `scaleY(${Math.max(0, Math.min(1, st.cooldown)).toFixed(3)})`;
      el.classList.toggle('ready', st.ready && st.hasEnergy);
      el.classList.toggle('no-energy', !st.hasEnergy);
      el.classList.toggle('active', st.active);
    }
  }

  setTarget(name: string | null, ratio = 1): void {
    const frame = this.el('target-frame');
    if (!name) {
      this.hide(frame);
      return;
    }
    this.show(frame);
    const n = this.el('target-name');
    if (n) n.textContent = name;
    this.setFill('bar-target', ratio);
  }

  setCombo(count: number): void {
    const el = this.el('combo-readout');
    if (!el) return;
    if (count > 1) {
      el.classList.remove('hidden');
      const b = this.el('combo-count');
      if (b) b.textContent = String(count);
    } else {
      el.classList.add('hidden');
    }
  }

  setCamera(camera: THREE.Camera): void {
    this.cameraRef = camera;
  }

  setFps(text: string): void {
    const el = this.el('fps');
    if (!el) return;
    el.classList.toggle('hidden', !settings.value.showFps);
    if (settings.value.showFps) el.textContent = text;
  }

  damageAt(world: THREE.Vector3, text: string, kind: 'normal' | 'crit' | 'player' = 'normal'): void {
    if (!this.cameraRef) return;
    this.damageText(world, this.cameraRef, text, kind);
  }

  setDomain(active: boolean): void {
    this.el('domain-overlay')?.classList.toggle('active', active);
  }

  showInteract(visible: boolean): void {
    const el = this.el('interact-prompt');
    if (!el) return;
    el.classList.toggle('hidden', !visible);
  }

  flash(kind: 'hit' | 'big'): void {
    const el = this.el('flash');
    if (!el) return;
    el.classList.remove('hit', 'big');
    void el.offsetWidth;
    el.classList.add(kind);
  }

  toast(text: string): void {
    const el = this.el('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 1500);
  }

  damageText(world: THREE.Vector3, camera: THREE.Camera, text: string, kind: 'normal' | 'crit' | 'player' = 'normal'): void {
    const layer = this.el('damage-layer');
    if (!layer) return;
    const v = world.clone().project(camera);
    if (v.z > 1 || v.z < -1) return;
    const x = (v.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
    if (x < -50 || x > window.innerWidth + 50 || y < -50 || y > window.innerHeight + 50) return;
    const div = document.createElement('div');
    div.className = `dmg-text${kind === 'crit' ? ' crit' : ''}${kind === 'player' ? ' player' : ''}`;
    div.textContent = text;
    div.style.left = `${x}px`;
    div.style.top = `${y}px`;
    layer.appendChild(div);
    window.setTimeout(() => div.remove(), 1050);
  }

  get touch(): boolean {
    return this.isTouch;
  }

  removeLoading(): void {
    this.el('loading')?.remove();
  }
}

import { settings } from './Settings';

/**
 * Screen handling for phones and tablets.
 *
 * The game fills the screen and locks to landscape. A system fullscreen exit
 * cannot be blocked by a web page, so the next tap puts the game back into
 * fullscreen. The only way to stay out is the Screen setting ("Browser view").
 */

const touch =
  window.matchMedia('(pointer: coarse)').matches ||
  'ontouchstart' in window ||
  new URLSearchParams(window.location.search).has('mobile');

let pending = false;

export function isTouchDisplay(): boolean {
  return touch;
}

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: string) => Promise<void>;
  unlock?: () => void;
};

function lockLandscape(): void {
  const orientation = screen.orientation as LockableOrientation | undefined;
  if (!orientation || typeof orientation.lock !== 'function') return;
  try {
    orientation.lock('landscape').catch(() => undefined);
  } catch {
    /* Some browsers throw instead of rejecting. */
  }
}

function unlockOrientation(): void {
  const orientation = screen.orientation as LockableOrientation | undefined;
  if (orientation && typeof orientation.unlock === 'function') orientation.unlock();
}

function syncClasses(): void {
  document.body.classList.toggle('touch', touch);
  document.body.classList.toggle('browser-view', settings.value.browserView);
  document.body.classList.toggle('immersive', touch && !settings.value.browserView);
}

/**
 * Go fullscreen and request landscape. Browsers only allow this from a tap or
 * a key press, so call it from a click handler.
 */
export async function enterImmersive(force = false): Promise<void> {
  if (settings.value.browserView) return;
  if (!touch && !force) return;

  document.body.classList.add('immersive');
  if (document.fullscreenElement) {
    lockLandscape();
    return;
  }
  if (pending) return;
  if (typeof document.documentElement.requestFullscreen !== 'function') return;

  pending = true;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    lockLandscape();
  } catch {
    // iPhone Safari and some in-app browsers refuse fullscreen. The page still
    // fills the window, and the portrait guard still asks for landscape.
  } finally {
    pending = false;
  }
}

export function exitImmersive(): void {
  unlockOrientation();
  document.body.classList.remove('immersive');
  if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
    document.exitFullscreen().catch(() => undefined);
  }
}

/** Apply the Screen setting. Called after the player taps Fullscreen/Browser view. */
export function applyDisplaySetting(): void {
  syncClasses();
  if (settings.value.browserView) exitImmersive();
  else void enterImmersive(true);
}

/** Re-enter fullscreen after the system drops it. */
export function installDisplayGuard(): void {
  syncClasses();

  document.addEventListener('fullscreenchange', syncClasses);
  // A new layout pass after fullscreen changes stops stale canvas sizing.
  window.addEventListener('resize', syncClasses);

  const retry = (): void => {
    if (settings.value.browserView || !touch) return;
    if (document.fullscreenElement) return;
    void enterImmersive();
  };
  window.addEventListener('pointerdown', retry, true);
  window.addEventListener('keydown', retry, true);
}

/**
 * Watch device orientation. The callback gets true when the device is held in
 * portrait while the game should be landscape.
 */
export function watchOrientation(fn: (blocked: boolean) => void): void {
  const query = window.matchMedia('(orientation: portrait)');
  const update = (): void => {
    fn(query.matches && touch && !settings.value.browserView);
  };

  if (typeof query.addEventListener === 'function') query.addEventListener('change', update);
  else query.addListener(update);
  settings.onChange(update);
  update();
}

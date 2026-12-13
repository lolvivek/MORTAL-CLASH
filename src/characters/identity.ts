/** The model identities exposed by the main-menu fighter picker. */
export type PlayerCharacterId = 'vhalzor' | 'hoodie' | 'asura';

export const PLAYER_CHARACTER_IDS: readonly PlayerCharacterId[] = ['vhalzor', 'hoodie', 'asura'];
export const DEFAULT_PLAYER_CHARACTER: PlayerCharacterId = 'vhalzor';

export const PLAYER_CHARACTERS: Record<
  PlayerCharacterId,
  { displayName: string; glyph: string; description: string }
> = {
  vhalzor: {
    displayName: 'VHALZOR',
    glyph: 'VZ',
    description: 'Armoured lord · own armoured rig',
  },
  hoodie: {
    displayName: 'HOODIE',
    glyph: 'HO',
    description: 'Quaternius fighter · standard rig',
  },
  asura: {
    displayName: 'ASURA',
    glyph: 'AS',
    description: 'Six-armed warrior · supernatural combat rig',
  },
};

export function isPlayerCharacterId(value: string): value is PlayerCharacterId {
  return value === 'vhalzor' || value === 'hoodie' || value === 'asura';
}

/** The playable character's original project-owned armor mesh. */
export const VHALZOR_MODEL = 'assets/models/Vhalzor.glb';
export const ASURA_MODEL = 'assets/models/Asura.glb';

/** Kept for older model adapters that still use the original identity export. */
export const PLAYER_NAME = 'Vhalzor';
export const PLAYER_DISPLAY_NAME = 'VHALZOR';

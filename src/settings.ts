// Player settings kept in this browser apart from the save, so a new game keeps them.

/** Which battle system the test arena uses: simultaneous rounds (the default) or turn order (src/fight/turns.ts). Fights inside a corpse always use turn order (milestone 13); nothing fights on the overland since milestone 19. */
export type BattleMode = 'rounds' | 'turns';

export const BATTLE_KEY = 'gardener-of-giants-claude/battle';

export function loadBattleMode(): BattleMode {
  try {
    return globalThis.localStorage?.getItem(BATTLE_KEY) === 'turns' ? 'turns' : 'rounds';
  } catch {
    return 'rounds';
  }
}

export function saveBattleMode(mode: BattleMode): void {
  try {
    globalThis.localStorage?.setItem(BATTLE_KEY, mode);
  } catch {
    // Private browsing or a sandbox without storage: the choice lasts until the page closes.
  }
}

export const BATTLE_MODES: { id: BattleMode; name: string; note: string }[] = [
  { id: 'rounds', name: 'Rounds', note: 'Plan every hero\'s 60 ticks, then everyone acts at once.' },
  { id: 'turns', name: 'Turn order', note: 'One unit acts at a time, whoever\'s clock is lowest. Quick actions come round again sooner.' },
];

/** How the Mossback board is drawn: on canvas (engine step 2, the default) or the old SVG board, kept to compare until step 4 removes it. */
export type BoardDrawing = 'canvas' | 'svg';

export const DRAWING_KEY = 'gardener-of-giants-claude/drawing';

export function loadBoardDrawing(): BoardDrawing {
  try {
    return globalThis.localStorage?.getItem(DRAWING_KEY) === 'svg' ? 'svg' : 'canvas';
  } catch {
    return 'canvas';
  }
}

export function saveBoardDrawing(mode: BoardDrawing): void {
  try {
    globalThis.localStorage?.setItem(DRAWING_KEY, mode);
  } catch {
    // As for the battle mode: the choice lasts until the page closes.
  }
}

import { createContext, useContext, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { Hex } from '../hex/hex';

// What the screens are showing right now, by name, so a playtest note can hold all of it and put it back later. A screen
// takes part by keeping its state with `useKept` in place of `useState`. Walks and turns being shown are left out on
// purpose: a reopened game stands still where the note was made.

export type Scene = Record<string, unknown>;

/** One run of the app: the real game, or a note that was opened again. */
export class Stage {
  /** What to put back. Each part is used once, by the first screen that asks for it. */
  readonly was: Scene;
  /** A reopened note. Nothing it does may reach the real game's save. */
  readonly replay: boolean;
  readonly parts = new Map<string, () => unknown>();
  /** Set by the board on show: the hex at a point of the page, and what the screen says is there. */
  hexAt: ((x: number, y: number) => { hex: Hex; what: string } | null) | null = null;

  constructor(was: Scene = {}, replay = false) {
    this.was = { ...was };
    this.replay = replay;
  }

  capture(): Scene {
    return Object.fromEntries([...this.parts].map(([key, get]) => [key, get()]));
  }
}

export const StageContext = createContext(new Stage());
/** True while a note is being written, or was opened again and not started yet. Nothing in the game moves by itself then. */
export const PausedContext = createContext(false);

export const useStage = () => useContext(StageContext);
export const usePaused = () => useContext(PausedContext);

/** What a reopened note holds for this part, or undefined. */
export function useWas<T>(key: string): T | undefined {
  const { was } = useStage();
  const [value] = useState(() => was[key] as T | undefined);
  useEffect(() => {
    delete was[key];
  }, [was, key]);
  return value;
}

/** Hands this part to any note made while the screen shows. */
export function usePart(key: string, get: () => unknown): void {
  const { parts } = useStage();
  const latest = useRef(get);
  latest.current = get;
  useEffect(() => {
    const mine = () => latest.current();
    parts.set(key, mine);
    return () => {
      if (parts.get(key) === mine) parts.delete(key);
    };
  }, [parts, key]);
}

/** `useState` that notes keep and put back. */
export function useKept<T>(key: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const was = useWas<T>(key);
  const state = useState<T>(was !== undefined ? () => was : initial);
  usePart(key, () => state[0]);
  return state;
}

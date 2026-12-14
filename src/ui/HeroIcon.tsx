import { sprites } from '../art/sprites';
import type { KindId } from '../fight/rules';

/** A hero or creature's ink icon, drawn inline beside text. */
export function HeroIcon({ kind }: { kind: KindId }) {
  return (
    <svg className="setup-icon" viewBox="-1 -1 2 2" aria-hidden="true">
      <path d={sprites[kind].d} fill="none" stroke="currentColor" strokeWidth={0.1} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

import { useEffect, type RefObject } from 'react';

// Before the first zoom out nobody knows that there are giants, so no screen may say so. The game's own screens do say it,
// in many places, and a run may not change them. So while it is hushed, the words on the page are swapped as they appear,
// before they are drawn, and put back once the camp knows.

const WORDS: [RegExp, string][] = [
  [/Unknown giant/g, 'A warm ridge'],
  [/Something huge/g, 'A strange hill'],
  [/A dead giant\./g, 'Too even to be a hill, and nothing else casts a shadow like it.'],
  [/Giant parts/g, 'Strange finds'],
  [/giant parts/g, 'strange finds'],
  [/any corpse/g, 'the high ridges'],
  [/which corpse/g, 'which ridge'],
  [/a giant dead a hundred years/g, 'a hill nobody goes near'],
  [/A giant's own rib, long enough to reach a heart/g, 'One long curved bone, from who knows what'],
  [/At the heart of a giant/g, 'Under a strange hill'],
  [/The first giant of each kind/g, 'The first hill of each kind'],
  [/The giants are/g, 'The warm hills are'],
  [/Giants are/g, 'Strange hills are'],
  [/A giant/g, 'A strange hill'],
  [/a giant/g, 'a strange hill'],
  [/Giants/g, 'Strange hills'],
  [/giants/g, 'strange hills'],
  [/Giant/g, 'Strange hill'],
  [/giant/g, 'strange hill'],
  [/corpse/g, 'strange hill'],
];
export const hush = (text: string): string => (/giant|corpse|something huge/i.test(text) ? WORDS.reduce((t, [from, to]) => t.replace(from, to), text) : text);

/** Hushes everything under `ref` while `on`. */
export function useHush(ref: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const root = ref.current;
    if (!on || !root) return;
    const was = new Map<Text, { from: string; to: string }>();
    const quiet = (node: Node) => {
      if (node instanceof Text) {
        const to = hush(node.data);
        if (to !== node.data) {
          was.set(node, { from: node.data, to });
          node.data = to;
        }
        return;
      }
      if (!(node instanceof Element)) return;
      const label = node.getAttribute('aria-label');
      if (label && hush(label) !== label) node.setAttribute('aria-label', hush(label));
      node.childNodes.forEach(quiet);
    };
    quiet(root);
    // Runs before the page is drawn again.
    const eye = new MutationObserver((all) => all.forEach((m) => (m.type === 'childList' ? m.addedNodes.forEach(quiet) : quiet(m.target))));
    eye.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      eye.disconnect();
      for (const [node, { from, to }] of was) if (node.data === to) node.data = from;
    };
  }, [ref, on]);
}

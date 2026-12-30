import type { ComponentType } from 'react';

// Finds the sandboxes by itself: every src/explore/<name>/index.tsx is one, and no list has to be edited.
// The code is loaded only when its page is opened. about.json is data, so it can be read for the list without running anything.

const screens = import.meta.glob<{ default: ComponentType }>('../explore/*/index.tsx');
const abouts = import.meta.glob<{ title?: string; line?: string }>('../explore/*/about.json', { eager: true, import: 'default' });

export interface Sandbox {
  name: string;
  title: string;
  line: string;
  load(): Promise<{ default: ComponentType }>;
}

export const sandboxes: Sandbox[] = Object.entries(screens)
  .map(([path, load]) => {
    const name = path.split('/')[2]!;
    const about = abouts[`../explore/${name}/about.json`];
    return { name, title: about?.title ?? name, line: about?.line ?? '', load };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

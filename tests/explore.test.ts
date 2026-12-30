import { describe, expect, it } from 'vitest';
import { sandboxes } from '../src/try/sandboxes';

describe('sandboxes', () => {
  it('finds the folders in src/explore by itself', () => {
    const example = sandboxes.find((s) => s.name === 'example');
    expect(example?.title).toBe('Example');
  });
});

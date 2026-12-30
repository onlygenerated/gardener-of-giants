import { describe, expect, it } from 'vitest';
import { announce, changedPreviews } from '../tools/announce-previews.mjs';

const base = 'https://example.test/game/';
const repo = { owner: 'o', repo: 'r' };
const a = 'a'.repeat(40);
const b = 'b'.repeat(40);
const page = (ok: boolean, body = '') => ({ ok, text: async () => body });

describe('preview comments', () => {
  it('counts only previews that are new or different from the live page', async () => {
    const live: Record<string, ReturnType<typeof page>> = {
      1: page(true, `<!-- ${a} -->`), // same
      2: page(true, `<!-- ${a} -->`), // pushed again
      3: page(false), // new PR
    };
    const changed = await changedPreviews(
      [{ number: 1, sha: a }, { number: 2, sha: b }, { number: 3, sha: a }, { number: 4, sha: a }],
      base, number => number !== 4, // 4 failed to build
      async url => live[url.split('/previews/')[1].split('/')[0]]);
    expect(changed.map(p => p.number)).toEqual([2, 3]);
  });

  function fakeGithub(existing: Record<number, { user: { login: string }; body: string }[]>) {
    const posted: { issue_number: number; body: string }[] = [];
    const github = {
      paginate: async (_: unknown, { issue_number }: { issue_number: number }) => existing[issue_number] ?? [],
      rest: { issues: {
        listComments: null,
        createComment: async (c: { issue_number: number; body: string }) => {
          if (c.issue_number === 9) throw Error('locked');
          posted.push(c);
        },
      } },
    };
    return { github, posted };
  }

  it('comments once for each pushed version', async () => {
    const bot = { login: 'github-actions[bot]' };
    const { github, posted } = fakeGithub({
      1: [{ user: bot, body: `<!-- preview-live ${a} -->` }],
      2: [{ user: bot, body: `<!-- preview-live ${a} -->` }],
    });
    await announce({ github, repo, base, changed: [{ number: 1, sha: a }, { number: 2, sha: b }] });
    expect(posted.map(c => c.issue_number)).toEqual([2]);
    expect(posted[0].body).toContain(`${base}previews/2/`);
  });

  it('still comments on the others when one fails', async () => {
    const { github, posted } = fakeGithub({});
    await expect(announce({ github, repo, base, changed: [{ number: 9, sha: a }, { number: 2, sha: b }] }))
      .rejects.toThrow('#9');
    expect(posted.map(c => c.issue_number)).toEqual([2]);
  });
});

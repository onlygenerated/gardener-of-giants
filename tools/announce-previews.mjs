// Comments on a PR when its preview goes live, so whoever is watching the PR
// hears about it. A new comment (not an edit) is what sends the alert.
import { appendFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const stamp = sha => `<!-- ${sha} -->`;

// Run before publishing: which of the built previews differ from what is live?
// One publish rebuilds every open PR, so only these are worth a comment.
export async function changedPreviews(previews, base, built, get = fetch) {
  const changed = [];
  for (const { number, sha } of previews) {
    if (!built(number)) continue;
    let live = '';
    try {
      // The query skips any cached copy of the page.
      const response = await get(`${base}previews/${number}/?check=${sha}`);
      if (response.ok) live = await response.text();
    } catch {
      // Unreachable counts as changed. The comment check below stops repeats.
    }
    if (!live.includes(stamp(sha))) changed.push({ number, sha });
  }
  return changed;
}

// Run after publishing.
export async function announce({ github, repo, changed, base }) {
  const failed = [];
  for (const { number, sha } of changed) {
    const marker = `<!-- preview-live ${sha} -->`;
    try {
      const comments = await github.paginate(github.rest.issues.listComments, {
        ...repo, issue_number: number, per_page: 100
      });
      if (comments.some(c => c.user?.login === 'github-actions[bot]' && c.body?.includes(marker))) continue;
      await github.rest.issues.createComment({
        ...repo, issue_number: number,
        body: `Preview is live for \`${sha.slice(0, 7)}\`: ${base}previews/${number}/\n\n${marker}`
      });
    } catch (error) {
      failed.push(`#${number}: ${error.message}`);
    }
  }
  if (failed.length) throw Error('Could not comment on ' + failed.join('; '));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [, , site] = process.argv;
  const changed = await changedPreviews(
    JSON.parse(process.env.PREVIEWS), process.env.BASE,
    number => existsSync(`${site}/previews/${number}/index.html`));
  appendFileSync(process.env.GITHUB_OUTPUT, `changed=${JSON.stringify(changed)}\n`);
}

// Run on the Pages builder from main. PR outputs are data only. Even a direct
// visit to a preview's inner page must not run PR code on the live game's origin.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , builds, site] = process.argv;
const previews = join(site, 'previews');
// From main too, like this file: it runs on the live game's origin.
const notes = readFileSync(new URL('./preview-notes.js', import.meta.url), 'utf8');
mkdirSync(previews, { recursive: true });

const head = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="robots" content="noindex">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Gardener of Giants · PR previews</title>`;

function packageBuild(number, sha) {
  const dir = join(builds, 'pr-' + number);
  const files = readdirSync(dir, { withFileTypes: true });
  // Vite inlines images for previews. Only accept the game's single JS and CSS bundles.
  function bundle(ext) {
    const matches = files.filter(f => f.isFile() && f.name.endsWith(ext));
    if (matches.length !== 1 || files.length !== 2) throw Error('Expected one JS and one CSS file');
    return readFileSync(join(dir, matches[0].name), 'base64');
  }
  const js = bundle('.js');
  const css = bundle('.css');
  const out = join(previews, String(number));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'index.html'), head + `
<style>body{margin:0}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style>
<iframe title="Gardener of Giants PR #${number}" sandbox="allow-scripts"></iframe>
<script data-pr="${number}">
${notes}</script>
<script>
  document.querySelector('iframe').src = './play.html' + location.search + location.hash;
</script>
<!-- ${sha} -->`);

  // With no allow-same-origin, the browser gives the game an opaque origin.
  // Base64 keeps even HTML or closing script tags out of the wrapper markup.
  writeFileSync(join(out, 'play.html'), head + `
<body><div id="root"></div>
<script>
  if (window.origin === 'null' && window.parent !== window) {
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = 'data:text/css;base64,${css}';
    document.head.append(style);
    const script = document.createElement('script');
    script.type = 'module';
    script.src = 'data:text/javascript;base64,${js}';
    document.body.append(script);
  } else {
    location.replace('./' + location.search + location.hash);
  }
</script>`);
}

const rows = [];
for (const { number, sha } of JSON.parse(process.env.PREVIEWS)) {
  if (!Number.isSafeInteger(number) || number < 1 || !/^[a-f0-9]{40}$/.test(sha)) throw Error('Invalid PR metadata');
  try {
    packageBuild(number, sha);
    rows.push(`<li><a href="./${number}/">Play PR #${number}</a> · <code>${sha.slice(0, 7)}</code></li>`);
  } catch (error) {
    console.warn(`::warning::PR #${number} preview unavailable: ${error.message}`);
    rows.push(`<li>PR #${number} · Build unavailable</li>`);
  }
}
writeFileSync(join(previews, 'index.html'), head + `
<style>
body{background:#efe6d2;color:#2b2620;font:1.1rem/1.5 system-ui;max-width:34rem;margin:8vh auto;padding:0 1rem}
h1{font-family:Georgia,serif}li{list-style:none;margin:1rem 0;padding:1rem;border-radius:.7rem;background:#fffbf1}
ul{padding:0}a{color:#365331;font-weight:bold}
</style>
<h1>Gardener of Giants</h1>
<p>Play a pull request. Progress and playtest notes are kept in this browser. In older builds and in the old campaign, progress lasts until you reload or close the preview. Your main game save stays separate.</p>
${rows.length ? '<ul>' + rows.join('') + '</ul>' : '<p>No open previews.</p>'}
<a href="../">Play the released game</a>`);

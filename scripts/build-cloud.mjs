// Assemble the Cloudflare Workers static-assets directory (_cloud/):
//   web/  -> _cloud/        (hot-update root: index.html + version.json)
//   docs/ -> _cloud/site/   (landing page under /site/)
// Self-use IP character dirs are never copied. Repo source (main.js,
// tests/, ...) is never copied. Run as the Workers Builds "Build command":
//   node scripts/build-cloud.mjs
import { cpSync, rmSync, existsSync, readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.cwd();
const out = join(root, '_cloud');
const EXCLUDED = new Set(['characters/lilith', 'characters/reborn']);

rmSync(out, { recursive: true, force: true });

cpSync(join(root, 'web'), out, {
  recursive: true,
  filter: (src) => {
    const rel = relative(join(root, 'web'), src).split(sep).join('/');
    return !EXCLUDED.has(rel);
  },
});

cpSync(join(root, 'docs'), join(out, 'site'), { recursive: true });

// docs pages reference ../web/... (repo layout). In _cloud, web is the root
// and docs live under site/, so ../web/X becomes ../X.
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = join(dir, e.name);
  return e.isDirectory() ? walk(p) : [p];
});
for (const file of walk(join(out, 'site'))) {
  if (!/\.(html|js)$/.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  if (text.includes('../web/')) writeFileSync(file, text.split('../web/').join('../'));
}

// Fail the build loudly rather than deploy a broken hot-update root.
for (const required of ['index.html', 'version.json', 'site/index.html']) {
  if (!existsSync(join(out, required))) throw new Error(`build-cloud: missing _cloud/${required}`);
}
for (const forbidden of ['characters/lilith', 'characters/reborn', 'main.js', 'tests', 'node_modules']) {
  if (existsSync(join(out, forbidden))) throw new Error(`build-cloud: forbidden path in _cloud/${forbidden}`);
}
const files = walk(out);
const bytes = files.reduce((n, f) => n + statSync(f).size, 0);
console.log(`build-cloud: _cloud ready, ${files.length} files, ${(bytes / 1024).toFixed(0)} KiB`);

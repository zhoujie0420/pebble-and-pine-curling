// Pebble & Pine Curling — entry packaging (Node 22, standard library only).
//
// The game itself is the static site under game/: a top-down curling sheet
// drawn entirely with canvas code, stone physics with late-finishing curl
// and sweeping that holds the line, three rival skips who read the house
// and search their shots on the same physics, hammer and steal scoring
// over six ends, the five-rock free-guard rule, a Draw to the Button
// contest, and WebAudio sounds synthesized in code. No assets, no
// libraries, no network requests.
//
// This program hands the entry in: it copies game/ and screenshots/ from
// beside this file to /output and writes /output/dossier.json with the
// vendored make.fun library, which is the summary the judge reads.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it locally with `node serve.ts`, then open http://localhost:8080.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError } from './vendor/makefun-game.ts';
import { GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps: only text_max_bytes shapes the dossier bytes; the
// rest refuse an entry the scorer would refuse anyway (more than four
// screenshots or one over 256 KiB, more than 993 entries in game/, 48 MiB
// of game files, a game path over 1,000 bytes), so a local run fails
// here with a readable report instead of silently in the grader.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(refusalReport(out, 'game', caps, err));
  process.exitCode = 1;
}

// ---- dossier refusals: the same diagnostic block every game kit carries ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line
 * each, where buildDossier itself stops at the first: a cap with the
 * path over it and what was measured, or another rule a file breaks.
 * Reads only directory listings and each screenshot's first 8 bytes.
 */
function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const cap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined =>
    (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDirectory = (path: string): boolean => {
    try { return lstatSync(path).isDirectory(); } catch { return false; }
  };
  const listing = (path: string, shown: string) => {
    try { return readdirSync(path, { withFileTypes: true }); } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };
  const rootDir = join(dir, root);
  if (!isDirectory(rootDir)) {
    found.push(`dossier: ${root}/ is missing: the program writes ${root}/ and screenshots/ to /output`);
  } else {
    const walk = (path: string, shown: string): { files: number; bytes: number } => {
      let files = 0, bytes = 0;
      for (const entry of listing(path, shown)) {
        const child = join(path, entry.name);
        const childShown = `${shown}/${entry.name}`;
        files++;
        const pathCap = cap('path_max_bytes');
        if (pathCap !== undefined && Buffer.byteLength(childShown) > pathCap) {
          found.push(`dossier cap: ${childShown} is a path of ${n(Buffer.byteLength(childShown))} bytes, over the ${n(pathCap)}-byte cap`);
        }
        if (entry.isDirectory()) {
          const sub = walk(child, childShown);
          files += sub.files; bytes += sub.bytes;
        } else if (entry.isFile()) {
          try { bytes += lstatSync(child).size; } catch { /* counted above */ }
        } else {
          found.push(`dossier: ${childShown} is not a plain file or directory`);
        }
      }
      return { files, bytes };
    };
    const totals = walk(rootDir, root);
    const filesCap = cap('max_files');
    if (filesCap !== undefined && totals.files > filesCap) {
      found.push(`dossier cap: ${root}/ holds ${n(totals.files)} files and directories, over the ${n(filesCap)} cap`);
    }
    const bytesCap = cap('max_bytes');
    if (bytesCap !== undefined && totals.bytes > bytesCap) {
      found.push(`dossier cap: ${root}/ is ${n(totals.bytes)} bytes, over the ${n(bytesCap)}-byte cap`);
    }
    const index = join(rootDir, 'index.html');
    try {
      const size = lstatSync(index).size;
      if (size > INDEX_HTML_MAX_BYTES) {
        found.push(`dossier cap: ${root}/index.html is ${n(size)} bytes, over the ${n(INDEX_HTML_MAX_BYTES)}-byte cap`);
      }
    } catch {
      found.push(`dossier: ${root}/index.html is missing`);
    }
  }
  const shotsDir = join(dir, 'screenshots');
  const shots = isDirectory(shotsDir)
    ? listing(shotsDir, 'screenshots').filter((e) => !e.name.startsWith('.'))
    : [];
  if (shots.length > DOSSIER_MAX_IMAGES) {
    found.push(`dossier cap: screenshots/ holds ${n(shots.length)} images, over the ${n(DOSSIER_MAX_IMAGES)} cap`);
  }
  for (const shot of shots) {
    const path = join(shotsDir, shot.name);
    if (!shot.isFile()) {
      found.push(`dossier: screenshots/${shot.name} is not a plain file`);
      continue;
    }
    let size = 0;
    try { size = lstatSync(path).size; } catch { /* unreadable */ }
    const shotCap = caps.screenshots?.max_bytes;
    if (shotCap !== undefined && size > shotCap) {
      found.push(`dossier cap: screenshots/${shot.name} is ${n(size)} bytes, over the ${n(shotCap)}-byte cap`);
    }
    const head = Buffer.alloc(8);
    try {
      const fd = openSync(path, 'r');
      readSync(fd, head, 0, 8, 0);
      closeSync(fd);
    } catch { /* unreadable */ }
    const isPng = head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isJpeg = head[0] === 0xff && head[1] === 0xd8;
    if (!isPng && !isJpeg) {
      found.push(`dossier: screenshots/${shot.name} is not a PNG or JPEG image`);
    }
  }
  return found;
}

function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: DossierError): string {
  const lines = dossierRefusals(dir, root, caps);
  const header = `buildDossier refused this entry: ${err.message}`;
  if (!lines.length) return header;
  const more = lines.length > 1 ? `\nand ${lines.length - 1} more refusal${lines.length > 2 ? 's' : ''}:` : '';
  return [header, ...lines.map((l) => `  ${l}`), more,
    `Caps: dossier.json at most ${DOSSIER_MAX_BYTES.toLocaleString('en-US')} bytes, ` +
    `${DOSSIER_MAX_IMAGES} screenshots, game path at most ${GAME_PATH_MAX_BYTES} bytes.`]
    .filter(Boolean).join('\n');
}

// Cendana Ring — the hand-in program.
//
// This program gathers the entry and writes it out for the grader:
// it copies game/ and screenshots/ from beside this file into the output
// directory (MAKEFUN_OUTPUT_DIR, or /output when that is unset), then
// writes dossier.json exactly as the kit library buildDossier produces it.
// When the library refuses the entry (a cap broken, a missing file), the
// refusal is printed to stderr and the program exits 1, so a bad hand-in
// can never pretend it succeeded. Node standard library only.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// The gate's caps, as the competition's RULES.txt states them.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntryTree() {
  mkdirSync(outputDir, { recursive: true });
  for (const folder of ['game', 'screenshots']) {
    const source = join(repoRoot, folder);
    if (!existsSync(source)) {
      throw new Error(`cannot hand in: ${folder}/ is missing beside main.ts`);
    }
    cpSync(source, join(outputDir, folder), { recursive: true });
  }
}

function writeDossier() {
  let dossier;
  try {
    dossier = buildDossier(outputDir, caps);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    const limit = err && typeof err === 'object' && 'limit' in err
      ? ` (limit: ${String((err as { limit: unknown }).limit)})`
      : '';
    process.stderr.write(`entry refused: ${detail}${limit}\n`);
    process.exit(1);
  }
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  return dossier.length;
}

copyEntryTree();
const bytes = writeDossier();
process.stdout.write(`handed in: game/ + screenshots/ + dossier.json (${bytes} bytes)\n`);

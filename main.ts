// main.ts — SLACKWATER CHART entrypoint, written for this entry.
// Copies game/ and screenshots/ from this repository into the output
// directory and writes dossier.json with the kit's buildDossier.
// Paths resolve from this file's own URL, never from the process CWD,
// so the grader can run it from anywhere. The output directory itself
// is never removed: game and screenshots are copied into it.

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));

// Grader contract: no arguments means "write to the output directory".
// MAKEFUN_OUTPUT_DIR stands in for /output outside the grader, and an
// explicit argv[2] is accepted for local runs. Empty argv exits 0.
const outputDir =
  process.argv[2] || process.env.MAKEFUN_OUTPUT_DIR || "/output";

function copyTree(name: string): void {
  const source = join(repoRoot, name);
  const target = join(outputDir, name);
  if (!existsSync(source)) {
    throw new Error("missing " + name + "/ next to main.ts");
  }
  mkdirSync(target, { recursive: true });
  cpSync(source, target, { recursive: true, force: true });
}

function main(): number {
  mkdirSync(outputDir, { recursive: true });
  copyTree("game");
  copyTree("screenshots");
  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  writeFileSync(join(outputDir, "dossier.json"), dossier);
  return 0;
}

process.exitCode = main();

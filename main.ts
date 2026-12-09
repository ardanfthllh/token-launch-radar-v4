// Token Radar, model radar-5 (Node 22, standard library only).
//
// What the program does: it reads the sealed snapshot from /input/snapshot.json (or
// --input <file|dir>), fits the value line from the snapshot's own live-token protocols,
// scores every rankable pre-token protocol, writes the ranked board to /output/board.json,
// and copies this repository's dashboard/ and screenshots/ to /output. Last, it writes
// /output/dossier.json, the summary the judge reads, with the vendored make.fun library.
//
// The dashboard is a static page — no framework and no network: dashboard/index.html,
// dashboard/app.css and dashboard/app.js read /output/data.js, which this program writes
// from the same board.
//
// IMPORTANT: never delete the output directory itself. In the grader /output is a mounted
// directory, so removing it fails (device busy) and the run exits 1. Just create it if
// missing and overwrite its contents; the grader hands the program an empty /output each
// run, and both runs must write the same bytes, so nothing here depends on the time or
// on chance.
//
// Gate note: the program refuses to write anything when the board fails its own gate
// check (boardIssue), so a broken board can never reach the dossier. The sealed snapshot
// the model is fitted from is mounted by the grader at /input/snapshot.json and is not
// kept in this repo: local runs pass it with --input <kit>/input/snapshot.json instead.
//
// Radar-5 changes, all from the snapshot's own checks: the maturity multiplier is gone
// (age correlates -0.02 with the line's residual, so the model stops paying for age), the
// farm plan gains an eighth step (decide the exit before you need it), and the fit now
// reports its five-fold error beside its leave-one-out error. See lib/model.ts for the
// numbers.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, formatBand, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** The value of `--name <value>` or `--name=<value>` on the command line, else the fallback. */
function arg(name: string, fallback: string): string {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === `--${name}` && i + 1 < argv.length) return argv[i + 1]!;
    if (argv[i]!.startsWith(`--${name}=`)) return argv[i]!.slice(name.length + 3);
  }
  return fallback;
}

/** Fail with a message on stderr and the given exit code. */
function fail(message: string, code: number): never {
  process.stderr.write(message);
  process.exit(code);
}

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  fail(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`, 2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar, fit } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  fail(`token radar: the model wrote a board the gate refuses: ${issue}\n`, 1);
}

// The output directory is created if missing and its contents are overwritten; the grader hands the
// program an empty /output each run, and both runs must write exactly the same bytes.
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 4) {
  fail(
    `token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 4, the board, a detail view, a filtered view and the live-token tab\n`,
    1,
  );
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    fail(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`, 1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token radar: fitted log(mcap) = ${fit.intercept} + ${fit.slope} * log(TVL) over ${fit.fit_n} live-token protocols, R2 ${fit.r2}, full-model leave-one-out median error x${fit.full_loo_median_factor} (curve alone x${fit.loo_median_factor})\n` +
    `token radar: leave-one-out mean absolute log error ${fit.loo_mean_abs_log_err}, five-fold median error x${fit.five_fold_median_factor} (mean ${fit.five_fold_mean_abs_log_err}); radar-4 was x${3.3903} leave-one-out median, mean ${1.6088}\n` +
    `token radar: top row ${board[0].slug}: ${board[0].implied_value_usd} USD, band ${formatBand({ low: board[0].model.band_low_usd, high: board[0].model.band_high_usd })}\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')}, ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);

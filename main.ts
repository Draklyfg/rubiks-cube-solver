// Entry point: solve every cube in the input directory and write each
// answer to the output directory.
//
// The run is organised in two passes. Pass 1 finds a first solution for
// every cube (at most 22 moves, with one raised-cap retry behind it in
// search.mjs) and writes it out at once, so a valid
// answer for the whole set exists as early as possible. Pass 2 then
// improves each answer with the two-phase search run in several views of
// the cube (see views.mjs): the cube itself, the cube conjugated onto
// the other two phase axes, and the inverse cube. Each view searches
// under its own fixed node budget for something shorter than the best
// solution known so far, and the best over all views is written back.
// Budgets count search nodes, never time, so repeated runs produce byte
// identical output.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { buildTables } from './tables.mjs';
import { firstSolution } from './search.mjs';
import { improveAllViews } from './views.mjs';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
// Improvement budget per view and cube, in search nodes: four views at
// 15M each. Calibrated on the practice set and a generated sample: the
// equal split across views beats both a single deep search and an
// identity-heavy split, and a cold single-CPU run of the whole set
// (table generation included) stays well inside the 60 second wall.
const VIEW_BUDGETS = { identity: 15000000, fb: 15000000, rl: 15000000, inverse: 15000000 };

function writeAnswer(id, moves) {
  mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
  writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}

buildTables();
const ids = readdirSync(INPUT_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const cubes = new Map();
for (const id of ids) {
  const text = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(text);
  if (cube === null) throw new Error(id + '/cube.txt names no cube');
  cubes.set(id, cube);
}

const answers = new Map();
for (const id of ids) {
  const moves = firstSolution(cubes.get(id));
  if (moves === null) throw new Error(id + ': no solution found');
  answers.set(id, moves);
  writeAnswer(id, moves);
}
for (const id of ids) {
  // Pass 2 only ever replaces an answer with a strictly shorter one: the
  // stage-A answer from pass 1 is already on disk, so a view that finds
  // nothing — or a budget that expires mid-search — leaves a valid
  // answer in place instead of an empty one.
  const current = answers.get(id);
  const better = improveAllViews(cubes.get(id), current, VIEW_BUDGETS);
  if (better.length < current.length) {
    answers.set(id, better);
    writeAnswer(id, better);
  }
}

// Extra views of a cube for the improvement search.
//
// The two-phase search favours one axis: its first phase drives the four
// equatorial edges (the slice) home relative to the U/D axis. A cube that
// is awkward in that frame may be easy in another, so the improvement
// search also runs on the cube conjugated by whole-cube rotations that
// move the U/D axis onto the F/B and R/L axes, and on the inverse cube.
// A solution found in a view is mapped back move by move; the rotations
// are proper (determinant +1), so a turn of a face maps to the same-power
// turn of the image face, and all views share the one set of search
// tables.
//
// Conjugation is computed on facelets: every facelet has a 3D position
// and an outward normal; a rotation moves each sticker to the facelet
// whose position and normal are the rotated ones, and the colours are
// then relabelled so the centres read U R F D L B again. That relabelled
// state is exactly the group conjugation, so solving it and mapping the
// moves back through the inverse face map solves the original cube.

import { Cube, FACES, inverseMove } from './cube.mjs';
import { improve } from './search.mjs';

// Facelet geometry: for face f (order U R F D L B) and row/column r, c in
// 0..2 (row by row as the face is seen from outside), the position of the
// sticker's cubie and the face's outward normal, in axes x (R+), y (U+),
// z (F+). Derived from the facelet layout in cube.mjs.
const FACE_DEF = [
  { n: [0, 1, 0], pos: (r, c) => [c - 1, 1, r - 1] },   // U: rows run B->F
  { n: [1, 0, 0], pos: (r, c) => [1, 1 - r, 1 - c] },   // R: cols run F->B
  { n: [0, 0, 1], pos: (r, c) => [c - 1, 1 - r, 1] },   // F
  { n: [0, -1, 0], pos: (r, c) => [c - 1, -1, 1 - r] }, // D: rows run F->B
  { n: [-1, 0, 0], pos: (r, c) => [-1, 1 - r, c - 1] }, // L: cols run B->F
  { n: [0, 0, -1], pos: (r, c) => [1 - c, 1 - r, -1] }, // B: cols run R->L
];

const POS = [];
const NORMAL = [];
for (let f = 0; f < 6; f++) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      POS.push(FACE_DEF[f].pos(r, c));
      NORMAL.push(FACE_DEF[f].n);
    }
  }
}

const keyOf = (p, n) =>
  ((p[0] + 1) * 9 + (p[1] + 1) * 3 + (p[2] + 1)) * 27 +
  ((n[0] + 1) * 9 + (n[1] + 1) * 3 + (n[2] + 1));

const INDEX_BY_KEY = new Map();
for (let i = 0; i < 54; i++) INDEX_BY_KEY.set(keyOf(POS[i], NORMAL[i]), i);

// The two axis-changing rotations, as maps on 3D vectors. Both are
// proper rotations; the first sends the U/D axis to the F/B axis, the
// second to the R/L axis.
const ROTATIONS = [
  (x, y, z) => [x, -z, y],
  (x, y, z) => [y, -x, z],
];

function rotationPerm(rot) {
  const perm = new Array(54);
  for (let i = 0; i < 54; i++) {
    perm[i] = INDEX_BY_KEY.get(keyOf(rot(...POS[i]), rot(...NORMAL[i])));
  }
  return perm;
}

// Conjugate a cube by the rotation with the given facelet permutation:
// move every sticker to its rotated place, then rename the colours so
// the centres are home again.
function conjugate(cube, perm) {
  const s = cube.toFacelets();
  const t = new Array(54);
  for (let i = 0; i < 54; i++) t[perm[i]] = s[i];
  const rename = {};
  for (let f = 0; f < 6; f++) rename[t[9 * f + 4]] = FACES[f];
  let u = '';
  for (let i = 0; i < 54; i++) u += rename[t[i]];
  return Cube.fromFacelets(u);
}

// Move maps of a view, probed directly: for every move m, the conjugated
// solved-after-m cube is the solved cube after exactly one move, which
// is the image of m. Returns null when some probe fails (cannot happen
// for a genuine rotation; the caller treats it as no view).
function probeMoveMaps(perm) {
  const solved = new Cube();
  const toView = new Array(18);
  for (let m = 0; m < 18; m++) {
    const conj = conjugate(solved.clone().turn(m), perm);
    if (conj === null) return null;
    const target = conj.toFacelets();
    let found = -1;
    for (let g = 0; g < 18; g++) {
      if (solved.clone().turn(g).toFacelets() === target) { found = g; break; }
    }
    if (found < 0) return null;
    toView[m] = found;
  }
  const toOrig = new Array(18);
  for (let m = 0; m < 18; m++) toOrig[toView[m]] = m;
  return { toView, toOrig };
}

let viewsCache = null;

// The rotation views, in fixed order: F/B axis first, then R/L axis.
// Each entry: { conjugate(cube), toView, toOrig } with move maps between
// the original frame and the view frame.
export function rotationViews() {
  if (viewsCache !== null) return viewsCache;
  viewsCache = [];
  for (const rot of ROTATIONS) {
    const perm = rotationPerm(rot);
    const maps = probeMoveMaps(perm);
    if (maps === null) continue;
    viewsCache.push({
      conjugate: (cube) => conjugate(cube, perm),
      toView: maps.toView,
      toOrig: maps.toOrig,
    });
  }
  return viewsCache;
}

// The inverse cube: position i of the inverse holds the cubie whose home
// is i, with orientations negated, so cube * inverse is the identity.
export function invertCube(cube) {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) {
    inv.cp[cube.cp[i]] = i;
    inv.co[cube.cp[i]] = (3 - cube.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inv.ep[cube.ep[i]] = i;
    inv.eo[cube.ep[i]] = cube.eo[i];
  }
  return inv;
}

// A solution of the inverse cube is a solution of the cube read
// backwards with every move inverted, and vice versa; the same map
// serves both directions.
export function flipSolution(moves) {
  const out = new Array(moves.length);
  for (let i = 0; i < moves.length; i++) out[i] = inverseMove(moves[moves.length - 1 - i]);
  return out;
}

// Run the improvement search in every view, threading the incumbent:
// each view searches for something shorter than the best known so far,
// in its own frame, under its own node budget. budgets is
// { identity, fb, rl, inverse } in nodes; views run in that fixed order
// and a view with budget 0 is skipped.
export function improveAllViews(cube, incumbent, budgets) {
  let best = incumbent;
  if (budgets.identity > 0) {
    best = improve(cube, best, budgets.identity);
  }
  const views = rotationViews();
  const keys = ['fb', 'rl'];
  for (let v = 0; v < views.length; v++) {
    const budget = budgets[keys[v]] ?? 0;
    if (budget <= 0) continue;
    const view = views[v];
    const viewCube = view.conjugate(cube);
    if (viewCube === null) continue;
    const inView = best.map((m) => view.toView[m]);
    const improved = improve(viewCube, inView, budget);
    if (improved.length < inView.length) {
      best = improved.map((m) => view.toOrig[m]);
    }
  }
  if (budgets.inverse > 0) {
    const inv = invertCube(cube);
    const improved = improve(inv, flipSolution(best), budgets.inverse);
    const back = flipSolution(improved);
    if (back.length < best.length) best = back;
  }
  return best;
}

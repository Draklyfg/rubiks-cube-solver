// Two-phase IDA* search.
//
// Phase 1 drives (twist, flip, slice position) to the subgroup
// G1 = <U, D, R2, F2, L2, B2>: orientations solved and the slice edges in
// the slice. Phase 2 works inside G1 with its ten moves and drives
// (URFtoDLF, URtoDF, slice permutation, parity) home. Both phases are
// iterative-deepening searches guided by the exact-distance pruning tables,
// with the usual move restrictions: never the same face twice in a row, and
// opposite faces only in the canonical order (U before D, R before L,
// F before B), which removes duplicate sequences without losing solutions.
//
// The driver runs in two stages per cube. Stage A returns a first solution
// of at most 22 moves; if none exists it retries once with the cap raised
// to 30 before giving up. Stage B keeps enumerating phase-1 prefixes in
// increasing depth, taking the shortest phase-2 completion of each, under a
// fixed node budget; it keeps the best solution seen and never discards it.
// All budgets are node counts, never clock readings, so runs are byte for
// byte reproducible.

import {
  getTwist, getFlip, getFrToBr, getUrfToDlf, getUrToUl, getUbToDf, getParity,
} from './coords.mjs';
import {
  buildTables, PHASE2_MOVES,
  N_TWIST, N_FLIP, N_URF_TO_DLF, N_TRIPLE, N_UR_TO_DF,
} from './tables.mjs';

const FOUND = { tag: 'found' };
const OUT_OF_BUDGET = { tag: 'budget' };
const IN_G1 = new Set(PHASE2_MOVES);
const MAX_DEPTH = 24;

// Coordinate stacks along the current phase-1 prefix (index = depth).
const aTwist = new Int32Array(MAX_DEPTH);
const aFlip = new Int32Array(MAX_DEPTH);
const aSlice = new Int32Array(MAX_DEPTH);
const aUdl = new Int32Array(MAX_DEPTH);
const aUul = new Int32Array(MAX_DEPTH);
const aUbd = new Int32Array(MAX_DEPTH);
const aPar = new Int32Array(MAX_DEPTH);
const aMove = new Int32Array(MAX_DEPTH);
// Coordinate stacks along the current phase-2 prefix.
const bUdl = new Int32Array(MAX_DEPTH);
const bUrd = new Int32Array(MAX_DEPTH);
const bSp = new Int32Array(MAX_DEPTH);
const bPar = new Int32Array(MAX_DEPTH);
const bMove = new Int32Array(MAX_DEPTH);

let T = null;
let nodes = 0;
let budget = 0;
let bestLen = 0;
let bestMoves = null;
let stopAtFirst = false;
// Phase-2 depth cap of the current sweep; MAX_DEPTH leaves it uncapped.
let phase2Cap = MAX_DEPTH;

function recordSolution(d1, d2) {
  const total = d1 + d2;
  if (total >= bestLen) return;
  bestLen = total;
  bestMoves = [];
  for (let i = 0; i < d1; i++) bestMoves.push(aMove[i]);
  for (let i = 0; i < d2; i++) bestMoves.push(bMove[i]);
  if (stopAtFirst) throw FOUND;
}

function phase2(pos, target) {
  if (pos === target) {
    return bUdl[pos] === 0 && bUrd[pos] === 0 && bSp[pos] === 0 && bPar[pos] === 0;
  }
  const udl = bUdl[pos];
  const urd = bUrd[pos];
  const sp = bSp[pos];
  const par = bPar[pos];
  const h = Math.max(
    T.pruneUrfParity[(sp * N_URF_TO_DLF + udl) * 2 + par],
    T.pruneUrParity[(sp * N_UR_TO_DF + urd) * 2 + par],
  );
  if (h > target - pos) return false;
  const lastFace = pos === 0 ? -1 : (bMove[pos - 1] / 3) | 0;
  for (let i = 0; i < PHASE2_MOVES.length; i++) {
    const m = PHASE2_MOVES[i];
    const face = (m / 3) | 0;
    if (face === lastFace || face + 3 === lastFace) continue;
    if (++nodes > budget) throw OUT_OF_BUDGET;
    bUdl[pos + 1] = T.urfToDlfMove[udl * 18 + m];
    bUrd[pos + 1] = T.urToDfMove[urd * 18 + m];
    bSp[pos + 1] = T.frToBrMove[sp * 18 + m] % 24;
    bPar[pos + 1] = T.parityMove[par * 18 + m];
    bMove[pos] = m;
    if (phase2(pos + 1, target)) return true;
  }
  return false;
}

function tryPhase2(d1) {
  // A prefix whose last move is itself a subgroup move is the same search
  // state as the shorter prefix plus that move inside phase 2; it is
  // covered when the shorter prefix is enumerated.
  if (d1 > 0 && IN_G1.has(aMove[d1 - 1])) return;
  bUdl[0] = aUdl[d1];
  bUrd[0] = T.merge[aUul[d1] * N_TRIPLE + aUbd[d1]];
  bSp[0] = aSlice[d1] % 24;
  bPar[0] = aPar[d1];
  const h = Math.max(
    T.pruneUrfParity[(bSp[0] * N_URF_TO_DLF + bUdl[0]) * 2 + bPar[0]],
    T.pruneUrParity[(bSp[0] * N_UR_TO_DF + bUrd[0]) * 2 + bPar[0]],
  );
  const maxD2 = Math.min(bestLen - 1 - d1, phase2Cap);
  for (let d2 = h; d2 <= maxD2; d2++) {
    if (phase2(0, d2)) {
      recordSolution(d1, d2);
      return;
    }
  }
}

function phase1(pos, target) {
  if (pos === target) {
    if (aTwist[pos] === 0 && aFlip[pos] === 0 && ((aSlice[pos] / 24) | 0) === 0) {
      tryPhase2(pos);
    }
    return;
  }
  const tw = aTwist[pos];
  const fl = aFlip[pos];
  const sl = aSlice[pos];
  const sp = (sl / 24) | 0;
  const h = Math.max(T.pruneSliceTwist[sp * N_TWIST + tw], T.pruneSliceFlip[sp * N_FLIP + fl]);
  if (h > target - pos) return;
  const udl = aUdl[pos];
  const uul = aUul[pos];
  const ubd = aUbd[pos];
  const par = aPar[pos];
  const lastFace = pos === 0 ? -1 : (aMove[pos - 1] / 3) | 0;
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === lastFace || face + 3 === lastFace) continue;
    if (++nodes > budget) throw OUT_OF_BUDGET;
    aTwist[pos + 1] = T.twistMove[tw * 18 + m];
    aFlip[pos + 1] = T.flipMove[fl * 18 + m];
    aSlice[pos + 1] = T.frToBrMove[sl * 18 + m];
    aUdl[pos + 1] = T.urfToDlfMove[udl * 18 + m];
    aUul[pos + 1] = T.urToUlMove[uul * 18 + m];
    aUbd[pos + 1] = T.ubToDfMove[ubd * 18 + m];
    aPar[pos + 1] = T.parityMove[par * 18 + m];
    aMove[pos] = m;
    phase1(pos + 1, target);
  }
}

function seedStacks(cube) {
  aTwist[0] = getTwist(cube);
  aFlip[0] = getFlip(cube);
  aSlice[0] = getFrToBr(cube);
  aUdl[0] = getUrfToDlf(cube);
  aUul[0] = getUrToUl(cube);
  aUbd[0] = getUbToDf(cube);
  aPar[0] = getParity(cube);
  const sp = (aSlice[0] / 24) | 0;
  return Math.max(T.pruneSliceTwist[sp * N_TWIST + aTwist[0]], T.pruneSliceFlip[sp * N_FLIP + aFlip[0]]);
}

// One stage-A sweep: a first solution of at most `cap` moves, with phase 1
// bounded to `maxD1` moves and phase 2 to `maxD2`, or null when no
// solution fits those bounds.
function firstWithin(cube, cap, maxD1, maxD2) {
  const h1 = seedStacks(cube);
  bestLen = cap + 1;
  bestMoves = null;
  stopAtFirst = true;
  nodes = 0;
  budget = Number.MAX_SAFE_INTEGER;
  phase2Cap = maxD2;
  try {
    for (let d1 = h1; d1 <= maxD1 && !bestMoves; d1++) phase1(0, d1);
  } catch (e) {
    if (e !== FOUND) throw e;
  }
  return bestMoves;
}

// Stage A: a first solution of at most 22 moves. A reachable cube has one
// in practice; should the sweep ever come back empty, the fallback below
// repeats it once with the cap raised to 30 — phase 1 never needs more
// than 12 moves and phase 2 never more than 18, so 12 + 18 bounds every
// two-phase solution of a reachable cube — and only then does the caller
// give up. This fallback is the guarantee behind pass 1 in main.ts: by
// the time the improvement search runs, a valid answer already exists.
export function firstSolution(cube) {
  T = buildTables();
  const first = firstWithin(cube, 22, 22, MAX_DEPTH);
  if (first !== null) return first;
  return firstWithin(cube, 30, 12, 18);
}

// Stage B: search for a solution shorter than `incumbent` under a fixed
// node budget. Returns the best move list known afterwards (the incumbent
// when nothing shorter was found).
export function improve(cube, incumbent, nodeBudget) {
  T = buildTables();
  phase2Cap = MAX_DEPTH;
  const h1 = seedStacks(cube);
  bestLen = incumbent.length;
  bestMoves = incumbent.slice();
  stopAtFirst = false;
  nodes = 0;
  budget = nodeBudget;
  try {
    for (let d1 = h1; d1 <= bestLen - 1; d1++) phase1(0, d1);
  } catch (e) {
    if (e !== OUT_OF_BUDGET) throw e;
  }
  return bestMoves;
}

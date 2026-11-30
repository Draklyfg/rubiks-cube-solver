// Move tables, the URtoDF merge table and the pruning tables, all generated
// at startup from the coordinate definitions in coords.mjs. Nothing is
// shipped but source: the tables live only in memory (about 10 MB of typed
// arrays), which keeps the repository far under its size cap.
//
// A move table maps (coordinate, move) to the coordinate of the state after
// that move, built by setting the coordinate on a representative cube,
// applying the move to the cubies and reading the coordinate back. Pruning
// tables hold exact distances in the projected coordinate graphs, built by
// breadth-first search from the solved projection; they are admissible
// heuristics for the IDA* search.

import { Cube, MOVE_CUBES } from './cube.mjs';
import {
  getTwist, setTwist, getFlip, setFlip, getParity,
  getSlicePos, getFrToBr, setFrToBr,
  getUrfToDlf, setUrfToDlf, getUrToUl, setUrToUl, getUbToDf, setUbToDf,
  getUrToDf, setUrToDf,
} from './coords.mjs';

export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_SLICE_POS = 495;
export const N_SLICE_PERM = 24;
export const N_FR_TO_BR = 11880;
export const N_URF_TO_DLF = 20160;
export const N_TRIPLE = 1320;
export const N_UR_TO_DF = 20160;

// The ten moves of the second phase's subgroup <U, D, R2, F2, L2, B2>.
export const PHASE2_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16];

function buildMoveTable(size, set, get, moves) {
  const table = new Uint16Array(size * 18);
  const rep = new Cube();
  const out = new Cube();
  for (let v = 0; v < size; v++) {
    rep.reset();
    set(rep, v);
    for (const m of moves) {
      out.copyFrom(rep);
      out.multiply(MOVE_CUBES[m]);
      table[v * 18 + m] = get(out);
    }
  }
  return table;
}

const ALL_MOVES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];

// Breadth-first fill of a pruning table. step(state, move) returns the next
// state; states are plain integers and state 0 is the solved projection.
function buildPruning(size, moves, step) {
  const table = new Uint8Array(size).fill(0xff);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  table[0] = 0;
  queue[tail++] = 0;
  let depth = 0;
  while (head < tail) {
    const levelEnd = tail;
    depth++;
    while (head < levelEnd) {
      const s = queue[head++];
      for (let i = 0; i < moves.length; i++) {
        const n = step(s, moves[i]);
        if (table[n] === 0xff) {
          table[n] = depth;
          queue[tail++] = n;
        }
      }
    }
  }
  return table;
}

let cache = null;

export function buildTables() {
  if (cache) return cache;

  const twistMove = buildMoveTable(N_TWIST, setTwist, getTwist, ALL_MOVES);
  const flipMove = buildMoveTable(N_FLIP, setFlip, getFlip, ALL_MOVES);
  const frToBrMove = buildMoveTable(N_FR_TO_BR, setFrToBr, getFrToBr, ALL_MOVES);
  const slicePosMove = buildMoveTable(N_SLICE_POS, (c, v) => setFrToBr(c, v * 24), getSlicePos, ALL_MOVES);
  const urfToDlfMove = buildMoveTable(N_URF_TO_DLF, setUrfToDlf, getUrfToDlf, ALL_MOVES);
  const urToUlMove = buildMoveTable(N_TRIPLE, setUrToUl, getUrToUl, ALL_MOVES);
  const ubToDfMove = buildMoveTable(N_TRIPLE, setUbToDf, getUbToDf, ALL_MOVES);
  // URtoDF representatives are slice-solved cubes; only the ten subgroup
  // moves keep them slice-solved, so only those entries are built (the rest
  // stay 0 and are never read).
  const urToDfMove = buildMoveTable(N_UR_TO_DF, setUrToDf, getUrToDf, PHASE2_MOVES);
  const parityMove = buildMoveTable(2, (c, v) => {
    if (v === 1) { const t = c.cp[0]; c.cp[0] = c.cp[1]; c.cp[1] = t; }
  }, getParity, ALL_MOVES);

  // Merge table: on a slice-solved cube the two edge triples determine the
  // URtoDF coordinate. Filled from every URtoDF representative.
  const merge = new Uint16Array(N_TRIPLE * N_TRIPLE).fill(0xffff);
  {
    const rep = new Cube();
    for (let v = 0; v < N_UR_TO_DF; v++) {
      rep.reset();
      setUrToDf(rep, v);
      merge[getUrToUl(rep) * N_TRIPLE + getUbToDf(rep)] = v;
    }
  }

  const pruneSliceTwist = buildPruning(N_SLICE_POS * N_TWIST, ALL_MOVES, (s, m) => {
    const sp = (s / N_TWIST) | 0;
    const tw = s - sp * N_TWIST;
    return slicePosMove[sp * 18 + m] * N_TWIST + twistMove[tw * 18 + m];
  });
  const pruneSliceFlip = buildPruning(N_SLICE_POS * N_FLIP, ALL_MOVES, (s, m) => {
    const sp = (s / N_FLIP) | 0;
    const fl = s - sp * N_FLIP;
    return slicePosMove[sp * 18 + m] * N_FLIP + flipMove[fl * 18 + m];
  });
  const pruneUrfParity = buildPruning(N_SLICE_PERM * N_URF_TO_DLF * 2, PHASE2_MOVES, (s, m) => {
    const par = s & 1;
    const t = s >> 1;
    const udl = t % N_URF_TO_DLF;
    const sp = (t / N_URF_TO_DLF) | 0;
    const nsp = frToBrMove[sp * 18 + m] % 24;
    return (nsp * N_URF_TO_DLF + urfToDlfMove[udl * 18 + m]) * 2 + parityMove[par * 18 + m];
  });
  const pruneUrParity = buildPruning(N_SLICE_PERM * N_UR_TO_DF * 2, PHASE2_MOVES, (s, m) => {
    const par = s & 1;
    const t = s >> 1;
    const urd = t % N_UR_TO_DF;
    const sp = (t / N_UR_TO_DF) | 0;
    const nsp = frToBrMove[sp * 18 + m] % 24;
    return (nsp * N_UR_TO_DF + urToDfMove[urd * 18 + m]) * 2 + parityMove[par * 18 + m];
  });

  cache = {
    twistMove, flipMove, frToBrMove, slicePosMove, urfToDlfMove,
    urToUlMove, ubToDfMove, urToDfMove, parityMove, merge,
    pruneSliceTwist, pruneSliceFlip, pruneUrfParity, pruneUrParity,
  };
  return cache;
}

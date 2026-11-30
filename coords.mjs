// Coordinates for the two-phase search, after the published description of
// the algorithm: a cube state is projected onto small integer coordinates,
// each small enough for a move table and a pruning table.
//
//   twist     0..2186    corner orientations, base 3 over corners 0..6
//   flip      0..2047    edge orientations, base 2 over edges 0..10
//   slicePos  0..494     which four positions hold the slice edges FR..BR
//   slicePerm 0..23      order of the slice edges within those positions
//   frToBr    0..11879   slicePos * 24 + slicePerm
//   urfToDlf  0..20159   positions and order of corners URF..DLF (0..5)
//   urToUl    0..1319    positions and order of edges UR, UF, UL
//   ubToDf    0..1319    positions and order of edges UB, DR, DF
//   urToDf    0..20159   positions and order of edges UR..DF (0..5), defined
//                        on cubes whose slice edges are in the slice
//   parity    0..1       parity of the corner permutation
//
// Combination ranks use the combinatorial number system: for ascending
// positions p0 < p1 < ... < p(k-1) the rank is sum C(p_i, i + 1), so the
// lowest position set ranks 0. For slicePos the positions are read from the
// B end of the cube (position p counts as 11 - p), which makes the solved
// slice rank 0 as well. Permutation ranks are factorial (Lehmer) codes of
// the cubies read in ascending position order, so the identity ranks 0.

const CNK = (() => {
  const t = [];
  for (let n = 0; n <= 12; n++) {
    t.push(new Array(13).fill(0));
    for (let k = 0; k <= n; k++) t[n][k] = (k === 0 || k === n) ? 1 : t[n - 1][k - 1] + t[n - 1][k];
  }
  return t;
})();
const cnk = (n, k) => (k < 0 || k > n || n < 0 ? 0 : CNK[n][k]);

function combRank(positions) {
  let rank = 0;
  for (let i = 0; i < positions.length; i++) rank += cnk(positions[i], i + 1);
  return rank;
}

function combUnrank(rank, k, n) {
  const pos = new Array(k);
  let bound = n;
  for (let i = k - 1; i >= 0; i--) {
    let p = bound - 1;
    while (cnk(p, i + 1) > rank) p--;
    pos[i] = p;
    rank -= cnk(p, i + 1);
    bound = p;
  }
  return pos;
}

function permRank(seq) {
  let rank = 0;
  const k = seq.length;
  for (let i = 0; i < k; i++) {
    let c = 0;
    for (let j = i + 1; j < k; j++) if (seq[j] < seq[i]) c++;
    rank = rank * (k - i) + c;
  }
  return rank;
}

function permUnrank(rank, values) {
  const rest = values.slice();
  const out = new Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const f = fact(values.length - 1 - i);
    const d = (rank / f) | 0;
    rank -= d * f;
    out[i] = rest.splice(d, 1)[0];
  }
  return out;
}

const FACT = [1, 1, 2, 6, 24, 120, 720];
const fact = (n) => FACT[n];

// ---- twist ---------------------------------------------------------------

export function getTwist(c) {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + c.co[i];
  return t;
}

export function setTwist(c, t) {
  let sum = 0;
  for (let i = 6; i >= 0; i--) {
    c.co[i] = t % 3;
    sum += c.co[i];
    t = (t / 3) | 0;
  }
  c.co[7] = (3 - (sum % 3)) % 3;
}

// ---- flip ----------------------------------------------------------------

export function getFlip(c) {
  let f = 0;
  for (let i = 0; i < 11; i++) f = f * 2 + c.eo[i];
  return f;
}

export function setFlip(c, f) {
  let sum = 0;
  for (let i = 10; i >= 0; i--) {
    c.eo[i] = f & 1;
    sum += c.eo[i];
    f >>= 1;
  }
  c.eo[11] = (2 - (sum % 2)) % 2;
}

// ---- corner permutation parity -------------------------------------------

export function getParity(c) {
  let inv = 0;
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) if (c.cp[j] < c.cp[i]) inv++;
  return inv & 1;
}

// ---- slice: frToBr ---------------------------------------------------------

export function getSlicePos(c) {
  const r = [];
  for (let p = 11; p >= 0; p--) if (c.ep[p] >= 8) r.push(11 - p);
  return combRank(r);
}

export function getSlicePerm(c) {
  const seq = [];
  for (let p = 0; p < 12; p++) if (c.ep[p] >= 8) seq.push(c.ep[p] - 8);
  return permRank(seq);
}

export function getFrToBr(c) {
  return getSlicePos(c) * 24 + getSlicePerm(c);
}

export function setFrToBr(c, v) {
  const perm = v % 24;
  const posRank = (v / 24) | 0;
  const r = combUnrank(posRank, 4, 12);
  const positions = [11 - r[3], 11 - r[2], 11 - r[1], 11 - r[0]];
  const seq = permUnrank(perm, [0, 1, 2, 3]);
  const used = new Array(12).fill(false);
  for (let i = 0; i < 4; i++) {
    c.ep[positions[i]] = 8 + seq[i];
    used[positions[i]] = true;
  }
  let next = 0;
  for (let p = 0; p < 12; p++) if (!used[p]) c.ep[p] = next++;
}

// ---- corners URF..DLF ------------------------------------------------------

export function getUrfToDlf(c) {
  const positions = [];
  const seq = [];
  for (let p = 0; p < 8; p++) {
    if (c.cp[p] < 6) { positions.push(p); seq.push(c.cp[p]); }
  }
  return combRank(positions) * 720 + permRank(seq);
}

export function setUrfToDlf(c, v) {
  const perm = v % 720;
  const comb = (v / 720) | 0;
  const positions = combUnrank(comb, 6, 8);
  const seq = permUnrank(perm, [0, 1, 2, 3, 4, 5]);
  const used = new Array(8).fill(false);
  for (let i = 0; i < 6; i++) {
    c.cp[positions[i]] = seq[i];
    used[positions[i]] = true;
  }
  let next = 6;
  for (let p = 0; p < 8; p++) if (!used[p]) c.cp[p] = next++;
}

// ---- edge triples ----------------------------------------------------------

function getTriple(c, lo) {
  const positions = [];
  const seq = [];
  for (let p = 0; p < 12; p++) {
    const e = c.ep[p];
    if (e >= lo && e < lo + 3) { positions.push(p); seq.push(e - lo); }
  }
  return combRank(positions) * 6 + permRank(seq);
}

function setTriple(c, lo, v) {
  const perm = v % 6;
  const comb = (v / 6) | 0;
  const positions = combUnrank(comb, 3, 12);
  const seq = permUnrank(perm, [0, 1, 2]);
  const used = new Array(12).fill(false);
  for (let i = 0; i < 3; i++) {
    c.ep[positions[i]] = lo + seq[i];
    used[positions[i]] = true;
  }
  let next = 0;
  for (let p = 0; p < 12; p++) {
    if (used[p]) continue;
    while (next >= lo && next < lo + 3) next++;
    c.ep[p] = next++;
  }
}

export const getUrToUl = (c) => getTriple(c, 0);
export const setUrToUl = (c, v) => setTriple(c, 0, v);
export const getUbToDf = (c) => getTriple(c, 3);
export const setUbToDf = (c, v) => setTriple(c, 3, v);

// ---- edges UR..DF on a slice-solved cube -----------------------------------

export function getUrToDf(c) {
  const positions = [];
  const seq = [];
  for (let p = 0; p < 8; p++) {
    if (c.ep[p] < 6) { positions.push(p); seq.push(c.ep[p]); }
  }
  return combRank(positions) * 720 + permRank(seq);
}

export function setUrToDf(c, v) {
  const perm = v % 720;
  const comb = (v / 720) | 0;
  const positions = combUnrank(comb, 6, 8);
  const seq = permUnrank(perm, [0, 1, 2, 3, 4, 5]);
  const used = new Array(8).fill(false);
  for (let i = 0; i < 6; i++) {
    c.ep[positions[i]] = seq[i];
    used[positions[i]] = true;
  }
  let next = 6;
  for (let p = 0; p < 8; p++) if (!used[p]) c.ep[p] = next++;
  for (let p = 8; p < 12; p++) c.ep[p] = p;
}

// Cubie model of the 3x3x3 cube.
//
// A cube state is four arrays: cp/co for the eight corners (permutation and
// orientation) and ep/eo for the twelve edges. Corners are numbered
//   0 URF, 1 UFL, 2 ULB, 3 UBR, 4 DFR, 5 DLF, 6 DBL, 7 DRB
// and edges
//   0 UR, 1 UF, 2 UL, 3 UB, 4 DR, 5 DF, 6 DL, 7 DB, 8 FR, 9 FL, 10 BL, 11 BR
// following the facelet order of the competition's cube specification: a
// 54-letter string over U R F D L B, nine facelets per face in the order
// U, R, F, D, L, B, each face read row by row as seen from outside the cube
// (U with F at its bottom edge, D with F at its top edge, sides with U up).
//
// A move is a number m = face * 3 + power, face in U R F D L B order and
// power 0, 1, 2 meaning a clockwise quarter turn, a half turn and a
// counter-clockwise quarter turn of that face (half-turn metric: each
// counts one). Move names are the face letter plus '', '2' or "'".

export const FACES = 'URFDLB';

// Facelet indices of each corner's three stickers, primary (U/D) face first.
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
// Facelet indices of each edge's two stickers, primary face first.
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
// Home colours of each cubie, in the same sticker order as the tables above.
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The six clockwise quarter turns as cubie permutations with orientation
// deltas, in U R F D L B order. These are the geometric definitions of the
// face turns in the numbering above.
const QUARTER = [
  { // U
    cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  { // R
    cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  { // F
    cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  },
  { // D
    cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  { // L
    cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  { // B
    cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
  },
];

const _tcp = new Uint8Array(8);
const _tco = new Uint8Array(8);
const _tep = new Uint8Array(12);
const _teo = new Uint8Array(12);

export class Cube {
  constructor() {
    this.cp = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]);
    this.co = new Uint8Array(8);
    this.ep = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    this.eo = new Uint8Array(12);
  }

  reset() {
    for (let i = 0; i < 8; i++) { this.cp[i] = i; this.co[i] = 0; }
    for (let i = 0; i < 12; i++) { this.ep[i] = i; this.eo[i] = 0; }
    return this;
  }

  copyFrom(o) {
    this.cp.set(o.cp); this.co.set(o.co); this.ep.set(o.ep); this.eo.set(o.eo);
    return this;
  }

  clone() {
    const c = new Cube();
    c.copyFrom(this);
    return c;
  }

  // this := this * m, i.e. this state followed by the state m. For a move
  // cube M, applying M to a state s is s.multiply(M).
  multiply(m) {
    const { cp, co, ep, eo } = this;
    for (let i = 0; i < 8; i++) {
      const from = m.cp[i];
      _tcp[i] = cp[from];
      _tco[i] = (co[from] + m.co[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      const from = m.ep[i];
      _tep[i] = ep[from];
      _teo[i] = (eo[from] + m.eo[i]) % 2;
    }
    cp.set(_tcp); co.set(_tco); ep.set(_tep); eo.set(_teo);
    return this;
  }

  turn(m) {
    return this.multiply(MOVE_CUBES[m]);
  }

  apply(moves) {
    for (const m of moves) this.turn(m);
    return this;
  }

  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++) {
      const cols = CORNER_COLOR[this.cp[i]];
      const fl = CORNER_FACELET[i];
      const o = this.co[i];
      for (let n = 0; n < 3; n++) out[fl[(n + o) % 3]] = cols[n];
    }
    for (let i = 0; i < 12; i++) {
      const cols = EDGE_COLOR[this.ep[i]];
      const fl = EDGE_FACELET[i];
      const o = this.eo[i];
      for (let n = 0; n < 2; n++) out[fl[(n + o) % 2]] = cols[n];
    }
    return out.join('');
  }

  // Parses a 54-letter facelet string, or returns null when it names no
  // reachable cube state.
  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const c = new Cube();
    const seenC = new Set();
    for (let i = 0; i < 8; i++) {
      const fl = CORNER_FACELET[i];
      let ori = 0;
      while (ori < 3 && s[fl[ori]] !== 'U' && s[fl[ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const want0 = s[fl[ori]];
      const want1 = s[fl[(ori + 1) % 3]];
      const want2 = s[fl[(ori + 2) % 3]];
      let j = -1;
      for (let k = 0; k < 8; k++) {
        const cc = CORNER_COLOR[k];
        if (cc[0] === want0 && cc[1] === want1 && cc[2] === want2) { j = k; break; }
      }
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j);
      c.cp[i] = j;
      c.co[i] = ori;
    }
    const seenE = new Set();
    for (let i = 0; i < 12; i++) {
      const fl = EDGE_FACELET[i];
      const a = s[fl[0]];
      const b = s[fl[1]];
      let j = -1;
      let o = 0;
      for (let k = 0; k < 12; k++) {
        const ec = EDGE_COLOR[k];
        if (ec[0] === a && ec[1] === b) { j = k; o = 0; break; }
        if (ec[0] === b && ec[1] === a) { j = k; o = 1; break; }
      }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j);
      c.ep[i] = j;
      c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

// The 18 move cubes: MOVE_CUBES[face * 3 + power], built by repeating the
// face's quarter turn power + 1 times on the solved cube.
export const MOVE_CUBES = (() => {
  const basic = QUARTER.map((q) => {
    const c = new Cube();
    c.cp.set(q.cp); c.co.set(q.co); c.ep.set(q.ep); c.eo.set(q.eo);
    return c;
  });
  const out = [];
  for (let f = 0; f < 6; f++) {
    const acc = new Cube();
    for (let p = 0; p < 3; p++) {
      acc.multiply(basic[f]);
      out.push(acc.clone());
    }
  }
  return out;
})();

export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

export function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

// The inverse of a move: same face, quarter and counter-quarter swapped.
export const inverseMove = (m) => (m - (m % 3)) + [2, 1, 0][m % 3];

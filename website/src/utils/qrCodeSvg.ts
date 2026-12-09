/**
 * Zero-dependency ISO/IEC 18004 QR Code Encoder (Byte Mode, EC Level M, Versions 1–10).
 * Generates a boolean module matrix including a 4-module quiet zone and an SVG path.
 */

interface VersionSpec {
  version: number;
  dataBytes: number;
  ecBytesPerBlock: number;
  groups: [number, number][]; // [numBlocks, dataBytesPerBlock]
  alignments: number[];
}

// ISO/IEC 18004 Table 9 capacities for Error Correction Level M (Versions 1..10)
const VERSION_SPECS: VersionSpec[] = [
  { version: 1, dataBytes: 16, ecBytesPerBlock: 10, groups: [[1, 16]], alignments: [] },
  { version: 2, dataBytes: 28, ecBytesPerBlock: 16, groups: [[1, 28]], alignments: [6, 18] },
  { version: 3, dataBytes: 44, ecBytesPerBlock: 26, groups: [[1, 44]], alignments: [6, 22] },
  { version: 4, dataBytes: 64, ecBytesPerBlock: 18, groups: [[2, 32]], alignments: [6, 26] },
  { version: 5, dataBytes: 86, ecBytesPerBlock: 24, groups: [[2, 43]], alignments: [6, 30] },
  { version: 6, dataBytes: 108, ecBytesPerBlock: 16, groups: [[4, 27]], alignments: [6, 34] },
  { version: 7, dataBytes: 124, ecBytesPerBlock: 18, groups: [[4, 31]], alignments: [6, 22, 38] },
  { version: 8, dataBytes: 154, ecBytesPerBlock: 22, groups: [[2, 38], [2, 39]], alignments: [6, 24, 42] },
  { version: 9, dataBytes: 182, ecBytesPerBlock: 22, groups: [[3, 36], [2, 37]], alignments: [6, 26, 46] },
  { version: 10, dataBytes: 216, ecBytesPerBlock: 26, groups: [[4, 43], [1, 44]], alignments: [6, 28, 50] },
];

const QUIET_ZONE = 4;

// GF(256) with primitive polynomial 0x11D
const EXP_TABLE = new Uint8Array(512);
const LOG_TABLE = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP_TABLE[i] = x;
    LOG_TABLE[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    EXP_TABLE[i] = EXP_TABLE[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP_TABLE[LOG_TABLE[a] + LOG_TABLE[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = EXP_TABLE[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function selectVersion(byteLength: number): VersionSpec {
  for (const spec of VERSION_SPECS) {
    const ccBits = spec.version <= 9 ? 8 : 16;
    const totalBitsNeeded = 4 + ccBits + byteLength * 8;
    if (totalBitsNeeded <= spec.dataBytes * 8) {
      return spec;
    }
  }
  throw new Error(`QR payload (${byteLength} bytes) exceeds Version 10-M capacity`);
}

function buildCodewords(bytes: Uint8Array, spec: VersionSpec): number[] {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  // Mode indicator 0100 (Byte)
  pushBits(0b0100, 4);
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  const capacityBits = spec.dataBytes * 8;
  const terminatorLen = Math.min(4, capacityBits - bits.length);
  pushBits(0, terminatorLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataWords = new Uint8Array(spec.dataBytes);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i + b];
    dataWords[byteIdx++] = val;
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (byteIdx < spec.dataBytes) {
    dataWords[byteIdx++] = padBytes[padIdx++ & 1];
  }

  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const [count, len] of spec.groups) {
    for (let b = 0; b < count; b++) {
      const slice = dataWords.slice(offset, offset + len);
      offset += len;
      dataBlocks.push(slice);
      ecBlocks.push(rsComputeEc(slice, spec.ecBytesPerBlock));
    }
  }

  const out: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) out.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecBytesPerBlock; i++) {
    for (const blk of ecBlocks) {
      out.push(blk[i]);
    }
  }
  return out;
}

function makeEmptyGrid(dim: number): boolean[][] {
  return Array.from({ length: dim }, () => Array<boolean>(dim).fill(false));
}

function drawFunctionModules(spec: VersionSpec): { modules: boolean[][]; isFunction: boolean[][] } {
  const dim = spec.version * 4 + 17;
  const modules = makeEmptyGrid(dim);
  const isFunction = makeEmptyGrid(dim);

  const setFn = (r: number, c: number, dark: boolean) => {
    modules[r][c] = dark;
    isFunction[r][c] = true;
  };

  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= dim || c < 0 || c >= dim) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onOuterBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFn(r, c, inOuter && (onOuterBorder || inCenter));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, dim - 7);
  drawFinder(dim - 7, 0);

  // Timing patterns
  for (let i = 8; i < dim - 8; i++) {
    const dark = i % 2 === 0;
    if (!isFunction[6][i]) setFn(6, i, dark);
    if (!isFunction[i][6]) setFn(i, 6, dark);
  }

  // Alignment patterns
  const pos = spec.alignments;
  for (const rCenter of pos) {
    for (const cCenter of pos) {
      if (
        (rCenter === 6 && cCenter === 6) ||
        (rCenter === 6 && cCenter === dim - 7) ||
        (rCenter === dim - 7 && cCenter === 6)
      ) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFn(rCenter + dr, cCenter + dc, dark);
        }
      }
    }
  }

  // Reserve format info cells & set fixed dark module
  for (let i = 0; i < 9; i++) {
    if (!isFunction[8][i]) setFn(8, i, false);
    if (!isFunction[i][8]) setFn(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    setFn(8, dim - 1 - i, false);
    setFn(dim - 1 - i, 8, false);
  }
  setFn(dim - 8, 8, true);

  // Reserve version info cells (Versions >= 7)
  if (spec.version >= 7) {
    let rem = spec.version;
    for (let i = 0; i < 12; i++) {
      rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    }
    const verBits = (spec.version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((verBits >>> i) & 1) === 1;
      const a = dim - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFn(a, b, dark);
      setFn(b, a, dark);
    }
  }

  return { modules, isFunction };
}

function placeDataBits(modules: boolean[][], isFunction: boolean[][], codewords: number[]): void {
  const dim = modules.length;
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let right = dim - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // skip vertical timing column
    for (let step = 0; step < dim; step++) {
      const r = upward ? dim - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (!isFunction[r][c]) {
          let bit = false;
          if (bitIndex < totalBits) {
            bit = ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) === 1;
            bitIndex++;
          }
          modules[r][c] = bit;
        }
      }
    }
    upward = !upward;
  }
}

function maskMatches(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function applyMaskAndFormat(modules: boolean[][], isFunction: boolean[][], mask: number): void {
  const dim = modules.length;
  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      if (!isFunction[r][c] && maskMatches(mask, r, c)) {
        modules[r][c] = !modules[r][c];
      }
    }
  }

  // Format info for EC level M (00) + mask (0..7)
  const data = (0b00 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) {
    rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  }
  const formatBits = ((data << 10) | rem) ^ 0x5412;

  for (let i = 0; i <= 5; i++) modules[8][i] = ((formatBits >>> i) & 1) === 1;
  modules[8][7] = ((formatBits >>> 6) & 1) === 1;
  modules[8][8] = ((formatBits >>> 7) & 1) === 1;
  modules[7][8] = ((formatBits >>> 8) & 1) === 1;
  for (let i = 9; i < 15; i++) modules[14 - i][8] = ((formatBits >>> i) & 1) === 1;

  for (let i = 0; i < 8; i++) modules[8][dim - 1 - i] = ((formatBits >>> i) & 1) === 1;
  for (let i = 8; i < 15; i++) modules[dim - 15 + i][8] = ((formatBits >>> i) & 1) === 1;
  modules[dim - 8][8] = true;
}

function scorePenalty(modules: boolean[][]): number {
  const dim = modules.length;
  let penalty = 0;

  // Rule 1: 5+ adjacent same-color modules
  for (let r = 0; r < dim; r++) {
    let runH = 1;
    let runV = 1;
    for (let c = 1; c < dim; c++) {
      if (modules[r][c] === modules[r][c - 1]) runH++;
      else {
        if (runH >= 5) penalty += 3 + (runH - 5);
        runH = 1;
      }
      if (modules[c][r] === modules[c - 1][r]) runV++;
      else {
        if (runV >= 5) penalty += 3 + (runV - 5);
        runV = 1;
      }
    }
    if (runH >= 5) penalty += 3 + (runH - 5);
    if (runV >= 5) penalty += 3 + (runV - 5);
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < dim - 1; r++) {
    for (let c = 0; c < dim - 1; c++) {
      const color = modules[r][c];
      if (
        modules[r][c + 1] === color &&
        modules[r + 1][c] === color &&
        modules[r + 1][c + 1] === color
      ) {
        penalty += 3;
      }
    }
  }

  // Rule 4: dark ratio deviation from 50%
  let darkCount = 0;
  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      if (modules[r][c]) darkCount++;
    }
  }
  const pct = (darkCount * 100) / (dim * dim);
  const k = Math.floor(Math.abs(pct - 50) / 5);
  penalty += k * 10;

  return penalty;
}

export function encodeQrMatrix(text: string): boolean[][] {
  const bytes = encodeUtf8(text);
  const spec = selectVersion(bytes.length);
  const codewords = buildCodewords(bytes, spec);
  const { modules: baseModules, isFunction } = drawFunctionModules(spec);
  placeDataBits(baseModules, isFunction, codewords);

  let bestPenalty = Infinity;
  let bestMatrix = baseModules;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = baseModules.map((row) => row.slice());
    applyMaskAndFormat(candidate, isFunction, mask);
    const penalty = scorePenalty(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMatrix = candidate;
    }
  }

  return bestMatrix;
}

export function buildQrSvgPath(matrix: boolean[][]): { size: number; path: string } {
  const dim = matrix.length;
  const total = dim + QUIET_ZONE * 2;
  const parts: string[] = [];
  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      if (matrix[r][c]) {
        parts.push(`M${c + QUIET_ZONE},${r + QUIET_ZONE}h1v1h-1z`);
      }
    }
  }
  return { size: total, path: parts.join("") };
}

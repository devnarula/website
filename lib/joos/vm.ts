/**
 * joos-vm: a small i386 interpreter for the NASM assembly that joosc generates.
 *
 * Instead of assembling to machine code, `link()` parses the .s files directly and resolves
 * symbols the way `ld` would, and `execute()` compiles each instruction into a closure and runs it
 * against emulated registers, flags and memory. The three Linux system calls the Joos runtime uses
 * (exit, write, brk) are emulated, and crashes map to the exit statuses a shell reports
 * (139 for a segfault, 136 for a divide fault).
 *
 * This lets programs run in the browser without nasm, ld, or a host that can execute 32-bit
 * binaries. It only uses erasable TypeScript syntax so Node can run it directly in tests.
 */

export interface AsmFile {
  path: string;
  content: string;
}

export interface RunOptions {
  /** Stop with status "step-limit" after this many instructions. */
  maxSteps?: number;
  /** Stop with status "output-limit" once the program has written this many bytes. */
  maxOutputBytes?: number;
  /** Stop with status "out-of-memory" if the heap would grow beyond this. */
  heapLimitBytes?: number;
  /** Receives program output (stdout and stderr) in chunks while it runs. */
  onOutput?: (chunk: Uint8Array) => void;
}

export type RunStatus =
  | 'exit'
  | 'segfault'
  | 'fpe'
  | 'step-limit'
  | 'output-limit'
  | 'out-of-memory';

export interface RunResult {
  status: RunStatus;
  /** Exit status as a shell reports it: the low 8 bits of sys_exit, or 128 + signal. */
  exitCode: number;
  /** Full value passed to sys_exit, before truncation to 8 bits. */
  exitValue?: number;
  /** Number of instructions executed. */
  steps: number;
  /** Address that caused a segfault. */
  faultAddress?: number;
  /** Source location of the instruction that faulted. */
  faultLocation?: string;
}

export class AsmError extends Error {
  file: string;
  line: number;
  constructor(message: string, file: string, line: number) {
    super(`${file}:${line}: ${message}`);
    this.name = 'AsmError';
    this.file = file;
    this.line = line;
  }
}

/* -------------------------------------------------------------------------- */
/* Parsing                                                                     */
/* -------------------------------------------------------------------------- */

const REG32 = ['eax', 'ecx', 'edx', 'ebx', 'esp', 'ebp', 'esi', 'edi'];
const REG16 = ['ax', 'cx', 'dx', 'bx', 'sp', 'bp', 'si', 'di'];
/** al, cl, dl, bl are the low byte of registers 0-3; ah, ch, dh, bh the second byte. */
const REG8 = ['al', 'cl', 'dl', 'bl', 'ah', 'ch', 'dh', 'bh'];
const ESP = 4;

const IDENT = /^[A-Za-z_.?$][\w.?$@#~]*$/;
const LABEL = /^([A-Za-z_.?$][\w.?$@#~]*):/;

type Size = 8 | 16 | 32;

interface Term {
  sign: 1 | -1;
  value?: number;
  symbol?: string;
  /** Register term inside a memory reference, with its scale. */
  reg?: number;
  scale?: number;
}

interface OperandSpec {
  kind: 'reg' | 'mem' | 'imm';
  /** Explicit (byte/word/dword) or implied by the register. */
  size?: Size;
  reg?: number;
  /** For 8-bit registers: true for ah/ch/dh/bh. */
  high?: boolean;
  terms?: Term[];
}

interface InsnStmt {
  mnemonic: string;
  operands: OperandSpec[];
  file: number;
  line: number;
}

interface DataStmt {
  width: 1 | 2 | 4;
  items: (Term[] | string)[];
  offset: number;
  file: number;
  line: number;
}

type LabelDef =
  | { kind: 'code'; index: number }
  | { kind: 'data'; offset: number }
  | { kind: 'bss'; offset: number };

function stripComment(line: string): string {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === "'" || c === '"' || c === '`') {
      quote = c;
    } else if (c === ';') {
      return line.slice(0, i);
    }
  }
  return line;
}

/** Splits on commas that are not inside brackets or quotes. */
function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === "'" || c === '"' || c === '`') {
      quote = c;
    } else if (c === '[' || c === '(') {
      depth++;
    } else if (c === ']' || c === ')') {
      depth--;
    } else if (c === ',' && depth === 0) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  const last = text.slice(start).trim();
  if (last || parts.length) parts.push(last);
  return parts;
}

function parseNumber(token: string): number | undefined {
  const t = token.toLowerCase();
  let value: number;
  if (/^0x[0-9a-f]+$/.test(t)) value = parseInt(t.slice(2), 16);
  else if (/^[0-9][0-9a-f]*h$/.test(t)) value = parseInt(t.slice(0, -1), 16);
  else if (/^0b[01]+$/.test(t)) value = parseInt(t.slice(2), 2);
  else if (/^[01]+b$/.test(t)) value = parseInt(t.slice(0, -1), 2);
  else if (/^[0-9]+$/.test(t)) value = parseInt(t, 10);
  else if (/^'.'$/.test(token) || /^".+"$/.test(token)) {
    // Character constant: up to 4 bytes, little-endian.
    const chars = token.slice(1, -1);
    if (chars.length > 4) return undefined;
    value = 0;
    for (let i = chars.length - 1; i >= 0; i--) value = value * 256 + chars.charCodeAt(i);
  } else return undefined;
  return value;
}

function registerIndex(name: string): { reg: number; size: Size; high?: boolean } | undefined {
  const lower = name.toLowerCase();
  let i = REG32.indexOf(lower);
  if (i >= 0) return { reg: i, size: 32 };
  i = REG16.indexOf(lower);
  if (i >= 0) return { reg: i, size: 16 };
  i = REG8.indexOf(lower);
  if (i >= 0) return { reg: i & 3, size: 8, high: i >= 4 };
  return undefined;
}

/** Parses `a + b*4 - 8` style sums. Registers are only allowed when `allowRegisters` is set. */
function parseTerms(expr: string, allowRegisters: boolean, fail: (m: string) => never): Term[] {
  const terms: Term[] = [];
  const source = expr.replace(/\s+/g, '');
  if (!source) fail('empty expression');
  let i = 0;
  while (i < source.length) {
    let sign: 1 | -1 = 1;
    while (source[i] === '+' || source[i] === '-') {
      if (source[i] === '-') sign = sign === 1 ? -1 : 1;
      i++;
    }
    let j = i;
    let quote = '';
    for (; j < source.length; j++) {
      const c = source[j];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === "'" || c === '"') {
        quote = c;
      } else if (c === '+' || c === '-') {
        break;
      }
    }
    const token = source.slice(i, j);
    if (!token) fail(`malformed expression "${expr}"`);
    i = j;

    let value = 1;
    let reg: number | undefined;
    let symbol: string | undefined;
    for (const factor of token.split('*')) {
      const num = parseNumber(factor);
      const r = registerIndex(factor);
      if (num !== undefined) value *= num;
      else if (r && r.size === 32 && allowRegisters && reg === undefined) reg = r.reg;
      else if (IDENT.test(factor) && symbol === undefined && !r) symbol = factor;
      else fail(`unsupported expression "${expr}"`);
    }
    if (reg !== undefined) {
      if (symbol !== undefined || sign === -1) fail(`unsupported address "${expr}"`);
      terms.push({ sign, reg, scale: value });
    } else if (symbol !== undefined) {
      if (value !== 1) fail(`cannot scale symbol in "${expr}"`);
      terms.push({ sign, symbol });
    } else {
      terms.push({ sign, value });
    }
  }
  return terms;
}

function parseOperand(text: string, fail: (m: string) => never): OperandSpec {
  let rest = text.trim();
  let size: Size | undefined;
  const sizeMatch = /^(byte|word|dword)\s+(.*)$/i.exec(rest);
  if (sizeMatch) {
    size = ({ byte: 8, word: 16, dword: 32 } as const)[
      sizeMatch[1].toLowerCase() as 'byte' | 'word' | 'dword'
    ];
    rest = sizeMatch[2].trim();
  }
  if (rest.startsWith('[')) {
    if (!rest.endsWith(']')) fail(`malformed memory operand "${text}"`);
    return { kind: 'mem', size, terms: parseTerms(rest.slice(1, -1), true, fail) };
  }
  const r = registerIndex(rest);
  if (r) return { kind: 'reg', size: r.size, reg: r.reg, high: r.high };
  return { kind: 'imm', size, terms: parseTerms(rest, false, fail) };
}

function parseDataItems(text: string, fail: (m: string) => never): (Term[] | string)[] {
  return splitTopLevel(text).map((item) => {
    if (/^(['"`]).*\1$/.test(item) && item.length > 3) return item.slice(1, -1);
    return parseTerms(item, false, fail);
  });
}

/* -------------------------------------------------------------------------- */
/* Linking                                                                     */
/* -------------------------------------------------------------------------- */

export const CODE_BASE = 0x08049000;
const PAGE = 4096;
const STACK_TOP = 0xbffff000;
const STACK_SIZE = 8 * 1024 * 1024;

const alignUp = (value: number, alignment: number) => Math.ceil(value / alignment) * alignment;

export interface LinkedInsn {
  mnemonic: string;
  /** Operands with every symbol and constant folded into a single displacement / immediate. */
  operands: {
    kind: 'reg' | 'mem' | 'imm';
    size?: Size;
    reg?: number;
    high?: boolean;
    base?: number;
    index?: number;
    scale?: number;
    value?: number;
  }[];
  location: string;
}

export interface Program {
  insns: LinkedInsn[];
  data: Uint8Array;
  dataBase: number;
  /** Size of .data + .bss; the heap starts at the next page. */
  dataSize: number;
  entry: number;
}

/**
 * Parses and links NASM sources into a Program. Throws AsmError for syntax the interpreter
 * does not support or for undefined symbols.
 */
export function link(files: AsmFile[], entrySymbol = '_start'): Program {
  const fileLabels: Map<string, LabelDef>[] = [];
  const fileGlobals: Set<string>[] = [];
  const insns: InsnStmt[] = [];
  const dataStmts: DataStmt[] = [];
  let dataOffset = 0;
  let bssOffset = 0;

  files.forEach((file, fileIndex) => {
    const labels = new Map<string, LabelDef>();
    const globals = new Set<string>();
    fileLabels.push(labels);
    fileGlobals.push(globals);
    let section: 'text' | 'data' | 'bss' = 'text';
    let lastGlobalLabel = '';
    dataOffset = alignUp(dataOffset, 4);
    bssOffset = alignUp(bssOffset, 4);

    file.content.split('\n').forEach((rawLine, lineIndex) => {
      const lineNumber = lineIndex + 1;
      const fail = (message: string): never => {
        throw new AsmError(message, file.path, lineNumber);
      };
      let text = stripComment(rawLine).trim();
      if (!text) return;

      const labelMatch = LABEL.exec(text);
      if (labelMatch) {
        let name = labelMatch[1];
        if (name.startsWith('.')) name = lastGlobalLabel + name;
        else lastGlobalLabel = name;
        if (labels.has(name)) fail(`duplicate label ${name}`);
        if (section === 'text') labels.set(name, { kind: 'code', index: insns.length });
        else if (section === 'data') labels.set(name, { kind: 'data', offset: dataOffset });
        else labels.set(name, { kind: 'bss', offset: bssOffset });
        text = text.slice(labelMatch[0].length).trim();
        if (!text) return;
      }

      const unbracketed = text.replace(/^\[(.*)\]$/, '$1').trim();
      const [word, ...restWords] = unbracketed.split(/\s+/);
      const keyword = word.toLowerCase();
      const rest = unbracketed.slice(word.length).trim();

      if (keyword === 'section' || keyword === 'segment') {
        const name = restWords[0]?.toLowerCase() ?? '';
        if (name.startsWith('.text')) section = 'text';
        else if (name.startsWith('.bss')) section = 'bss';
        else if (name.startsWith('.data') || name.startsWith('.rodata')) section = 'data';
        else fail(`unsupported section ${restWords[0]}`);
        return;
      }
      if (keyword === 'global') {
        rest.split(',').forEach((name) => globals.add(name.trim().split(':')[0]));
        return;
      }
      if (['extern', 'bits', 'default', 'cpu', 'use32'].includes(keyword)) return;
      if (keyword === 'align' || keyword === 'alignb') {
        const alignment = parseNumber(rest) ?? fail(`bad alignment ${rest}`);
        if (section === 'data') dataOffset = alignUp(dataOffset, alignment);
        else if (section === 'bss') bssOffset = alignUp(bssOffset, alignment);
        return;
      }

      const dataWidths: Record<string, 1 | 2 | 4> = { db: 1, dw: 2, dd: 4 };
      const reserveWidths: Record<string, 1 | 2 | 4> = { resb: 1, resw: 2, resd: 4 };
      const scopeLocals = (terms: Term[]) =>
        terms.map((t) =>
          t.symbol?.startsWith('.') ? { ...t, symbol: lastGlobalLabel + t.symbol } : t
        );

      if (keyword in dataWidths) {
        if (section === 'text') fail('data directives in .text are not supported');
        if (section === 'bss') fail('initialised data in .bss');
        const width = dataWidths[keyword];
        const items = parseDataItems(rest, fail).map((item) =>
          typeof item === 'string' ? item : scopeLocals(item)
        );
        dataStmts.push({ width, items, offset: dataOffset, file: fileIndex, line: lineNumber });
        for (const item of items) {
          dataOffset += typeof item === 'string' ? alignUp(item.length, width) : width;
        }
        return;
      }
      if (keyword in reserveWidths) {
        const count = parseNumber(rest) ?? fail(`bad reservation size ${rest}`);
        if (section === 'bss') bssOffset += count * reserveWidths[keyword];
        else if (section === 'data') dataOffset += count * reserveWidths[keyword];
        else fail('reservations in .text are not supported');
        return;
      }
      if (keyword === 'times' || keyword === 'equ' || restWords[0]?.toLowerCase() === 'equ') {
        fail(`"${keyword}" is not supported by this interpreter`);
      }

      if (section !== 'text') fail(`instruction "${keyword}" outside .text`);
      const operands = rest
        ? splitTopLevel(rest).map((op) => {
            const spec = parseOperand(op, fail);
            return spec.terms ? { ...spec, terms: scopeLocals(spec.terms) } : spec;
          })
        : [];
      insns.push({ mnemonic: keyword, operands, file: fileIndex, line: lineNumber });
    });
  });

  // Exported symbols.
  const globalTable = new Map<string, { file: number; def: LabelDef }>();
  fileGlobals.forEach((globals, fileIndex) => {
    for (const name of globals) {
      const def = fileLabels[fileIndex].get(name);
      if (!def) continue; // `global` of an undefined name is an error in nasm only if referenced
      if (globalTable.has(name)) {
        throw new AsmError(`duplicate global symbol ${name}`, files[fileIndex].path, 1);
      }
      globalTable.set(name, { file: fileIndex, def });
    }
  });

  const codeSize = (insns.length + 1) * 4;
  const dataBase = alignUp(CODE_BASE + codeSize, PAGE) + PAGE;
  const dataSize = alignUp(dataOffset, 16);
  const bssBase = dataBase + dataSize;

  const address = (def: LabelDef) =>
    def.kind === 'code'
      ? CODE_BASE + def.index * 4
      : def.kind === 'data'
        ? dataBase + def.offset
        : bssBase + def.offset;

  const resolve = (name: string, fileIndex: number, location: [string, number]) => {
    const local = fileLabels[fileIndex].get(name);
    if (local) return address(local);
    const exported = globalTable.get(name);
    if (exported) return address(exported.def);
    throw new AsmError(`undefined symbol ${name}`, location[0], location[1]);
  };

  const fold = (terms: Term[], fileIndex: number, location: [string, number]) => {
    let value = 0;
    let base: number | undefined;
    let index: number | undefined;
    let scale = 1;
    for (const term of terms) {
      if (term.reg !== undefined) {
        if (term.scale === 1 && base === undefined) base = term.reg;
        else if (index === undefined && [1, 2, 4, 8].includes(term.scale!)) {
          index = term.reg;
          scale = term.scale!;
        } else if (term.scale === 1 && index === undefined) {
          index = term.reg;
        } else {
          throw new AsmError('unsupported addressing mode', location[0], location[1]);
        }
      } else if (term.symbol !== undefined) {
        value += term.sign * resolve(term.symbol, fileIndex, location);
      } else {
        value += term.sign * term.value!;
      }
    }
    return { value: value | 0, base, index, scale };
  };

  const data = new Uint8Array(dataSize);
  const view = new DataView(data.buffer);
  for (const stmt of dataStmts) {
    let offset = stmt.offset;
    const location: [string, number] = [files[stmt.file].path, stmt.line];
    for (const item of stmt.items) {
      if (typeof item === 'string') {
        for (let i = 0; i < item.length; i++) data[offset + i] = item.charCodeAt(i) & 0xff;
        offset += alignUp(item.length, stmt.width);
        continue;
      }
      const { value } = fold(item, stmt.file, location);
      if (stmt.width === 4) view.setInt32(offset, value, true);
      else if (stmt.width === 2) view.setInt16(offset, value, true);
      else view.setInt8(offset, value);
      offset += stmt.width;
    }
  }

  const linked: LinkedInsn[] = insns.map((insn) => {
    const location: [string, number] = [files[insn.file].path, insn.line];
    return {
      mnemonic: insn.mnemonic,
      location: `${location[0]}:${location[1]}`,
      operands: insn.operands.map((op) => {
        if (op.kind === 'reg') return { kind: 'reg', size: op.size, reg: op.reg, high: op.high };
        const folded = fold(op.terms!, insn.file, location);
        return { kind: op.kind, size: op.size, ...folded };
      }),
    };
  });

  const entry = globalTable.get(entrySymbol);
  if (!entry || entry.def.kind !== 'code') {
    throw new AsmError(`entry point ${entrySymbol} is not defined`, files[0]?.path ?? '?', 1);
  }

  return {
    insns: linked,
    data,
    dataBase,
    dataSize: dataSize + alignUp(bssOffset, 16),
    entry: entry.def.index,
  };
}

/* -------------------------------------------------------------------------- */
/* Execution                                                                   */
/* -------------------------------------------------------------------------- */

class ExitSignal {
  value: number;
  constructor(value: number) {
    this.value = value;
  }
}

class Fault {
  status: RunStatus;
  address?: number;
  constructor(status: RunStatus, address?: number) {
    this.status = status;
    this.address = address;
  }
}

const SIGNAL_EXIT: Partial<Record<RunStatus, number>> = {
  segfault: 128 + 11,
  fpe: 128 + 8,
  'step-limit': 128 + 9,
  'output-limit': 128 + 9,
  'out-of-memory': 128 + 9,
};

type Condition = () => boolean;

/** BigInt(32): the project targets ES2017, which has no BigInt literals. */
const BIG_32 = BigInt(32);

/** Runs a linked program to completion (or until a limit is hit). */
export function execute(program: Program, options: RunOptions = {}): RunResult {
  const maxSteps = options.maxSteps ?? 500_000_000;
  const maxOutput = options.maxOutputBytes ?? 1_000_000;
  const heapLimit = options.heapLimitBytes ?? 256 * 1024 * 1024;

  const R = new Int32Array(8);
  let ZF = false;
  let SF = false;
  let CF = false;
  let OF = false;
  let pc = program.entry;

  // Memory: [dataBase, dataBase + capacity) holds .data, .bss and the heap; the stack is separate.
  const dataLo = program.dataBase;
  let brk = alignUp(dataLo + program.dataSize, PAGE);
  let limit = brk; // readable/writable up to here (page-rounded brk)
  let heap = new Uint8Array(Math.max(alignUp(program.dataSize, PAGE) + 1024 * 1024, PAGE));
  heap.set(program.data);
  let hv = new DataView(heap.buffer);
  const stackLo = STACK_TOP - STACK_SIZE;
  const stack = new Uint8Array(STACK_SIZE);
  const sv = new DataView(stack.buffer);
  R[ESP] = STACK_TOP - 16;

  const segv = (address: number): never => {
    throw new Fault('segfault', address >>> 0);
  };

  const read32 = (a: number): number => {
    if (a >= stackLo && a <= STACK_TOP - 4) return sv.getInt32(a - stackLo, true);
    if (a >= dataLo && a + 4 <= limit) return hv.getInt32(a - dataLo, true);
    return segv(a);
  };
  const write32 = (a: number, v: number) => {
    if (a >= stackLo && a <= STACK_TOP - 4) sv.setInt32(a - stackLo, v, true);
    else if (a >= dataLo && a + 4 <= limit) hv.setInt32(a - dataLo, v, true);
    else segv(a);
  };
  const read16 = (a: number): number => {
    if (a >= stackLo && a <= STACK_TOP - 2) return sv.getUint16(a - stackLo, true);
    if (a >= dataLo && a + 2 <= limit) return hv.getUint16(a - dataLo, true);
    return segv(a);
  };
  const write16 = (a: number, v: number) => {
    if (a >= stackLo && a <= STACK_TOP - 2) sv.setUint16(a - stackLo, v, true);
    else if (a >= dataLo && a + 2 <= limit) hv.setUint16(a - dataLo, v, true);
    else segv(a);
  };
  const read8 = (a: number): number => {
    if (a >= stackLo && a < STACK_TOP) return stack[a - stackLo];
    if (a >= dataLo && a < limit) return heap[a - dataLo];
    return segv(a);
  };
  const write8 = (a: number, v: number) => {
    if (a >= stackLo && a < STACK_TOP) stack[a - stackLo] = v;
    else if (a >= dataLo && a < limit) heap[a - dataLo] = v;
    else segv(a);
  };

  const setBrk = (requested: number): number => {
    const target = requested >>> 0;
    if (target === 0 || target < dataLo + program.dataSize) return brk;
    if (target - dataLo > heapLimit) throw new Fault('out-of-memory');
    const newLimit = alignUp(target, PAGE);
    const needed = newLimit - dataLo;
    if (needed > heap.length) {
      const grown = new Uint8Array(Math.min(Math.max(heap.length * 2, needed), heapLimit + PAGE));
      grown.set(heap);
      heap = grown;
      hv = new DataView(heap.buffer);
    }
    if (newLimit > limit) heap.fill(0, limit - dataLo, newLimit - dataLo);
    brk = target;
    limit = Math.max(limit, newLimit);
    return brk;
  };

  // Output buffering.
  let pending: number[] = [];
  let written = 0;
  const flush = () => {
    if (pending.length && options.onOutput) options.onOutput(Uint8Array.from(pending));
    pending = [];
  };

  const syscall = () => {
    const number = R[0];
    if (number === 1) throw new ExitSignal(R[3]);
    if (number === 4) {
      const fd = R[3];
      const buffer = R[1] >>> 0;
      const length = R[2];
      if (fd !== 1 && fd !== 2) {
        R[0] = -9; // EBADF
        return;
      }
      for (let i = 0; i < length; i++) pending.push(read8((buffer + i) >>> 0));
      written += Math.max(0, length);
      if (written > maxOutput) throw new Fault('output-limit');
      R[0] = length;
      return;
    }
    if (number === 45) {
      R[0] = setBrk(R[3]) | 0;
      return;
    }
    if (number === 3) {
      R[0] = 0; // read: no stdin, report EOF
      return;
    }
    R[0] = -38; // ENOSYS
  };

  const codeIndex = (address: number): number => {
    const offset = (address >>> 0) - CODE_BASE;
    const index = offset / 4;
    if (offset < 0 || offset % 4 !== 0 || index >= program.insns.length) return -1;
    return index;
  };

  const conditions: Record<string, Condition> = {
    e: () => ZF,
    z: () => ZF,
    ne: () => !ZF,
    nz: () => !ZF,
    l: () => SF !== OF,
    nge: () => SF !== OF,
    ge: () => SF === OF,
    nl: () => SF === OF,
    le: () => ZF || SF !== OF,
    ng: () => ZF || SF !== OF,
    g: () => !ZF && SF === OF,
    nle: () => !ZF && SF === OF,
    b: () => CF,
    c: () => CF,
    nae: () => CF,
    ae: () => !CF,
    nb: () => !CF,
    nc: () => !CF,
    be: () => CF || ZF,
    na: () => CF || ZF,
    a: () => !CF && !ZF,
    nbe: () => !CF && !ZF,
    s: () => SF,
    ns: () => !SF,
    o: () => OF,
    no: () => !OF,
  };

  type Accessor = {
    get: () => number;
    set: (v: number) => void;
    size: Size;
    address?: () => number;
  };

  const compileOperand = (
    op: LinkedInsn['operands'][number],
    size: Size,
    fail: (m: string) => never
  ): Accessor => {
    if (op.kind === 'reg') {
      const r = op.reg!;
      if (op.size === 32) return { size, get: () => R[r], set: (v) => (R[r] = v) };
      if (op.size === 16) {
        return {
          size,
          get: () => R[r] & 0xffff,
          set: (v) => (R[r] = (R[r] & ~0xffff) | (v & 0xffff)),
        };
      }
      if (op.high) {
        return {
          size,
          get: () => (R[r] >> 8) & 0xff,
          set: (v) => (R[r] = (R[r] & ~0xff00) | ((v & 0xff) << 8)),
        };
      }
      return { size, get: () => R[r] & 0xff, set: (v) => (R[r] = (R[r] & ~0xff) | (v & 0xff)) };
    }
    if (op.kind === 'imm') {
      const value = op.value!;
      const masked = size === 32 ? value | 0 : value & (size === 16 ? 0xffff : 0xff);
      return { size, get: () => masked, set: () => fail('cannot write to an immediate') };
    }
    const disp = op.value!;
    const base = op.base;
    const index = op.index;
    const scale = op.scale ?? 1;
    const address =
      base !== undefined && index !== undefined
        ? () => (R[base] + R[index] * scale + disp) >>> 0
        : base !== undefined
          ? () => (R[base] + disp) >>> 0
          : index !== undefined
            ? () => (R[index] * scale + disp) >>> 0
            : () => disp >>> 0;
    if (size === 32) {
      return { size, address, get: () => read32(address()), set: (v) => write32(address(), v) };
    }
    if (size === 16) {
      return {
        size,
        address,
        get: () => read16(address()),
        set: (v) => write16(address(), v & 0xffff),
      };
    }
    return { size, address, get: () => read8(address()), set: (v) => write8(address(), v & 0xff) };
  };

  const compile = (insn: LinkedInsn): (() => void) => {
    const fail = (message: string): never => {
      throw new AsmError(
        message,
        insn.location.replace(/:\d+$/, ''),
        Number(insn.location.split(':').pop())
      );
    };
    const m = insn.mnemonic;
    const ops = insn.operands;
    const explicit = ops.find((op) => op.kind !== 'imm' && op.size)?.size;
    const size: Size = explicit ?? 32;
    const operand = (i: number, operandSize: Size = size) => {
      if (!ops[i]) fail(`${m}: missing operand ${i + 1}`);
      return compileOperand(ops[i], operandSize, fail);
    };
    const shift = 32 - size;
    const mask = size === 32 ? -1 : (1 << size) - 1;
    const store = (dst: Accessor, r: number) => dst.set(size === 32 ? r : (r >>> shift) & mask);
    const setLogicFlags = (r: number) => {
      ZF = r === 0;
      SF = r < 0;
      CF = false;
      OF = false;
    };

    const branchTarget = (i: number): (() => number) => {
      const op = ops[i];
      if (!op) fail(`${m}: missing target`);
      if (op.kind === 'imm') {
        const index = codeIndex(op.value!);
        const address = op.value! >>> 0;
        return () => (index >= 0 ? index : segv(address));
      }
      const target = compileOperand(op, 32, fail);
      return () => {
        const address = target.get();
        const index = codeIndex(address);
        return index >= 0 ? index : segv(address);
      };
    };

    const push = (v: number) => {
      const sp = (R[ESP] - 4) | 0;
      write32(sp >>> 0, v);
      R[ESP] = sp;
    };
    const pop = () => {
      const v = read32(R[ESP] >>> 0);
      R[ESP] = (R[ESP] + 4) | 0;
      return v;
    };

    if (m.startsWith('j') && m !== 'jmp' && conditions[m.slice(1)]) {
      const cond = conditions[m.slice(1)];
      const target = branchTarget(0);
      return () => {
        if (cond()) pc = target();
      };
    }
    if (m.startsWith('set') && conditions[m.slice(3)]) {
      const cond = conditions[m.slice(3)];
      const dst = operand(0, 8);
      return () => dst.set(cond() ? 1 : 0);
    }
    if (m.startsWith('cmov') && conditions[m.slice(4)]) {
      const cond = conditions[m.slice(4)];
      const dst = operand(0);
      const src = operand(1);
      return () => {
        if (cond()) dst.set(src.get());
      };
    }

    switch (m) {
      case 'mov': {
        const dst = operand(0);
        const src = operand(1);
        return () => dst.set(src.get());
      }
      case 'movzx':
      case 'movsx': {
        const srcSize = ops[1]?.size;
        if (srcSize !== 8 && srcSize !== 16) fail(`${m}: source size must be byte or word`);
        const dst = operand(0, ops[0].size ?? 32);
        const src = operand(1, srcSize as Size);
        if (m === 'movzx') return () => dst.set(src.get());
        const s = 32 - (srcSize as number);
        return () => dst.set((src.get() << s) >> s);
      }
      case 'lea': {
        const dst = operand(0, 32);
        if (ops[1]?.kind !== 'mem') fail('lea needs a memory operand');
        const address = compileOperand(ops[1], 32, fail).address!;
        return () => dst.set(address() | 0);
      }
      case 'push': {
        const src = operand(0, 32);
        return () => push(src.get());
      }
      case 'pop': {
        const dst = operand(0, 32);
        return () => dst.set(pop());
      }
      case 'xchg': {
        const a = operand(0);
        const b = operand(1);
        return () => {
          const t = a.get();
          a.set(b.get());
          b.set(t);
        };
      }
      case 'add':
      case 'sub':
      case 'cmp': {
        const dst = operand(0);
        const src = operand(1);
        const isAdd = m === 'add';
        const writes = m !== 'cmp';
        return () => {
          const a = dst.get() << shift;
          const b = src.get() << shift;
          const r = isAdd ? (a + b) | 0 : (a - b) | 0;
          ZF = r === 0;
          SF = r < 0;
          if (isAdd) {
            CF = (a >>> 0) + (b >>> 0) > 0xffffffff;
            OF = ((a ^ r) & (b ^ r)) < 0;
          } else {
            CF = a >>> 0 < b >>> 0;
            OF = ((a ^ b) & (a ^ r)) < 0;
          }
          if (writes) store(dst, r);
        };
      }
      case 'and':
      case 'or':
      case 'xor':
      case 'test': {
        const dst = operand(0);
        const src = operand(1);
        const writes = m !== 'test';
        const fn =
          m === 'or'
            ? (a: number, b: number) => a | b
            : m === 'xor'
              ? (a: number, b: number) => a ^ b
              : (a: number, b: number) => a & b;
        return () => {
          const r = fn(dst.get() << shift, src.get() << shift);
          setLogicFlags(r);
          if (writes) store(dst, r);
        };
      }
      case 'inc':
      case 'dec': {
        const dst = operand(0);
        const delta = m === 'inc' ? 1 << shift : -(1 << shift);
        return () => {
          const a = dst.get() << shift;
          const r = (a + delta) | 0;
          ZF = r === 0;
          SF = r < 0;
          OF = m === 'inc' ? ((a ^ r) & (delta ^ r)) < 0 : ((a ^ -delta) & (a ^ r)) < 0;
          store(dst, r);
        };
      }
      case 'neg': {
        const dst = operand(0);
        return () => {
          const a = dst.get() << shift;
          const r = -a | 0;
          CF = a !== 0;
          OF = a === -2147483648;
          ZF = r === 0;
          SF = r < 0;
          store(dst, r);
        };
      }
      case 'not': {
        const dst = operand(0);
        return () => store(dst, ~(dst.get() << shift));
      }
      case 'shl':
      case 'sal':
      case 'shr':
      case 'sar': {
        const dst = operand(0);
        const count = operand(1, 8);
        return () => {
          const n = count.get() & 31;
          if (n === 0) return;
          const a = dst.get() << shift;
          let r: number;
          if (m === 'shl' || m === 'sal') {
            r = a << n;
            CF = ((a >>> (32 - n)) & 1) === 1;
          } else if (m === 'shr') {
            r = (a >>> n) & ~((1 << shift) - 1);
            CF = ((a >>> Math.min(31, shift + n - 1)) & 1) === 1;
          } else {
            r = (a >> n) & ~((1 << shift) - 1);
            CF = ((a >> Math.min(31, shift + n - 1)) & 1) === 1;
          }
          r |= 0;
          ZF = r === 0;
          SF = r < 0;
          OF = n === 1 ? (m === 'shr' ? a < 0 : m === 'sar' ? false : r < 0 !== CF) : OF;
          store(dst, r);
        };
      }
      case 'imul': {
        if (size !== 32) fail('imul is only supported on 32-bit operands');
        if (ops.length === 1) {
          const src = operand(0);
          return () => {
            const product = BigInt(R[0]) * BigInt(src.get());
            R[0] = Number(BigInt.asIntN(32, product));
            R[2] = Number(BigInt.asIntN(32, product >> BIG_32));
            CF = OF = product !== BigInt(R[0]);
          };
        }
        const dst = operand(0);
        const a = ops.length === 3 ? operand(1) : dst;
        const b = ops.length === 3 ? operand(2) : operand(1);
        return () => {
          const x = a.get();
          const y = b.get();
          const r = Math.imul(x, y);
          CF = OF = r !== x * y;
          dst.set(r);
        };
      }
      case 'mul': {
        if (size !== 32) fail('mul is only supported on 32-bit operands');
        const src = operand(0);
        return () => {
          const product = BigInt(R[0] >>> 0) * BigInt(src.get() >>> 0);
          R[0] = Number(BigInt.asIntN(32, product));
          R[2] = Number(BigInt.asIntN(32, product >> BIG_32));
          CF = OF = R[2] !== 0;
        };
      }
      case 'idiv':
      case 'div': {
        if (size !== 32) fail(`${m} is only supported on 32-bit operands`);
        const src = operand(0);
        const signed = m === 'idiv';
        return () => {
          const divisor = src.get();
          if (divisor === 0) throw new Fault('fpe');
          if (signed && R[2] === R[0] >> 31) {
            const n = R[0];
            if (n === -2147483648 && divisor === -1) throw new Fault('fpe');
            R[0] = (n / divisor) | 0;
            R[2] = n % divisor | 0;
            return;
          }
          const high = BigInt(signed ? R[2] : R[2] >>> 0) << BIG_32;
          const dividend = signed
            ? BigInt.asIntN(64, high | BigInt(R[0] >>> 0))
            : high | BigInt(R[0] >>> 0);
          const d = signed ? BigInt(divisor) : BigInt(divisor >>> 0);
          const q = dividend / d;
          if (signed ? BigInt.asIntN(32, q) !== q : BigInt.asUintN(32, q) !== q) {
            throw new Fault('fpe');
          }
          R[0] = Number(BigInt.asIntN(32, q));
          R[2] = Number(BigInt.asIntN(32, dividend % d));
        };
      }
      case 'cdq':
        return () => (R[2] = R[0] >> 31);
      case 'cwde':
        return () => (R[0] = (R[0] << 16) >> 16);
      case 'call': {
        const target = branchTarget(0);
        return () => {
          const next = pc;
          const destination = target();
          push(CODE_BASE + next * 4);
          pc = destination;
        };
      }
      case 'jmp': {
        const target = branchTarget(0);
        return () => {
          pc = target();
        };
      }
      case 'ret': {
        const extra = ops[0]?.kind === 'imm' ? ops[0].value! : 0;
        return () => {
          const address = pop();
          R[ESP] = (R[ESP] + extra) | 0;
          const index = codeIndex(address);
          pc = index >= 0 ? index : segv(address);
        };
      }
      case 'leave':
        return () => {
          R[ESP] = R[5];
          R[5] = pop();
        };
      case 'nop':
        return () => undefined;
      case 'int': {
        const vector = ops[0]?.value;
        if (vector !== 0x80) return () => segv(0);
        return syscall;
      }
      case 'hlt':
        return () => segv(0);
      default:
        return fail(`unsupported instruction "${m}"`);
    }
  };

  const code = program.insns.map(compile);
  // Falling off the end of the code segment faults, like executing unmapped memory.
  code.push(() => segv(CODE_BASE + program.insns.length * 4));

  let steps = 0;
  const BATCH = 1 << 16;
  const finish = (result: Omit<RunResult, 'steps'>): RunResult => {
    flush();
    return { ...result, steps };
  };

  try {
    for (;;) {
      let n = 0;
      try {
        for (; n < BATCH; n++) code[pc++]();
      } finally {
        steps += n;
      }
      flush();
      if (steps >= maxSteps) {
        return finish({ status: 'step-limit', exitCode: SIGNAL_EXIT['step-limit']! });
      }
    }
  } catch (error) {
    if (error instanceof ExitSignal) {
      return finish({ status: 'exit', exitCode: error.value & 0xff, exitValue: error.value });
    }
    if (error instanceof Fault) {
      const insn = program.insns[pc - 1];
      return finish({
        status: error.status,
        exitCode: SIGNAL_EXIT[error.status] ?? 1,
        faultAddress: error.address,
        faultLocation: insn?.location,
      });
    }
    throw error;
  }
}

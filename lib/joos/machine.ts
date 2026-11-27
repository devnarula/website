/**
 * A 32-bit Linux VM running in the browser (v86), restored from the snapshot built by vm/build.sh.
 *
 * The guest has real nasm, ld and a busybox shell. This class talks to it over the serial console:
 * each command is sent as one line, and its completion is signalled by an escape sequence carrying
 * a per-command nonce, so program output can never fake the end of a command.
 */

import type { AsmFile } from './api';

/** The parts of the v86 API used here. The runtime is loaded unbundled from /joos-vm. */
interface V86Emulator {
  add_listener(event: string, listener: (value: never) => void): void;
  serial0_send(data: string): void;
  create_file(path: string, data: Uint8Array): Promise<void>;
  destroy(): Promise<void>;
}
type V86Constructor = new (options: Record<string, unknown>) => V86Emulator;

const BASE = '/joos-vm';
/** Must match vm/build-state.mjs: the snapshot was taken with this much guest RAM. */
const MEMORY = 128 * 1024 * 1024;
const ESC = '\x1b';
/** CSI sequences (colors, cursor moves) from guest tools such as busybox `ls`; the terminal is plain text. */
// eslint-disable-next-line no-control-regex
const CSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
// eslint-disable-next-line no-control-regex
const PARTIAL_CSI = /\x1b(\[[0-9;?]*[ -/]*)?$/;
const clean = (text: string) => text.replace(CSI, '');

export type BootProgress = (loadedBytes: number, totalBytes: number) => void;

interface Running {
  nonce: string;
  onOutput: (text: string) => void;
  resolve: (exitCode: number) => void;
}

export class JoosMachine {
  private emulator: V86Emulator;
  private decoder = new TextDecoder();
  private buffer = '';
  private running: Running | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private directory = 0;

  private constructor(emulator: V86Emulator) {
    this.emulator = emulator;
    emulator.add_listener('serial0-output-byte', (byte: number) => this.receive(byte));
  }

  static async boot(onProgress?: BootProgress): Promise<JoosMachine> {
    const { V86 } = (await import(/* webpackIgnore: true */ `${BASE}/libv86.mjs`)) as {
      V86: V86Constructor;
    };
    const emulator = new V86({
      wasm_path: `${BASE}/v86.wasm`,
      memory_size: MEMORY,
      vga_memory_size: 2 * 1024 * 1024,
      initial_state: { url: `${BASE}/state.bin.zst` },
      filesystem: {},
      autostart: true,
      disable_keyboard: true,
      disable_mouse: true,
      disable_speaker: true,
    });
    if (onProgress) {
      emulator.add_listener('download-progress', ((event: { loaded: number; total: number }) =>
        onProgress(event.loaded, event.total)) as (value: never) => void);
    }
    await new Promise<void>((resolve, reject) => {
      emulator.add_listener('emulator-ready', () => resolve());
      emulator.add_listener('download-error', () =>
        reject(new Error('could not download the VM image'))
      );
    });
    return new JoosMachine(emulator);
  }

  /**
   * Runs one shell command in the guest, streaming its output. Commands are serialized; the
   * promise resolves with the command's exit status (128 + signal if it was killed).
   */
  run(command: string, onOutput: (text: string) => void = () => {}): Promise<number> {
    const result = this.queue.then(
      () =>
        new Promise<number>((resolve) => {
          const nonce = Math.random().toString(36).slice(2, 10);
          this.running = { nonce, onOutput, resolve };
          this.emulator.serial0_send(`${command}; printf '\\033]joos;${nonce};%s\\007' $?\n`);
        })
    );
    this.queue = result.catch(() => undefined);
    return result;
  }

  /** Sends Ctrl+C to the guest terminal: SIGINT for the running program. */
  interrupt() {
    this.emulator.serial0_send('\x03');
  }

  /** Copies files into a fresh directory of the shared 9p folder; returns its guest path. */
  async writeFiles(files: AsmFile[]): Promise<string> {
    const directory = `/build${++this.directory}`;
    const folders = new Set(
      files.map((f) => f.path.split('/').slice(0, -1).join('/')).filter(Boolean)
    );
    await this.run(
      `mkdir -p ${[...folders].map((f) => `/mnt${directory}/${f}`).join(' ') || `/mnt${directory}`}`
    );
    const encoder = new TextEncoder();
    for (const file of files)
      await this.emulator.create_file(`${directory}/${file.path}`, encoder.encode(file.content));
    return `/mnt${directory}`;
  }

  destroy() {
    return this.emulator.destroy();
  }

  private receive(byte: number) {
    const running = this.running;
    // The serial line uses ONLCR (\n becomes \r\n); drop carriage returns.
    const text = this.decoder.decode(new Uint8Array([byte]), { stream: true }).replace(/\r/g, '');
    if (!running) return; // e.g. the guest's own ready banner
    this.buffer += text;

    const marker = `${ESC}]joos;${running.nonce};`;
    const start = this.buffer.indexOf(marker);
    if (start !== -1) {
      const end = this.buffer.indexOf('\x07', start);
      if (end === -1) return; // marker still arriving
      if (start > 0) running.onOutput(clean(this.buffer.slice(0, start)));
      const exitCode = Number(this.buffer.slice(start + marker.length, end));
      this.buffer = '';
      this.running = null;
      running.resolve(Number.isFinite(exitCode) ? exitCode : 1);
      return;
    }
    // Emit everything except a tail that could still turn out to be the start of the marker.
    const hold = this.buffer.lastIndexOf(ESC);
    const tail = hold === -1 ? '' : this.buffer.slice(hold);
    const emitUpTo =
      hold !== -1 && (marker.startsWith(tail) || PARTIAL_CSI.test(tail))
        ? hold
        : this.buffer.length;
    if (emitUpTo > 0) {
      running.onOutput(clean(this.buffer.slice(0, emitUpTo)));
      this.buffer = this.buffer.slice(emitUpTo);
    }
  }
}

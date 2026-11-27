// Boots the guest built by vm/build.sh in v86 (headless, in Node), waits until its command loop is
// ready, saves the machine state to public/joos-vm/state.bin.zst, then restores that snapshot in a
// fresh emulator and self-tests it so a broken image is never shipped.
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { V86 } from 'v86';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'vm/out');
const STATE = path.join(root, 'public/joos-vm/state.bin.zst');
const WASM = path.join(root, 'node_modules/v86/build/v86.wasm');
const BIOS = 'https://raw.githubusercontent.com/copy/v86/master/bios';
/** Must match lib/joos/machine.ts. The kernel loader puts the initrd at 64 MB. */
const MEMORY = 128 * 1024 * 1024;
// The guest signals command completion with an OSC escape sequence: ESC ] joos;<status> BEL.
// eslint-disable-next-line no-control-regex
const MARKER = /\x1b\]joos;([^\x07]*)\x07/;

const arrayBuffer = (bytes) =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const download = async (name) =>
  arrayBuffer(new Uint8Array(await (await fetch(`${BIOS}/${name}`)).arrayBuffer()));

function start(options) {
  const vm = new V86({
    wasm_path: WASM,
    memory_size: MEMORY,
    vga_memory_size: 2 * 1024 * 1024,
    filesystem: {},
    autostart: true,
    disable_keyboard: true,
    disable_mouse: true,
    disable_speaker: true,
    ...options,
  });
  let text = '';
  let waiter = null;
  vm.add_listener('serial0-output-byte', (byte) => {
    text += String.fromCharCode(byte);
    const match = MARKER.exec(text);
    if (match && waiter) {
      const output = text.slice(0, match.index);
      text = text.slice(match.index + match[0].length);
      const resolve = waiter;
      waiter = null;
      resolve({ marker: match[1], output: output.replace(/\r/g, '') });
    }
  });
  const next = (ms) =>
    new Promise((resolve, reject) => {
      waiter = resolve;
      setTimeout(
        () => reject(new Error(`timed out; serial: ${JSON.stringify(text.slice(-400))}`)),
        ms
      );
    });
  const run = (line) => {
    const result = next(60_000);
    vm.serial0_send(`${line}; printf '\\033]joos;exit=%s\\007' $?\n`);
    return result;
  };
  return { vm, next, run };
}

const booting = start({
  bios: { buffer: await download('seabios.bin') },
  vga_bios: { buffer: await download('vgabios.bin') },
  bzimage: { buffer: arrayBuffer(fs.readFileSync(path.join(OUT, 'bzImage'))) },
  initrd: { buffer: arrayBuffer(fs.readFileSync(path.join(OUT, 'initrd.gz'))) },
  cmdline: 'console=ttyS0 quiet loglevel=3',
});
const ready = await booting.next(180_000);
if (ready.marker !== 'ready') throw new Error(`unexpected first marker: ${ready.marker}`);
const state = await booting.vm.save_state();
await booting.vm.destroy();

const compressed = zlib.zstdCompressSync(Buffer.from(state), {
  params: { [zlib.constants.ZSTD_c_compressionLevel]: 19 },
});
fs.mkdirSync(path.dirname(STATE), { recursive: true });
fs.writeFileSync(STATE, compressed);
console.log(
  `saved ${path.relative(root, STATE)}: ${(compressed.length / 1e6).toFixed(1)} MB (raw ${(state.byteLength / 1e6).toFixed(1)} MB)`
);

// Self-test the snapshot exactly as the browser will use it: no BIOS, no kernel, just the state.
const restored = start({ initial_state: { buffer: state } });
await new Promise((resolve) => restored.vm.add_listener('emulator-ready', resolve));
const versions = await restored.run('uname -sr && nasm -v && ld -v');
const encoder = new TextEncoder();
await restored.run('mkdir -p /mnt/selftest/output');
await restored.vm.create_file(
  '/selftest/output/main.s',
  encoder.encode('section .text\nglobal _start\n_start:\n  mov eax, 1\n  mov ebx, 7\n  int 0x80\n')
);
await restored.vm.create_file('/selftest/runtime.s', encoder.encode('section .text\n'));
const build = await restored.run('joos-build /mnt/selftest');
const program = await restored.run('cd /tmp/build && ./main');
await restored.vm.destroy();

console.log(versions.output.trim());
if (versions.marker !== 'exit=0' || build.marker !== 'exit=0' || program.marker !== 'exit=7') {
  throw new Error(`self-test failed: ${JSON.stringify({ versions, build, program })}`);
}
console.log('self-test passed: snapshot boots, assembles, links and runs a program (exit 7)');
process.exit(0);

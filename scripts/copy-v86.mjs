// Copies the v86 emulator runtime into public/joos-vm/ so the browser can load it unbundled
// (libv86.mjs contains Node-only branches that the Next.js bundler cannot resolve).
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const source = path.join(process.cwd(), 'node_modules/v86/build');
const target = path.join(process.cwd(), 'public/joos-vm');
fs.mkdirSync(target, { recursive: true });
for (const file of ['libv86.mjs', 'v86.wasm']) {
  fs.copyFileSync(path.join(source, file), path.join(target, file));
}

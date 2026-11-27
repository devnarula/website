# joos VM

The Java compiler page (`/projects/java-compiler`) runs programs in a small 32-bit Linux VM
inside the visitor's browser. `joosc` compiles on the server (`app/api/java-compiler`); the
generated assembly is then assembled with the real `nasm`, linked with the real `ld` and executed
by a real Linux kernel, all inside [v86](https://github.com/copy/v86), an x86 PC emulator compiled
to WebAssembly. Nothing a visitor runs touches the server.

The browser never boots the guest. It restores `public/joos-vm/state.bin.zst`, a snapshot of the
machine taken right after boot (about 4 MB, restored in well under a second).

## How the guest works

| File                     | Role                                                                                                                                                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `image/init`             | PID 1: mounts `proc`, `sys`, `devtmpfs`, `tmpfs` and the v86 9p share (`host9p` on `/mnt`), turns off serial echo, then starts `joos-shell` as the session leader on `ttyS0`.                                                          |
| `image/joos-shell`       | Reads one command per line from the serial console and runs it. It traps `SIGINT` with a no-op, so Ctrl+C (`\x03` on the serial line) kills the running program but not the loop.                                                      |
| `image/joos-build`       | `joos-build DIR` assembles `DIR/output/*.s` and `DIR/runtime.s` with `nasm -O1 -f elf` and links `/tmp/build/main` with `ld -m elf_i386`. Objects are cached by SHA-1 of the source, so unchanged files skip `nasm` on the next build. |
| `image/kernel.config.sh` | Options added to `make ARCH=i386 tinyconfig`: serial console, initramfs, ELF, tmpfs, and virtio-PCI + 9p for the shared folder.                                                                                                        |

The page (`lib/joos/machine.ts`) writes files into the 9p share, sends commands over the serial
port, and detects completion from an escape sequence the shell prints after each command:
`ESC ] joos;<nonce>;<exit status> BEL`. The nonce is random per command, so program output can't
fake the end of a command.

## Rebuilding

```sh
npm install
./vm/build.sh
```

Requires Docker and Node 22+. The script builds the guest from source (`image/Dockerfile`), boots
it headlessly in v86 under Node, saves `public/joos-vm/state.bin.zst`, and then self-tests the
snapshot by restoring it and building and running a program. Rebuild after changing anything in
`image/` or upgrading the `v86` package. Guest RAM (128 MB) is fixed by the snapshot and must match
`MEMORY` in `lib/joos/machine.ts`; v86 loads the initrd at 64 MB, so the guest needs more than that.

`scripts/copy-v86.mjs` (run by `predev`/`prebuild`) copies the v86 runtime (`libv86.mjs`,
`v86.wasm`) from `node_modules` into `public/joos-vm/`. The page loads it unbundled because
`libv86.mjs` contains Node-only branches that the Next.js bundler can't resolve.

## What's in the snapshot, and where its source is

The snapshot contains the following programs, built from these exact upstream releases by the
recipe in this directory:

| Component                         | Version                                    | License      | Source                                                                               |
| --------------------------------- | ------------------------------------------ | ------------ | ------------------------------------------------------------------------------------ |
| Linux kernel                      | 6.6.163                                    | GPL-2.0      | https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-6.6.163.tar.xz                    |
| BusyBox (Alpine `busybox-static`) | 1.36.1-r31, Alpine 3.20 (i386), musl 1.2.5 | GPL-2.0      | https://busybox.net/downloads/busybox-1.36.1.tar.bz2, Alpine `aports` `main/busybox` |
| NASM                              | 2.16.03                                    | BSD-2-Clause | https://www.nasm.us/pub/nasm/releasebuilds/2.16.03/nasm-2.16.03.tar.xz               |
| GNU Binutils (`ld`)               | 2.43                                       | GPL-3.0      | https://ftp.gnu.org/gnu/binutils/binutils-2.43.tar.xz                                |

The emulator itself is [v86](https://github.com/copy/v86) 0.5.473 (BSD-2-Clause), installed from
npm. SeaBIOS (LGPL-3.0), from the v86 repository's `bios/` folder, is only used while generating
the snapshot; the browser restores the snapshot without it.

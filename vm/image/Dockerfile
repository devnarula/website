# Guest userland: static i386 nasm, ld and busybox.
# Built from a locally tagged i386 Alpine image (see vm/build.sh) so Docker cannot reuse amd64 layers.
FROM joos-alpine-i386:3.20 AS tools
RUN apk add --no-cache build-base curl xz texinfo bison flex zlib-dev zlib-static linux-headers busybox-static >/dev/null
WORKDIR /src
RUN curl -sSL https://www.nasm.us/pub/nasm/releasebuilds/2.16.03/nasm-2.16.03.tar.xz | tar -xJ \
 && cd nasm-2.16.03 && ./configure -q LDFLAGS=-static >/dev/null && make -s -j"$(nproc)" nasm >/dev/null 2>&1 \
 && strip nasm && mkdir -p /out && cp nasm /out/
RUN curl -sSL https://ftp.gnu.org/gnu/binutils/binutils-2.43.tar.xz | tar -xJ \
 && cd binutils-2.43 && ./configure -q --disable-nls --disable-gdb --disable-gprofng --disable-werror \
      --disable-plugins --disable-shared --enable-static --without-zstd >/dev/null \
 && make -s -j"$(nproc)" configure-host >/dev/null 2>&1 \
 && make -s -j"$(nproc)" all-ld LDFLAGS=-all-static >/dev/null 2>&1 \
 && strip ld/ld-new && cp ld/ld-new /out/ld && cp /bin/busybox.static /out/busybox

# Kernel + initramfs.
FROM public.ecr.aws/docker/library/alpine:3.20 AS kernel
RUN apk add --no-cache build-base bc bison flex elfutils-dev openssl-dev perl linux-headers curl xz cpio gzip diffutils findutils bash >/dev/null
WORKDIR /src
RUN curl -sSL https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-6.6.163.tar.xz | tar -xJ
WORKDIR /src/linux-6.6.163
COPY kernel.config.sh /src/
RUN make -s ARCH=i386 tinyconfig && sh /src/kernel.config.sh && make -s ARCH=i386 olddefconfig \
 && make -s ARCH=i386 -j"$(nproc)" bzImage && mkdir -p /out && cp arch/x86/boot/bzImage /out/ && cp .config /out/kernel.config
COPY --from=tools /out/ /rootfs/bin/
COPY init /rootfs/init
COPY joos-shell joos-build /rootfs/bin/
RUN chmod 755 /rootfs/init /rootfs/bin/* \
 && cd /rootfs && find . | cpio -o -H newc --quiet | gzip -9 > /out/initrd.gz

#!/usr/bin/env bash
# Rebuilds the joos VM from source and regenerates public/joos-vm/state.bin.zst.
#
#   1. Builds the guest (Linux kernel, busybox, nasm, ld) in Docker: vm/image/Dockerfile.
#   2. Boots it headlessly in v86 (Node) and saves the ready machine state: vm/build-state.mjs.
#
# Requirements: Docker, Node 22+, and `npm install` (for the v86 package).
set -euo pipefail
cd "$(dirname "$0")/.."

# Pull the i386 Alpine image explicitly; FROM --platform alone lets the legacy builder reuse amd64 layers.
docker pull -q --platform linux/386 public.ecr.aws/docker/library/alpine:3.20 >/dev/null
docker tag public.ecr.aws/docker/library/alpine:3.20 joos-alpine-i386:3.20
docker pull -q --platform linux/amd64 public.ecr.aws/docker/library/alpine:3.20 >/dev/null

docker build -t joos-vm-image vm/image
mkdir -p vm/out
docker run --rm -v "$PWD/vm/out:/dst" joos-vm-image \
  sh -c "cp /out/bzImage /out/initrd.gz /out/kernel.config /dst/ && chown $(id -u):$(id -g) /dst/*"

node vm/build-state.mjs

# Build on Debian 12 (glibc 2.36) even when the host distribution is newer.
FROM debian:bookworm-slim
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    build-essential pkg-config libdbus-1-dev libgtk-3-dev libwebkit2gtk-4.1-dev \
    ca-certificates python3 librsvg2-bin desktop-file-utils appstream flatpak ostree squashfs-tools \
    && rm -rf /var/lib/apt/lists/*

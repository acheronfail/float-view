# Executed by package.sh inside the offline Debian container.
set -euo pipefail
cargo build --offline --locked --release -j 5 -p float-view-linux --features desktop
python3 /src/backends/linux/stage.py "$@"
cd /work
mkdir out
base="out/FloatView-$1-linux-x86_64"
id=fail.acheron.floatview

flatpak build-finish stage/flatpak
# Only the build-time icon validator runs without nested bubblewrap in Docker.
flatpak build-export --disable-sandbox repo stage/flatpak stable
flatpak build-bundle --runtime-repo=https://dl.flathub.org/repo/flathub.flatpakrepo \
    repo "$base.flatpak" "$id" stable
ostree init --repo=imported --mode=archive
flatpak build-import-bundle imported "$base.flatpak"
ostree fsck --repo=imported
ostree checkout --repo=imported --user-mode "app/$id/x86_64/stable" installed
cmp stage/flatpak/files/bin/float-view installed/files/bin/float-view
test -s "installed/export/share/icons/hicolor/256x256/apps/$id.png"
desktop-file-validate "installed/export/share/applications/$id.desktop"

mksquashfs stage/AppDir filesystem -comp zstd -processors 4 -noappend -no-progress
cat runtime filesystem > "$base.AppImage"
chmod +x "$base.AppImage"
"$base.AppImage" --appimage-extract >/dev/null
cmp stage/flatpak/files/bin/float-view squashfs-root/usr/bin/float-view
test -x squashfs-root/AppRun
test -s squashfs-root/.DirIcon
desktop-file-validate "squashfs-root/$id.desktop"
LD_LIBRARY_PATH=/work/squashfs-root/usr/lib ldd squashfs-root/usr/bin/float-view > linked
grep -F 'libwebkit2gtk-4.1.so.0 => /work/squashfs-root/usr/lib/' linked
if grep 'not found' linked; then exit 1; fi

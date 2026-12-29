"""Stage identical Linux release files and collect AppImage dependencies on Debian 12."""
from datetime import date
from pathlib import Path
import re
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ID = 'fail.acheron.floatview'
WORK = Path('/work')
VERSION, MARKETING, BUILD, RELEASE_DATE = sys.argv[1:]
date.fromisoformat(RELEASE_DATE)


def check(*args):
    subprocess.run(args, check=True)


def copy(source, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, dest)


def common(prefix):
    binary = WORK / 'target/release/float-view-linux'
    executable = prefix / 'bin/float-view'
    copy(binary, executable)
    check('strip', '--strip-unneeded', executable)
    html = (ROOT / 'frontend/build/index.html').read_bytes()
    data = executable.read_bytes()
    if not html or VERSION.encode() not in html or html not in data or b'FLOAT_VIEW_LINUX_TEST' in data:
        raise RuntimeError('Expected the prepared frontend and a production-only desktop host')
    share = prefix / 'share'
    desktop = f'{ID}.desktop'
    check('desktop-file-validate', HERE / desktop)
    copy(HERE / desktop, share / 'applications' / desktop)
    for size in (32, 48, 64, 128, 256, 512):
        target = share / f'icons/hicolor/{size}x{size}/apps/{ID}.png'
        target.parent.mkdir(parents=True)
        check('rsvg-convert', '-w', str(size), '-h', str(size), ROOT / 'tools/icon/icon.svg', '-o', target)
    xml = f'{ID}.metainfo.xml'
    target = share / 'metainfo' / xml
    target.parent.mkdir()
    content = (HERE / xml).read_text().replace('@DATE@', RELEASE_DATE).replace('@VERSION@', VERSION[1:])
    target.write_text(content.replace('@CHANNEL@', 'development' if '-' in VERSION else 'stable'))
    check('appstreamcli', 'validate', '--no-net', target)
    for name in ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.txt']:
        copy(ROOT / name, share / 'licenses/float-view' / name)
    (share / 'float-view').mkdir()
    (share / 'float-view/version').write_text(f'{VERSION}\n{MARKETING}\n{BUILD}\n')


# Use the desktop's C runtime, drivers and GLib stack. A bundled older GIO
# breaks newer input methods and WebKit's host xdg-dbus-proxy process.
SYSTEM = re.compile(
    r'^(?:ld-linux|lib(?:c|pthread|resolv|dl|rt|m|gcc_s|stdc\+\+|drm|gbm|EGL|GL|GLX|'
    r'GLdispatch|wayland-[a-z]+|udev|vulkan|g(?:lib|io|object|module|thread)-2\.0|'
    r'gdk_pixbuf-2\.0|mount|blkid|selinux|pcre2-8|ffi|z|zstd|systemd|dbus-1|cap|lzma|lz4|expat)\.so\.)'
)


def appimage(directory):
    prefix = directory / 'usr'
    share = prefix / 'share'
    lib = prefix / 'lib'
    copy(HERE / 'AppRun', directory / 'AppRun')
    copy(HERE / f'{ID}.desktop', directory / f'{ID}.desktop')
    copy(share / f'icons/hicolor/256x256/apps/{ID}.png', directory / f'{ID}.png')
    (directory / '.DirIcon').symlink_to(f'{ID}.png')
    notices = share / 'licenses'
    copy(HERE / 'AppImage-LICENSE', notices / 'AppImage-LICENSE')
    engine = Path('/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1')
    executables = [prefix / 'bin/float-view']
    sources = {}
    for helper in [*engine.glob('WebKit*Process'), *engine.glob('injected-bundle/*.so')]:
        executables.append(helper)
        sources[prefix / helper.relative_to('/usr')] = helper
    for name in ('WebKitNetworkProcess', 'WebKitWebProcess'):
        if engine / name not in executables:
            raise RuntimeError(f'Missing WebKit helper {name}')
    for binary in executables:
        listing = subprocess.check_output(['ldd', binary], text=True)
        if 'not found' in listing:
            raise RuntimeError(listing)
        for name, path in re.findall(r'^\s*(\S+) => (/\S+) ', listing, re.MULTILINE):
            if not SYSTEM.match(name):
                sources[lib / name] = Path(path)
    # Debian records both /lib and /usr/lib paths on merged-/usr installations.
    owners = {}
    for listing in Path('/var/lib/dpkg/info').glob('*.list'):
        for path in listing.read_text().splitlines():
            if '.so' in path or 'WebKit' in path:
                owners[Path(path).resolve()] = listing.stem.split(':')[0]
    packages = set()
    for target, source in sources.items():
        copy(source, target)
        packages.add(owners[source.resolve()])
    for package in sorted(packages):
        copy(Path('/usr/share/doc') / package / 'copyright', notices / package / 'copyright')
    with (notices / 'packages.txt').open('w') as inventory:
        subprocess.run([
            'dpkg-query', '-W', '-f=${Package} ${Version} ${source:Package} ${source:Version}\\n',
            *sorted(packages),
        ], stdout=inventory, check=True)
    shutil.copytree('/usr/share/common-licenses', share / 'common-licenses')
    # Debian release builds ignore WEBKIT_EXEC_PATH. Keep the ELF string
    # exactly the same length, relative to the read-only root set by AppRun.
    webkit = lib / 'libwebkit2gtk-4.1.so.0'
    old = bytes(engine)
    new = b'usr/' + old.removeprefix(b'/usr')
    data = webkit.read_bytes()
    if old not in data or len(old) != len(new):
        raise RuntimeError('Unexpected WebKit helper path')
    webkit.write_bytes(data.replace(old, new))


if __name__ == '__main__':
    root = WORK / 'stage'
    flatpak = root / 'flatpak'
    common(flatpak / 'files')
    copy(HERE / 'flatpak.metadata', flatpak / 'metadata')
    shutil.copytree(flatpak / 'files', root / 'AppDir/usr')
    appimage(root / 'AppDir')

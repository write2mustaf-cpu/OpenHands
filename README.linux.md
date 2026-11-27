# Linux desktop app

The Linux desktop build is produced by electron-builder from the same React
bundle as the web and desktop builds. It bundles Node.js and uv, so a separate
Node.js installation is not needed to start the app.

## Download

Download either package from the
[latest release](https://github.com/write2mustaf-cpu/OpenHands/releases/latest):

- `OpenHands-Agent-Canvas-<version>-x64.AppImage` — portable executable for
  most modern distributions.
- `OpenHands-Agent-Canvas-<version>-amd64.deb` — Debian and Ubuntu package.

## AppImage

```bash
chmod +x OpenHands-Agent-Canvas-1.47.1-x64.AppImage
./OpenHands-Agent-Canvas-1.47.1-x64.AppImage
```

The AppImage needs FUSE 2. On distributions that only provide FUSE 3, either
install `libfuse2`/`libfuse2t64`, or run:

```bash
./OpenHands-Agent-Canvas-1.47.1-x64.AppImage --appimage-extract-and-run
```

## Debian and Ubuntu

```bash
sudo apt install ./OpenHands-Agent-Canvas-1.47.1-amd64.deb
```

Launch **OpenHands Agent Canvas** from the application menu, or run:

```bash
agent-canvas
```

Remove the package with:

```bash
sudo apt remove agent-canvas
```

The package is not signed by a distribution key. Installing a local `.deb`
with `apt` does not require a repository signature, but your distribution may
show an unverified-package warning.

## Local Agent Server

The desktop app starts its local Agent Server stack on first launch. To use a
remote server, configure its address in the app settings. Do not expose an
Agent Server directly to the public internet without authentication and TLS.

# iOS build

The iPhone app is a Capacitor wrapper around the same React bundle used by the
web and desktop builds. The native project lives in `ios/App`.

## Download an IPA

Download `OpenHands-Agent-Canvas-<version>-unsigned.ipa` from the
[latest release](https://github.com/write2mustaf-cpu/OpenHands/releases/latest).

The IPA is **unsigned**. It cannot be installed from the App Store or
TestFlight. Sideload it with a tool that signs it with your own Apple ID, such
as AltStore or Sideloadly. A free Apple developer account can sign a build for
a limited number of devices and days; an Apple Developer Program membership is
required for longer-lived or wider distribution.

## Build from source

Requirements: macOS with Xcode 16 or newer, CocoaPods, Node.js 24, and npm.

```bash
npm ci
npm run build:app
npx cap sync ios
cd ios/App
pod install
open App.xcworkspace
```

In Xcode, select the `App` target, choose your signing team, and run on an iOS
device or simulator. The app targets iOS 14 and arm64 devices.

## Local Agent Server

The iOS app can connect to an Agent Server over your LAN. The generated
`Info.plist` allows local-network HTTP access for development. Enter the
server address in the app settings, for example:

```text
http://192.168.1.20:8001
```

Do not expose an Agent Server directly to the public internet without
authentication and TLS. A hosted deployment should use HTTPS and a properly
configured reverse proxy.

## CI build

The `iOS` workflow in `.github/workflows/ios.yml` runs on a macOS runner and
produces an unsigned IPA artifact. It is a build artifact, not a signed App
Store package.

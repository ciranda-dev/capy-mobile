<p align="center">
  <img src="assets/brand/capy-logo-gradient.svg" alt="" width="96" height="96">
</p>

<h1 align="center">Capy for iPhone and Android</h1>

<p align="center"><b>English</b> · <a href="README.zh-CN.md">简体中文</a></p>

<p align="center">Peer-to-peer meeting rooms on your phone, with your calls' notes and transcripts made on the phone itself.</p>

<p align="center">
  <img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-blue">
  <img alt="Status: beta" src="https://img.shields.io/badge/status-beta-orange">
  <img alt="iPhone and Android" src="https://img.shields.io/badge/iPhone%20%C2%B7%20Android-lightgrey">
</p>

<p align="center">
  <img src=".github/readme/hero.png" alt="A video call in Capy: three people on the stage, the live transcript beside them, and Decision and Task in the call bar" width="820">
</p>

## Why Capy

- **Rooms built around calls.** Voice and video calls for standups, 1:1s, interviews and retros, scheduled in the room or started at once.
- **Notes made on your device.** A transcript by speaker, the minutes, decisions and action items, written on your phone with [QVAC](https://github.com/tetherto/qvac), never by a cloud service.
- **Decide together.** Polls in the room, where everyone sees who voted for what; find a time for a meeting, each person marking the proposed times Yes, If needed or No; and approve a call's minutes, a signed approval of exactly the words the room keeps.
- **Huddles and Q&A.** A huddle rings nobody; in a call, people vote the questions they want answered up.
- **Calls that follow you.** Picture in picture when you leave the app, hold to talk, and audio-only calls.
- **Clear sound.** Noise suppression on the phone.
- **Status and contacts.** An emoji and a line of text, "In a meeting" during a call, and contacts you message once they accept.
- **Your Apple Watch.** Add it from the phone with one tap.
- **Your rooms and your company's.** With Capy Enterprise, your organization's rooms sit next to your own.
- **Secure rooms.** For 2 to 16 people: they keep nothing but their chat and are erased when the call ends.
- **Peer to peer.** Rooms, messages and files go straight between the people in them, end-to-end encrypted.
- **No accounts, no servers that can read them.** You sign in with 24 words, kept only on your phone.
- **Your language.** English, Português, Español, العربية, 简体中文, Français, Italiano, Deutsch, Nederlands, Polski, Русский, Українська, Türkçe, 日本語, 한국어 and हिन्दी.

## Platforms

| System                      | Where                                                                      | Version | Status     |
| --------------------------- | -------------------------------------------------------------------------- | ------- | ---------- |
| iPhone, iOS 16.4 or later   | [App Store](https://apps.apple.com/app/capy-private-meetings/id6826570196) | 0.1.4   | Beta       |
| Android 10 or later (arm64) | A private beta on Google Play                                              | 0.1.4   | Test build |

Add your Apple Watch from the phone (or from the Mac); it then works on its own, with no iPhone nearby.

For an invite to the Android beta, write to hello@ciranda.dev. Capy for macOS, Windows and Linux is [capy](https://github.com/ciranda-dev/capy).

## Install

Install Capy from the [App Store](https://apps.apple.com/app/capy-private-meetings/id6826570196) on iPhone, or from Google Play once you have an invite on Android. [capy.ciranda.dev/downloads](https://capy.ciranda.dev/downloads) has both, and every version is in the [releases](https://github.com/ciranda-dev/capy-mobile/releases).

The stores update the app, and Capy updates its JavaScript over the peer-to-peer network between store versions. To build it yourself, see [Build from source](#build-from-source).

## How it fits

| Repository                                                              | What it is                                                                                          |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [capy](https://github.com/ciranda-dev/capy)                             | The desktop app for macOS, Windows and Linux (Electron)                                             |
| **capy-mobile** (this one)                                              | The phone app for iPhone and Android (Expo, React Native)                                           |
| [capy-watch](https://github.com/ciranda-dev/capy-watch)                 | The Apple Watch app, on Bare                                                                        |
| [capy-worker](https://github.com/ciranda-dev/capy-worker)               | The Pear-end every app runs: rooms, calls, files, devices and the on-device AI                      |
| [capy-watch-gateway](https://github.com/ciranda-dev/capy-watch-gateway) | The relay that carries a watch to the peer-to-peer network over HTTP, without custody               |
| [capy-kit](https://github.com/ciranda-dev/capy-kit)                     | A company's own servers for Capy: blind relay, blind peer, bootstrap nodes, watch and push gateways |

Capy Enterprise (organizations, roles, seats and licenses for a company) is a commercial extension of capy-worker, made by Ciranda: [capy.ciranda.dev/enterprise](https://capy.ciranda.dev/enterprise).

## Build from source

```sh
npm install
npm run bundle:bare    # the room worker; bundle:qvac, bundle:media and bundle:pdf for the other worklets
npm run ios            # or: npm run android
npm test
```

You need Node.js with npm, and Xcode for iOS or the Android SDK for Android. [CONTRIBUTING.md](CONTRIBUTING.md) has the rest, and [STRUCTURE.md](STRUCTURE.md) says where the code lives.

## Project

|                                                                                        |                                            |
| -------------------------------------------------------------------------------------- | ------------------------------------------ |
| [Changelog](https://capy.ciranda.dev/changelog)                                        | What changed in each version               |
| [CONTRIBUTING.md](CONTRIBUTING.md)                                                     | How to build, test and send a pull request |
| [STRUCTURE.md](STRUCTURE.md)                                                           | Where the code lives                       |
| [SECURITY.md](SECURITY.md)                                                             | How to report a vulnerability, privately   |
| [SUPPORT.md](SUPPORT.md)                                                               | Questions, bugs and feature requests       |
| [Code of Conduct](https://github.com/ciranda-dev/.github/blob/main/CODE_OF_CONDUCT.md) | How we treat each other                    |

Built by [Ciranda](https://ciranda.dev) on Holepunch's [Pear](https://pears.com) stack (Bare, Bare Kit, Hyperswarm, Autobase), with [Expo](https://expo.dev) and React Native.

<a href="https://github.com/tetherto/qvac"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/tetherto/qvac/refs/heads/main/docs/branding/qvac-badge-inline-green-dark.svg" /><img alt="Built with QVAC" src="https://raw.githubusercontent.com/tetherto/qvac/refs/heads/main/docs/branding/qvac-badge-inline-green-light.svg" /></picture></a>

## Help

For help or a question, write to support@ciranda.dev. In Capy, **Settings → Help & feedback** sends a report straight to the team. For a bug or an idea, open an [issue](https://github.com/ciranda-dev/capy-mobile/issues), or talk to us in the [beta group on Keet](https://keet.io/chat/#gfoorrxeerrmedak9prhmx8ft6s97xxczutaymcaxftrikgm88rnkp8zz86enxt3hhzbk8jwrox6j4aiccr5m3m6n3bcc88q6j475kq1nfw7fzewtzckujj6uxhc74j4kn4wzsfg6eoyhpwcdgtdrxs4wcor1yedwm74yuqa7ktxzenpy17kf67yjwzz4ya). For a security problem, see [SECURITY.md](SECURITY.md); for a privacy question, write to privacy@ciranda.dev; for Capy Enterprise, a license or a quote, write to hello@ciranda.dev.

## License

[AGPL-3.0-only](LICENSE). Third-party code keeps its own license ([`NOTICE`](NOTICE)), listed in the app under Settings → About → Open-source licenses. `npm run lgpl-sources` packs the source of the LGPL libraries inside the native addons (FFmpeg, GPAC, libexif, libheif, libde265), with how each was built. The Capy and Myna names and logos are Ciranda's ([TRADEMARKS.md](TRADEMARKS.md)): a fork must use its own. Contributions are accepted under the [CLA](CLA.md).

Capy Enterprise is available under a commercial license from Ciranda: https://capy.ciranda.dev/enterprise

<p align="center">
  <img src="assets/brand/capy-logo-gradient.svg" alt="" width="96" height="96">
</p>

<h1 align="center">适用于 iPhone 和 Android 的 Capy</h1>

<p align="center"><a href="README.md">English</a> · <b>简体中文</b></p>

<p align="center">手机上的点对点会议房间，通话的笔记和文字记录就在手机上生成。</p>

<p align="center">
  <img alt="许可证：AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-blue">
  <img alt="状态：测试版" src="https://img.shields.io/badge/status-beta-orange">
  <img alt="iPhone 和 Android" src="https://img.shields.io/badge/iPhone%20%C2%B7%20Android-lightgrey">
</p>

<p align="center">
  <img src=".github/readme/hero.png" alt="Capy 中的一场视频通话：主画面上有三个人，旁边是实时文字记录，通话栏里有“决定”和“任务”" width="820">
</p>

## 为什么选择 Capy

- **围绕通话打造的房间。** 为站会、一对一、面试和复盘提供语音和视频通话，可以在房间里预约，也可以立即开始。
- **笔记在你的设备上生成。** 按发言人区分的文字记录、会议纪要、决定和行动项，都由 [QVAC](https://github.com/tetherto/qvac) 在你的手机上写成，从不经由云服务。
- **一起做决定。** 在房间里发起投票，每个人都能看到谁投了什么；为会议找时间，每个人把提议的时间标为“可以”“必要时可以”或“不行”；还可以批准通话的会议纪要，即对房间所保存的原文逐字进行签名批准。
- **快聊和问答。** 快聊不会让任何人的设备响铃；通话中，大家可以为想得到解答的问题投票，让它排到前面。
- **通话随你走。** 离开应用时的画中画、按住说话，以及纯语音通话。
- **声音清晰。** 在手机上降噪。
- **状态和联系人。** 一个表情符号加一行文字，通话时显示“会议中”，联系人在对方接受后即可发消息。
- **你的 Apple Watch。** 在手机上轻点一下即可添加。
- **你的房间和公司的房间。** 使用 Capy Enterprise，你所在组织的房间就排在你自己的房间旁边。
- **安全房间。** 适用于 2 到 16 人：除聊天内容外什么都不保留，通话结束时即被抹除。
- **点对点。** 房间、消息和文件直接在其中的成员之间传输，端到端加密。
- **没有账号，也没有能读取内容的服务器。** 你用 24 个单词登录，它们只保存在你的手机上。
- **你的语言。** English、Português、Español、العربية、简体中文、Français、Italiano、Deutsch、Nederlands、Polski、Русский、Українська、Türkçe、日本語、한국어 和 हिन्दी。

## 支持的平台

| 系统                           | 获取方式                                                                   | 版本  | 状态     |
| ------------------------------ | -------------------------------------------------------------------------- | ----- | -------- |
| iPhone，iOS 16.4 或更高版本    | [App Store](https://apps.apple.com/app/capy-private-meetings/id6826570196) | 0.1.4 | 测试版   |
| Android 10 或更高版本（arm64） | Google Play 上的非公开测试版                                               | 0.1.4 | 测试构建 |

在手机上（或在 Mac 上）添加你的 Apple Watch；之后它即可独立运行，附近无需 iPhone。

如需 Android 测试版的邀请，请发邮件至 hello@ciranda.dev。适用于 macOS、Windows 和 Linux 的 Capy 是 [capy](https://github.com/ciranda-dev/capy)。

## 安装

在 iPhone 上从 [App Store](https://apps.apple.com/app/capy-private-meetings/id6826570196) 安装 Capy；在 Android 上，拿到邀请后从 Google Play 安装。[capy.ciranda.dev/downloads](https://capy.ciranda.dev/downloads) 上两者都有，所有版本都在 [releases](https://github.com/ciranda-dev/capy-mobile/releases) 中。

应用由应用商店更新；在两个商店版本之间，Capy 通过点对点网络更新其 JavaScript。如需自行构建，请参阅[从源代码构建](#从源代码构建)。

## 各仓库的分工

| 仓库                                                                    | 内容                                                                 |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------- |
| [capy](https://github.com/ciranda-dev/capy)                             | 适用于 macOS、Windows 和 Linux 的桌面应用（Electron）                |
| **capy-mobile**（本仓库）                                               | 适用于 iPhone 和 Android 的手机应用（Expo、React Native）            |
| [capy-watch](https://github.com/ciranda-dev/capy-watch)                 | 基于 Bare 的 Apple Watch 应用                                        |
| [capy-worker](https://github.com/ciranda-dev/capy-worker)               | 每个应用都运行的 Pear-end：房间、通话、文件、设备和设备端 AI         |
| [capy-watch-gateway](https://github.com/ciranda-dev/capy-watch-gateway) | 通过 HTTP 将手表接入点对点网络的中继，不做托管                       |
| [capy-kit](https://github.com/ciranda-dev/capy-kit)                     | 公司自有的 Capy 服务器：盲中继、盲节点、引导节点、手表网关和推送网关 |

Capy Enterprise（面向公司的组织、角色、席位和许可证）是 capy-worker 的商业扩展，由 Ciranda 开发：[capy.ciranda.dev/enterprise](https://capy.ciranda.dev/enterprise)。

## 从源代码构建

```sh
npm install
npm run bundle:bare    # the room worker; bundle:qvac, bundle:media and bundle:pdf for the other worklets
npm run ios            # or: npm run android
npm test
```

你需要 Node.js 和 npm，以及用于 iOS 的 Xcode 或用于 Android 的 Android SDK。其余内容见 [CONTRIBUTING.md](CONTRIBUTING.md)，代码的存放位置见 [STRUCTURE.md](STRUCTURE.md)。

## 项目

|                                                                                 |                              |
| ------------------------------------------------------------------------------- | ---------------------------- |
| [更新日志](https://capy.ciranda.dev/changelog)                                  | 每个版本的变化               |
| [CONTRIBUTING.md](CONTRIBUTING.md)                                              | 如何构建、测试和提交拉取请求 |
| [STRUCTURE.md](STRUCTURE.md)                                                    | 代码的存放位置               |
| [SECURITY.md](SECURITY.md)                                                      | 如何私下报告漏洞             |
| [SUPPORT.md](SUPPORT.md)                                                        | 问题咨询、错误报告和功能请求 |
| [行为准则](https://github.com/ciranda-dev/.github/blob/main/CODE_OF_CONDUCT.md) | 我们如何对待彼此             |

由 [Ciranda](https://ciranda.dev) 基于 Holepunch 的 [Pear](https://pears.com) 技术栈（Bare、Bare Kit、Hyperswarm、Autobase），使用 [Expo](https://expo.dev) 和 React Native 构建。

<a href="https://github.com/tetherto/qvac"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/tetherto/qvac/refs/heads/main/docs/branding/qvac-badge-inline-green-dark.svg" /><img alt="使用 QVAC 构建" src="https://raw.githubusercontent.com/tetherto/qvac/refs/heads/main/docs/branding/qvac-badge-inline-green-light.svg" /></picture></a>

## 帮助

如需帮助或有疑问，请发邮件至 support@ciranda.dev。在 Capy 中，**设置 → 帮助与反馈**可将报告直接发送给团队。如果发现错误或有想法，请提交 [issue](https://github.com/ciranda-dev/capy-mobile/issues)，或在 [Keet 上的测试版群组](https://keet.io/chat/#gfoorrxeerrmedak9prhmx8ft6s97xxczutaymcaxftrikgm88rnkp8zz86enxt3hhzbk8jwrox6j4aiccr5m3m6n3bcc88q6j475kq1nfw7fzewtzckujj6uxhc74j4kn4wzsfg6eoyhpwcdgtdrxs4wcor1yedwm74yuqa7ktxzenpy17kf67yjwzz4ya)里和我们交流。安全问题请参阅 [SECURITY.md](SECURITY.md)；隐私问题请发邮件至 privacy@ciranda.dev；有关 Capy Enterprise、许可证或报价，请发邮件至 hello@ciranda.dev。

## 许可证

[AGPL-3.0-only](LICENSE)。第三方代码保留其各自的许可证（[`NOTICE`](NOTICE)），在应用的“设置 → 关于 → 开源许可证”中列出。`npm run lgpl-sources` 会打包原生插件内各 LGPL 库（FFmpeg、GPAC、libexif、libheif、libde265）的源代码，并附上每个库的构建方式。Capy 和 Myna 的名称与徽标归 Ciranda 所有（[TRADEMARKS.md](TRADEMARKS.md)）：分叉项目必须使用自己的名称与徽标。贡献内容依据 [CLA](CLA.md) 接受。

Capy Enterprise 依据 Ciranda 的商业许可证提供：https://capy.ciranda.dev/enterprise

# Contributing to Ciranda projects

Thank you for helping. Bug reports, feature ideas, documentation fixes and pull requests are all welcome. Everyone taking part follows the [Code of Conduct](https://github.com/ciranda-dev/.github/blob/main/CODE_OF_CONDUCT.md).

## Report a bug or ask for a feature

Open an issue in the repository. Search the existing issues first. A bug report needs the version you use, your system, the steps to reproduce it and what you expected. Remove keys, tokens, names and addresses from any logs before you paste them.

Do not report a security problem in a public issue: see [SECURITY.md](SECURITY.md).

For a question or help, write to support@ciranda.dev.

## Send a pull request

1. Fork the repository and create a branch named `type/short-description`, for example `fix/handle-empty-input` or `docs/clarify-install`.
2. Keep the pull request small and about one thing. For a big change, open an issue first and agree on the approach before you write the code.
3. Make the repository's checks pass, and add or update a test when behavior changes.
4. Fill in the pull request template, if there is one.

## Commit messages

Commit messages and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org): `type(scope): description`, in English, imperative and lowercase, with no period at the end. Types: `feat`, `fix`, `docs`, `refactor`, `test`, `perf`, `ci`, `chore`. A breaking change uses `!` after the type (`feat!`) or a `BREAKING CHANGE:` footer.

Never commit key files, `.env` files, tokens, client secrets or recovery words.

## License and CLA

The projects are licensed under the [GNU Affero General Public License v3.0](https://www.gnu.org/licenses/agpl-3.0.html) (AGPL-3.0-only), as the `LICENSE` file of each repository says. You keep the copyright of your contribution, and you grant Ciranda the rights it needs to distribute it, under the AGPL-3.0 and under separate commercial terms. Read the [Contributor License Agreement](CLA.md). On your first pull request a bot asks you to sign it: reply with the comment

> I have read the CLA Document and I hereby sign the CLA

You sign once per repository. A pull request cannot be merged before the CLA is signed. For a question about the CLA, or a corporate agreement for contributions made for an employer, write to hello@ciranda.dev.

The names and logos are Ciranda's: see [TRADEMARKS.md](TRADEMARKS.md).

## Development

You need Node.js 22.13 or later (an even-numbered release) with npm. For iOS, Xcode 26.4 or later (iOS 16.4 or later on the device). For Android, the Android SDK and an arm64 phone or emulator (Android 10 or later). [STRUCTURE.md](STRUCTURE.md) says where the code lives.

```sh
npm install                  # also links the worklets' native addons (postinstall)
npm run bundle:bare          # the room worker, into src/worker.bundle.js
npm run bundle:qvac          # the AI worklet
npm run bundle:media         # the codecs worklet
npm run bundle:pdf           # the PDF worklet (Android arm64 only)
npm run ios                  # or: npm run android
npm run lint                 # lunte
npm run format               # prettier --write
npm test                     # prettier --check, lunte, scripts/check-backup.js and the unit tests, as CI runs them
```

The bundles are build artifacts that nothing rebuilds by itself. After a change to the worker, to its pinned version or to a package it uses, run the `bundle:` scripts again: a stale bundle fails silently, with the app booting and the screens looking normal. `npm run link:ios` and `npm run link:android` link the worklets' native addons again after such a change. Development builds always load JavaScript from Metro, so use `npm run production:ios` or `npm run production:android` to try a release build.

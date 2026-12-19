# Code signing policy

**Status:** Levlo Boost releases are not code-signed yet, so Windows may warn before running them.

Levlo Boost applied to the [SignPath Foundation](https://signpath.org/) open-source program in December 2026. The Foundation signs only for projects that are already widely known, so Levlo Boost will apply again once it has more users. If it's approved, Windows releases will use free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/), and signed files will show **SignPath Foundation** as the publisher.

## What gets signed

- Only Windows release files of Levlo Boost: the installer (`Levlo Boost Setup x.y.z.exe`), the portable app (`Levlo Boost x.y.z.exe`), and the app's own program and library files inside them.
- Only files built by the [Build Windows](.github/workflows/build-windows.yml) workflow in this repository, on GitHub-hosted runners, from a tagged commit of the public source code.
- Files built on a personal computer are never sent for signing.
- Third-party programs are not signed with this certificate.

## Team roles

| Role | Who |
| --- | --- |
| Committers and reviewers | [CPerdYong](https://github.com/CPerdYong) |
| Approvers (approve each signing request) | [CPerdYong](https://github.com/CPerdYong) |

All team members use multi-factor authentication on GitHub and SignPath.

## Release process (once signing is approved)

1. A version tag (`v0.6.0`, `v0.7.0`, …) is pushed to this repository.
2. The **Build Windows** workflow builds the app on a GitHub-hosted Windows runner and uploads the files.
3. A signing request is sent to SignPath. An approver checks that it comes from the expected tag and workflow run, then approves it.
4. The signed files are attached to the GitHub release.

## Privacy

Levlo Boost runs entirely on your PC. It has no accounts, analytics, ads or tracking, and doesn't collect or send personal data.

It uses the network for two things only. It downloads cover images for the Steam games in your library from Steam's image servers, and, while **Sort games into categories automatically** is on (Settings → Game sources), it looks up each game's genre on the Steam store. Both kinds of request contain only the game's Steam app ID or, for a game not installed through Steam, its name. Turning the setting off stops the store lookups. Your library, settings and playtime stay in `%APPDATA%\Levlo Boost` on your PC.

## Contact

Report a problem or a suspected misuse of the certificate in [Issues](https://github.com/CPerdYong/levlo-boost/issues).

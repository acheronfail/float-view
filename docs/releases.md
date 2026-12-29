# App releases

## Development builds on forks

Enable Actions on the fork, then push to `master` or run **Build apps** manually
on `master`. Use a commit without a stable or candidate tag. Download the
selected packages from the workflow run's **Artifacts** section within 14 days.
No distribution secrets are needed. Fork nightlies skip GitHub Releases and stores.

- Sign the unsigned iOS IPA with your sideloading tool.
- Android uses a runner-generated debug key. Different runs may require a fresh
  install. Export your data before uninstalling.
- The universal Mac app is ad hoc signed and lacks notarization.
- The Linux artifact contains both x86-64 packages.
- The Windows artifact contains the unsigned x64 installer and portable ZIP.

Without a reachable stable tag, fork nightlies use
`v0.0.0-nightly.<reachable commit count>.g<hash>`. Otherwise the usual nightly
version applies. Tagged builds still require release history and signing setup.

## Release history

Release commands, previews and upstream CI require a stable `vX.Y.Z` tag reachable from
the selected commit. Tagged builds need a lower stable version in that history.
If the base is missing, fetch the tags with `git fetch origin --tags` or use
`git fetch origin --unshallow --tags` for a shallow checkout. If no stable
ancestor exists after fetching, check the selected ref before retrying.

Stable and candidate commands list all numbered RC tags on the current history
newer than the latest stable ancestor, across all version targets. They then show
the proposed tag and source commit and ask for confirmation before creating or
pushing the tag. Enter `y` or `yes` to continue. Empty input, any other answer,
or end of input cancels the release.
Fetching and validation happen before the prompt. Preview commands do not prompt.

`just release preview` prints the next patch release's Markdown notes from the latest
local stable ancestor tag through `HEAD`, including changes already published in RCs. Pass a ref, such as `just release preview master`,
to inspect another commit. It uses the same note generator as publication, works offline
and on dirty or unpushed branches, and does not create tags or publish anything.
Only committed changes appear.

`just release` defaults to the last candidate in the version-sorted list, with
the `-rc.N` suffix removed. If the list is empty, it defaults to the next patch.
`just release patch` fetches tags and creates/pushes the next annotated stable
version on a clean `master` matching `origin/master`. Use `minor` or `major` to
reset lower version components. The greatest numeric stable ancestor is the
base, so `v1.2.3` advances to `v1.2.4`, `v1.3.0` or `v2.0.0` respectively.
You can also push an explicit `vX.Y.Z` tag on master history. Published stable
releases and their assets are retained on reruns; a failed draft can be resumed.
If a helper push fails, its local tag remains for inspection and an explicit
`git push origin <tag>` retry. Tagging does not modify app source or package manifests.

`just release candidate` fetches version tags and pushes the next annotated,
immutable candidate tag from clean `master` matching `origin/master`.
It targets the next patch by default. Pass `patch`, `minor` or `major` to choose
the bump from the latest stable ancestor. After `v1.2.3`, `just release candidate minor`
creates `v1.3.0-rc.1`, then `v1.3.0-rc.2` on the next invocation.
Candidate tags select Release packages and protected iOS signing/delivery. They
publish separate GitHub prereleases with the selected sideload downloads, without
replacing Latest or the rolling Nightly. Apple marketing versions omit `-rc.N`;
the shared native build number and source record identify the exact CI run/tag.
Use another candidate for source fixes; never move an existing candidate tag.
No candidate command invites testers or submits App Review.

## Skip individual platforms

Put `[skip ios]`, `[skip android]`, `[skip macos]`, `[skip linux]` or `[skip windows]` in the subject
or body of the commit you build or tag. Use the exact lowercase spelling. Markers apply to that
commit on master, on stable and candidate tags, and on manual runs. A marker skips
that platform's sideload package, store signing and store upload.

For an Android-only release, put `[skip ios] [skip macos] [skip linux] [skip windows]` in the release commit
message and cut the tag as usual. CI publishes the APK on the new GitHub Release
and retains the signed AAB when Play signing is enabled. A partial stable release
keeps the previous complete stable release marked Latest. If all five platforms
are skipped, CI publishes no release. To restore a platform in a later release,
tag a new commit whose message omits its marker.

## Build and publication behavior

Build apps queues whole runs so nightlies and tagged releases cannot overlap.
Master builds refresh the branch and tags after Linux checks. A newer master
commit or a stable or numbered RC tag on the same commit skips nightly packaging.
If either arrives during packaging, the publication check preserves the previous
Nightly. A queued release waits for the active run to finish.

Upstream master pushes and manual master builds use the greatest stable ancestor's
version and append `-nightly.<count>.g<hash>`. For example, two commits after
`v1.8.0`, commit `fae1b088630d` produces `v1.8.0-nightly.2.gfae1b088630d`.
Under SemVer, this prerelease sorts below `v1.8.0`.

Upstream CI updates one rolling Nightly prerelease and points it at the full version tag.
After successful publication, CI removes superseded nightly tags and retains
the current Nightly tag, release and assets. Stable and unrelated tags are
preserved. Nightly never replaces the stable Latest release. Unchanged successful
nightlies and reruns of older commits are skipped. Failed builds remain retryable.

The retained Build apps workflow counter plus its fixed offset of 60 supplies an independent numeric native
build identifier across both channels. The offset preserves the sequence from the former `ipa.yml` workflow.
Linux preparation builds the versioned frontend once. All selected packages
verify and consume the same HTML. The direct Apple job shares one runner for
the unsigned IPA and notarized Mac ZIP. A second protected Mac signs and verifies
the selected store packages in sequence. Independent Linux jobs deliver each
verified package to Apple. Store failures do not block GitHub publication.
Build records retain source, run ID, attempt and CI URL.
GitHub release notes link the number to that run. Build `N` maps to workflow run number `N - 60`.
The allocator rejects other workflow paths; keep `.github/workflows/build-apps.yml`
and its counter/offset through version and tag cleanup. Changing its display name
is safe; moving its path requires an explicit continuity migration. Reruns keep
the original number, while corrected submissions require a fresh workflow run.
Canceled, skipped or failed runs may leave gaps; numbers are never recycled.
The protected iOS delivery path queries Apple before considering an upload retry.
Release notes list non-merge commit titles, grouped by `app:`, `apple:`, `android:`,
`windows:` and `linux:` under App, Apple, Android, Windows and Linux.
`repo:` commits are excluded because they do not describe changes to the released apps.
Sections appear only when they have entries.
Unprefixed or unrecognized
titles appear under Other changes. Entries link to their commits and include a full
changelog link. Stable releases compare against the greatest earlier stable ancestor,
so their notes include changes from every intervening RC. Candidate and nightly
notes stay incremental from the newest stable or numbered candidate ancestor.
The target release and later versions are excluded for stable/candidate publication;
nightly tags never serve as a comparison base. Ranges with no included changes are stated explicitly.
Nightly descriptions begin with a UTC date and time refreshed on each successful publication.
Hidden source/version comments support nightly skip and asset verification.
Stable and candidate tags select Release configuration, while nightlies use Debug for mobile.
GitHub releases provide unsigned iOS IPAs, signed APKs, notarized Developer ID
Mac ZIPs, Linux Flatpaks and AppImages, and unsigned Windows installers and portable
ZIPs. Linux and Windows package the verified frontend in release builds on every
channel. Windows also runs the native tests, launches the extracted service and
checks installation, file equality and uninstall on a clean runner.
The Linux and Windows jobs each retain a pair of downloads. Publication requires
both artifacts from the successful attempt for each selected platform.
Neither Linux nor Windows requires store credentials.
See the [installation instructions](../README.md#how-to-install).
Local iOS Release archive/export preparation is documented in the
[Apple host guide](../backends/apple/README.md#ios-app-store-preparation); it neither
uploads to a store nor changes the GitHub packages. Android App Bundles have an independent protected signing job and
[Google Play internal delivery path](../docs/android-distribution.md#protected-google-play-delivery).
Apple and Android store signing and enabled delivery proceed automatically for
stable and RC tags. Signing/upload environments retain tag-only restrictions and
readiness gates, with no required reviewers. Closed/production promotion remains
manual. Tagged manual runs accept
`android-store=true` for build-only or `android-delivery=check|upload`;
master/nightly store requests are rejected. Only stable `vX.Y.Z` or numbered `vX.Y.Z-rc.N` release tags select protected App Store jobs.
`just release ...` pushes that tag and selects iOS signing/delivery; master
commits and rolling nightlies never select them.

Apple signing/delivery credentials, readiness gates and retry commands are
maintained in the [Apple host guide](../backends/apple/README.md#protected-apple-delivery).
Store retries do not replace published GitHub packages, invite testers or submit review.

Run the release-tooling checks from the repository root with Node 24,
Python 3, JDK 17+ and OpenSSL.

```sh
node --strip-types --test .github/scripts/*.test.ts
(set -e; for test in .github/scripts/*.test.py; do python3 -B "$test"; done)
```

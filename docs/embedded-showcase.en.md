[English](embedded-showcase.en.md) | [简体中文](embedded-showcase.md)

# Embedded edition: showcase and implementation guide

![Embedded learning interface](images/embedded-catgirl.png)

This screenshot uses fictional demo content. The public repository distributes neither an embedded module nor a third-party host integration APK. It contains no personal configuration, user records, or signing keys.

The summary home screen uses a head-and-shoulders crop, highlighting the face while retaining the cat ears and shoulders. The page container can crop the original illustration. Original and catgirl skins share the framing. On short screens, reduce the portrait to keep the summary button visible.

The standalone app offers optional same-device library sharing, disabled by default. Users enable it in the standalone app and confirm the identity of the local integration. The interface exchanges learning records only, retains local copies on both sides and conflict copies, and excludes model keys, accounts, and drafts. Agents can follow the [same-device protocol](local-sharing.en.md), adapt its messages, and verify the recipient identity. Never preset the author's own host signature in public source.

The current public edition has no cross-device sync backend or network pairing entry. Self-hosted sync below is a design goal for the user's agent to implement and verify, not a delivered sync feature.

## Design task for the user's agent

1. Confirm that the user has lawful rights to use and modify the host source, public plugin interface, or internal test build. Read host project rules and licenses first.
2. Obtain current video identity, title, part, accessible subtitles, and seeking controls through supported interfaces. Update task identity when the video or part changes, preventing old results from being written to a new video.
3. Mount the learning UI as a separate WebView or host component. Reuse state management, Markdown, source timelines, and skin assets. Do not pass model keys to webpage scripts.
4. Define strict message allowlists, parameter/source validation, and cancellation between UI and native code. Grant only necessary permissions, such as reading current subtitles and saving learning records.
5. Commit learning records locally before attempting optional self-hosted sync. Retain pending state offline and both sides of a conflict. Never preset third-party servers or private author endpoints.
6. Use the user's own model/transcription services. Keep keys in system secure storage. Use fictional material in logs and screenshots.
7. Test video/part changes, Back, rotation, nested scrolling, streaming cancellation, failure recovery, and saved state after restart. Report checks that actually passed or failed.
8. Build, sign, and test in the user's environment. Publish only demo screenshots, architecture notes, and original code that may lawfully be distributed.

## Prompt to give your agent

> Implement a Bindai-style learning panel in my authorized host project. Check project rules, interfaces, and licenses first, then follow the eight steps above. Do not copy anyone else's keys, pairing information, learning records, signing private keys, or restricted host resources. State the limits when lawful interfaces are unavailable. Use fictional screenshot content, preserve existing app features, and supply build, verification, and rollback instructions.

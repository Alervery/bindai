[English](releasing.en.md) | [简体中文](releasing.md)

# Build and release boundaries

Public releases contain the Edge extension, standalone Android APK, checksums, and source for the corresponding tag. The embedded edition has a UI showcase and implementation guide only.

Complete dependency installation, Node regression, browser critical-path checks, Android unit tests, and builds before checking every package member for sensitive data. Public packages must exclude `.env`, account authentication, API keys, preset sync pairing, personal server endpoints, learning records, databases, logs, migration files, and signing private keys.

Release from a separate directory with an explicit file allowlist. Do not upload an entire working directory. Existing personal repositories, installed clients, and sync services are not overwritten as part of a public release. Public Android package identity is separate from personally maintained versions.

Publishers keep certificates outside the repository. GPL binary distribution requires complete corresponding source, licenses, and build instructions. Upload draft attachments first, download them back, check hashes and the file list, then publish the final release.

The public library stores data locally and supports manual export plus optional Android same-device sharing, disabled by default. Users enable local authorization at runtime. Packages must not preset trust in the author's host signature or include an existing authorization state. They must not restore library pairing, network sync clients, or background sync tasks. Runtime model/transcription network settings are separate from library sync. Private-edition services and integrated APKs remain separately managed.

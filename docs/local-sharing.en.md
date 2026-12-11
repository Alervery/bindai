[English](local-sharing.en.md) | [简体中文](local-sharing.md)

# Optional same-device learning-library sharing

This feature exchanges learning material on one phone through an [Android ContentProvider](https://developer.android.com/guide/topics/providers/content-provider-basics), without a network sync server. It is disabled on new installations.

In the standalone app, enable **Settings → Same-device library sharing** (`设置 → 同机学习库共享`) and confirm authorization, then reopen a compatible embedded app's library. Disabling stops exchange but retains both apps' saved local data. A changed host signature requires a new confirmation.

## Authorization and scope

- The standalone package is `io.github.alervery.bindai`; provider authority is `io.github.alervery.bindai.library`.
- Only the user-confirmed `tv.danmaku.bili` host is currently allowed. Authorization reads its certificate from the current phone and saves it in private app settings. The author's host signature is not preset in source or APKs.
- Before each connection and message, validate caller UID, package name, current certificate, and sharing state. Turning sharing off also blocks reads/writes through an already-open connection.
- External calls allow only `sharingIndex` and `reconcileRecord`. Model settings, accounts, input drafts, inference, and file-path access are not exposed.
- The embedded client must also check the standalone package and trusted release certificate. For self-built versions, use the certificate of the APK actually distributed. Do not skip identity checks.
- The host must declare the standalone package in Manifest `<queries>` so Android can verify recipient identity. Supporting other hosts requires an explicit authorization flow; do not allow every application.

## Message format

Call `ContentResolver.call(Uri.parse("content://io.github.alervery.bindai.library"), "exchange", null, null)`. After authorization, the returned Bundle contains `fd`, a reliable socket `ParcelFileDescriptor`.

Each connection exchanges one frame: a 4-byte big-endian length followed by that many bytes of UTF-8 JSON. Maximum frame size is 8 MiB; one learning record is limited to 1 MiB. Source text is limited to 120,000 characters, with up to 40 Q&A entries.

Request an index:

```json
{"method":"sharingIndex","args":{}}
```

A successful `result.records` contains `[{"id":"record UUID","hash":"content SHA-256"}]`, including trash entries. Failures use `ok:false`, `code`, and `error`.

Exchange individual records. The Chinese title, summary, and transcript in this example are fictional content; protocol identifiers are unchanged:

```json
{
  "method":"reconcileRecord",
  "args":{
    "id":"00000000-0000-4000-8000-000000000001",
    "peer":"00000000-0000-4000-8000-000000000002",
    "baseHash":"",
    "entry":{
      "study":{"id":"00000000-0000-4000-8000-000000000001","title":"示例学习资料","createdAt":"2026-01-01T00:00:00Z","summary":"一段示例总结"},
      "transcript":"原文",
      "chat":[]
    }
  }
}
```

`entry:null` means the client has no such record yet. `study` needs valid `id`, `title`, and `createdAt` fields. A successful `result.entries` contains full records to save. On conflict, it includes the original and a conflict copy, with `result.conflict:true`.

## Local saves and conflicts

Clients commit locally first, then try exchange. Missing authorization, connection failure, or cancellation must not turn a completed local save into a failure. Exchange before reading can obtain newer standalone content, but source text and Q&A are still read from the current app's local copy.

Use public `LocalLibraryTransfer` as the hash/merge reference. Hash learning content, source text, and Q&A; exclude local version numbers and sync state. Accept a change when only one side changed. When both change from the same checkpoint, retain both. Conflict copies use stable IDs, so retries do not create repeated copies of the same conflict.

Exchange per record and update checkpoints only after a successful local save. Do not send the whole library in one request or delete either app's data on disconnect or when sharing is disabled. Favorites, privacy flags, and trash status belong to learning records and participate in exchange. Drafts and API settings remain separate.

Public releases still include only the standalone app and browser extension. No integrated host APK or embedded module is offered. See the [showcase and implementation guide](embedded-showcase.en.md).

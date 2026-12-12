[English](README.md) | [简体中文](README.zh-CN.md)

<div align="center">
  <img src="docs/images/avatar-catgirl.png" width="112" alt="Bindai avatar" />
  <h1>Bindai · 绊代酱</h1>
  <p>Understand videos. Keep what you learn.</p>
  <p>Video summaries · Source comparison · Mind maps · Flashcards · AI Q&amp;A</p>
  <p>
    <a href="#build-from-source"><img src="https://img.shields.io/badge/Node-24_tested-339933?logo=nodedotjs&amp;logoColor=white" alt="Build verified with Node 24" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-blue" alt="GPL-3.0 license" /></a>
    <a href="https://github.com/Alervery/bindai/releases/latest"><img src="https://img.shields.io/badge/Edge-1.5.3-0078D7" alt="Edge 1.5.3" /></a>
    <a href="https://github.com/Alervery/bindai/releases/latest"><img src="https://img.shields.io/badge/Android-1.1.3-3DDC84?logo=android&amp;logoColor=white" alt="Android 1.1.3" /></a>
    <a href="#data-and-privacy"><img src="https://img.shields.io/badge/storage-local_only-5B7893" alt="Local-only storage" /></a>
  </p>
  <p><a href="https://github.com/Alervery/bindai/releases/latest">Download the Edge extension and Android app</a> · <a href="#first-use">First use</a> · <a href="#supported-content-and-features">Supported content</a> · <a href="docs/embedded-showcase.en.md">Embedded UI showcase</a></p>
</div>

Bindai is a video-learning tool for Edge / Chrome and Android. Use your own model API to turn supported video subtitles or imported source text into learning material you can save and revisit. The public edition stores that material on the current device only.

## Three interfaces

| Edge / browser | Standalone Android | Bilibili embedded UI showcase |
| :---: | :---: | :---: |
| [![Browser interface](docs/images/desktop-catgirl.png)](docs/images/desktop-catgirl.png) | [![Standalone mobile app](docs/images/mobile-catgirl.png)](docs/images/mobile-catgirl.png) | [![Embedded UI showcase](docs/images/embedded-catgirl.png)](docs/images/embedded-catgirl.png) |
| Toolbar popup, separate window, in-page pinning | Share links, import transcripts, local learning library | Showcase and implementation guide only; no bundled host APK |

Screenshots use fictional demo material, with no real user settings or learning records. Click an image to enlarge it.

## Download

Choose the appropriate file from [Releases](https://github.com/Alervery/bindai/releases/latest):

| File | Purpose |
| --- | --- |
| `Bindai-Edge-1.5.3.zip` | Edge / Chrome: extract and load its `extension` directory |
| `Bindai-Android-1.1.3.apk` | Standalone app for Android 8.0+ |
| `SHA256SUMS.txt` | Release-file integrity checksums |
| GitHub-generated Source code | GPL source corresponding to that release |

No modified Bilibili APK, embedded-module download, or third-party signing material is supplied. The public Android package is `io.github.alervery.bindai`, with an independent release certificate. It does not replace personally maintained editions with other package names or automatically import other apps' configuration.

## First use

Current app labels are Chinese. The English labels below are followed by the corresponding Chinese controls where needed.

### Edge / Chrome

1. Download and extract the Edge ZIP. Keep that directory and reuse it for upgrades.
2. Open `edge://extensions` (`chrome://extensions` for Chrome), enable Developer mode, choose **Load unpacked**, and select the **`extension` directory containing `manifest.json`**.
3. Pin Bindai to the toolbar. Open a Bilibili or YouTube video that plays normally, then click the extension icon.
4. Open **Settings → AI settings → Model API key** (`设置 → AI 设置 → 模型接口密钥`). Choose a provider and enter your own **API URL, model ID, and API key**. For the first setup, click **Save and use** (`保存并使用`) and wait for the success message before summarizing.
5. Models that support reasoning parameters offer reasoning levels. Valid levels and model IDs depend on the provider. Use the model button below the title to switch between saved APIs.
6. Generate a summary. Switch between source text, timeline, mind map, flashcards, and Q&A on the result page. To keep the panel pinned within the current webpage, click **Pin** (`置顶`) beside **Separate window** (`独立窗`).

Full AI summaries and Q&A require a configured model. Saved material can be read locally. Platform playback permissions and subtitle availability still apply.

**Upgrade:** finish active tasks, download the new version, overwrite program files in the original directory, then click **Reload** on the extensions page. Do not uninstall first or change the installation directory: that can change the extension identity or lose access to browser data stored under it. Export important learning material before upgrading.

### Standalone Android app

1. Download and install the APK. For a first installation, follow Android's prompt to allow installation from the browser or file manager you are using.
2. Open Bindai. In **Settings → AI settings** (`设置 → AI 设置`), enter your own model API and choose **Save and use** (`保存并使用`). Saved keys are not shown in the input field. **Saved; leave blank to keep** (`已保存，留空保持`) means the stored key remains configured.
3. Share a Bilibili or YouTube video link to Bindai, or paste a supported link into **New summary** (`新建总结`).
4. Read the source and generate a summary. Without subtitles, import a transcript, or configure your own cloud transcription service.
5. Results stay in the local learning library, where you can open, favorite, manage, and export them. Saved material remains readable offline; new AI summaries and Q&A need a network connection.

**Upgrade:** install a newer APK signed with the same public release certificate over the existing app. Do not uninstall first. Release packages contain no application data.

### Summary speed

In the browser and Android apps, open the model button below the title and choose **GPT API speed** (GPT API 速度). The default keeps the provider’s settings. Fast is available for supported GPT models. Ultra Fast requires Responses and a supported model such as GPT-6.1 Sol or GPT-6 Astra. Save the speed separately from reasoning effort. Higher speeds may cost more.

For local Codex, the browser extension has a separate Fast checkbox. Restart the bundled bridge after updating. Availability depends on the model catalog returned by your local Codex installation.

### Optional: share a learning library on the same phone

This starts disabled. Enable **Settings → Same-device library sharing** (`设置 → 同机学习库共享`) in the standalone app, then confirm access for the installed compatible Bilibili integration. Reopen the embedded library. The apps exchange summaries, source text, Q&A, favorites, and trash entries. Both keep local copies. If the connection is unavailable, saving continues locally and exchange resumes on a later connection. Concurrent edits to one record retain conflict copies.

After disabling sharing, the apps save independently and stop exchanging existing records automatically. Model keys, accounts, and input drafts remain separate. This uses a local Android channel, not the internet. It does not sync between phones or computers. A changed integration signature requires renewed confirmation. See the [English same-device sharing guide](docs/local-sharing.en.md). No host APK is distributed: the user's agent must implement embedding in an authorized project.

### Optional: use your own local Codex

The browser edition can connect to **Codex signed in on the current computer**. This is still online inference, not an offline model, and includes no author account.

1. Install and sign in to the official Codex CLI on your computer. Check that it works normally.
2. Copy your extension ID from the extension details at `edge://extensions`.
3. From the release package root, run `python codex-bridge/bridge.py --extension-id YOUR_EXTENSION_ID`; macOS can use `python3`. Replace `YOUR_EXTENSION_ID` with your actual ID.
4. Choose **Use local Codex** (`使用本机 Codex`) in Bindai. Select a model and reasoning level from the local service's returned catalog. Keep that service running.

The service listens only locally and validates the extension Origin. If proxy or login problems occur, use the model button to switch to a configured API. Android does not offer the computer's local Codex route.

## Configure models and speech transcription

- **OpenAI-compatible API:** enter the provider's base URL, model ID, and key. Choose Chat Completions or Responses as required by that provider. Do not send another provider's key to a new domain.
- **DeepSeek, Gemini, and other APIs:** use the relevant preset or edit an endpoint. Model availability, reasoning parameters, and quotas depend on the provider. A preset is not a valid key and does not guarantee that a model will remain available.
- **Speech transcription:** summary-model and transcription settings are separate. Configure your own DashScope or compatible transcription service with its URL, model, and key. You can import text without transcription configuration.
- **Account information:** only the official DeepSeek account endpoint directly exposes a balance here. Other providers show usage information or billing links according to their API capabilities. One provider's balance must not stand in for another account.

Provider requests are sent only when the relevant feature is used. The model service receives source text and prompts; the transcription service receives selected audio. Choose services you trust for the material you process.

## Supported content and features

| Content / feature | Browser | Standalone Android | Conditions and limits |
| --- | --- | --- | --- |
| Ordinary Bilibili videos | Supported | Share / paste links | Uses available subtitles for the current video and part; account/playback restrictions produce errors |
| YouTube videos | Supported | Share / paste links | Depends on accessible subtitles and network access |
| Videos without subtitles | Optional cloud transcription / text import | Optional cloud transcription / text import | Needs an obtainable audio track and your own transcription service; not every video can be downloaded |
| Text transcripts | Import supported | Import supported | Text, SRT, VTT; precise timestamps are not invented when the source has none |
| Selected audio/video files | File transcription can supply source text | No local-media file transcription entry yet | Formats, duration, size, and cost depend on the transcription service; Android cloud transcription works with supported video links |
| Summaries, chapters, Q&A, learning cards | Supported | Supported | Requires a working model and enough source material; review results yourself |
| Light / dark / system theme, catgirl skin | Supported | Supported | New installations default to light mode and the catgirl skin; choices persist, and original artwork remains available |
| Same-device library sharing | Not applicable | Optional, off by default | Exchanges learning material only with a user-authorized compatible integration on the same phone |
| Embedded Bilibili host interface | Showcase | Showcase | Not in public release packages; see the implementation guide |
| Arbitrary websites, Douyin, Xiaohongshu, live streams, protected content | No support commitment | No support commitment | Does not inherit the commercial upstream platform list or bypass payment/playback permissions |

## Data and privacy

- No preset author keys, accounts, pairing codes, or private-library endpoints. New users configure their own services.
- The public edition currently stores learning records locally. Edge and Android keep separate data and do not automatically sync across devices.
- No cross-device library server, network pairing, or model-configuration sync is provided. The author's personal cloud is not a public service.
- Android offers optional same-device library sharing, disabled by default. When enabled, only a user-confirmed integration exchanges learning records. Both keep local copies and conflict copies. Disabling stops exchange and retains saved material.
- Manual export is supported. A file backup/share is not two-way sync. Reimport and protocol compatibility depend on actual available entry points.
- Public and personally maintained editions are separate. Installing this project does not alter other clients' sync settings.
- ZIP/APK releases contain program files, not browser storage, Android private directories, library databases, chats, or migration backups.
- Local storage is not offline inference: model and transcription features still send necessary material to services you configure.
- Learning material and model output can be wrong. Check the source before making important decisions.

## Build from source

This public build was verified with Node 24.

```sh
npm ci
npm test
npm run build
npm ci --prefix android/standalone
node android/standalone/mobile/build-web.mjs
```

Browser output is in `release/`. The native Android project is `android/standalone/mobile/native`. Build with JDK 17+, Android SDK 35, and Gradle 8.9:

```sh
gradle -p android/standalone/mobile/native :app:testReleaseUnitTest :app:assembleRelease
```

To distribute your own APK, sign it with your own certificate and retain that certificate for future updates. No signing private key is supplied. See the [English release guide](docs/releasing.en.md) for build and distribution boundaries.

## Embedded showcase and agent implementation guide

The embedded interface uses a WebView learning UI similar to the standalone app, adapted to its host's video context. Only an [interface showcase and design steps](docs/embedded-showcase.en.md) are provided. They are for the user's agent to implement against legally held, authorized host source or plugin interfaces. No modified third-party APK, decompiled host output, signing material, or permission-bypass instructions are distributed.

## References, derivative work, and license

Bindai evolved from a local derivative of [JimmyLv/BibiGPT-v1](https://github.com/JimmyLv/BibiGPT-v1), extending the audio/video learning experience into a browser extension and standalone Android app. It uses **GPL-3.0** and retains upstream licensing and attribution. It is affiliated with neither the BibiGPT commercial service nor Bilibili.

The public edition contains no author model keys, signed-in accounts, learning records, cloud-pairing credentials, or personal deployment endpoints. Users configure their own model APIs and pay their chosen providers. Learning records remain on the current device.

### Differences from upstream and project features

The comparison is with open-source **BibiGPT-v1**, not the current commercial BibiGPT product.

| Area | Upstream open-source v1 | Current Bindai implementation |
| --- | --- | --- |
| Installation and use | Next.js web project, run locally or self-hosted | Edge / Chrome extension and standalone Android app, with separate packages |
| Playback context | Video-link processing in a web page | Extension follows the current video/part, with separate window and in-page pinning; Android opens shared/pasted links |
| Model settings | Web-service OpenAI-compatible API and deployment configuration | User-supplied client settings, saved providers, quick switching, reasoning controls for supported models |
| Codex on a computer | Depends on upstream implementation | Optional use of Codex signed in on the current computer; manual API fallback during proxy failures |
| Learning material | Web summaries and content Q&A | Summary, source, chapters, mind map, flashcards, actions, and Q&A in one interface, with save/export |
| Storage and privacy | Upstream describes server caching, rate limiting, and deployment | Public local library, no preset author account/private cloud, no author server required |
| Appearance | Upstream UI | Bindai character, light/dark/system themes, default catgirl special edition with a switch back to original artwork |
| Host embedding | Not defined by this project's showcase | Embedded learning UI demo and agent design guide; no third-party host APK in public releases |
| Platform scope | Upstream README focuses open-source v1 on Bilibili and YouTube | Lists actual support for those sites, subtitles/transcripts, and file transcription; does not inherit the full commercial platform list |

These differences describe this project's code, interactions, and distribution. Upstream commercial-service capabilities are not guarantees for this project. See [CHANGELOG](CHANGELOG.md) for later changes.

### License and acknowledgments

- Upstream: [JimmyLv/BibiGPT-v1](https://github.com/JimmyLv/BibiGPT-v1). Thanks to JimmyLv and upstream contributors.
- This is a local derivative. Browser adaptation, Android clients, the learning library, and skins evolved later. Actual implementation in this repository defines the supported scope.
- Source and original project assets use [GNU GPL v3](LICENSE). Preserve licenses, attribution, and modification notices when redistributing, and provide corresponding source under the GPL.
- Third-party dependencies retain their respective licenses; see [third-party notices](THIRD_PARTY_NOTICES.md). This project claims no rights to third-party trademarks.
- README badges use [Shields.io](https://shields.io/) to show the verified build environment, license, versions, and storage model.

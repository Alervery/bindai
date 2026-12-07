<div align="center">
  <img src="docs/images/avatar-catgirl.png" width="112" alt="绊代酱头像" />
  <h1>绊代酱 · Bindai</h1>
  <p>看懂视频，留下知识。</p>
  <p>视频总结 · 原文对照 · 思维导图 · 闪记卡 · AI 问答</p>
  <p>
    <a href="#从源码构建"><img src="https://img.shields.io/badge/Node-24_tested-339933?logo=nodedotjs&amp;logoColor=white" alt="使用 Node 24 构建验证" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-blue" alt="GPL-3.0 许可证" /></a>
    <a href="https://github.com/Alervery/bindai/releases/latest"><img src="https://img.shields.io/badge/Edge-1.5.1-0078D7" alt="Edge 1.5.1" /></a>
    <a href="https://github.com/Alervery/bindai/releases/latest"><img src="https://img.shields.io/badge/Android-1.1.1-3DDC84?logo=android&amp;logoColor=white" alt="Android 1.1.1" /></a>
    <a href="#数据与隐私"><img src="https://img.shields.io/badge/storage-local_only-5B7893" alt="仅本地存储" /></a>
  </p>
  <p><a href="https://github.com/Alervery/bindai/releases/latest">下载 Edge 扩展与 Android App</a> · <a href="#第一次使用">第一次使用</a> · <a href="#支持范围">支持范围</a> · <a href="docs/embedded-showcase.md">嵌入版展示</a></p>
</div>

绊代酱是一款面向 Edge / Chrome 与 Android 的视频学习工具。使用自己的模型接口，把支持的视频字幕或导入原文整理成可保存、可回看的学习资料。公开版仅在本机保存资料。

## 三端预览

| Edge / 浏览器版 | Android 独立版 | B 站嵌入式界面展示 |
| :---: | :---: | :---: |
| [![浏览器版](docs/images/desktop-catgirl.png)](docs/images/desktop-catgirl.png) | [![手机独立版](docs/images/mobile-catgirl.png)](docs/images/mobile-catgirl.png) | [![嵌入版展示](docs/images/embedded-catgirl.png)](docs/images/embedded-catgirl.png) |
| 工具栏弹窗、独立窗与网页置顶 | 分享链接、字幕导入与本机学习库 | 仅展示与实现说明，不分发宿主整合包 |

截图使用虚构演示资料，不含真实用户配置和学习记录。点击图片可查看大图。

## 下载

进入 [Releases](https://github.com/Alervery/bindai/releases/latest)，按设备选择：

| 文件 | 用途 |
| --- | --- |
| `Bindai-Edge-1.5.1.zip` | Edge / Chrome，解压后加载其中的 `extension` 目录 |
| `Bindai-Android-1.1.1.apk` | Android 8.0 及以上的独立 App |
| `SHA256SUMS.txt` | 发布文件的完整性校验值 |
| GitHub 自动生成的 Source code | 与该发布版本对应的 GPL 源码 |

此处不提供已修改的 B 站 APK、嵌入模块下载或第三方签名材料。公开安卓包名为 `io.github.alervery.bindai`，使用独立发布证书，不会覆盖其他包名的个人维护版。公开版不自动导入其他 App 的配置。

## 第一次使用

### Edge / Chrome

1. 下载并解压 Edge ZIP，保留这个目录，升级时继续使用同一目录。
2. 打开 `edge://extensions`（Chrome 用 `chrome://extensions`），开启开发者模式，选择「加载解压缩的扩展」，选中 **包含 `manifest.json` 的 `extension` 目录**。
3. 将绊代酱固定到工具栏。打开可正常播放的 B 站或 YouTube 视频，点击扩展图标。
4. 在「设置 → AI 设置 → 模型接口密钥」选择供应商，填写自己的 **API 地址、模型 ID、API 密钥**。首次添加请点「保存并使用」，看到成功提示后再总结。
5. 支持推理参数的模型可选择思考档位；具体档位和模型 ID 以供应商实际支持为准。已保存的接口可从标题下的模型按钮直接切换。
6. 点击总结。原文、时间轴、思维导图、闪记卡和问答可在结果页切换；需要固定在当前网页时，点「独立窗」旁边的「置顶」。

完整 AI 总结与问答需要配置模型。已保存的资料可在本机阅读；网页播放权限和字幕可用性仍受平台限制。

**升级**：先结束正在进行的任务，下载新版覆盖原目录的程序文件，再在扩展管理页点「重新加载」。不要先卸载扩展，也不要更换安装目录，以免切换扩展身份或丢失该身份下的浏览器数据。升级前可导出重要学习资料。

### Android 独立 App

1. 下载 APK 并安装。首次安装时，按系统提示允许当前浏览器或文件管理器安装此来源的应用。
2. 打开绊代酱，在「设置 → AI 设置」填写自己的模型接口并「保存并使用」。API 密钥输入框不回显已保存值，「已保存，留空保持」表示配置仍在。
3. 在 B 站或 YouTube 分享视频链接到绊代酱，或在「新建总结」粘贴支持的链接。
4. 读取原文后生成总结。没有字幕时，可导入转写稿，或自行配置云转写后使用转写功能。
5. 学习结果保存在本机学习库，可打开、收藏、管理和导出。断网仍可阅读已保存的资料；新的 AI 总结与问答需要网络。

**升级**：下载同一公开发布证书签名的新版 APK，直接覆盖安装即可。不要卸载旧版再安装；应用数据不会随发布包提供。

### 可选：使用自己的本机 Codex

浏览器版可连接**当前电脑自己登录的 Codex**。这仍是在线推理，不是离线模型，也不包含作者账户。

1. 在自己电脑安装并登录官方 Codex CLI，确保它能够正常工作。
2. 从 `edge://extensions` 的扩展详情复制自己的扩展 ID。
3. 在发行包根目录运行 `python codex-bridge/bridge.py --extension-id 你的扩展ID`；macOS 可用 `python3`。
4. 在绊代酱中选择「使用本机 Codex」，从本机返回的模型目录选择模型和思考档位。需要保持本机服务运行。

服务仅监听本机，校验扩展 Origin。遇到代理或登录问题，可以在模型按钮里主动切回已配置的 API。安卓不提供电脑的本机 Codex 路线。

## 模型与语音转写如何配置

- **OpenAI 兼容接口**：填写供应商给出的接口根地址、模型 ID 和密钥，按供应商要求选择 Chat Completions 或 Responses。不要把其他供应商的密钥填到新域名。
- **DeepSeek、Gemini 等接口**：可使用对应预设或编辑接口；实际可用模型、推理参数和额度以供应商为准。预设不能代替有效密钥，也不保证未来模型一直可用。
- **语音转写**：总结模型与转写是两套配置。需要使用自己的 DashScope 或兼容转写服务，填写其地址、模型和密钥；没有转写配置时可以导入文本。
- **账户信息**：仅官方 DeepSeek 账户接口可直接读余额；其他供应商按接口能力显示用量说明或账单入口，不能用另一个账户的余额代替。

供应商请求仅在用户使用相关功能时发送。模型服务会收到用于总结的原文和提示词，转写服务会收到所选音频。请按自己的资料要求选择可信服务。

## 支持范围

| 内容 / 功能 | 浏览器版 | Android 独立版 | 条件与限制 |
| --- | --- | --- | --- |
| B 站普通视频 | 支持 | 支持分享 / 粘贴链接 | 使用当前视频及分 P 的可用字幕；账号或播放受限时会报错 |
| YouTube 视频 | 支持 | 支持分享 / 粘贴链接 | 取决于当前可访问字幕和网络环境 |
| 无字幕视频 | 可选云转写 / 导入原文 | 可选云转写 / 导入原文 | 需要可取得音轨和自行配置的转写服务；不保证所有视频都可下载 |
| 文本转写稿 | 支持导入 | 支持导入 | 可用文本、SRT、VTT；不会为无时间信息的原文编造准确时间点 |
| 所选音频 / 视频文件 | 可通过文件转写入口补充原文 | 暂不提供本地媒体文件转写入口 | 格式、时长、大小和费用取决于转写服务；安卓云转写针对支持的视频链接 |
| 摘要、章节、问答及学习卡片 | 支持 | 支持 | 需要可用模型与足够原文；结果需自行核对 |
| 浅色 / 夜间 / 跟随系统、猫娘皮肤 | 支持 | 支持 | 新安装默认勾选猫娘版；关闭后记住选择，原版素材保留 |
| B 站宿主内嵌界面 | 展示 | 展示 | 不在公开发行包内，见实现思路 |
| 任意网站、抖音、小红书、直播或受保护内容 | 不承诺支持 | 不承诺支持 | 不继承上游商业产品的完整平台列表，不绕过付费或播放权限 |

## 数据与隐私

- 无预置作者密钥、账户、配对码或私人学习库地址；新用户自行配置。
- 公开版目前仅在本机保存学习记录。Edge 与 Android 各自保存，不会自动跨设备同步。
- 当前没有面向公开用户的同步服务器、配对入口、后台同步任务或模型配置同步。作者自己的个人云不属于公开服务。
- 支持手动导出学习资料；导出是文件备份与分享，不等于双向同步。重新导入或同步协议的兼容能力以实际入口为准。
- 公开版本与个人维护版本独立，安装本项目不会修改其他客户端的同步设置。
- 发布 ZIP / APK 是程序文件，不包含浏览器存储、Android 私有目录、学习库数据库、聊天记录或迁移备份。
- 本地保存不等于离线推理：模型和转写功能仍会把必要资料发送给用户自己配置的服务。
- 学习内容和模型输出可能出错。涉及重要决定时，请回看原文核实。

## 从源码构建

本次公开构建使用 Node 24 验证。

```sh
npm ci
npm test
npm run build
npm ci --prefix android/standalone
node android/standalone/mobile/build-web.mjs
```

浏览器产物在 `release/`。安卓原生工程位于 `android/standalone/mobile/native`，使用 JDK 17+、Android SDK 35 和 Gradle 8.9 构建：

```sh
gradle -p android/standalone/mobile/native :app:testReleaseUnitTest :app:assembleRelease
```

自行分发 APK 需用自己的证书签名，并长期保管证书。仓库不提供任何签名私钥。构建与发布边界见 [发布说明](docs/releasing.md)。

## 嵌入版展示与 Agent 实现思路

嵌入版使用与独立版相近的 WebView 学习界面，针对宿主的视频上下文做适配。这里只提供 [界面展示与设计步骤](docs/embedded-showcase.md)，供用户的 Agent 在其合法持有、获授权的宿主源码或插件接口中实现。不提供修改后的第三方 APK、宿主反编译结果、签名材料或权限绕过步骤。

## 参考来源、二次开发说明与许可

绊代酱基于 [JimmyLv/BibiGPT-v1](https://github.com/JimmyLv/BibiGPT-v1) 的本地二次开发演进而来，将音视频学习体验扩展为浏览器扩展和安卓独立 App。本项目采用 **GPL-3.0**，保留上游许可与署名；与 BibiGPT 商业服务、哔哩哔哩官方均无隶属关系。

公开版本不携带作者的模型密钥、账户登录、学习记录、云配对凭据或个人部署地址。用户自行配置模型接口，费用由所选供应商收取。学习记录仅保存在当前设备。

### 与上游的区别与本项目特性

对照对象是开源的 **BibiGPT-v1**，不是目前的 BibiGPT 商业产品。

| 方面 | 上游开源 v1 的主要形态 | 绊代酱当前实现 |
| --- | --- | --- |
| 安装与使用 | Next.js 网页项目，本地运行或自行部署网页服务 | Edge / Chrome 扩展与 Android 独立 App，分别提供安装包 |
| 播放上下文 | 网页中的视频链接处理 | 扩展跟随当前视频与分 P，独立窗、网页置顶；安卓从分享或粘贴链接进入 |
| 模型配置 | 网页服务的 OpenAI 兼容接口与部署配置 | 用户在客户端填写自己的接口，保存多个供应商并快速切换；支持的模型可调思考档位 |
| 电脑上的 Codex | 以上游具体实现为准 | 可选连接当前电脑自行登录的 Codex；代理失败时可主动切换回已配置的 API |
| 学习资料 | 网页服务的总结与内容问答 | 本项目将摘要、原文、章节、思维导图、闪记卡、行动清单与问答组织在同一界面，支持保存和导出 |
| 保存与隐私 | 上游介绍了服务端缓存和限流等部署方式 | 公开版采用本机学习库，不预填作者账户或私人云，不需要作者服务器 |
| 外观 | 以上游界面为准 | 绊代酱角色、浅色／夜间／跟随系统，以及默认开启、可切回原版的猫娘特别版 |
| 宿主嵌入 | 不以本项目展示为准 | 提供嵌入式学习界面的演示和 Agent 设计说明，公开发行不含第三方宿主 APK |
| 平台范围 | 上游 README 明确开源 v1 以 B 站、YouTube 为主 | 本项目同样按实际支持范围列出两站、字幕／转写稿与文件转写，不继承商业版的完整平台列表 |

这些区别描述的是本项目的代码、交互和发行方式；不会把上游商业服务的能力作为本项目的功能保证。后续修改记录见 [CHANGELOG](CHANGELOG.md)。

### 许可与致谢

- 上游：[JimmyLv/BibiGPT-v1](https://github.com/JimmyLv/BibiGPT-v1)，感谢 JimmyLv 及上游贡献者。
- 本项目是本地二次开发版本，浏览器适配、安卓客户端、学习库和皮肤等为后续演进；功能范围以本仓库的实际实现为准。
- 源码及本项目自有素材采用 [GNU GPL v3](LICENSE)。分发修改版本时，请保留许可、署名及修改说明，并按 GPL 提供对应源码。
- 第三方依赖保留各自许可证，见 [第三方声明](THIRD_PARTY_NOTICES.md)。本项目不对第三方商标主张权利。
- README 徽章由 [Shields.io](https://shields.io/) 生成，用于展示本项目的构建验证环境、许可证、版本和存储方式。

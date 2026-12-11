[English](local-sharing.en.md) | [简体中文](local-sharing.md)

# 可选的同机学习库共享

该功能通过 [Android ContentProvider](https://developer.android.com/guide/topics/providers/content-provider-basics) 在同一台手机交换学习资料，不经过网络同步服务器。新安装默认关闭。

在独立版「设置 → 同机学习库共享」开启开关并确认授权，再重新打开兼容嵌入版的学习库。关闭后不再交换，两个 App 已保存的本地资料都保留。更换宿主签名后需要重新确认。

## 授权与范围

- 独立版包名为 `io.github.alervery.bindai`，接口 authority 为 `io.github.alervery.bindai.library`。
- 当前只允许用户确认的 `tv.danmaku.bili` 宿主。授权时从当前手机读取宿主证书，保存于应用私有设置，不在源码或 APK 中预置作者宿主的签名。
- 每次连接及处理消息前检查调用 UID、包名、当前证书和开关状态。关闭后，已经打开的连接也不能继续读写。
- 外部调用只允许 `sharingIndex` 和 `reconcileRecord`。接口不开放模型配置、账号、输入草稿、推理或文件路径访问。
- 嵌入客户端也必须核对独立版包名和可信发布证书。自行构建时，Agent 应使用自己实际分发 APK 的证书，不能略过身份核验。
- 宿主需在 Manifest 的 `<queries>` 中声明独立版包名，供 Android 核对接收端身份。扩展其他宿主时应增加明确授权流程，不能直接允许所有应用。

## 消息格式

调用 `ContentResolver.call(Uri.parse("content://io.github.alervery.bindai.library"), "exchange", null, null)`。授权成功后返回 Bundle，其中 `fd` 为可靠 socket 的 `ParcelFileDescriptor`。

每条连接只交换一次：4 字节大端长度，随后为对应长度的 UTF-8 JSON。帧上限 8 MiB，单条学习记录上限 1 MiB；原文最多 120,000 字符，问答最多 40 条。

请求目录：

```json
{"method":"sharingIndex","args":{}}
```

成功响应的 `result.records` 是 `[{"id":"记录 UUID","hash":"内容 SHA-256"}]`，包括回收站条目。失败响应使用 `ok:false`、`code` 和 `error`。

逐条交换：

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

`entry` 为 `null` 表示客户端还没有这条记录。`study` 必须包含有效的 `id`、`title` 和 `createdAt`。成功响应的 `result.entries` 包含应保存的完整记录；发生冲突时包含原记录和冲突副本，`result.conflict` 为 `true`。

## 本地保存与冲突

客户端先提交自己的本地记录，再尝试交换；未授权、连接失败或取消不能让已提交的本地写入变成失败。读取时先交换可取得独立版的新内容，原文和问答仍从当前 App 的本地副本读取。

以公共源码中的 `LocalLibraryTransfer` 为哈希和合并实现参考。哈希包含学习正文、原文和问答，排除本地版本号及同步状态。只有一端改变时接收该修改；两端从同一检查点分别修改时保留双方内容。冲突副本使用稳定编号，重试不会重复创建同一副本。

按记录交换并在本地成功保存后更新检查点；不要把整个学习库塞进一个请求，也不要在断开、关闭共享时删除另一端或本端的资料。收藏、隐私标记和回收站状态属于学习记录，参与交换。草稿和接口设置继续各自保存。

公开发行仍只提供独立版和浏览器扩展；宿主整合 APK 与嵌入模块不在下载列表中。嵌入实现步骤见 [展示与实现思路](embedded-showcase.md)。

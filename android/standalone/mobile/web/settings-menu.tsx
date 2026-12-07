import { CharacterImage, useAppearanceSummary } from '../../../../mobile-src/shared/appearance'
import { Brain, Captions, SlidersHorizontal, Sun, Info, Link2, ChevronRight, ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { call, type Settings } from './bridge'
import type { CloudAsrSettings } from './cloud-asr'

export type SettingsSection = 'home' | 'ai' | 'source' | 'summary' | 'appearance' | 'sharing' | 'about'
export type AppInfo = { versionName: string; versionCode: number }
export const settingsTitles: Record<SettingsSection, string> = {
  home: '设置',
  ai: '模型接口密钥',
  source: '字幕与转写',
  summary: '总结偏好',
  appearance: '外观',
  sharing: '同机学习库共享',
  about: '关于',
}

export function SettingsHome({
  settings,
  cloud,
  bili,
  template,
  dark,
  info,
  onOpen,
  onLogin,
}: {
  settings: Settings
  cloud: CloudAsrSettings
  bili: boolean
  template: string
  dark: boolean
  info: AppInfo | null
  onLogin: () => void
  onOpen: (section: SettingsSection) => void
}) {
  const appearanceStatus = useAppearanceSummary(dark)
  const groups = [
    {
      label: '服务与账户',
      entries: [
        {
          id: 'ai',
          icon: Brain,
          detail: '总结模型与云转写 · 接口、密钥和额度',
          status: `${settings.hasKey ? settings.model : '总结待配置'} · ${
            cloud.enabled && cloud.hasKey ? '云转写已开启' : '转写未开启'
          }`,
        },
      ],
    },
    {
      label: '学习与显示',
      entries: [
        { id: 'summary', icon: SlidersHorizontal, detail: '总结模板 · 总结后优先展示', status: template },
        { id: 'appearance', icon: Sun, detail: '阅读主题与绊代酱皮肤', status: appearanceStatus },
        { id: 'sharing', icon: Link2, detail: '同一手机的学习资料互通 · 默认关闭', status: '查看与管理' },
      ],
    },
    {
      label: '应用信息',
      entries: [
        {
          id: 'login',
          icon: Captions,
          detail: '读取字幕、音轨和评论',
          status: bili ? '已登录，可重新登录' : '登录 B 站',
        },
        { id: 'about', icon: Info, detail: '当前版本 · 开发参考', status: info ? `v${info.versionName}` : '查看详情' },
      ],
    },
  ] as const
  return (
    <div className="m-settings-home">
      <div className="m-settings-intro">
        <span>按你的习惯，慢慢调整</span>
        <p>服务、学习与阅读，各有自己的位置。</p>
      </div>
      {groups.map((group) => (
        <section className="m-settings-group" key={group.label}>
          <h3>{group.label}</h3>
          <div className="m-settings-rows">
            {group.entries.map((entry) => (
              <button
                key={entry.id}
                aria-label={entry.id === 'login' ? 'B 站登录' : settingsTitles[entry.id]}
                onClick={() => (entry.id === 'login' ? onLogin() : onOpen(entry.id))}
                className="m-settings-row"
              >
                <span className={`m-settings-icon is-${entry.id}`}>
                  <entry.icon size={21} strokeWidth={1.7} />
                </span>
                <span className="m-settings-row-copy">
                  <strong>{entry.id === 'login' ? 'B 站登录' : settingsTitles[entry.id]}</strong>
                  <small>{entry.detail}</small>
                  <em>{entry.status}</em>
                </span>
                <ChevronRight size={18} />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

export function AboutApp({ info, onExportDiagnostics }: { info: AppInfo | null; onExportDiagnostics: () => void }) {
  const [checking, setChecking] = useState(false)
  const [updateMessage, setUpdateMessage] = useState('')
  const checkUpdate = async () => {
    if (checking) return
    setChecking(true)
    setUpdateMessage('')
    try {
      const release = await call<{ status: string; versionName?: string }>('checkAndroidUpdate')
      const message = {
        current: '已安装当前发布版',
        ahead: '已安装版本高于当前发布版',
        available: '可更新到 v' + release.versionName,
        unpublished: '独立版还没有发布记录',
      }[release.status]
      setUpdateMessage(message || '未能识别更新清单，请查看发布页')
    } catch (error) {
      setUpdateMessage(error instanceof Error ? error.message : '无法检查更新，请查看发布页')
    } finally {
      setChecking(false)
    }
  }
  return (
    <div className="m-about-app">
      <div className="m-about-identity">
        <CharacterImage src="./bindai-icon.png" alt="" />
        <h3>绊代酱总结</h3>
        <p>把看过的，变成自己的。</p>
      </div>
      <dl className="m-about-version">
        <div>
          <dt>当前 APP 版本</dt>
          <dd>{info ? `v${info.versionName}` : '浏览器预览 · 未安装 APK'}</dd>
        </div>
        {info && (
          <div>
            <dt>版本号</dt>
            <dd>{info.versionCode}</dd>
          </div>
        )}
      </dl>
      {info && (
        <section className="m-about-reference">
          <h3>版本更新</h3>
          <button className="m-secondary" onClick={() => void checkUpdate()} disabled={checking}>
            {checking ? '正在检查…' : '检查更新'}
          </button>
          {updateMessage && <p role="status">{updateMessage}</p>}
          <button className="m-secondary" onClick={() =>
            void call('openExternal', { url: 'https://github.com/Alervery/bindai/releases/latest' })
              .catch(() => setUpdateMessage('无法打开 GitHub 发布页'))}>
            打开 GitHub 发布页
          </button>
        </section>
      )}
      <section className="m-about-reference">
        <h3>AI 失败记录</h3>
        <p>失败时在本机保存原始响应、校验错误和自动修正结果。记录可能包含原文、评论或对话内容。</p>
        <button className="m-secondary" onClick={onExportDiagnostics}>
          导出 AI 失败记录
        </button>
      </section>
      <section className="m-about-reference">
        <h3>开发参考</h3>
        <p>本 APP 的开发参考了 BibiGPT-v1。</p>
        <p>感谢原项目对视频内容总结与学习体验的探索。</p>
        <a href="https://github.com/JimmyLv/BibiGPT-v1" target="_blank" rel="noreferrer">
          查看 BibiGPT-v1 项目 <ExternalLink size={15} />
        </a>
      </section>
    </div>
  )
}

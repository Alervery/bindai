import { CharacterImage, useAppearanceSummary } from '../../shared/appearance'
import { Brain, Captions, SlidersHorizontal, Sun, Info, ChevronRight, ExternalLink } from 'lucide-react'
import type { Settings } from './bridge'
import type { CloudAsrSettings } from './cloud-asr'

export type SettingsSection = 'home' | 'ai' | 'source' | 'summary' | 'appearance' | 'about'
export type AppInfo = { versionName: string; versionCode: number }
export const settingsTitles: Record<SettingsSection, string> = {
  home: '设置',
  ai: '模型接口密钥',
  source: '字幕与转写',
  summary: '总结偏好',
  appearance: '外观',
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
        { id: 'summary', icon: SlidersHorizontal, detail: '自动总结 · 总结模板 · 优先展示', status: template },
        { id: 'appearance', icon: Sun, detail: '阅读主题与绊代酱皮肤', status: appearanceStatus },
      ],
    },
    {
      label: '应用信息',
      entries: [
        {
          id: 'login',
          icon: Captions,
          detail: '读取字幕、音轨和评论',
          status: location.protocol === 'chrome-extension:' ? '检查网页会话' : bili ? '已登录，可重新登录' : '登录 B 站',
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
      <section className="m-about-reference">
        <h3>AI 失败记录</h3>
        <p>当前视频的任务诊断仅在会话内保留，不建立学习记录。</p>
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

import { useState } from 'react'
import { Plus, Copy, Star, Trash2, FileText, Sparkles } from 'lucide-react'
import {
  type TemplateLibrary,
  type CustomSummaryTemplate,
  templateExamples,
  saveSummaryTemplate,
  removeSummaryTemplate,
} from './summary-templates'
export function SummaryTemplateEditor({
  library,
  onChange,
  onRegenerate,
  canRegenerate,
  busy,
}: {
  library: TemplateLibrary
  onChange: (value: TemplateLibrary) => void
  onRegenerate: (value: TemplateLibrary) => void
  canRegenerate: boolean
  busy: boolean
}) {
  const selected = library.templates.find((t) => t.id === library.selected)
  const [view, setView] = useState<'default' | 'custom'>(selected ? 'custom' : 'default')
  const [draft, setDraft] = useState<Partial<CustomSummaryTemplate>>(
    selected || { name: '', prompt: '', showTimestamps: true },
  )
  const [notice, setNotice] = useState(''),
    [confirmDelete, setConfirmDelete] = useState(false)
  const update = (next: TemplateLibrary) => {
    try {
      onChange(next)
      setNotice('')
    } catch {
      setNotice('本机模板保存失败，未更改默认模板')
    }
  }
  const newDraft = () => {
    setView('custom')
    setDraft({ name: '', prompt: '', showTimestamps: true })
    setNotice('')
    setConfirmDelete(false)
  }
  const save = (generate = false) => {
    if (!draft.name?.trim()) {
      setNotice('请填写模板名称')
      return
    }
    if (!draft.prompt?.trim()) {
      setNotice('请填写提示词内容')
      return
    }
    try {
      const item = {
        ...draft,
        id:
          draft.id ||
          'custom-' +
            Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''),
        updatedAt: new Date().toISOString(),
      } as CustomSummaryTemplate
      const next = saveSummaryTemplate(library, item)
      onChange(next)
      setDraft(next.templates.find((t) => t.id === next.selected)!)
      setNotice('已保存并设为默认模板')
      if (generate) onRegenerate(next)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '模板保存失败')
    }
  }
  return (
    <section className="m-template-panel" aria-label="总结模板">
      <header className="m-template-title">
        <div>
          <FileText size={20} />
          <strong>总结模板</strong>
        </div>
        <button onClick={newDraft} disabled={busy}>
          <Plus size={15} />
          新建
        </button>
      </header>
      <div className="m-template-switch" role="tablist" aria-label="模板设置">
        <button role="tab" aria-selected={view === 'default'} onClick={() => setView('default')}>
          默认配置
        </button>
        <button role="tab" aria-selected={view === 'custom'} onClick={() => setView('custom')}>
          自定义总结
        </button>
      </div>
      <label>
        默认总结模板
        <select
          aria-label="默认总结模板"
          value={library.selected}
          disabled={busy}
          onChange={(e) => {
            const next = { ...library, selected: e.target.value }
            update(next)
            const item = next.templates.find((t) => t.id === next.selected)
            if (item) {
              setDraft(item)
              setView('custom')
            } else setView('default')
          }}
        >
          <option value="A">A · 原版（默认）</option>
          <option value="B">B · 精简概述</option>
          {library.templates.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      {view === 'default' ? (
        <>
          <p className="m-hint">A 保留原版规则；B 强调精简概述。自定义模板可自由规定正文结构，保存后会设为默认。</p>
          <button
            className="m-template-copy"
            disabled={busy}
            onClick={() => {
              const example = templateExamples[0]
              setDraft({
                name: library.selected === 'B' ? '精简概述副本' : '原版风格副本',
                prompt:
                  library.selected === 'B'
                    ? example.prompt + ' 摘要只保留主题、核心结论和必要限定；细节留给亮点与章节。'
                    : example.prompt,
                showTimestamps: true,
              })
              setView('custom')
            }}
          >
            <Copy size={15} />
            复制成自定义模板
          </button>
        </>
      ) : (
        <>
          <aside className="m-template-intro">
            <Sparkles size={18} />
            <div>
              <strong>让总结按你的方式写</strong>
              <p>从下方示例填入，再改成自己的要求。你可以更改标题结构、语言、语气和详略。</p>
            </div>
          </aside>
          <label>
            提示词内容
            <textarea
              aria-label="提示词内容"
              value={draft.prompt || ''}
              maxLength={8000}
              rows={9}
              disabled={busy}
              onChange={(e) => setDraft({ ...draft, prompt: e.target.value })}
              placeholder="例如：只用“岗位速查、入门第一步、别踩的坑”三个标题，岗位用表格比较，建议用短句说明。"
            />
          </label>
          <div className="m-template-count">{(draft.prompt || '').length} / 8000</div>
          <label>
            模板名称
            <input
              aria-label="模板名称"
              maxLength={60}
              value={draft.name || ''}
              disabled={busy}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="给这份模板取个名字"
            />
          </label>
          <label className="m-checkbox">
            <input
              type="checkbox"
              checked={draft.showTimestamps !== false}
              disabled={busy}
              onChange={(e) => setDraft({ ...draft, showTimestamps: e.target.checked })}
            />
            显示正文时间戳（仅有原文依据时）
          </label>
          <div className="m-template-examples" aria-label="模板示例">
            {templateExamples.map((example) => (
              <button
                key={example.name}
                disabled={busy}
                onClick={() => {
                  setDraft({ name: example.name, prompt: example.prompt, showTimestamps: example.showTimestamps })
                  setConfirmDelete(false)
                  setNotice('已填入示例，保存后生效')
                }}
              >
                {example.name}
              </button>
            ))}
          </div>
          <div className="m-template-actions">
            <button disabled={busy} onClick={newDraft}>
              清除草稿
            </button>
            <button disabled={busy} onClick={() => save()}>
              保存并设为默认
            </button>
            <button className="m-primary" disabled={busy || !canRegenerate} onClick={() => save(true)}>
              保存并重新总结
            </button>
          </div>
          {!canRegenerate && (
            <p className="m-hint">打开一条学习记录后，可用新模板重新总结；原记录会保留到你选择覆盖或新建。</p>
          )}
          {draft.id && (
            <div className="m-template-remove">
              {confirmDelete ? (
                <>
                  <span>删除这份模板？旧学习记录会保留。</span>
                  <button
                    onClick={() => {
                      try {
                        update(removeSummaryTemplate(library, draft.id!))
                        newDraft()
                      } catch (error) {
                        setNotice(error instanceof Error ? error.message : '删除失败')
                      }
                    }}
                  >
                    确认删除
                  </button>
                  <button onClick={() => setConfirmDelete(false)}>取消</button>
                </>
              ) : (
                <button disabled={busy} onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={14} />
                  删除模板
                </button>
              )}
            </div>
          )}
        </>
      )}
      {library.selected !== 'A' && (
        <p className="m-template-active">
          <Star size={14} />
          已选择：{library.selected === 'B' ? 'B · 精简概述' : selected?.name}
        </p>
      )}
      {notice && (
        <p className="m-hint" role="status">
          {notice}
        </p>
      )}
    </section>
  )
}

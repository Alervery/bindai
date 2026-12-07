import type { SavedStudy } from '../../lib/local-study'
import { commentMarkdown } from '../../lib/comment-study'

export const exportSections = [
  { id: 'info', label: '原始信息' },
  { id: 'summary', label: '全文总结' },
  { id: 'quick', label: '省流总结' },
  { id: 'chapters', label: '章节 / 时间轴' },
  { id: 'map', label: '思维导图' },
  { id: 'cards', label: '闪记卡' },
  { id: 'actions', label: '行动清单' },
  { id: 'comments', label: '评论总结' },
  { id: 'transcript', label: '完整原文 / 字幕' },
  { id: 'chat', label: 'AI 对话' },
] as const
export type ExportSection = (typeof exportSections)[number]['id']
export type ExportRecord = { study: SavedStudy; transcript: string; chat: Array<{ role: string; text: string }> }

export function availableSections(record: ExportRecord): ExportSection[] {
  const s = record.study
  return exportSections
    .filter(
      ({ id }) =>
        ({
          info: true,
          summary: Boolean(s.summary),
          quick: Boolean(s.quickTake),
          chapters: s.chapters.length > 0,
          map: s.mindmap.length > 0,
          cards: s.flashcards.length > 0,
          actions: Boolean(s.actionPlan),
          comments: Boolean(s.commentAnalysis),
          transcript: Boolean(record.transcript.trim()),
          chat: record.chat.length > 0,
        }[id]),
    )
    .map((option) => option.id)
}
function timeLink(seconds: number | null | undefined, url: string): string {
  if (seconds == null) return ''
  const label =
    seconds >= 3600
      ? `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(
          seconds % 60,
        ).padStart(2, '0')}`
      : `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  return url.startsWith('https://') ? `[${label}](${url}${url.includes('?') ? '&' : '?'}t=${seconds})` : label
}
export function plainText(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '$1（$2）')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1（$2）')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/^```[^\n]*\n|^```\s*$/gm, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^>\s?/gm, '')
}
export function exportFilename(title: string, format: 'md' | 'txt'): string {
  let name = title
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80)
  if (!name || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) name = '学习记录'
  return `${name}.${format}`
}
export function buildExport(record: ExportRecord, sections: ExportSection[], format: 'md' | 'txt'): string {
  const s = record.study,
    available = new Set(availableSections(record)),
    seen = new Set<string>(),
    parts = [`# ${s.title}`]
  for (const id of sections) {
    if (!available.has(id) || seen.has(id)) continue
    seen.add(id)
    if (id === 'info')
      parts.push(
        `## 原始信息\n\n${s.sourceUrl ? `来源：${s.sourceUrl}\n\n` : ''}保存日期：${s.createdAt}\n\n模型：${s.model}`,
      )
    if (id === 'summary') parts.push(s.summary)
    if (id === 'quick' && s.quickTake)
      parts.push(
        `## 省流总结\n\n${s.quickTake.answer}${
          s.quickTake.time !== null ? ` ${timeLink(s.quickTake.time, s.sourceUrl)}` : ''
        }`,
      )
    if (id === 'chapters')
      parts.push(
        '## 时间轴\n\n' +
          s.chapters
            .map(
              (ch) => `### ${ch.title}${ch.time !== null ? ` ${timeLink(ch.time, s.sourceUrl)}` : ''}\n\n${ch.summary}`,
            )
            .join('\n\n'),
      )
    if (id === 'map')
      parts.push(
        '## 思维导图\n\n' +
          s.mindmap
            .map((node) => `### ${node.topic}\n\n${node.points.map((point) => `- ${point}`).join('\n')}`)
            .join('\n\n'),
      )
    if (id === 'cards')
      parts.push(
        '## 闪记卡\n\n' +
          s.flashcards.map((card, i) => `### ${i + 1}. ${card.question}\n\n${card.answer}`).join('\n\n'),
      )
    if (id === 'actions' && s.actionPlan)
      parts.push(
        '## 行动清单\n\n' +
          s.actionPlan.principle +
          '\n\n' +
          s.actionPlan.phases
            .map(
              (phase) =>
                `### ${phase.name}\n\n` +
                phase.items
                  .map(
                    (item) =>
                      `- [${item.done ? 'x' : ' '}] ${item.title}\n${item.steps
                        .map((step) => `  - ${step}`)
                        .join('\n')}\n  - 频次 / 时长：${item.frequency}\n  - 检验标准：${item.criterion}\n  - 类型：${
                        item.basis
                      }${item.evidence ? `\n  - 原文依据：${item.evidence}` : ''}`,
                  )
                  .join('\n\n'),
            )
            .join('\n\n') +
          (s.actionPlan.pitfalls.length
            ? '\n\n### 避坑提醒\n\n' +
              s.actionPlan.pitfalls.map((item) => `- ${item.risk}：${item.practice}`).join('\n')
            : '') +
          (s.actionPlan.resources.length
            ? '\n\n### 相关资源\n\n' + s.actionPlan.resources.map((item) => `- ${item}`).join('\n')
            : ''),
      )
    if (id === 'comments' && s.commentAnalysis) parts.push(commentMarkdown(s.commentAnalysis))
    if (id === 'transcript') parts.push('## 完整原文 / 字幕\n\n' + record.transcript)
    if (id === 'chat')
      parts.push(
        '## AI 对话\n\n' +
          record.chat
            .map((message) => `### ${message.role === 'user' ? '我的问题' : 'AI 回答'}\n\n${message.text}`)
            .join('\n\n'),
      )
  }
  if (!seen.size) throw new Error('请至少选择一项有内容的部分')
  const output = parts.join('\n\n') + '\n'
  return format === 'md' ? output : plainText(output)
}

export function batchExportFiles(records: ExportRecord[], sections: ExportSection[], format: 'md' | 'txt') {
  const files: Array<{ name: string; text: string }> = [],
    skipped: string[] = [],
    seen = new Set<string>()
  for (const record of records) {
    if (seen.has(record.study.id)) continue
    seen.add(record.study.id)
    if (!sections.some((id) => availableSections(record).includes(id))) {
      skipped.push(record.study.title)
      continue
    }
    files.push({
      name: `${String(files.length + 1).padStart(3, '0')}-${exportFilename(record.study.title, format)}`,
      text: buildExport(record, sections, format),
    })
  }
  if (!files.length) throw new Error('所选记录没有勾选部分的内容，请调整选择')
  const encoder = new TextEncoder()
  if (files.reduce((size, file) => size + encoder.encode(file.text).length, 0) > 20 * 1024 * 1024)
    throw new Error('本次导出超过20MB，请减少原文等部分或分批选择')
  return { files, skipped }
}

// Standard UTF-8 ZIP (stored entries) for preview downloads; no external dependency.
export function exportZip(files: Array<{ name: string; text: string }>): ArrayBuffer {
  const encoder = new TextEncoder(),
    parts: Uint8Array[] = [],
    directory: Uint8Array[] = []
  let offset = 0,
    directorySize = 0
  const crc = (bytes: Uint8Array) => {
    let value = 0xffffffff
    for (let index = 0; index < bytes.length; index++) {
      const byte = bytes[index]
      value ^= byte
      for (let i = 0; i < 8; i++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
    }
    return (value ^ 0xffffffff) >>> 0
  }
  for (const file of files) {
    const name = encoder.encode(file.name),
      data = encoder.encode(file.text),
      checksum = crc(data)
    const local = new Uint8Array(30 + name.length),
      view = new DataView(local.buffer)
    view.setUint32(0, 0x04034b50, true)
    view.setUint16(4, 20, true)
    view.setUint16(6, 0x800, true)
    view.setUint16(12, 33, true)
    view.setUint32(14, checksum, true)
    view.setUint32(18, data.length, true)
    view.setUint32(22, data.length, true)
    view.setUint16(26, name.length, true)
    local.set(name, 30)
    parts.push(local, data)
    const central = new Uint8Array(46 + name.length),
      cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x800, true)
    cv.setUint16(14, 33, true)
    cv.setUint32(16, checksum, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, data.length, true)
    cv.setUint16(28, name.length, true)
    cv.setUint32(42, offset, true)
    central.set(name, 46)
    directory.push(central)
    directorySize += central.length
    offset += local.length + data.length
  }
  const end = new Uint8Array(22),
    ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, files.length, true)
  ev.setUint16(10, files.length, true)
  ev.setUint32(12, directorySize, true)
  ev.setUint32(16, offset, true)
  const result = new Uint8Array(offset + directorySize + end.length)
  let position = 0
  for (const part of [...parts, ...directory, end]) {
    result.set(part, position)
    position += part.length
  }
  return result.buffer
}

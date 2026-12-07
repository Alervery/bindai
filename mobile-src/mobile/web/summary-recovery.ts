import { boundary } from './study-flow'
import { splitTranscript } from '../../lib/local-study'

export function isOutputLimit(error: unknown): boolean {
  return error instanceof Error && error.message.includes('[OUTPUT_LIMIT]')
}
export async function prepareSummaryNotes(
  transcript: string,
  request: (prompt: string, thinking: boolean) => Promise<string>,
  progress: (message: string) => void,
  active: () => boolean,
  thinkingFallback = false,
): Promise<string[]> {
  const parts = splitTranscript(transcript)
  if (parts.length <= 1) return []
  const check = () => {
    if (!active()) throw new Error('已取消')
  }
  const notes: string[] = []
  for (let i = 0; i < parts.length; i++) {
    const prompt = `${boundary}\n按顺序整理所有知识点、例子和限制，保留已有时间，不随机删句。\n${parts[i]}`
    for (let attempt = 0; attempt < 2; attempt++) {
      check()
      progress(
        attempt ? `第 ${i + 1}/${parts.length} 段输出达到额度，开启思考重试…` : `整理第 ${i + 1}/${parts.length} 段…`,
      )
      try {
        const text = await request(prompt, attempt === 1)
        check()
        if (!text.trim()) throw new Error('未取得整理内容')
        notes.push(text)
        break
      } catch (error) {
        check()
        if (attempt === 0 && thinkingFallback && isOutputLimit(error)) continue
        throw new Error(
          `原文整理第 ${i + 1}/${parts.length} 段失败：${error instanceof Error ? error.message : '请求失败'}`,
        )
      }
    }
  }
  return notes
}

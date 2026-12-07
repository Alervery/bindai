import { z } from 'zod'

export const MODEL = 'gpt-6.1-sol'
export const studySchema = z.object({
  title: z.string().min(1).max(200),
  summary: z.string().min(1),
  chapters: z
    .array(z.object({ title: z.string(), summary: z.string(), time: z.number().nonnegative().nullable() }))
    .min(1)
    .max(30),
  mindmap: z
    .array(
      z.object({
        topic: z.string(),
        points: z.array(z.string()).min(1).max(12),
        time: z.number().nonnegative().nullable(),
      }),
    )
    .min(1)
    .max(12),
  flashcards: z
    .array(
      z.object({
        question: z.string().min(1),
        answer: z.string().min(1),
        difficulty: z.enum(['简单', '中等', '困难']),
        kind: z.string(),
        time: z.number().nonnegative().nullable(),
      }),
    )
    .min(1)
    .max(40),
})
export type Study = z.infer<typeof studySchema>
export const actionPlanSchema = z.object({
  principle: z.string().trim().min(1).max(600),
  phases: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        items: z
          .array(
            z.object({
              title: z.string().trim().min(1).max(160),
              steps: z.array(z.string().trim().min(1).max(800)).min(1).max(8),
              frequency: z.string().trim().min(1).max(240),
              criterion: z.string().trim().min(1).max(400),
              basis: z.enum(['原文行动', '练习建议']),
              evidence: z.string().max(800),
              time: z.number().int().nonnegative().nullable(),
              done: z.boolean().default(false),
            }),
          )
          .min(1)
          .max(8),
      }),
    )
    .min(1)
    .max(5),
  pitfalls: z.array(z.object({ risk: z.string().min(1).max(400), practice: z.string().min(1).max(800) })).max(8),
  resources: z.array(z.string().trim().min(1).max(200)).max(8).default([]),
})
export type ActionPlan = z.infer<typeof actionPlanSchema>
export type SavedStudy = Study & {
  summaryPromptVersion?: 'A' | 'B'
  summaryTemplate?: { id: string; name: string; prompt?: string; showTimestamps?: boolean }
  thinkingFallbackUsed?: boolean
  originalSourceUrl?: string
  sourceMode?: string
  asrProvider?: string
  asrModel?: string
  quickTake?: { answer: string; evidence: string; time: number | null }
  coverUrl?: string
  actionPlan?: ActionPlan
  commentAnalysis?: import('./comment-study').CommentAnalysis
  id: string
  sourceUrl: string
  sourceId?: string
  sourceAliases?: string[]
  updatedAt?: string
  favorite?: boolean
  private?: boolean
  deletedAt?: string
  effort: 'none' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
  model: string
  reasoningApplied?: boolean
  createdAt: string
}

export function parseStudy(text: string): Study {
  const clean = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  const start = clean.indexOf('{')
  const end = clean.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('模型没有返回完整学习数据，请重新生成。')
  return studySchema.parse(JSON.parse(clean.slice(start, end + 1)))
}

export function splitTranscript(text: string, maxLength = 18000): string[] {
  const chunks: string[] = []
  let remaining = text.trim()
  while (remaining.length > maxLength) {
    const newline = remaining.lastIndexOf('\n', maxLength)
    const cut = newline > maxLength / 2 ? newline + 1 : maxLength
    chunks.push(remaining.slice(0, cut))
    remaining = remaining.slice(cut)
  }
  if (remaining) chunks.push(remaining)
  return chunks
}

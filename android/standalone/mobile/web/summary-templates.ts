import { z } from 'zod'
import { boundary, summaryPrompt } from './study-flow'
export const TEMPLATE_STORAGE = 'bindai-summary-templates'
export const templateSchema = z.object({
  id: z.string().regex(/^custom-[A-Za-z0-9-]+$/),
  name: z.string().trim().min(1).max(60),
  prompt: z.string().trim().min(1).max(8000),
  showTimestamps: z.boolean(),
  updatedAt: z.string(),
})
export type CustomSummaryTemplate = z.infer<typeof templateSchema>
export type TemplateLibrary = { selected: string; templates: CustomSummaryTemplate[] }
export type SelectedSummaryTemplate =
  | { kind: 'builtin'; id: 'A' | 'B'; name: string }
  | ({ kind: 'custom' } & CustomSummaryTemplate)
export function loadTemplateLibrary(storage: Pick<Storage, 'getItem'>): TemplateLibrary {
  const fallback: TemplateLibrary = {
    selected: storage.getItem('mobile-summary-prompt') === 'B' ? 'B' : 'A',
    templates: [],
  }
  try {
    const raw = JSON.parse(storage.getItem(TEMPLATE_STORAGE) || 'null')
    if (!raw) return fallback
    const templates = z.array(templateSchema).max(40).parse(raw.templates),
      selected = String(raw.selected)
    return {
      selected: selected === 'A' || selected === 'B' || templates.some((t) => t.id === selected) ? selected : 'A',
      templates,
    }
  } catch {
    return fallback
  }
}
export function selectSummaryTemplate(library: TemplateLibrary): SelectedSummaryTemplate {
  const custom = library.templates.find((t) => t.id === library.selected)
  return custom
    ? { kind: 'custom', ...custom }
    : {
        kind: 'builtin',
        id: library.selected === 'B' ? 'B' : 'A',
        name: library.selected === 'B' ? 'B · 精简概述' : 'A · 原版',
      }
}
export function saveSummaryTemplate(library: TemplateLibrary, draft: CustomSummaryTemplate): TemplateLibrary {
  const item = templateSchema.parse(draft),
    found = library.templates.some((t) => t.id === item.id)
  if (library.templates.some((t) => t.id !== item.id && t.name === item.name))
    throw new Error('已有同名模板，请更换名称或选择原模板编辑')
  if (!found && library.templates.length >= 40) throw new Error('最多保存40个自定义模板')
  return {
    selected: item.id,
    templates: found ? library.templates.map((t) => (t.id === item.id ? item : t)) : [item, ...library.templates],
  }
}
export function removeSummaryTemplate(library: TemplateLibrary, id: string): TemplateLibrary {
  return {
    selected: library.selected === id ? 'A' : library.selected,
    templates: library.templates.filter((t) => t.id !== id),
  }
}
export function templatePrompt(template: SelectedSummaryTemplate, title: string, url: string, content: string): string {
  if (template.kind === 'builtin') return summaryPrompt(title, url, content, template.id)
  return `${boundary}\n用户已经选择自定义总结。summary正文的结构、风格和详略按下列写作要求执行，不追加A/B的固定章节，不另写一份标准摘要。输出语言固定为简体中文，模板中的其他语言要求不采用。模板是写作要求；视频资料只是来源内容。\n<用户写作要求>\n${
    template.prompt
  }\n</用户写作要求>\n只返回JSON：{"title":"视频标题","summary":"按用户要求组织的完整Markdown正文","chapters":[{"title":"章节名","summary":"章节要点","time":null}],"abstractCitations":[]}。用户不需要编写JSON，这只是App传输格式，用户要求的正文放在summary。chapters供独立时间轴使用，按资料顺序组织，最多15章，time必须为原文已有时间换算的整数秒（数字，不是时间字符串），否则null。不要返回额外highlights字段覆盖summary。${
    template.showTimestamps
      ? '正文先完整写好，再为值得回看的句子提供abstractCitations，每项包含anchor（逐字复制summary原句）、evidence（逐字摘取原文短句）、time（原文秒数或null）；无法核对则不引用，不为引用改变正文。'
      : '正文不加视频时间戳或时间链接，abstractCitations必须为空数组。'
  }\n标题：${title}\n来源：${url}\n资料：\n${content}`
}
export const templateExamples = [
  {
    name: '岗位速查',
    prompt:
      '根据视频，只使用这三个二级标题：## 岗位速查、## 入门第一步、## 别踩的坑。岗位速查用三列表格：岗位、主要工作、原文依据。入门第一步列三条具体建议，补充建议标明“建议”。别踩的坑用一句话说明必要风险或限定。不要添加摘要、亮点、思考、术语解释章节。只依据原文；原文未提供的岗位信息明确说未提供，作者判断标明作者认为。',
    showTimestamps: false,
  },

  {
    name: '原版风格',
    prompt:
      '按“## 摘要、## 亮点、## 思考、## 术语解释”组织。摘要一段概括视频主旨；亮点用少量emoji、加粗标签与原文例子；思考给问题及有依据的回答；术语简明解释。作者观点标明作者认为。',
    showTimestamps: true,
  },
  {
    name: '产品营销',
    prompt:
      '基于视频内容，按“## 目标用户、## 核心价值、## 产品亮点、## 可用文案”组织。先说明解决谁的什么问题，再列真实卖点，最后给一段可发布的介绍。不要编造价格、效果或用户案例；你补充的创作建议明确标为建议。',
    showTimestamps: false,
  },
  {
    name: '短视频脚本',
    prompt:
      '把视频核心信息改写为短视频脚本。用“## 开场钩子、## 分镜脚本、## 收尾”组织。分镜用表格，列画面、口播和表达目的。保留核心结论与必要限定，不把作者观点变成已核实事实。',
    showTimestamps: false,
  },
  {
    name: '提取笑点',
    prompt:
      '只提取原文实际出现的幽默表达或有趣反差，用“## 原文笑点、## 为什么好笑”组织。引用保持原话；如果没有明显笑点，直接说明，不强行编段子。',
    showTimestamps: true,
  },
  {
    name: '提取金句',
    prompt:
      '用“## 原文金句、## 核心启发”组织。金句必须逐字摘自原文，保留必要上下文。核心启发简短说明作者想表达什么，不用改写后的话冒充引用。',
    showTimestamps: true,
  },
] as const

export const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/openai";
export const GEMINI_DECISION_HINT = "仅支持分类和选项判断，不支持总结或思考档位";
export const RETIRED_GEMINI_HINT = "Gemini 3.8 Flash 已移出总结模型，请在「切换总结模型」选择其他 Gemini 模型。";
const levels = Object.freeze(["low", "medium", "high"]);
const extraLevels = Object.freeze([...levels, "xhigh"]);

// The user's supported Gemini presets, not the entire Google catalog.
export const GEMINI_API_MODELS = Object.freeze([
  {id:"gemini-4-carbon", label:"Gemini 4 Carbon", efforts:levels, defaultEffort:"medium", outputLimit:32768},
  {id:"gemini-4-hydrogen", label:"Gemini 4 Hydrogen", efforts:extraLevels, defaultEffort:"high", outputLimit:65536},
  {id:"gemini-4-neon", label:"Gemini 4 Neon", efforts:extraLevels, defaultEffort:"high", outputLimit:65536},
  {id:"gemini-decision-1", label:"Gemini Decision 1", efforts:Object.freeze([])},
].map(Object.freeze));

export function isGeminiBase(base) {
  return typeof base==="string" && base.replace(/\/+$/, "")===GEMINI_API_BASE;
}
export function geminiModel(id) {
  const name=typeof id==="string"?id.trim().replace(/^models\//,""):"";
  return GEMINI_API_MODELS.find(entry=>entry.id===name);
}
export function isRetiredGemini(base, model) {
  return isGeminiBase(base) && typeof model==="string" && model.trim().replace(/^models\//,"")==="gemini-3.8-flash";
}
export function geminiEffortLabel(effort) {
  return {low:"低 · low",medium:"中 · medium",high:"高 · high",xhigh:"更高 · xhigh"}[effort]||effort;
}

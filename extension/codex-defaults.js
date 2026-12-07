export const DEFAULT_CODEX_MODEL = "gpt-6.1-sol";
export function defaultCodexEffort(model) {
  if (!model) return "low";
  return ["low", "medium", "high", "xhigh", "max"].find(level => model.efforts?.includes(level)) || "";
}

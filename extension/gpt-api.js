export const GPT_API_MODELS = ["gpt-6.1-sol", "gpt-6.1-terra", "gpt-6-luna", "gpt-6-astra"];
export function gptEfforts(model) {
  return GPT_API_MODELS.includes(model) ? [
    ...(["gpt-6.1-terra", "gpt-6-luna"].includes(model) ? ["none"] : []),
    "low", "medium", "high", "xhigh", "max"
  ] : [];
}
const ultrafastModels = new Set(["gpt-6.1-sol", "gpt-6-astra", "gpt-6.2-sol", "gpt-6.2-astra"]);
export function supportsGptFast({protocol, model, baseUrl}) {
  if (protocol !== "responses" && protocol !== "chat") return false;
  if (!GPT_API_MODELS.includes(model) && !ultrafastModels.has(model)) return false;
  try {
    return !["api.deepseek.com", "generativelanguage.googleapis.com", "api.anthropic.com"].includes(new URL(baseUrl).hostname);
  } catch {
    return false;
  }
}
export function supportsGptUltrafast(profile) {
  return profile.protocol === "responses" && ultrafastModels.has(profile.model) && supportsGptFast(profile);
}
export function gptServiceTier(profile) {
  if (profile.gptServiceTier === "priority" && supportsGptFast(profile)) return "priority";
  if (profile.gptServiceTier === "ultrafast" && supportsGptUltrafast(profile)) return "ultrafast";
  return "default";
}
export const MODEL_FIELDS = ["protocol", "baseUrl", "model", "apiKey", "effort", "sendReasoning", "maxOutputTokens", "gptServiceTier"];
export function modelProfile(config) {
  return Object.fromEntries(MODEL_FIELDS.filter(key => config?.[key] !== undefined).map(key => [key, config[key]]));
}
export function archiveProfiles(config, extra) {
  const profiles = [...(config.providerProfiles || [])];
  for (const item of [config.protocol === "codex" ? config.directProvider : config, extra]) {
    if (!item?.baseUrl || !item?.apiKey || item.protocol === "codex") continue;
    const prior = profiles.findIndex(p => p.baseUrl === item.baseUrl);
    if (prior >= 0) profiles.splice(prior, 1);
    profiles.push(modelProfile(item));
  }
  return profiles;
}

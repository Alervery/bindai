export const THEME_KEY = "mobile-theme";
export const SKIN_KEY = "mobile-skin";
export const APPEARANCE_EVENT = "bindai-appearance-change";
export function themeMode(value) {
  return value === "dark" || value === "system" ? value : "light";
}
export function skinMode(value) { return value === "original" ? "original" : "catgirl"; }
export function resolvedDark(theme, systemDark) {
  return themeMode(theme) === "system" ? Boolean(systemDark) : theme === "dark";
}
export function skinAsset(path, skin) {
  if (skinMode(skin) !== "catgirl" || typeof path !== "string") return path;
  return path.replace(/(^|\/)(bindai-(?:icon|character|library-banner))\.(?:png|webp)(?=[?#]|$)/,
    (_all, slash, name) => slash + name + "-catgirl.png");
}
export function appearanceLabel(theme, skin) {
  return ({light:"浅色模式",dark:"夜间模式",system:"跟随系统"}[themeMode(theme)]) +
    " · " + (skinMode(skin) === "catgirl" ? "猫娘版绊代酱" : "原版绊代酱");
}

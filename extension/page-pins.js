import "./shared.js";

const B = globalThis.Bindai;
const savedPrefix = "bindai.pin.page.v1.";
const tabPrefix = "bindai.pin.tab.v1.";
const pageHost = "bindai-page-pinned-summary";
const videoHosts = ["https://www.bilibili.com/*", "https://bilibili.com/*",
  "https://www.youtube.com/*", "https://youtube.com/*"];
export const PINNED_URL = chrome.runtime.getURL("mobile/pinned.html");
const pending = new Map();

function inTabOrder(tabId, task) {
  const next = (pending.get(tabId) || Promise.resolve()).catch(() => {}).then(task);
  pending.set(tabId, next);
  return next.finally(() => {
    if (pending.get(tabId) === next) pending.delete(tabId);
  });
}

async function tabState(tab, previous) {
  const key = B.parseWatch(tab.url)?.key;
  if (!key) {
    if (previous) await chrome.storage.session.remove(tabPrefix + tab.id);
    return { available: false, pinned: false };
  }
  if (previous?.key === key) return previous;
  const savedKey = savedPrefix + key;
  const pinned = (await chrome.storage.local.get(savedKey))[savedKey] === true;
  const state = { available: true, key, pinned, token: pinned ? crypto.randomUUID() : "" };
  await chrome.storage.session.set({ [tabPrefix + tab.id]: state });
  return state;
}

const getTabPreference = async tabId => (await chrome.storage.session.get(tabPrefix + tabId))[tabPrefix + tabId];

// Executed in the top frame's isolated world. Only the small summary frame
// covers the webpage; clicks everywhere else remain normal page clicks.
function renderPin(id, expectedUrl, frameUrl) {
  if (location.href !== expectedUrl || !document.documentElement) return false;
  const existing = globalThis.__bindaiPagePin;
  if (frameUrl && existing?.url === frameUrl && existing.node.isConnected) return true;
  document.getElementById(id)?.remove();
  globalThis.__bindaiPagePin = null;
  if (!frameUrl) return true;

  const container = document.createElement("div");
  container.id = id;
  container.style.cssText = "all:initial!important;display:block!important;position:fixed!important;" +
    "z-index:2147483647!important;top:12px!important;right:12px!important;" +
    "width:min(520px,calc(100vw - 24px))!important;height:min(680px,calc(100dvh - 24px))!important;" +
    "overflow:hidden!important;border-radius:12px!important;background:#f5f7fc!important;" +
    "box-shadow:0 8px 36px #1528415c!important";
  const frame = document.createElement("iframe");
  frame.title = "绊代酱网页置顶总结";
  frame.allow = "clipboard-write";
  frame.style.cssText = "display:block;width:100%;height:100%;border:0";
  frame.src = frameUrl;
  container.attachShadow({ mode: "closed" }).append(frame);
  document.documentElement.append(container);
  globalThis.__bindaiPagePin = { node: container, url: frameUrl };
  return true;
}

async function showTabPin(tab, state) {
  if (tab.discarded || !tab.url) return false;
  const frame = state.pinned ? PINNED_URL + "?tab=" + tab.id + "#" + state.token : "";
  const [result] = await chrome.scripting.executeScript({
    target: { tabId: tab.id, frameIds: [0] },
    func: renderPin,
    args: [pageHost, tab.url, frame],
  });
  return result?.result === true;
}

export function pagePinStatus(tabId) {
  if (!Number.isInteger(tabId)) return Promise.resolve({ available: false, pinned: false });
  return inTabOrder(tabId, async () => {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) return { available: false, pinned: false };
    const state = await tabState(tab, await getTabPreference(tabId));
    return { available: state.available, pinned: state.pinned };
  });
}

export function setPagePin(tabId, key, enabled) {
  if (!Number.isInteger(tabId) || typeof enabled !== "boolean")
    return Promise.reject(B.fail("pin", "请先打开 B 站或 YouTube 的视频页。"));
  return inTabOrder(tabId, async () => {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab || !key || B.parseWatch(tab.url)?.key !== key)
      throw B.fail("pin", "网页已切换，请在当前视频重新打开绊代酱。");
    const previous = await getTabPreference(tabId);
    const storedKey = savedPrefix + key;
    const rememberedToken = previous?.key === key ? previous.token : "";
    const token = enabled ? rememberedToken || crypto.randomUUID() : "";
    const state = { available: true, key, pinned: enabled, token };
    await chrome.storage.session.set({ [tabPrefix + tabId]: state });
    if (enabled) await chrome.storage.local.set({ [storedKey]: true });
    else await chrome.storage.local.remove(storedKey);
    const shown = await showTabPin(tab, state).catch(() => false);
    if (!shown) throw B.fail("pin", "网页置顶设置已保存。请刷新当前视频页后查看。");
    return { available: true, pinned: enabled };
  });
}

export async function trustedPinnedFrame(sender) {
  const id = sender?.tab?.id;
  if (sender?.id !== chrome.runtime.id || !Number.isInteger(id) || !(sender.frameId > 0)) return false;
  const prefix = PINNED_URL + "?tab=" + id + "#";
  if (!sender.url?.startsWith(prefix)) return false;
  const state = await getTabPreference(id);
  if (!state?.pinned || !state.token || sender.url !== prefix + state.token) return false;
  const tab = await chrome.tabs.get(id).catch(() => null);
  return B.parseWatch(tab?.url)?.key === state.key;
}

function syncTab(tabId) {
  return inTabOrder(tabId, async () => {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab || tab.discarded) return;
    const previous = await getTabPreference(tabId);
    const state = await tabState(tab, previous);
    if (state.pinned || previous?.pinned) await showTabPin(tab, state);
  });
}

export function installPagePins() {
  const restore = () => {
    void chrome.tabs.query({ url: videoHosts }).then(tabs => Promise.allSettled(
      tabs.filter(tab => Number.isInteger(tab.id) && B.parseWatch(tab.url)).map(tab => syncTab(tab.id))
    )).catch(() => {});
  };
  chrome.runtime.onStartup.addListener(restore);
  chrome.runtime.onInstalled.addListener(restore);
  chrome.tabs.onUpdated.addListener((id, changes, tab) => {
    if (!changes.url && !(changes.status === "complete" && B.parseWatch(tab.url))) return;
    void syncTab(id).catch(() => {});
  });
  chrome.tabs.onRemoved.addListener(id => {
    void inTabOrder(id, () => chrome.storage.session.remove(tabPrefix + id)).catch(() => {});
  });
}

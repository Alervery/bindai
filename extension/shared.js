/* Shared pure helpers for the extension worker, isolated script, and panel. */
(() => {
  "use strict";
  const LIMIT = 360000;
  const LIMIT_CUES = 24000;
  const defaults = Object.freeze({
    engine: "auto", protocol: "chat", baseUrl: "", model: "",
    apiKey: "", extraPrompt: "", theme: "light", skin: "catgirl",
    sendReasoning: true, effort: "low", maxOutputTokens: 0,
    gptServiceTier: "default", codexFast: false,
    asrProvider: "custom", asrEnabled: true, asrBaseUrl: "", asrModel: "whisper-1", asrKey: ""
  });
  function fail(code, message) {
    return Object.assign(new Error(message), {code});
  }
  function parseWatch(value) {
    let u;
    try { u = new URL(value); } catch { return null; }
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    if (["www.bilibili.com", "bilibili.com"].includes(u.hostname)) {
      const m = u.pathname.match(/^\/video\/(BV[0-9a-zA-Z]{10}|av\d{1,16})(?:\/)?$/);
      if (!m) return null;
      const part = Number(u.searchParams.get("p") || "1");
      if (!Number.isSafeInteger(part) || part < 1 || part > 10000) return null;
      const id = m[1];
      return {site: "bilibili", label: "B 站", id, part, key: "b:" + id + ":" + part,
        url: "https://www.bilibili.com/video/" + id + (part > 1 ? "?p=" + part : "")};
    }
    if (["www.youtube.com", "youtube.com"].includes(u.hostname) && u.pathname === "/watch") {
      const id = u.searchParams.get("v");
      if (!/^[\w-]{11}$/.test(id || "")) return null;
      return {site: "youtube", label: "YouTube", id, part: 1, key: "y:" + id,
        url: "https://www.youtube.com/watch?v=" + id};
    }
    return null;
  }
  function timeLabel(value) {
    if (value == null || !Number.isFinite(Number(value)) || Number(value) < 0) return "";
    const s = Math.floor(Number(value));
    const pad = n => String(n).padStart(2, "0");
    return (s >= 3600 ? pad(Math.floor(s / 3600)) + ":" : "") + pad(Math.floor(s / 60) % 60) + ":" + pad(s % 60);
  }
  function toSeconds(x) {
    if (x == null || x === "") return null;
    if (typeof x === "number" || /^\d+(?:\.\d+)?$/.test(String(x))) {
      const n = Number(x);
      return Number.isFinite(n) && n >= 0 && n <= 1e7 ? n : null;
    }
    const m = String(x).trim().match(/^(?:(\d{1,3}):)?(\d{1,3}):(\d{2})(?:[.,](\d{1,3}))?$/);
    if (!m || Number(m[3]) >= 60 || (m[1] && Number(m[2]) >= 60)) return null;
    return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number("0." + (m[4] || "0"));
  }
  function captionText(x) {
    const entities = {amp:"&", lt:"<", gt:">", quot:'"', apos:"'", nbsp:" ", "#39":"'"};
    return String(x ?? "").replace(/<\/?[a-z][^>]{0,180}>/gi, "")
      .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, key) => {
        if (Object.hasOwn(entities, key.toLowerCase())) return entities[key.toLowerCase()];
        if (!key.startsWith("#")) return whole;
        const n = key[1]?.toLowerCase() === "x" ? parseInt(key.slice(2), 16) : Number(key.slice(1));
        return n >= 32 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : " ";
      }).replace(/[\u200b\uFEFF]/g, "").replace(/\s+/g, " ").trim();
  }
  function normalizeCues(rows) {
    let size = 0;
    const cues = [];
    for (const row of rows || []) {
      const text = captionText(row?.text ?? row?.content);
      if (!text) continue;
      const time = toSeconds(row.time ?? row.from ?? row.start);
      let end = toSeconds(row.end ?? row.to);
      if (end != null && (time == null || end < time)) end = null;
      const prev = cues.at(-1);
      if (prev?.text === text && (time === prev.time || (time != null && prev.time != null && Math.abs(time - prev.time) < 2))) continue;
      size += text.length;
      if (size > LIMIT || cues.length >= LIMIT_CUES) throw fail("too_long", "字幕超过扩展可处理的上限。请导入较短的字幕片段；没有截断后生成总结。");
      cues.push({time, end, text});
    }
    if (cues.length > 1 && cues.every(c => c.time != null)) cues.sort((a, b) => a.time - b.time);
    return cues;
  }
  function importedCues(input) {
    const text = String(input || "").replace(/^\uFEFF/, "").replace(/\r/g, "").trim();
    if (text.length > LIMIT * 2) throw fail("too_long", "字幕文件太长，请分段导入。");
    const time = "(?:\\d{1,3}:)?\\d{1,3}:\\d{2}(?:[.,]\\d{1,3})?";
    const cueTiming = new RegExp("^\\s*(" + time + ")\\s*-->\\s*(" + time + ")");
    const timedLine = new RegExp("^\\s*(?:\\[(" + time + ")\\]|(" + time + ")(?:\\s+|\\s*[｜|]\\s*))\\s*(.+)$");
    if (text.includes("-->")) {
      const rows = [];
      const lines = text.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const m = cueTiming.exec(lines[i]);
        if (!m) continue;
        let value = "";
        for (let j = i + 1; j < lines.length && lines[j].trim() && !cueTiming.test(lines[j]); j++) {
          if (/^\d+$/.test(lines[j].trim()) && cueTiming.test(lines[j + 1] || "")) break;
          value += " " + lines[j];
        }
        rows.push({time:m[1], end:m[2], text:value});
      }
      if (rows.length) return normalizeCues(rows);
    }
    return normalizeCues(text.split(/\n+/).filter(Boolean).map(line => {
      const m = timedLine.exec(line);
      return m ? {time: m[1] || m[2], text: m[3]} : {time:null, text:line};
    }));
  }
  function cueLines(cues) {
    return (cues || []).map(c => (c.time == null ? "" : "[" + timeLabel(c.time) + "] ") + c.text);
  }
  function batchLines(lines, limit = 14000) {
    const batches = [];
    let part = "";
    for (const line of lines) {
      const pieces = line.length > limit ? line.match(new RegExp("[\\s\\S]{1," + limit + "}", "gu")) : [line];
      for (const chunk of pieces) {
        if (part && part.length + chunk.length + 1 > limit) { batches.push(part); part = ""; }
        part += (part ? "\n" : "") + chunk;
      }
    }
    if (part) batches.push(part);
    return batches;
  }
  function verifiedTime(value, cues) {
    const proposed = toSeconds(value);
    if (proposed == null) return null;
    let hit = null;
    let diff = 7.01;
    for (const {time} of cues || []) {
      if (time == null) continue;
      const delta = Math.abs(time - proposed);
      if (delta < diff) { hit = time; diff = delta; }
    }
    return hit;
  }
  function trimText(value, n) {
    return typeof value === "string" ? value.trim().slice(0,n) : "";
  }
  function parseModelOutput(raw, cues) {
    let s = trimText(raw, 55000);
    if (!s) throw fail("bad_model", "模型返回空正文。请检查模型名称和接口协议。");
    s = s.replace(/^\x60{3}(?:json)?\s*/i,"").replace(/\s*\x60{3}\s*$/,"").trim();
    if (!s.startsWith("{") || !s.endsWith("}")) throw fail("bad_model", "模型未返回可识别的总结结构，请重试或更换模型。");
    let r;
    try { r = JSON.parse(s); } catch { throw fail("bad_model", "模型返回的总结不完整，请重试或更换模型。"); }
    const summary = trimText(r.summary, 9000);
    if (!summary) throw fail("bad_model", "模型没有返回总结正文。");
    const chapters = (Array.isArray(r.chapters) ? r.chapters : []).slice(0,24).flatMap(item => {
      const title = trimText(item?.title,100);
      const note = trimText(item?.summary ?? item?.note,1250);
      if (!title || !note) return [];
      return [{title, summary:note, time:verifiedTime(item.time ?? item.timestamp, cues)}];
    });
    const keyPoints = (Array.isArray(r.keyPoints) ? r.keyPoints : []).slice(0,12).map(x => trimText(x,450)).filter(Boolean);
    return {summary, keyPoints, chapters};
  }
  const stopWords = new Set(["就是","这个","那个","然后","我们","你们","他们","可以","因为","所以","一下","there","with","that","this","have","will","just","from","they","then","very","about","what","really","like","your","you're"]);
  function excerptSummary(cues) {
    if (!cues.length) throw fail("no_captions", "当前视频没有可用字幕。");
    const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("zh", {granularity:"word"}) : null;
    const tokens = text => (segmenter
      ? [...segmenter.segment(text.toLowerCase())].filter(s => s.isWordLike && s.segment.length > 1).map(s => s.segment)
      : text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []).filter(x => !stopWords.has(x));
    const spans = [];
    let span = null;
    for (const cue of cues) {
      if (!span || span.text.length >= 88 || /[。！？.!?]$/.test(span.text) || (cue.time != null && span.time != null && cue.time - span.time >= 18)) {
        if (span) spans.push(span);
        span = {time:cue.time, text:cue.text};
      } else {
        span.text += " " + cue.text;
      }
    }
    if (span) spans.push(span);
    const counts = new Map();
    for (const s of spans) {
      s.tokens = [...new Set(tokens(s.text))];
      for (const t of s.tokens) counts.set(t, (counts.get(t)||0)+1);
    }
    const score = s => s.tokens.reduce((sum,t) => sum + Math.log(1+(counts.get(t)||0)),0) / Math.sqrt(Math.max(1,s.tokens.length))
      + Math.min(1.4,s.text.length/110);
    const first=spans.find(x=>x.time!=null)?.time;
    const last=spans.findLast(x=>x.time!=null)?.time;
    const elapsed=first!=null&&last!=null?Math.max(0,last-first):0;
    const groups = Math.min(spans.length, 7, Math.max(1,Math.ceil(spans.length/7),Math.ceil(elapsed/95)));
    const chapters = [];
    const keyPoints = [];
    for (let i=0;i<groups;i++) {
      const group = spans.slice(Math.floor(i * spans.length/groups), Math.floor((i+1) * spans.length/groups));
      const picked = [...group].sort((a,b)=>score(b)-score(a)).slice(0, Math.min(2, group.length));
      const best = picked[0];
      picked.sort((a,b)=>group.indexOf(a)-group.indexOf(b));
      const shorten = (s,n) => s.length > n ? s.slice(0,n-1)+"…" : s;
      keyPoints.push(shorten(best.text,170));
      chapters.push({title:"片段 "+(i+1), time:picked[0].time, summary:picked.map(c=>shorten(c.text,260)).join("\n")});
    }
    return {summary:keyPoints.slice(0,3).join("\n\n"), keyPoints, chapters};
  }
  function cleanTitle(value, site) {
    const text = trimText(value,400);
    return text.replace(site === "youtube" ? /\s*[-–]\s*YouTube\s*$/i : /\s*_哔哩哔哩(?:_bilibili)?\s*$/i, "").trim();
  }
  function exportMarkdown(record) {
    const r = record?.result;
    if (!r) return "";
    const title = record.video.title || "视频总结";
    const parts = ["# " + title, "\n" + record.video.url, "\n来源：" + record.source.label, "\n## 全文总结\n\n" + r.summary];
    if (r.keyPoints.length) parts.push("\n## 要点\n\n" + r.keyPoints.map(x=>"- "+x).join("\n"));
    if (r.chapters.length) parts.push("\n## 时间轴\n\n" + r.chapters.map(c=>"### "+(c.time != null ? timeLabel(c.time)+" " : "")+c.title+"\n\n"+c.summary).join("\n\n"));
    return parts.join("\n")+"\n";
  }
  function hostConfig(base) {
    let u;
    try { u=new URL(String(base || "").trim()); } catch { throw fail("settings","请输入完整的服务地址，例如 https://api.deepseek.com。"); }
    if (!(u.protocol === "https:" || (u.protocol === "http:" && ["localhost","127.0.0.1"].includes(u.hostname))) || u.username || u.password || u.search || u.hash) {
      throw fail("settings","服务地址须为 HTTPS，或使用本机 localhost / 127.0.0.1 的 HTTP 地址。");
    }
    return {base:u.origin+u.pathname.replace(/\/+$/,""), originPattern:u.protocol+"//"+u.hostname+"/*"};
  }
  globalThis.Bindai = Object.assign(globalThis.Bindai || {}, {
    LIMIT, defaults, fail, parseWatch, timeLabel, toSeconds, captionText, normalizeCues,
    importedCues, cueLines, batchLines, verifiedTime, parseModelOutput, excerptSummary,
    cleanTitle, trimText, exportMarkdown, hostConfig
  });
})();

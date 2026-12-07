// Serialized by chrome.scripting. Keep it self-contained and return only video data.
export async function pageProbe(expected, mode) {
  const u = new URL(location.href);
  const part = Number(u.searchParams.get("p") || 1);
  const isYT = expected.site === "youtube";
  const match = isYT
    ? u.pathname === "/watch" && u.searchParams.get("v") === expected.id
    : u.pathname.replace(/\/$/,"") === "/video/" + expected.id && part === expected.part;
  if (!match) return {changed:true};
  const media = document.querySelector(isYT ? "#movie_player video.html5-main-video, #movie_player video" : "#bilibili-player video, #playerWrap video, .bpx-player-video-wrap video");
  const duration = Number.isFinite(media?.duration) && media.duration > 0 ? media.duration : null;
  const title = document.querySelector(isYT ? "ytd-watch-metadata h1, #title h1" : "h1.video-title, #viewbox_report h1")?.textContent?.trim()
    || document.title;
  if (!isYT) {
    const state = window.__INITIAL_STATE__;
    const data = state?.videoData;
    if (String(data?.bvid) !== expected.id && "av" + data?.aid !== expected.id) return {title,duration};
    const item = data.pages?.find(p => Number(p.page) === expected.part);
    return {title: data.title || title, duration: Number(item?.duration) || duration,
      aid:Number(data.aid), cid:Number(item?.cid || (expected.part === 1 ? data.cid : 0)), upMid:Number(data.owner?.mid)||null, partName:item?.part || ""};
  }
  if (mode !== "captions") return {title,duration};
  const get = (o,k) => { try { return o?.get?.(k); } catch { return null; } };
  const player = document.querySelector("#movie_player");
  const flex = document.querySelector("ytd-watch-flexy");
  if (flex?.getAttribute("video-id") && flex.getAttribute("video-id") !== expected.id) return {changed:true};
  let active;
  try { active = player?.getPlayerResponse?.(); } catch {}
  const response = [active, window.ytInitialPlayerResponse, flex?.playerResponse, flex?.data?.playerResponse]
    .find(v=>v?.videoDetails?.videoId === expected.id);
  const freshMedia = response || flex?.getAttribute("video-id") === expected.id;
  if (response?.videoDetails?.isLiveContent && !duration) return {title,duration,live:true};
  const cuesFromMedia = () => {
    const rows = [];
    for (const track of media?.textTracks || []) {
      if (!["captions","subtitles"].includes(track.kind) || !track.cues?.length) continue;
      for (const cue of Array.from(track.cues).slice(0,24001)) rows.push({time:cue.startTime, end:cue.endTime, text:cue.text});
      if (rows.length) break;
    }
    return rows;
  };
  const labelText = node => typeof node === "string" ? node :
    node?.simpleText ?? node?.content ?? (Array.isArray(node?.runs) ? node.runs.map(r=>r.text||"").join("") : "");
  const walk = function*(root) {
    const stack = [root];
    let count = 0;
    while (stack.length && count++ < 75000) {
      const o = stack.pop();
      if (!o || typeof o !== "object") continue;
      yield o;
      const values = Object.values(o);
      for (let i=values.length-1; i>=0; i--) if (values[i] && typeof values[i] === "object") stack.push(values[i]);
    }
  };
  const readSegments = (json) => {
    const rows = [];
    for (const item of walk(json)) {
      const seg = item.transcriptSegmentRenderer || item.transcriptCueRenderer || item.transcriptSegmentViewModel;
      if (!seg) continue;
      const st = seg.startMs ?? seg.startTimeMs ?? seg.timedCueRange?.startMs;
      const end = seg.endMs ?? seg.endTimeMs ?? seg.timedCueRange?.endMs;
      const text = labelText(seg.snippet ?? seg.cue ?? seg.text ?? seg.segmentText);
      if (text) rows.push({time:st != null ? Number(st)/1000 : null, end:end != null ? Number(end)/1000 : null,text});
      if (rows.length > 24000) break;
    }
    return rows;
  };
  if (freshMedia) {
    const rows = cuesFromMedia();
    if (rows.length) return {title,duration,rows,label:"YouTube 播放器字幕"};
  }
  const navURL = performance.getEntriesByType("navigation")[0]?.name;
  const initialMatch = navURL && new URL(navURL).searchParams.get("v") === expected.id;
  const pageData = [
    flex?.data?.response, flex?.__data?.data?.response, flex?.data,
    initialMatch ? window.ytInitialData : null
  ].filter(v=>v && (v.engagementPanels || v.contents));
  if (freshMedia) {
    const scope = flex || document;
    const panels = [...scope.querySelectorAll('ytd-engagement-panel-section-list-renderer[target-id*="transcript"]')]
      .filter(p=>p.getAttribute("visibility") !== "ENGAGEMENT_PANEL_VISIBILITY_HIDDEN");
    for (const p of panels) {
      const nodes = Array.from(p.querySelectorAll("ytd-transcript-segment-renderer")).slice(0,24001);
      const rows = nodes.map(node=>({time:node.querySelector(".segment-timestamp")?.textContent?.trim(),text:node.querySelector(".segment-text")?.textContent?.trim()})).filter(r=>r.text);
      if (rows.length) return {title,duration,rows,label:"YouTube 字幕记录"};
    }
  }
  let endpoint = null;
  for (const candidate of pageData) {
    const panels = candidate.engagementPanels || candidate.contents;
    for (const obj of walk(panels)) {
      const ep = obj.getTranscriptEndpoint ?? (obj.commandMetadata?.webCommandMetadata?.apiUrl === "/youtubei/v1/get_transcript" ? obj.getTranscriptEndpoint : null);
      if (typeof ep?.params === "string" && ep.params.length < 16000) { endpoint = ep.params; break; }
    }
    if (endpoint) break;
  }
  const ytcfg = window.ytcfg;
  const ytKey = get(ytcfg,"INNERTUBE_API_KEY");
  const context = get(ytcfg,"INNERTUBE_CONTEXT");
  if (endpoint && context && (response || initialMatch || flex?.getAttribute("video-id") === expected.id)) {
    try {
      const path = new URL("/youtubei/v1/get_transcript",location.origin);
      if (typeof ytKey === "string") path.searchParams.set("key",ytKey);
      const headers = {"content-type":"application/json"};
      const name = get(ytcfg,"INNERTUBE_CONTEXT_CLIENT_NAME");
      const version = get(ytcfg,"INNERTUBE_CONTEXT_CLIENT_VERSION");
      if (name) headers["x-youtube-client-name"] = String(name);
      if (version) headers["x-youtube-client-version"] = String(version);
      const visitor=get(ytcfg,"VISITOR_DATA") || context.client?.visitorData;
      if(typeof visitor==="string" && visitor.length<4096) headers["x-goog-visitor-id"]=visitor;
      const r = await fetch(path, {method:"POST",credentials:"same-origin",redirect:"error",headers,
        body:JSON.stringify({context:{user:{lockedSafetyMode:false},request:{useSsl:true},...context},params:endpoint}),signal:AbortSignal.timeout(7000)});
      if (r.ok) {
        const raw = await r.text();
        if (raw.length < 8_000_000) {
          const rows = readSegments(JSON.parse(raw));
          if (rows.length) return {title,duration,rows,label:"YouTube 字幕记录"};
        }
      }
    } catch {}
  }
  // Reuse captions already requested by the active player, or the advertised track.
  // Do not turn captions on/off, obtain account tokens, or navigate the tab.
  const permittedTimedText = (address) => {
    try {
      const v = new URL(address,location.origin);
      if (v.origin !== location.origin || v.pathname !== "/api/timedtext" || v.username || v.password) return null;
      if (v.searchParams.get("v") && v.searchParams.get("v") !== expected.id) return null;
      return v;
    } catch { return null; }
  };
  const tracks = response?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
  const rank = t => (/^zh(?:-|$)/i.test(t.languageCode || "") ? 20 : /^en(?:-|$)/i.test(t.languageCode || "") ? 10 : 0)
    + (t.kind !== "asr" ? 2 : 0);
  const recent = performance.getEntriesByType("resource").slice(-250).reverse().map(r=>permittedTimedText(r.name))
    .filter(v=>v?.searchParams.get("v") === expected.id);
  const advertised = [...tracks].sort((a,b)=>rank(b)-rank(a)).map(t=>permittedTimedText(t.baseUrl)).filter(Boolean);
  const candidates = [...new Map([...recent,...advertised].map(v=>[v.href,v])).values()].slice(0,3);
  const parseCaptionPayload = (raw) => {
    if (raw.trim().startsWith("{")) {
      const list = JSON.parse(raw).events || [];
      return list.slice(0,24001).filter(e=>e.segs?.length).map(e=>({
        time:Number(e.tStartMs)/1000,end:(Number(e.tStartMs)+Number(e.dDurationMs))/1000,
        text:e.segs.map(s=>s.utf8||"").join("")
      }));
    }
    const xml = new DOMParser().parseFromString(raw,"application/xml");
    return [...xml.querySelectorAll("transcript > text, body > p")].slice(0,24001).map(el=>{
      const start = el.getAttribute("start"), t = el.getAttribute("t");
      const seconds = start != null ? Number(start) : t != null ? Number(t)/1000 : null;
      return {time:seconds,text:el.textContent};
    });
  };
  for (const address of candidates) {
    try {
      const r = await fetch(address,{credentials:"same-origin",redirect:"error",signal:AbortSignal.timeout(4500)});
      if (!r.ok) continue;
      const raw = await r.text();
      if (raw && raw.length < 8_000_000) {
        const rows = parseCaptionPayload(raw);
        if (rows.some(r=>r.text?.trim())) return {title:response?.videoDetails?.title || title,duration,rows,label:"YouTube 字幕"};
      }
    } catch {}
  }
  return {title,duration,rows:[],hasTrack:tracks.length>0,
    requiresLogin:response?.playabilityStatus?.status==="LOGIN_REQUIRED"};
}

// Top-level, same-site request. Return only authentication status and caption metadata.
export async function biliPageApi(path,expected){
  if(location.protocol!=="https:"||!["www.bilibili.com","bilibili.com"].includes(location.hostname))return null;
  if(expected){
    const here=new URL(location.href);
    if(here.pathname.replace(/\/$/,"")!=="/video/"+expected.id||Number(here.searchParams.get("p")||1)!==expected.part)return null;
  }
  const u=new URL(path,"https://api.bilibili.com");
  if(u.origin!=="https://api.bilibili.com"||!["/x/web-interface/nav","/x/player/v2","/x/player/wbi/v2","/x/player/playurl"].includes(u.pathname))return null;
  try{
    const r=await fetch(u,{credentials:"include",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6500)});
    if(!r.ok)return null;
    const body=await r.json(),d=body?.data;
    if(u.pathname==="/x/web-interface/nav")return {code:body?.code,data:{isLogin:d?.isLogin===true,wbi_img:d?.wbi_img}};
    if(u.pathname==="/x/player/playurl")return {code:body?.code,data:{dash:{audio:
      Array.isArray(d?.dash?.audio)?d.dash.audio.slice(0,10).map(a=>({
        baseUrl:a.baseUrl||a.base_url,backupUrl:Array.isArray(a.backupUrl||a.backup_url)?(a.backupUrl||a.backup_url).slice(0,5):[],
        bandwidth:a.bandwidth,mimeType:a.mimeType||a.mime_type,
      })):[]}}};
    return {code:body?.code,data:d?{aid:d.aid,cid:d.cid,bvid:d.bvid,need_login_subtitle:!!d.need_login_subtitle,is_upower_exclusive:!!d.is_upower_exclusive,
      subtitle:{subtitles:Array.isArray(d.subtitle?.subtitles)?d.subtitle.subtitles.slice(0,50).map(t=>({
        lan:t.lan,lan_doc:t.lan_doc,subtitle_url:t.subtitle_url,is_lock:t.is_lock
      })):[]}}:null};
  }catch{return null;}
}

// Executed once, only after clicking a timestamp in the sidebar.
export function seekPageVideo(expected,seconds){
  const u=new URL(location.href);
  const youtube=expected.site==="youtube";
  const sameVideo=u.protocol==="https:"&&(youtube
    ? ["www.youtube.com","youtube.com"].includes(u.hostname)&&u.pathname==="/watch"&&u.searchParams.get("v")===expected.id
    : ["www.bilibili.com","bilibili.com"].includes(u.hostname)&&u.pathname.replace(/\/$/,"")==="/video/"+expected.id&&Number(u.searchParams.get("p")||1)===expected.part);
  if(!sameVideo)return {ok:false,message:"已经切换视频，无法跳转旧的时间点。"};
  const player=document.querySelector(youtube?"#movie_player":"#bilibili-player, #playerWrap, .bpx-player-container");
  const activeId=youtube?document.querySelector("ytd-watch-flexy")?.getAttribute("video-id"):null;
  if((activeId&&activeId!==expected.id)||player?.classList.contains("ad-showing")||
     (!youtube&&player?.querySelector(".bpx-player-state-advertising,.bpx-player-advertising")))
    return {ok:false,message:"播放器尚未就绪，或正在播放广告。"};
  const media=player?.querySelector(youtube?"video.html5-main-video,video":".bpx-player-video-wrap video,video");
  if(!media||media.readyState<1||!Number.isFinite(media.duration))return {ok:false,message:"播放器尚未就绪，请等视频加载后再试。"};
  if(!Number.isFinite(seconds)||seconds<0||seconds>media.duration+1)return {ok:false,message:"这个时间点超出当前视频长度。"};
  try{media.currentTime=Math.min(seconds,media.duration);return {ok:true};}
  catch{return {ok:false,message:"播放器暂时不接受跳转。"};}
}

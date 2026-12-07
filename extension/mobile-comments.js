import "./shared.js";
const B=globalThis.Bindai, base="https://api.bilibili.com";
const commentId=r=>String(r?.rpid_str||r?.rpid||"");
const wait=(ms,signal)=>new Promise((resolve,reject)=>{
  signal?.throwIfAborted();
  const done=()=>{clearTimeout(t);reject(signal.reason);};
  const t=setTimeout(()=>{signal?.removeEventListener("abort",done);resolve();},ms);
  signal?.addEventListener("abort",done,{once:true});
});
export async function readMobileComments(video,page,signal,progress){
  let last=0, calls=0;
  async function call(path,query){
    signal?.throwIfAborted();
    if(++calls>160)throw B.fail("comment","此次评论采样达到请求上限。");
    if(Date.now()-last<300)await wait(300-(Date.now()-last),signal);
    const u=base+"/"+path+"?"+new URLSearchParams(query);
    const timeout=AbortSignal.timeout(8500);
    try{
      const r=await fetch(u,{credentials:"include",redirect:"error",signal:signal?AbortSignal.any([signal,timeout]):timeout});
      if(!r.ok)throw B.fail("comment","B 站评论返回 HTTP "+r.status+"。");
      const data=await r.json();
      if(data.code!==0||!data.data)throw B.fail("comment","评论接口未返回可读数据（"+data.code+"）。");
      return data.data;
    }finally{last=Date.now();}
  }
  const detail=await call("x/web-interface/view",video.id.startsWith("BV")?{bvid:video.id}:{aid:video.id.slice(2)});
  const aid=Number(detail.aid||page?.aid),owner=Number(detail.owner?.mid||page?.upMid);
  if(!Number.isSafeInteger(aid)||aid<=0)throw B.fail("comment","没有取得当前视频编号。");
  const compact=(r,root)=>({id:commentId(r),root,parent:String(r.parent_str||r.parent||0),
    text:B.trimText(r.content?.message,2500),likes:Math.max(0,Number(r.like)||0),time:Math.max(0,Number(r.ctime)||0),
    isUp:!!owner&&Number(r.member?.mid)===owner});
  async function roots(hot){
    let position=hot?0:1,complete=false,issue="";
    const limit=hot?20:40,rows=new Map();
    while(rows.size<limit){
      const q={type:1,oid:aid,ps:20,...(hot?{mode:3,next:position}:{sort:0,nohot:1,pn:position})};
      try{
        const d=await call(hot?"x/v2/reply/main":"x/v2/reply",q), batch=Array.isArray(d.replies)?d.replies:[];
        const before=rows.size;
        for(const r of batch)if(rows.size<limit&&/^\d+$/.test(commentId(r)))rows.set(commentId(r),r);
        if(rows.size>=limit||!batch.length||(hot&&d.cursor?.is_end)){complete=true;break;}
        const next=hot?Number(d.cursor?.next):position+1;
        if(rows.size===before||!Number.isFinite(next)||next===position){issue="接口未返回下一页。";break;}
        position=next;
      }catch(e){if(signal?.aborted)throw e;issue=e.message;break;}
    }
    return {rows:[...rows.values()],requested:limit,complete,issue};
  }
  progress("正在读取热评与最新评论…");
  const hot=await roots(true),latest=await roots(false),threads={};
  for(const lane of [latest,hot]){
    lane.rootIds=[];
    lane.allRepliesRead=lane.complete;
    for(let index=0;index<lane.rows.length;index++){
      signal?.throwIfAborted();
      const r=lane.rows[index],id=commentId(r);
      lane.rootIds.push(id);
      if(!threads[id]){
        const replies=new Map();
        for(const x of r.replies||[])if(/^\d+$/.test(commentId(x)))replies.set(commentId(x),compact(x,id));
        let reported=Math.max(Number(r.rcount)||0,replies.size),issue="";
        for(let pn=1;replies.size<reported;pn++){
          if(pn>8||calls>=155){issue="当前楼中楼采样达到上限。";break;}
          progress("正在读取评论回复 "+(index+1)+" / "+lane.rows.length+"…");
          try{
            const d=await call("x/v2/reply/reply",{type:1,oid:aid,root:id,ps:20,pn}),before=replies.size;
            reported=Math.max(reported,Number(d.page?.count)||0);
            for(const x of d.replies||[])if(/^\d+$/.test(commentId(x)))replies.set(commentId(x),compact(x,id));
            if(replies.size===before){issue="部分回复未被站点返回。";break;}
          }catch(e){if(signal?.aborted)throw e;issue=e.message;break;}
        }
        threads[id]={root:compact(r,id),replies:[...replies.values()],reportedReplies:reported,
          replyComplete:replies.size>=reported,issue};
      }
      if(!threads[id].replyComplete)lane.allRepliesRead=false;
    }
    delete lane.rows;
  }
  if(!hot.rootIds.length&&!latest.rootIds.length)throw B.fail("comment",hot.issue||latest.issue||"该视频没有可读的评论。");
  const unique=new Set(Object.keys(threads)),rootCount=unique.size;
  for(const t of Object.values(threads))for(const r of t.replies)unique.add(r.id);
  const hotIds=new Set(hot.rootIds);
  return {sourceUrl:video.url,title:detail.title||video.title,fetchedAt:Date.now(),hot,latest,threads,
    uniqueCount:unique.size,replyCount:unique.size-rootCount,overlapCount:latest.rootIds.filter(id=>hotIds.has(id)).length};
}

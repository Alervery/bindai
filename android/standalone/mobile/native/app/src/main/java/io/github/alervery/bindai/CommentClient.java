package io.github.alervery.bindai;

import org.json.JSONArray;
import org.json.JSONObject;
import java.net.URLEncoder;
import java.util.LinkedHashMap;
import java.util.HashSet;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class CommentClient {
    interface Fetch { JSONObject get(String endpoint,JSONObject parameters) throws Exception; }
    static String id(JSONObject row){return row.optString("rpid_str",String.valueOf(row.optLong("rpid")));}
    static JSONObject compact(JSONObject row,long owner,String root) throws Exception {
        JSONObject member=row.optJSONObject("member"),content=row.optJSONObject("content");
        return new JSONObject().put("id",id(row)).put("root",root).put("parent",String.valueOf(row.optLong("parent")))
            .put("text",content==null?"":content.optString("message")).put("likes",row.optInt("like"))
            .put("time",row.optLong("ctime")).put("isUp",owner>0&&member!=null&&member.optLong("mid")==owner);
    }
    static JSONObject request(String endpoint,JSONObject parameters) throws Exception {
        StringBuilder url=new StringBuilder("https://api.bilibili.com/").append(endpoint).append('?');
        java.util.Iterator<String> keys=parameters.keys();while(keys.hasNext()){String key=keys.next();url.append(URLEncoder.encode(key,"UTF-8")).append('=').append(URLEncoder.encode(parameters.get(key).toString(),"UTF-8")).append('&');}
        return BilibiliClient.get(url.toString(),true);
    }
    static JSONObject checked(Fetch fetch,String endpoint,JSONObject parameters,BooleanSupplier cancelled) throws Exception {
        if(cancelled.getAsBoolean())throw new InterruptedException("已取消");
        JSONObject reply=fetch.get(endpoint,parameters);if(cancelled.getAsBoolean())throw new InterruptedException("已取消");
        if(reply.optInt("code",-1)!=0)throw new Exception("评论读取失败（B站代码"+reply.optInt("code",-1)+"），请检查登录、平台访问限制或评论是否关闭");
        JSONObject data=reply.optJSONObject("data");if(data==null)throw new Exception("评论接口数据不完整");return data;
    }
    static JSONObject roots(Fetch fetch,long aid,boolean hot,BooleanSupplier cancelled) throws Exception {
        int limit=hot?20:40,position=hot?0:1;JSONArray rows=new JSONArray();HashSet<String> seen=new HashSet<>();boolean complete=false;String issue="";
        while(rows.length()<limit){
            JSONObject parameters=new JSONObject().put("type",1).put("oid",aid).put("ps",20);
            if(hot)parameters.put("mode",3).put("next",position);else parameters.put("sort",0).put("nohot",1).put("pn",position);
            JSONObject data;try{data=checked(fetch,hot?"x/v2/reply/main":"x/v2/reply",parameters,cancelled);}catch(InterruptedException failure){throw failure;}catch(Exception failure){issue=failure.getMessage();break;}
            JSONArray batch=data.optJSONArray("replies");int added=0;
            if(batch!=null)for(int i=0;i<batch.length()&&rows.length()<limit;i++){JSONObject row=batch.getJSONObject(i);if(seen.add(id(row))){rows.put(row);added++;}}
            JSONObject cursor=data.optJSONObject("cursor");
            if(rows.length()>=limit||batch==null||batch.length()==0||(hot&&cursor!=null&&cursor.optBoolean("is_end"))){complete=true;break;}
            int next=hot?(cursor==null?position:cursor.optInt("next",position)):position+1;
            if(added==0||next==position){issue="接口重复页或未返回下一页，采样未完成";break;}
            position=next;
        }
        return new JSONObject().put("rows",rows).put("requested",limit).put("complete",complete).put("issue",issue);
    }
    static JSONObject thread(Fetch fetch,long aid,long owner,JSONObject root,BooleanSupplier cancelled,Consumer<String> progress) throws Exception {
        String rootId=id(root);LinkedHashMap<String,JSONObject> replies=new LinkedHashMap<>();JSONArray preview=root.optJSONArray("replies");
        if(preview!=null)for(int i=0;i<preview.length();i++){JSONObject row=preview.getJSONObject(i);replies.put(id(row),compact(row,owner,rootId));}
        int expected=Math.max(root.optInt("rcount"),replies.size());boolean complete=expected==0;String issue="";
        for(int page=1;!complete;page++){
            progress.accept("正在读取楼中楼第"+page+"页（已读"+replies.size()+"条）…");JSONObject data;
            try{data=checked(fetch,"x/v2/reply/reply",new JSONObject().put("type",1).put("oid",aid).put("root",rootId).put("ps",20).put("pn",page),cancelled);}catch(InterruptedException failure){throw failure;}catch(Exception failure){issue=failure.getMessage();break;}
            JSONObject pageInfo=data.optJSONObject("page");if(pageInfo!=null)expected=Math.max(expected,pageInfo.optInt("count"));
            JSONArray batch=data.optJSONArray("replies");int before=replies.size();
            if(batch!=null)for(int i=0;i<batch.length();i++){JSONObject row=batch.getJSONObject(i);replies.put(id(row),compact(row,owner,rootId));}
            if(replies.size()>=expected){complete=true;break;}
            if(batch==null||batch.length()==0||(page>1&&replies.size()==before)){issue="接口没有提供全部已计数回复，可能有删除、隐藏或读取期间变化";break;}
        }
        return new JSONObject().put("root",compact(root,owner,rootId)).put("replies",new JSONArray(replies.values()))
            .put("reportedReplies",expected).put("replyComplete",complete).put("issue",issue);
    }
    static JSONObject collect(Fetch fetch,long aid,long owner,String source,String title,BooleanSupplier cancelled,Consumer<String> progress) throws Exception {
        progress.accept("正在按热度读取前20条主评论…");JSONObject hot=roots(fetch,aid,true,cancelled);
        progress.accept("正在按时间读取前40条主评论…");JSONObject latest=roots(fetch,aid,false,cancelled);
        JSONObject threads=new JSONObject();
        for(JSONObject lane:new JSONObject[]{latest,hot}){
            JSONArray rows=lane.getJSONArray("rows"),identities=new JSONArray();boolean all=lane.getBoolean("complete");
            for(int i=0;i<rows.length();i++){
                if(cancelled.getAsBoolean())throw new InterruptedException("已取消");JSONObject root=rows.getJSONObject(i);String identity=id(root);identities.put(identity);
                progress.accept("正在读取"+(lane==latest?"时间":"热度")+"组楼中楼 "+(i+1)+"/"+rows.length()+"…");
                if(!threads.has(identity))threads.put(identity,thread(fetch,aid,owner,root,cancelled,progress));
                if(!threads.getJSONObject(identity).getBoolean("replyComplete"))all=false;
            }
            lane.remove("rows");lane.put("rootIds",identities).put("allRepliesRead",all);
        }
        HashSet<String> unique=new HashSet<>(),hotIds=new HashSet<>();int replyCount=0,overlap=0;
        for(int i=0;i<hot.getJSONArray("rootIds").length();i++)hotIds.add(hot.getJSONArray("rootIds").getString(i));
        for(int i=0;i<latest.getJSONArray("rootIds").length();i++)if(hotIds.contains(latest.getJSONArray("rootIds").getString(i)))overlap++;
        java.util.Iterator<String> keys=threads.keys();while(keys.hasNext()){JSONObject item=threads.getJSONObject(keys.next());unique.add(item.getJSONObject("root").getString("id"));JSONArray replies=item.getJSONArray("replies");for(int i=0;i<replies.length();i++)if(unique.add(replies.getJSONObject(i).getString("id")))replyCount++;}
        return new JSONObject().put("sourceUrl",source).put("title",title).put("hot",hot).put("latest",latest).put("threads",threads)
            .put("uniqueCount",unique.size()).put("replyCount",replyCount).put("overlapCount",overlap).put("fetchedAt",System.currentTimeMillis());
    }
    static JSONObject read(String raw,BooleanSupplier cancelled,Consumer<String> progress) throws Exception {
        String url=BilibiliClient.resolve(raw);Matcher match=Pattern.compile("/video/(BV[0-9A-Za-z]+|av[0-9]+)").matcher(url);if(!match.find())throw new Exception("评论总结目前支持B站视频");
        String video=match.group(1);JSONObject parameters=new JSONObject().put(video.startsWith("BV")?"bvid":"aid",video.startsWith("BV")?video:video.substring(2));
        final long[] last={0};Fetch fetch=(endpoint,args)->{long wait=300-(System.currentTimeMillis()-last[0]);if(wait>0)Thread.sleep(wait);try{return request(endpoint,args);}finally{last[0]=System.currentTimeMillis();}};
        JSONObject info=checked(fetch,"x/web-interface/view",parameters,cancelled);JSONObject owner=info.optJSONObject("owner");
        return collect(fetch,info.getLong("aid"),owner==null?0:owner.optLong("mid"),"https://www.bilibili.com/video/"+info.getString("bvid")+"/",info.getString("title"),cancelled,progress);
    }
}

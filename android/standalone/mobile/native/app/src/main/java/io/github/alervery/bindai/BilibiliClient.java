package io.github.alervery.bindai;
import android.webkit.CookieManager;
import org.json.JSONArray;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class BilibiliClient {
    static String cookie(){String value=CookieManager.getInstance().getCookie("https://www.bilibili.com");return value==null?"":value;}
    static boolean hasLogin(){return cookie().contains("SESSDATA=");}
    static JSONObject get(String url,boolean login) throws Exception {
        URI uri=new URI(url);String host=uri.getHost();if(!"https".equalsIgnoreCase(uri.getScheme())||host==null||!(host.equals("api.bilibili.com")||host.equals("hdslb.com")||host.endsWith(".hdslb.com")))throw new Exception("字幕地址不受支持");
        HttpURLConnection connection=(HttpURLConnection)uri.toURL().openConnection();
        try {connection.setConnectTimeout(25000);connection.setReadTimeout(30000);connection.setInstanceFollowRedirects(false);connection.setRequestProperty("User-Agent","Mozilla/5.0");connection.setRequestProperty("Referer","https://www.bilibili.com/");if(login&&host.equals("api.bilibili.com"))connection.setRequestProperty("Cookie",cookie());
            if(connection.getResponseCode()!=200)throw new Exception("B站请求失败，请检查网络或登录状态");ByteArrayOutputStream out=new ByteArrayOutputStream();try(java.io.InputStream in=connection.getInputStream()){byte[] bytes=new byte[8192];int size;while((size=in.read(bytes))!=-1){out.write(bytes,0,size);if(out.size()>2_000_000)throw new Exception("字幕过大，请分段导入");}}return new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));
        }finally{connection.disconnect();}
    }
    static String resolve(String raw) throws Exception {
        Matcher match=Pattern.compile("https://[^\\s<>]+",Pattern.CASE_INSENSITIVE).matcher(raw);if(!match.find())throw new Exception("请粘贴 B站视频链接");String url=match.group();
        for(int i=0;i<5;i++) {URI uri=new URI(url);String host=uri.getHost();if(!"https".equalsIgnoreCase(uri.getScheme())||host==null)throw new Exception("请使用 HTTPS 视频链接");if(host.equals("www.bilibili.com")||host.equals("bilibili.com"))return url;if(!host.equals("b23.tv"))throw new Exception("自动字幕读取目前支持 B站；其他来源请导入转写稿");
            HttpURLConnection connection=(HttpURLConnection)uri.toURL().openConnection();try{connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(20000);connection.setReadTimeout(20000);connection.setRequestProperty("User-Agent","Mozilla/5.0");int status=connection.getResponseCode();if(status<300||status>=400)throw new Exception("短链接没有跳转到视频");String location=connection.getHeaderField("Location");if(location==null)throw new Exception("短链接失效");url=uri.resolve(location).toString();}finally{connection.disconnect();}}
        throw new Exception("短链接跳转次数过多");
    }
    static String cover(String raw) throws Exception {
        String url=resolve(raw);Matcher match=Pattern.compile("/video/(BV[0-9A-Za-z]+|av[0-9]+)").matcher(url);
        if(!match.find())return "";String video=match.group(1);
        JSONObject result=get("https://api.bilibili.com/x/web-interface/view?"+(video.startsWith("BV")?"bvid="+video:"aid="+video.substring(2)),false);
        JSONObject info=result.optJSONObject("data");return info==null?"":info.optString("pic").replace("http://","https://");
    }
    static JSONArray subtitleRows(JSONObject player) throws Exception {
        if(!player.has("code"))throw new Exception("字幕接口没有返回有效状态，请重试");
        int code=player.optInt("code");if(code==-101)throw new Exception("字幕接口需要登录，请先在设置中登录B站");
        if(code==-352||code==-412)throw new Exception("B站暂时限制字幕访问，请稍后重试");
        if(code!=0)throw new Exception("字幕接口返回错误（"+code+"），请检查登录和网络");
        JSONObject data=player.optJSONObject("data");if(data==null)throw new Exception("字幕接口数据不完整，请重试");
        JSONObject subtitle=data.optJSONObject("subtitle");return subtitle==null?new JSONArray():subtitle.optJSONArray("subtitles")==null?new JSONArray():subtitle.getJSONArray("subtitles");
    }
    static java.util.List<String> audioUrls(JSONObject video) throws Exception {
        long aid=video.optLong("aid"),cid=video.optLong("cid");if(aid<=0||cid<=0)throw new Exception("视频音轨编号不正确，请重新读取链接");
        JSONObject reply=get("https://api.bilibili.com/x/player/playurl?avid="+aid+"&cid="+cid+"&qn=32&fnval=16&fnver=0&fourk=0",true);
        return audioUrlsFromReply(reply);
    }
    static java.util.List<String> audioUrlsFromReply(JSONObject reply) throws Exception {
        if(!reply.has("code")||reply.optInt("code")!=0)throw new Exception("没有取得可访问的音轨，请检查视频权限或导入本地音视频文件");
        JSONObject data=reply.optJSONObject("data"),dash=data==null?null:data.optJSONObject("dash");JSONArray audio=dash==null?null:dash.optJSONArray("audio");
        java.util.LinkedHashSet<String> urls=new java.util.LinkedHashSet<>();JSONObject track=null;
        if(audio!=null&&audio.length()>0)track=audio.getJSONObject(0);
        if(track!=null){urls.add(track.optString("baseUrl",track.optString("base_url")));JSONArray backups=track.optJSONArray("backupUrl");if(backups==null)backups=track.optJSONArray("backup_url");if(backups!=null)for(int i=0;i<backups.length();i++)urls.add(backups.getString(i));}
        else {JSONArray files=data==null?null:data.optJSONArray("durl");if(files!=null&&files.length()==1){track=files.getJSONObject(0);urls.add(track.getString("url"));JSONArray backups=track.optJSONArray("backup_url");if(backups!=null)for(int i=0;i<backups.length();i++)urls.add(backups.getString(i));}}
        java.util.List<String> standard=new java.util.ArrayList<>(),mcdn=new java.util.ArrayList<>();
        for(String raw:urls){String url=raw.replaceFirst("^http://","https://");try{CloudAudioSource.validate(url,"bilibili");if(new URI(url).getPort()==8082)mcdn.add(url);else standard.add(url);}catch(Exception ignored){}}
        standard.addAll(mcdn);if(standard.isEmpty())throw new Exception("没有取得受支持的音轨，可导入本地音视频文件进行转写");return standard;
    }
    static JSONArray candidates(String title,String author) throws Exception {
        String query=title.replaceAll("#[^#]*", "").trim();if(query.length()<4||query.equals("抖音视频")||query.equals("小红书视频"))return new JSONArray();if(query.length()>70)query=query.substring(0,70);
        JSONObject reply=get("https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword="+java.net.URLEncoder.encode(query,"UTF-8")+"&page=1",true);
        if(reply.optInt("code")!=0)throw new Exception("B站搜索暂不可用，可手动填写对应B站链接");
        JSONObject data=reply.optJSONObject("data");JSONArray items=data==null?null:data.optJSONArray("result"),rows=new JSONArray();
        if(items!=null)for(int i=0;i<items.length()&&rows.length()<5;i++){JSONObject item=items.getJSONObject(i);String bvid=item.optString("bvid");if(!bvid.matches("BV[A-Za-z0-9]+"))continue;String name=item.optString("title").replaceAll("<[^>]*>","");rows.put(new JSONObject().put("title",name).put("author",item.optString("author")).put("durationText",item.optString("duration")).put("coverUrl",item.optString("pic").replaceFirst("^//","https://")).put("url","https://www.bilibili.com/video/"+bvid+"/").put("authorNameMatches",!author.isEmpty()&&author.equals(item.optString("author"))));}
        return rows;
    }
    static JSONObject read(String raw) throws Exception {
        return read(raw,false);
    }
    static JSONObject inspectSubtitles(String raw) throws Exception {
        return read(raw,true);
    }
    private static JSONObject read(String raw,boolean inspectOnly) throws Exception {
        String url=resolve(raw);Matcher match=Pattern.compile("/video/(BV[0-9A-Za-z]+|av[0-9]+)").matcher(url);if(!match.find())throw new Exception("请输入 B站视频页链接");String video=match.group(1);String parameter=video.startsWith("BV")?"bvid="+video:"aid="+video.substring(2);
        JSONObject data=get("https://api.bilibili.com/x/web-interface/view?"+parameter,true);if(data.optInt("code")!=0)throw new Exception("视频不存在或当前账号无法访问");JSONObject info=data.getJSONObject("data");JSONArray pages=info.getJSONArray("pages");Matcher part=Pattern.compile("[?&]p=([0-9]+)").matcher(url);int index=part.find()?Integer.parseInt(part.group(1))-1:0;if(index<0||index>=pages.length())throw new Exception("分P序号不存在");long cid=pages.getJSONObject(index).getLong("cid");
        JSONObject dimensions=pages.getJSONObject(index).optJSONObject("dimension");if(dimensions==null)dimensions=info.optJSONObject("dimension");
        JSONObject result=new JSONObject().put("title",info.getString("title")).put("coverUrl",info.optString("pic").replace("http://","https://")).put("sourceUrl","https://www.bilibili.com/video/"+info.getString("bvid")+"/"+(index>0?"?p="+(index+1):"")).put("platform","bilibili").put("author",info.optJSONObject("owner")==null?"":info.getJSONObject("owner").optString("name")).put("duration",pages.getJSONObject(index).optDouble("duration")).put("aid",info.getLong("aid")).put("cid",cid).put("sourceId","bilibili:"+info.getLong("aid")+":"+cid).put("parts",pages.length()).put("width",dimensions==null?0:dimensions.optInt("width")).put("height",dimensions==null?0:dimensions.optInt("height"));
        JSONArray available=subtitleRows(get("https://api.bilibili.com/x/player/wbi/v2?aid="+info.getLong("aid")+"&cid="+cid,true));
        if(inspectOnly)return new JSONObject().put("hasSubtitles",available.length()>0);
        if(available.length()==0)return result.put("needsTranscription",true);
        JSONObject chosen=available.getJSONObject(0);for(int i=0;i<available.length();i++){JSONObject item=available.getJSONObject(i);if(item.optString("lan").equals("zh-CN")||item.optString("lan").equals("ai-zh")){chosen=item;break;}}
        String address=chosen.getString("subtitle_url");if(address.startsWith("//"))address="https:"+address;JSONArray rows=get(address,false).getJSONArray("body");StringBuilder text=new StringBuilder();for(int i=0;i<rows.length();i++){JSONObject row=rows.getJSONObject(i);int seconds=(int)row.getDouble("from");text.append(String.format(java.util.Locale.ROOT,"[%02d:%02d:%02d] %s\n",seconds/3600,seconds/60%60,seconds%60,row.getString("content")));}
        if(text.toString().trim().isEmpty())return result.put("needsTranscription",true);
        return result.put("transcript",text.toString().trim()).put("sourceMode","platform-subtitles");
    }
}

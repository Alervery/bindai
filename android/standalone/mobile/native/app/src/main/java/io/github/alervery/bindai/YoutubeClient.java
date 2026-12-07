package io.github.alervery.bindai;

import org.json.JSONArray;
import org.json.JSONObject;
import java.net.URI;
import java.net.HttpURLConnection;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import java.io.ByteArrayInputStream;
import java.util.Locale;
import java.util.function.BooleanSupplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/** Public captions and directly available audio, without a third-party subtitle service. */
final class YoutubeClient {
    interface Fetch { String request(String url, JSONObject body) throws Exception; }
    static String videoId(String raw) throws Exception {
        URI uri=new URI(raw);String host=uri.getHost(),id="";
        if(host==null||uri.getUserInfo()!=null||uri.getPort()!=-1||!("https".equalsIgnoreCase(uri.getScheme())||"http".equalsIgnoreCase(uri.getScheme())))throw new Exception("请输入有效的YouTube视频链接");
        host=host.toLowerCase(Locale.ROOT);String path=uri.getPath();
        if(host.equals("youtu.be")){Matcher m=Pattern.compile("^/([A-Za-z0-9_-]{11})/?$").matcher(path);if(m.find())id=m.group(1);}
        else if(host.equals("youtube.com")||host.equals("www.youtube.com")||host.equals("m.youtube.com")){
            if(path.equals("/watch")&&uri.getRawQuery()!=null)for(String pair:uri.getRawQuery().split("&")){String[] bits=pair.split("=",2);if(bits[0].equals("v")&&bits.length==2)id=URLDecoder.decode(bits[1],"UTF-8");}
            else {Matcher m=Pattern.compile("^/(?:shorts|embed|live)/([A-Za-z0-9_-]{11})/?$").matcher(path);if(m.find())id=m.group(1);}
        }
        if(!id.matches("[A-Za-z0-9_-]{11}"))throw new Exception("请输入有效的YouTube视频链接");return id;
    }
    static boolean supports(String raw){try{videoId(raw);return true;}catch(Exception ignored){return false;}}
    static void validate(String raw) throws Exception {
        URI uri=new URI(raw);String host=uri.getHost();
        if(!"https".equalsIgnoreCase(uri.getScheme())||host==null||!(host.equals("www.youtube.com")||host.equals("youtube.com"))||uri.getUserInfo()!=null||(uri.getPort()!=-1&&uri.getPort()!=443))throw new Exception("YouTube字幕地址不受支持");
    }
    static String request(String url,JSONObject body,BooleanSupplier cancelled) throws Exception {
        validate(url);if(cancelled.getAsBoolean())throw new InterruptedException("已取消");
        HttpURLConnection c=(HttpURLConnection)new URI(url).toURL().openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(25000);c.setReadTimeout(30000);
            c.setRequestProperty("User-Agent","Mozilla/5.0");c.setRequestProperty("Accept-Language","en-US,en;q=0.9");
            if(body!=null){c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");byte[] bytes=body.toString().getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(bytes.length);try(java.io.OutputStream out=c.getOutputStream()){out.write(bytes);}}
            int code=c.getResponseCode();if(code!=200)throw new Exception(code==429?"YouTube暂时限制访问，请稍后重试": "YouTube读取失败（HTTP "+code+"），请检查手机网络或视频权限");
            ByteArrayOutputStream out=new ByteArrayOutputStream();try(java.io.InputStream in=c.getInputStream()){byte[] bytes=new byte[8192];int n;while((n=in.read(bytes))!=-1){if(cancelled.getAsBoolean())throw new InterruptedException("已取消");out.write(bytes,0,n);if(out.size()>8_000_000)throw new Exception("YouTube响应过大，请分段导入原文");}}
            return new String(out.toByteArray(),StandardCharsets.UTF_8);
        }catch(java.io.IOException failure){throw new Exception(cancelled.getAsBoolean()?"已取消":"无法连接YouTube，请检查手机网络是否能访问YouTube");}
        finally{c.disconnect();}
    }
    static JSONObject initialPlayer(String html) throws Exception {
        Matcher m=Pattern.compile("(?:var\\s+)?ytInitialPlayerResponse\\s*=\\s*").matcher(html);
        if(!m.find())return new JSONObject();int start=html.indexOf('{',m.end()),depth=0;boolean quoted=false,escape=false;
        for(int i=start;start>=0&&i<html.length();i++){char c=html.charAt(i);if(quoted){if(escape)escape=false;else if(c=='\\')escape=true;else if(c=='\"')quoted=false;}else if(c=='\"')quoted=true;else if(c=='{')depth++;else if(c=='}'&&--depth==0)return new JSONObject(html.substring(start,i+1));}
        throw new Exception("YouTube播放器信息不完整，请重试");
    }
    static JSONArray tracks(JSONObject player){JSONObject captions=player.optJSONObject("captions"),list=captions==null?null:captions.optJSONObject("playerCaptionsTracklistRenderer");JSONArray tracks=list==null?null:list.optJSONArray("captionTracks");return tracks==null?new JSONArray():tracks;}
    static void playable(JSONObject player) throws Exception {
        JSONObject status=player.optJSONObject("playabilityStatus");if(status==null)throw new Exception("YouTube未返回播放器信息，请检查网络或视频权限");
        if(!status.optString("status").equals("OK"))throw new Exception("YouTube视频当前不可读取（登录、地区、年龄或访问限制），请在原站确认后导入完整字幕");
    }
    static JSONObject player(Fetch fetch,String id) throws Exception {
        String html=fetch.request("https://www.youtube.com/watch?v="+id,null);JSONObject initial=initialPlayer(html);
        // Web caption URLs can return HTTP 200 with no text. Prefer Android player tracks.
        Matcher key=Pattern.compile("\"INNERTUBE_API_KEY\"\\s*:\\s*\"([A-Za-z0-9_-]+)\"").matcher(html);
        if(!key.find()){playable(initial);return initial;}
        JSONObject body=new JSONObject().put("context",new JSONObject().put("client",new JSONObject().put("clientName","ANDROID").put("clientVersion","20.10.38"))).put("videoId",id);
        JSONObject result=new JSONObject(fetch.request("https://www.youtube.com/youtubei/v1/player?key="+key.group(1),body));playable(result);return result;
    }
    static JSONObject metadata(JSONObject player,String id) throws Exception {
        JSONObject info=player.optJSONObject("videoDetails");if(info==null||!id.equals(info.optString("videoId")))throw new Exception("YouTube视频信息不完整或编号不匹配");
        JSONArray thumbnails=info.optJSONObject("thumbnail")==null?null:info.getJSONObject("thumbnail").optJSONArray("thumbnails");String cover=thumbnails==null||thumbnails.length()==0?"":thumbnails.getJSONObject(thumbnails.length()-1).optString("url");
        return new JSONObject().put("title",info.getString("title")).put("sourceUrl","https://www.youtube.com/watch?v="+id).put("sourceId","youtube:"+id).put("platform","youtube").put("author",info.optString("author")).put("duration",info.optDouble("lengthSeconds",0)).put("coverUrl",cover).put("parts",1).put("width",0).put("height",0);
    }
    static int rank(JSONObject track){String language=track.optString("languageCode");return (language.startsWith("zh")?0:language.equals("en")?10:20)+(track.optString("kind").equals("asr")?1:0);}
    static String transcript(String xml) throws Exception {
        if(xml.trim().isEmpty())throw new Exception("YouTube返回空字幕，可能需要访问验证；请稍后重试或导入完整字幕");
        if(Pattern.compile("<!\\s*(DOCTYPE|ENTITY)",Pattern.CASE_INSENSITIVE).matcher(xml).find())throw new Exception("YouTube字幕包含不受支持的XML声明");
        DocumentBuilderFactory factory=DocumentBuilderFactory.newInstance();factory.setExpandEntityReferences(false);
        org.w3c.dom.Document doc=factory.newDocumentBuilder().parse(new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));
        NodeList rows=doc.getElementsByTagName("text");boolean milliseconds=false;if(rows.getLength()==0){rows=doc.getElementsByTagName("p");milliseconds=true;}
        StringBuilder text=new StringBuilder();for(int i=0;i<rows.getLength();i++){Element row=(Element)rows.item(i);String raw=row.getAttribute(milliseconds?"t":"start");double start=Double.parseDouble(raw)/(milliseconds?1000:1);if(!Double.isFinite(start)||start<0)throw new Exception("YouTube字幕时间无效");int seconds=(int)start;String line=row.getTextContent().replaceAll("<[^>]*>","").replaceAll("\\s+"," ").trim();if(!line.isEmpty())text.append(String.format(Locale.ROOT,"[%02d:%02d:%02d] %s\n",seconds/3600,seconds/60%60,seconds%60,line));}
        if(text.length()==0)throw new Exception("YouTube字幕没有可读取正文，请导入完整字幕");return text.toString().trim();
    }
    static JSONObject read(Fetch fetch,String raw) throws Exception {
        String id=videoId(raw);JSONObject p=player(fetch,id),result=metadata(p,id);JSONArray tracks=tracks(p);
        if(tracks.length()==0)return result.put("needsTranscription",true);
        JSONObject chosen=tracks.getJSONObject(0);for(int i=1;i<tracks.length();i++)if(rank(tracks.getJSONObject(i))<rank(chosen))chosen=tracks.getJSONObject(i);
        String url=chosen.getString("baseUrl");validate(url);
        return result.put("transcript",transcript(fetch.request(url,null))).put("sourceMode","platform-subtitles");
    }
    static JSONObject read(String raw,BooleanSupplier cancelled) throws Exception {return read((url,body)->request(url,body,cancelled),raw);}
    static java.util.List<String> audioUrls(JSONObject p) throws Exception {
        JSONObject streaming=p.optJSONObject("streamingData");JSONArray formats=streaming==null?null:streaming.optJSONArray("adaptiveFormats");java.util.List<String> urls=new java.util.ArrayList<>();
        if(formats!=null)for(int i=0;i<formats.length();i++){JSONObject track=formats.getJSONObject(i);if(!track.optString("mimeType").startsWith("audio/mp4")||!track.has("url"))continue;String url=track.getString("url");CloudAudioSource.validate(url,"youtube");urls.add(url);}
        if(urls.isEmpty())throw new Exception("YouTube没有可直接读取的音轨，尚未提交云转写；请导入本地音视频或完整字幕");return urls;
    }
    static java.util.List<String> audioUrls(String raw,BooleanSupplier cancelled) throws Exception {return audioUrls(player((url,body)->request(url,body,cancelled),videoId(raw)));}
}

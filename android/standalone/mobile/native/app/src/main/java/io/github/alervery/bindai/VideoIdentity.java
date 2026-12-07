package io.github.alervery.bindai;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class VideoIdentity {
    static String linkKey(String value) {
        try {
            URI uri=new URI(value); String host=uri.getHost();
            if(host==null||uri.getUserInfo()!=null||uri.getPort()!=-1||!("https".equalsIgnoreCase(uri.getScheme())||"http".equalsIgnoreCase(uri.getScheme())))return "";
            host=host.toLowerCase(Locale.ROOT); String path=uri.getPath();
            if(host.equals("b23.tv"))return "b23:"+path.replaceAll("/$","");
            if(host.equals("bilibili.com")||host.equals("www.bilibili.com")) {
                Matcher video=Pattern.compile("^/video/(BV[A-Za-z0-9]+|av[0-9]+)/?$").matcher(path);
                if(!video.find())return ""; String part=query(uri,"p");
                int page=part.matches("[0-9]+")?Math.max(1,Integer.parseInt(part)):1;
                return "bilibili:"+video.group(1)+":p"+page;
            }
            if(host.equals("v.douyin.com"))return "douyin-share:"+path.replaceAll("/$","");
            if(host.equals("douyin.com")||host.equals("www.douyin.com")||host.equals("www.iesdouyin.com")){Matcher m=Pattern.compile("^/(?:share/)?video/([0-9]+)/?$").matcher(path);return m.find()?"douyin:"+m.group(1):"";}
            if(host.equals("xhslink.com"))return "xiaohongshu-share:"+path.replaceAll("/$","");
            if(host.equals("xhslink.cn"))return "xiaohongshu-share-cn:"+path.replaceAll("/$","");
            if(host.equals("xiaohongshu.com")||host.equals("www.xiaohongshu.com")){Matcher m=Pattern.compile("^/(?:explore|discovery/item)/([0-9a-fA-F]{24})/?$").matcher(path);return m.find()?"xiaohongshu:"+m.group(1).toLowerCase(Locale.ROOT):"";}
            if(host.equals("youtu.be"))return "youtube:"+path.replaceFirst("^/","");
            if(host.equals("youtube.com")||host.equals("www.youtube.com")||host.equals("m.youtube.com")) {
                String video=query(uri,"v"); if(video.isEmpty()){Matcher m=Pattern.compile("^/(?:shorts|embed|live)/([^/]+)").matcher(path);if(m.find())video=m.group(1);}
                return video.isEmpty()?"":"youtube:"+video;
            }
            return host+path+(uri.getRawQuery()==null?"":"?"+uri.getRawQuery());
        }catch(Exception ignored){return "";}
    }
    private static String query(URI uri,String key) throws Exception {
        String raw=uri.getRawQuery();if(raw==null)return "";
        for(String pair:raw.split("&")){String[] bits=pair.split("=",2);if(URLDecoder.decode(bits[0],"UTF-8").equals(key))return bits.length>1?URLDecoder.decode(bits[1],"UTF-8"):"";}
        return "";
    }
    static String fingerprint(String text) {
        String normalized=text.replaceAll("\\[(?:[0-9]+:)?[0-9]{1,2}:[0-9]{2}\\]", "")
            .replaceAll("(?m)^[0-9]+\\s*$", "")
            .replaceAll("(?m)^[0-9:. ,]+\\s*-->\\s*[0-9:. ,]+.*$", "")
            .replaceAll("[\\p{P}\\p{Z}\\s]", "").toLowerCase(Locale.ROOT);
        if(normalized.length()<80)return "";
        try {byte[] digest=MessageDigest.getInstance("SHA-256").digest(normalized.getBytes(StandardCharsets.UTF_8));StringBuilder hex=new StringBuilder();for(byte b:digest)hex.append(String.format(Locale.ROOT,"%02x",b&255));return hex.toString();}
        catch(Exception ignored){return "";}
    }
}

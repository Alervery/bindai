package io.github.alervery.bindai;
import java.io.*;
import java.net.*;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

class CloudAudioSource {
    private volatile HttpURLConnection active;
    void cancel(){HttpURLConnection c=active;if(c!=null)c.disconnect();}
    static void validate(String raw,String platform) throws Exception {
        URI uri=new URI(raw);String host=uri.getHost();boolean bili=platform.equals("bilibili");boolean allowed=bili?(host!=null&&(host.endsWith(".bilivideo.com")||host.endsWith(".bilivideo.cn")||host.endsWith(".hdslb.com")||host.endsWith(".akamaized.net"))):(platform.equals("youtube")&&host!=null&&host.endsWith(".googlevideo.com"));
        // Bilibili MCDN playurl responses use HTTPS on 8082, not only the default port.
        int port=uri.getPort();boolean trustedPort=port==-1||port==443||(port==8082&&host!=null&&(host.endsWith(".mcdn.bilivideo.cn")||host.endsWith(".mcdn.bilivideo.com")));
        if(!"https".equalsIgnoreCase(uri.getScheme())||host==null||uri.getUserInfo()!=null||!trustedPort||!allowed)throw new Exception("音视频地址不受支持，请导入完整转写稿");
    }
    File download(File cache,String raw,BooleanSupplier obsolete,Consumer<String> progress) throws Exception {return download(cache,raw,"bilibili",obsolete,progress);}
    File downloadCandidates(File cache,java.util.List<String> urls,String platform,BooleanSupplier obsolete,Consumer<String> progress) throws Exception {
        for(int i=0;i<urls.size();i++){
            if(obsolete.getAsBoolean())throw new Exception("已取消");
            try{return download(cache,urls.get(i),platform,obsolete,progress);}catch(Exception failure){
                if(obsolete.getAsBoolean())throw new Exception("已取消");
                if(i+1<urls.size())progress.accept("音轨线路暂不可用，正在尝试备用线路…");
            }
        }
        throw new Exception("所有音轨线路下载失败，请检查网络或导入本地音视频文件；尚未提交云转写");
    }
    File download(File cache,String raw,String platform,BooleanSupplier obsolete,Consumer<String> progress) throws Exception {
        validate(raw,platform);if(obsolete.getAsBoolean())throw new Exception("已取消");File file=File.createTempFile("cloud-asr-",".m4a",cache);String url=raw;
        try{
            for(int redirect=0;redirect<6;redirect++){
                validate(url,platform);if(obsolete.getAsBoolean())throw new Exception("已取消");HttpURLConnection c=(HttpURLConnection)new URI(url).toURL().openConnection();active=c;
                try{c.setInstanceFollowRedirects(false);c.setConnectTimeout(30000);c.setReadTimeout(30000);c.setRequestProperty("Referer",platform.equals("youtube")?"https://www.youtube.com/":"https://www.bilibili.com/");c.setRequestProperty("User-Agent","Mozilla/5.0");int status=c.getResponseCode();
                    if(status>=300&&status<400){String next=c.getHeaderField("Location");if(next==null)throw new Exception("音视频跳转失败");url=new URI(url).resolve(next).toString();continue;}
                    if(status!=200)throw new Exception("取得音视频失败，请检查视频权限或导入完整转写稿");long total=0,last=0;
                    try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(file)){byte[] b=new byte[65536];int n;while((n=in.read(b))!=-1){if(obsolete.getAsBoolean())throw new Exception("已取消");total+=n;if(total>256*1024*1024L)throw new Exception("音视频超过256MiB，请分段处理");out.write(b,0,n);if(System.currentTimeMillis()-last>500){last=System.currentTimeMillis();progress.accept("正在取得音视频："+(total/1024/1024)+" MiB…");}}}return file;
                }finally{active=null;c.disconnect();}
            }
            throw new Exception("音视频跳转次数过多");
        }catch(Exception e){file.delete();throw e;}
    }
}

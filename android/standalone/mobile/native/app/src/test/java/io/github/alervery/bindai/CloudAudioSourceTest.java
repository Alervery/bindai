package io.github.alervery.bindai;

import org.junit.Test;
import static org.junit.Assert.*;

public class CloudAudioSourceTest {
    @Test public void prefersStandardCdnAndKeepsTrustedBackups() throws Exception {
        org.json.JSONObject reply=new org.json.JSONObject("{\"code\":0,\"data\":{\"dash\":{\"audio\":[{\"baseUrl\":\"https://node.mcdn.bilivideo.cn:8082/a\",\"backupUrl\":[\"https://cdn.bilivideo.com/a\",\"https://evil.example/a\",\"https://cdn.bilivideo.com/a\"]}]}}}");
        assertEquals(java.util.Arrays.asList("https://cdn.bilivideo.com/a","https://node.mcdn.bilivideo.cn:8082/a"),BilibiliClient.audioUrlsFromReply(reply));
        org.json.JSONObject legacy=new org.json.JSONObject("{\"code\":0,\"data\":{\"durl\":[{\"url\":\"http://cdn.bilivideo.com/a\",\"backup_url\":[\"https://cdn.bilivideo.cn/b\"]}]}}");
        assertEquals(2,BilibiliClient.audioUrlsFromReply(legacy).size());
        assertThrows(Exception.class,()->BilibiliClient.audioUrlsFromReply(new org.json.JSONObject("{}")));
    }
    @Test public void fallbackIsLimitedToDownloadsAndHonorsCancellation() throws Exception {
        java.io.File cache=java.nio.file.Files.createTempDirectory("audio-fallback-").toFile();
        java.util.List<String> attempts=new java.util.ArrayList<>();
        CloudAudioSource source=new CloudAudioSource(){
            @Override java.io.File download(java.io.File dir,String url,String platform,java.util.function.BooleanSupplier obsolete,java.util.function.Consumer<String> progress) throws Exception {
                attempts.add(url);if(attempts.size()==1)throw new java.io.IOException("TLS failure");return new java.io.File(dir,"audio.m4a");
            }
        };
        assertEquals("audio.m4a",source.downloadCandidates(cache,java.util.Arrays.asList("primary","backup"),"bilibili",()->false,message->{}).getName());
        assertEquals(2,attempts.size());attempts.clear();
        assertThrows(Exception.class,()->source.downloadCandidates(cache,java.util.Arrays.asList("primary","backup"),"bilibili",()->true,message->{}));
        assertEquals(0,attempts.size());cache.delete();
    }
    @Test public void acceptsBilibiliMcdnHttpsPorts() throws Exception {
        CloudAudioSource.validate("https://xy58x49x253x136xy.mcdn.bilivideo.cn:8082/upgcxcode/audio.m4s?expires=123", "bilibili");
        CloudAudioSource.validate("https://node.mcdn.bilivideo.com:8082/audio.m4s", "bilibili");
        CloudAudioSource.validate("https://cdn.bilivideo.com:443/audio.m4s", "bilibili");
        CloudAudioSource.validate("https://cdn.bilivideo.cn/audio.m4s", "bilibili");
    }

    @Test public void rejectsUntrustedPortsHostsAndCredentials() {
        for (String url : new String[]{
            "http://node.mcdn.bilivideo.cn:8082/audio.m4s",
            "https://node.mcdn.bilivideo.cn:8083/audio.m4s",
            "https://cdn.bilivideo.cn:8082/audio.m4s",
            "https://node.mcdn.bilivideo.cn.evil.example:8082/audio.m4s",
            "https://bilivideo.cn.evil.example/audio.m4s",
            "https://user:secret@node.mcdn.bilivideo.cn:8082/audio.m4s",
            "https://127.0.0.1:8082/audio.m4s"
        }) assertThrows(Exception.class, () -> CloudAudioSource.validate(url, "bilibili"));
        assertThrows(Exception.class, () -> CloudAudioSource.validate("https://node.mcdn.bilivideo.cn:8082/audio.m4s", "douyin"));
    }
}

package io.github.alervery.bindai;
import org.junit.Test;
import static org.junit.Assert.*;
import org.json.JSONObject;
import org.json.JSONArray;
import java.util.ArrayList;

public class YoutubeClientTest {
    private static final String ID="O26QvEj37DQ";
    private JSONObject player() throws Exception {
        return new JSONObject().put("playabilityStatus",new JSONObject().put("status","OK"))
            .put("videoDetails",new JSONObject().put("videoId",ID).put("title","字幕测试").put("lengthSeconds","123"));
    }
    private JSONObject caption(String language,String url) throws Exception{return new JSONObject().put("languageCode",language).put("baseUrl",url);}
    @Test public void acceptsShareWatchMobileShortsAndRejectsUntrustedLinks() throws Exception {
        for(String url:new String[]{"https://youtu.be/"+ID+"?si=abc","https://www.youtube.com/watch?v="+ID+"&t=12","http://m.youtube.com/watch?v="+ID,"https://youtube.com/shorts/"+ID,"https://www.youtube.com/live/"+ID})assertEquals(ID,YoutubeClient.videoId(url));
        for(String url:new String[]{"https://youtube.com.evil.example/watch?v="+ID,"https://user:pass@youtu.be/"+ID,"https://youtu.be/"+ID+"/extra","https://youtube.com/watch?v=short"})assertFalse(YoutubeClient.supports(url));
    }
    @Test public void handlesBracesInsideTitlesAndIncompletePlayer() throws Exception {
        JSONObject p=player();p.getJSONObject("videoDetails").put("title","{引号\"与大括号}");
        assertEquals(p.toString(),YoutubeClient.initialPlayer("var ytInitialPlayerResponse = "+p+"; more").toString());
        assertThrows(Exception.class,()->YoutubeClient.initialPlayer("ytInitialPlayerResponse = {"));
    }
    @Test public void parsesBothTimedTextFormatsWithEntitiesAndExactTimestamps() throws Exception {
        assertEquals("[00:00:01] A & B\n[01:01:01] 下一句",YoutubeClient.transcript("<transcript><text start=\"1.2\">A &amp; B</text><text start=\"3661\">下一句</text></transcript>"));
        assertEquals("[00:00:02] 字幕内容",YoutubeClient.transcript("<timedtext><body><p t=\"2345\"><s>字幕</s><s>内容</s></p></body></timedtext>"));
        assertThrows(Exception.class,()->YoutubeClient.transcript("<!DOCTYPE x [<!ENTITY e SYSTEM 'file:///etc/passwd'>]><transcript><text start=\"0\">&e;</text></transcript>"));
        assertThrows(Exception.class,()->YoutubeClient.transcript(""));
        assertThrows(Exception.class,()->YoutubeClient.transcript("<transcript><text start=\"NaN\">内容</text></transcript>"));
    }
    @Test public void readsChineseCaptionsAndNeverSummarizesMetadataInstead() throws Exception {
        JSONObject p=player().put("captions",new JSONObject().put("playerCaptionsTracklistRenderer",new JSONObject().put("captionTracks",new JSONArray().put(caption("en","https://www.youtube.com/api/timedtext?lang=en")).put(caption("zh-Hans","https://www.youtube.com/api/timedtext?lang=zh")))));
        ArrayList<String> requests=new ArrayList<>();
        JSONObject result=YoutubeClient.read((url,body)->{requests.add(url);return body==null&&url.contains("/watch?")?"ytInitialPlayerResponse="+p+";":"<transcript><text start=\"12\">完整字幕</text></transcript>";},"https://youtu.be/"+ID);
        assertEquals("[00:00:12] 完整字幕",result.getString("transcript"));assertEquals("youtube:"+ID,result.getString("sourceId"));assertEquals("platform-subtitles",result.getString("sourceMode"));assertTrue(requests.get(1).endsWith("lang=zh"));assertEquals(2,requests.size());
    }
    @Test public void missingWebCaptionsChecksAndroidPlayerAndDistinguishesUnavailableVideos() throws Exception {
        JSONObject p=player();ArrayList<JSONObject> posts=new ArrayList<>();
        JSONObject result=YoutubeClient.read((url,body)->{if(body!=null){posts.add(body);return p.toString();}return "\"INNERTUBE_API_KEY\":\"public-page-key\"; ytInitialPlayerResponse="+p+";";},"https://youtu.be/"+ID);
        assertTrue(result.getBoolean("needsTranscription"));assertFalse(result.has("transcript"));assertEquals(ID,posts.get(0).getString("videoId"));
        p.getJSONObject("playabilityStatus").put("status","LOGIN_REQUIRED");assertThrows(Exception.class,()->YoutubeClient.read((url,body)->body==null?"\"INNERTUBE_API_KEY\":\"key\"":p.toString(),"https://youtu.be/"+ID));
    }
    @Test public void trustedCaptionsOnlyAndBlockedCaptionsDoNotTriggerPaidAudioFallback() throws Exception {
        assertThrows(Exception.class,()->YoutubeClient.validate("https://youtube.com.evil.example/api/timedtext"));
        JSONObject p=player().put("captions",new JSONObject().put("playerCaptionsTracklistRenderer",new JSONObject().put("captionTracks",new JSONArray().put(caption("en","https://www.youtube.com/api/timedtext")))));
        assertThrows(Exception.class,()->YoutubeClient.read((url,body)->url.contains("watch")?"ytInitialPlayerResponse="+p+";":"","https://youtu.be/"+ID));
    }
    @Test public void audioAllowsOnlyDirectMp4OnYouTubeCdn() throws Exception {
        JSONObject p=player().put("streamingData",new JSONObject().put("adaptiveFormats",new JSONArray().put(new JSONObject().put("mimeType","audio/mp4").put("url","https://r1.googlevideo.com/videoplayback?expire=1")).put(new JSONObject().put("mimeType","audio/webm").put("url","https://r1.googlevideo.com/other"))));
        assertEquals(1,YoutubeClient.audioUrls(p).size());
        CloudAudioSource.validate("https://r1.googlevideo.com/audio","youtube");
        assertThrows(Exception.class,()->CloudAudioSource.validate("https://r1.googlevideo.com.evil.example/audio","youtube"));
        assertThrows(Exception.class,()->CloudAudioSource.validate("https://r1.googlevideo.com:8082/audio","youtube"));
        assertThrows(Exception.class,()->YoutubeClient.audioUrls(player()));
    }
}

package io.github.alervery.bindai;
import org.junit.Test;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import static org.junit.Assert.*;

public class CloudAsrClientTest {
    @Test public void selectedFilesKeepActualFormat(){assertEquals(".mp3",CloudAsrClient.suffix(new File("Music.MP3")));assertEquals("audio/mpeg",CloudAsrClient.mime(new File("Music.MP3")));assertEquals("audio/wav",CloudAsrClient.mime(new File("record.wav")));assertEquals("video/webm",CloudAsrClient.mime(new File("video.webm")));assertThrows(IllegalArgumentException.class,()->CloudAsrClient.suffix(new File("not-audio.txt")));}
    private static byte[] json(String value){return value.getBytes(StandardCharsets.UTF_8);}
    private static JSONObject config(String provider) throws Exception{return CloudAsrClient.defaults(provider).put("apiKey","TEST-KEY");}
    private static File audio() throws Exception{File f=File.createTempFile("asr-test-",".m4a");try(FileOutputStream out=new FileOutputStream(f)){out.write(new byte[]{1,2,3});}return f;}
    @Test public void paraformerUploadsPrivatelySubmitsOncePollsAndKeepsTimes() throws Exception {
        List<String> requests=new ArrayList<>();int[] step={0};File file=audio();
        CloudAsrClient client=new CloudAsrClient((method,url,headers,body)->{
            requests.add(method+" "+url);ByteArrayOutputStream bytes=new ByteArrayOutputStream();if(body!=null)body.write(bytes);String content=bytes.toString("UTF-8");assertFalse(headers.containsKey("Cookie"));
            switch(step[0]++){
                case 0:assertEquals("Bearer TEST-KEY",headers.get("Authorization"));return json("{\"data\":{\"upload_host\":\"https://bucket.oss-cn-beijing.aliyuncs.com\",\"upload_dir\":\"private/test\",\"policy\":\"P\",\"signature\":\"S\",\"oss_access_key_id\":\"A\"}}");
                case 1:assertFalse(headers.containsKey("Authorization"));assertTrue(content.contains("name=\"file\""));assertTrue(content.contains("private"));return json("");
                case 2:assertEquals("enable",headers.get("X-DashScope-OssResourceResolve"));assertEquals("enable",headers.get("X-DashScope-Async"));JSONObject submitted=new JSONObject(content);assertEquals("paraformer-v2",submitted.getString("model"));assertTrue(submitted.getJSONObject("input").getJSONArray("file_urls").getString(0).startsWith("oss://private/test/"));assertTrue(submitted.getJSONObject("parameters").getBoolean("timestamp_alignment_enabled"));assertFalse(content.contains("TEST-KEY"));return json("{\"output\":{\"task_id\":\"task-1\"}}");
                case 3:assertEquals("GET",method);return json("{\"output\":{\"task_status\":\"RUNNING\"}}");
                case 4:return json("{\"output\":{\"task_status\":\"SUCCEEDED\",\"results\":[{\"subtask_status\":\"SUCCEEDED\",\"transcription_url\":\"https://result.oss-cn-beijing.aliyuncs.com/result.json\"}]}}");
                default:assertFalse(headers.containsKey("Authorization"));assertFalse("OSS signed result must not acquire JSON Content-Type",headers.containsKey("Content-Type"));return json("{\"transcripts\":[{\"channel_id\":0,\"sentences\":[{\"begin_time\":65000,\"text\":\"中文完整原文\"}]}]}");
            }
        },ms->{},()->false);
        try{JSONObject result=client.transcribe(config("dashscope"),file,m->{});assertEquals("[00:01:05] 中文完整原文",result.getString("transcript"));assertEquals("cloud-asr",result.getString("sourceMode"));assertEquals(1,requests.stream().filter(r->r.contains("/services/audio/asr/transcription")).count());assertEquals(6,step[0]);}finally{file.delete();}
    }
    @Test public void stoppedOrFailedJobsNeverSubmitAgain() throws Exception {
        File file=audio();int[] calls={0};CloudAsrClient stopped=new CloudAsrClient((m,u,h,b)->{calls[0]++;return json("{}");},ms->{},()->true);
        try{assertThrows(Exception.class,()->stopped.transcribe(config("groq"),file,m->{}));assertEquals(0,calls[0]);
            CloudAsrClient failed=new CloudAsrClient((m,u,h,b)->{calls[0]++;throw new IOException("network");},ms->{},()->false);assertThrows(Exception.class,()->failed.transcribe(config("groq"),file,m->{}));assertEquals(1,calls[0]);
        }finally{file.delete();}
    }
    @Test public void compatibleProviderUsesMultipartAndOwnModel() throws Exception {
        File file=audio();CloudAsrClient client=new CloudAsrClient((method,url,headers,writer)->{assertEquals("https://api.groq.com/openai/v1/audio/transcriptions",url);assertEquals("Bearer TEST-KEY",headers.get("Authorization"));ByteArrayOutputStream body=new ByteArrayOutputStream();writer.write(body);String text=body.toString("UTF-8");assertTrue(text.contains("whisper-large-v3"));assertTrue(text.contains("verbose_json"));return json("{\"segments\":[{\"start\":12.5,\"text\":\"结果\"}]}");},ms->{},()->false);
        try{assertEquals("[00:00:12] 结果",client.transcribe(config("groq"),file,m->{}).getString("transcript"));}finally{file.delete();}
    }
    @Test public void missingTimestampDoesNotInventZero() throws Exception {
        assertEquals("没有时间",CloudAsrClient.parse(new JSONObject("{\"segments\":[{\"text\":\"没有时间\"}]}"),"custom"));
        assertEquals("全文保留",CloudAsrClient.parse(new JSONObject("{\"transcripts\":[{\"text\":\"全文保留\"}]}"),"dashscope"));
        assertThrows(Exception.class,()->CloudAsrClient.parse(new JSONObject("{\"text\":\"\"}"),"custom"));
    }
    @Test public void providerAdaptersKeepTheirOwnAuthenticationAndResults() throws Exception {
        File file=audio();
        for(String id:new String[]{"elevenlabs","deepgram"}){
            CloudAsrClient client=new CloudAsrClient((m,u,h,b)->{
                if(id.equals("elevenlabs")){assertEquals("TEST-KEY",h.get("xi-api-key"));assertFalse(h.containsKey("Authorization"));return json("{\"words\":[{\"start\":2,\"text\":\"第一句。\"},{\"start\":20,\"text\":\"第二句。\"}]}");}
                assertEquals("Token TEST-KEY",h.get("Authorization"));assertTrue(u.contains("language=zh"));return json("{\"results\":{\"channels\":[{\"alternatives\":[{\"transcript\":\"保留文字\"}]}]}}");
            },ms->{},()->false);
            JSONObject result=client.transcribe(config(id),file,m->{});assertFalse(result.getString("transcript").isEmpty());assertEquals(id,result.getString("asrProvider"));
        }file.delete();
    }
    @Test public void insecureProviderAndReturnedUrlsAreRejected() throws Exception {
        assertThrows(Exception.class,()->CloudAsrClient.validateEndpoint("custom","http://host/v1"));
        assertThrows(Exception.class,()->CloudAsrClient.validateEndpoint("dashscope","https://evil.example/v1"));
        assertThrows(Exception.class,()->CloudAsrClient.trustedAliUrl("https://aliyuncs.com.evil.example/result"));
        assertThrows(Exception.class,()->CloudAsrClient.trustedAliUrl("https://user:secret@bucket.aliyuncs.com/result"));
    }
    @Test public void permissionFailuresAreNotNoSubtitleFallback() throws Exception {
        assertEquals(0,BilibiliClient.subtitleRows(new JSONObject("{\"code\":0,\"data\":{}}")).length());
        for(String raw:new String[]{"{}","{\"code\":-101}","{\"code\":-412}","{\"code\":0}"})assertThrows(Exception.class,()->BilibiliClient.subtitleRows(new JSONObject(raw)));
    }
    @Test public void errorsExposeOnlySafeIdentifiersAndFailureStage() throws Exception {
        JSONObject xml=CloudAsrClient.errorFields("<Error><Code>SignatureDoesNotMatch</Code><RequestId>request-123</RequestId><Message>secret URL https://example/?key=sk-private</Message></Error>");
        String message=CloudAsrClient.failure("下载转写结果",403,xml).getMessage();
        assertTrue(message.contains("SignatureDoesNotMatch"));assertTrue(message.contains("request-123"));assertTrue(message.contains("HTTP 403"));assertFalse(message.contains("sk-private"));assertFalse(message.contains("https://"));
        assertEquals("获取上传凭证",CloudAsrClient.stage("GET","https://dashscope.aliyuncs.com/api/v1/uploads?action=getPolicy"));
        assertEquals("下载转写结果",CloudAsrClient.stage("GET","https://result.oss-cn-beijing.aliyuncs.com/file?signature=private"));
        String unsafe=CloudAsrClient.failure("请求",403,new JSONObject().put("code","sk-secret https://private").put("request_id","https://private")).getMessage();
        assertFalse(unsafe.contains("sk-secret"));assertFalse(unsafe.contains("https://"));
    }

}

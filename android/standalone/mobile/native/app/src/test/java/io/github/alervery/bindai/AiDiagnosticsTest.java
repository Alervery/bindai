package io.github.alervery.bindai;

import org.junit.Test;
import static org.junit.Assert.*;
import org.json.JSONObject;
import org.json.JSONArray;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

public class AiDiagnosticsTest {
    @Test public void storeRetainsOriginalResponseAcrossRepairAndReopening() throws Exception {
        File directory=Files.createTempDirectory("ai-diagnostics-").toFile();
        try {
            AiDiagnosticStore store=new AiDiagnosticStore(directory);
            String raw="```json\n{\"sources\":null}\n```";
            JSONObject first=new JSONObject().put("stage","评论分析").put("rawResponse",raw).put("error",new JSONObject().put("message","sources不能为空"));
            JSONObject record=new JSONObject().put("id","fixture-1").put("feature","评论总结").put("automaticRecoveryTriggered",false).put("attempts",new JSONArray().put(first));
            store.save(record);record.put("automaticRecoveryTriggered",true).put("recoveries",new JSONArray().put(new JSONObject().put("outcome","succeeded")));
            record.getJSONArray("attempts").put(new JSONObject().put("rawResponse","{\"sources\":[\"1\"]}"));store.save(record);
            JSONArray files=new AiDiagnosticStore(directory).files();assertEquals(1,files.length());
            JSONObject saved=new JSONObject(files.getJSONObject(0).getString("text"));assertEquals(raw,saved.getJSONArray("attempts").getJSONObject(0).getString("rawResponse"));
            assertTrue(saved.getBoolean("automaticRecoveryTriggered"));assertEquals(BuildConfig.VERSION_NAME,saved.getString("appVersion"));
            assertThrows(Exception.class,()->store.save(new JSONObject().put("id","../outside")));
        } finally {for(File file:directory.listFiles())file.delete();directory.delete();}
    }
    @Test public void streamCaptureKeepsExactWireBodyAndPartialTextOnFailure() throws Exception {
        String raw="data: {\"choices\":[{\"delta\":{\"content\":\"半截\"}}]}\n\n";
        ByteArrayOutputStream captured=new ByteArrayOutputStream();StringBuilder partial=new StringBuilder();
        Exception failure=assertThrows(Exception.class,()->ModelClient.readStream(AiResponseFailure.capture(new ByteArrayInputStream(raw.getBytes(StandardCharsets.UTF_8)),captured),"chat",partial::append,()->false));
        AiResponseFailure result=new AiResponseFailure(failure,captured.toString("UTF-8"),partial.toString(),200,false);
        assertEquals(raw,result.diagnostic.getString("rawResponse"));assertEquals("半截",result.diagnostic.getString("partialModelText"));assertFalse(result.diagnostic.getBoolean("responseComplete"));
    }
    @Test public void cloudValidationFailureKeepsOriginalProviderBody() throws Exception {
        String raw="{\"text\":\"\",\"request_id\":\"fixture-request\"}";
        CloudAsrClient client=new CloudAsrClient((method,url,headers,body)->raw.getBytes(StandardCharsets.UTF_8),milliseconds->{},()->false);
        File audio=File.createTempFile("diagnostic-audio-",".m4a");
        try {Files.write(audio.toPath(),new byte[]{1});JSONObject config=CloudAsrClient.defaults("custom").put("apiKey","fixture-secret");
            AiResponseFailure failure=assertThrows(AiResponseFailure.class,()->client.transcribe(config,audio,message->{}));
            assertEquals(raw,failure.diagnostic.getString("rawResponse"));assertFalse(failure.diagnostic.toString().contains("fixture-secret"));
        } finally {audio.delete();}
    }
}

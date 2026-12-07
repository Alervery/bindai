package io.github.alervery.bindai;
import org.junit.Test;
import static org.junit.Assert.*;
import org.json.JSONObject;

public class ModelClientTest {
    @Test public void successfulResponsesNullErrorIsNotAnApiFailure() throws Exception {
        JSONObject response=new JSONObject("{\"status\":\"completed\",\"error\":null,\"output\":[{\"type\":\"message\",\"content\":[{\"type\":\"output_text\",\"text\":\"OK\"}]}]}");
        assertEquals("OK",ModelClient.text(response,"responses"));
        response.put("error",new JSONObject().put("code","fixture_error"));
        assertThrows(Exception.class,()->ModelClient.text(response,"responses"));
        response.put("error",JSONObject.NULL).put("status","failed");
        assertThrows(Exception.class,()->ModelClient.text(response,"responses"));
    }
    @Test public void gptApiModelsKeepExactModelAndAllSupportedEfforts() throws Exception {
        for(String model:new String[]{"gpt-6.1-sol","gpt-6.1-terra","gpt-6-luna","gpt-6-astra"}){
            for(String protocol:new String[]{"responses","chat"}){
                JSONObject config=new JSONObject().put("protocol",protocol).put("model",model).put("sendReasoning",true);
                for(String effort:new String[]{"low","medium","high","xhigh","max"}){
                    JSONObject body=ModelClient.body(config,"Only OK",effort);assertEquals(model,body.getString("model"));
                    assertEquals(effort,protocol.equals("responses")?body.getJSONObject("reasoning").getString("effort"):body.getString("reasoning_effort"));
                }
                if(model.equals("gpt-6.1-terra")||model.equals("gpt-6-luna"))assertNotNull(ModelClient.body(config,"Only OK","none"));
                else assertThrows(Exception.class,()->ModelClient.body(config,"Only OK","none"));
            }
        }
    }
    @Test public void deepseekUsesNormalModeAndFinalContentOnly() throws Exception {
        JSONObject config=new JSONObject().put("protocol","deepseek").put("model",ModelClient.DEEPSEEK_MODEL).put("apiKey","fixture-secret").put("sendReasoning",true);
        JSONObject body=ModelClient.body(config,"text","medium");assertEquals("deepseek-flash",body.getString("model"));assertEquals("disabled",body.getJSONObject("thinking").getString("type"));assertFalse(body.has("reasoning_effort"));assertFalse(body.toString().contains("fixture-secret"));
        assertEquals("final answer",ModelClient.text(new JSONObject("{\"choices\":[{\"message\":{\"content\":\"final answer\",\"reasoning_content\":\"private reasoning\"},\"finish_reason\":\"stop\"}]}"),"deepseek"));
    }
    @Test public void deepSeekBudgetIsExplicitAndRetryBudgetIsRequestScoped() throws Exception {
        JSONObject config=new JSONObject().put("protocol","deepseek").put("model","deepseek-flash");
        assertEquals(8192,ModelClient.body(config,"text","low").getInt("max_tokens"));
        JSONObject retry=ModelClient.requestConfig(config,new JSONObject().put("maxOutputTokens",65536).put("deepseekThinking",true));
        assertEquals(65536,ModelClient.body(retry,"text","low").getInt("max_tokens"));assertFalse(config.has("maxOutputTokens"));assertEquals("enabled",ModelClient.body(retry,"text","low").getJSONObject("thinking").getString("type"));assertEquals("low",ModelClient.body(retry,"text","low").getString("reasoning_effort"));assertEquals("disabled",ModelClient.body(config,"text","low").getJSONObject("thinking").getString("type"));
        assertThrows(Exception.class,()->ModelClient.requestConfig(config,new JSONObject().put("maxOutputTokens",999999)));
        JSONObject compatible=new JSONObject().put("protocol","chat").put("model","deepseek-flash").put("baseUrl","https://api.deepseek.com/v1");assertEquals(8192,ModelClient.body(compatible,"text","low").getInt("max_tokens"));
        compatible.put("baseUrl","https://other.example/v1");assertFalse(ModelClient.body(compatible,"text","low").has("max_tokens"));
    }
    @Test public void truncatedResponseKeepsUsageWithoutLeakingBody() throws Exception {
        JSONObject response=new JSONObject("{\"usage\":{\"prompt_tokens\":12000,\"completion_tokens\":8192},\"choices\":[{\"finish_reason\":\"length\",\"message\":{\"content\":\"private transcription\"}}]}");
        Exception error=assertThrows(ModelClient.OutputLimitException.class,()->ModelClient.text(response,"deepseek"));assertTrue(error.getMessage().contains("8192"));assertTrue(error.getMessage().contains("12000"));assertFalse(error.getMessage().contains("private transcription"));
    }
    @Test public void credentialsAreNotPutInPromptBody() throws Exception {
        JSONObject config=new JSONObject("{\"protocol\":\"responses\",\"model\":\"fixture-model\",\"apiKey\":\"not-a-real-key\",\"sendReasoning\":true}");
        JSONObject body=ModelClient.body(config,"user text","medium");
        assertEquals("fixture-model",body.getString("model"));assertEquals("medium",body.getJSONObject("reasoning").getString("effort"));assertFalse(body.toString().contains("not-a-real-key"));assertFalse(body.getBoolean("store"));
    }
    @Test public void reasoningIsOptionalForCompatibleVendors() throws Exception {
        JSONObject config=new JSONObject("{\"protocol\":\"chat\",\"model\":\"fixture-model\",\"sendReasoning\":false}");assertFalse(ModelClient.body(config,"text","low").has("reasoning_effort"));
    }
    @Test public void geminiEnforcesModelLimitsWhilePreservingOtherChatProviders() throws Exception {
        JSONObject cfg = new JSONObject().put("protocol","chat").put("baseUrl",ModelClient.GEMINI_BASE)
            .put("model","models/gemini-4-hydrogen").put("sendReasoning",true);
        JSONObject body = ModelClient.body(cfg,"摘要","xhigh");
        assertEquals("gemini-4-hydrogen",body.getString("model"));
        assertEquals("xhigh",body.getString("reasoning_effort"));
        cfg.put("model","gemini-4-carbon");
        assertThrows(Exception.class,()->ModelClient.body(cfg,"摘要","xhigh"));
        cfg.put("maxOutputTokens",32769);
        assertThrows(Exception.class,()->ModelClient.body(cfg,"摘要","medium"));
        cfg.remove("maxOutputTokens");
        cfg.put("sendReasoning",false);
        assertEquals("medium",ModelClient.body(cfg,"摘要","none").getString("reasoning_effort"));
        cfg.put("protocol","responses");
        assertThrows(Exception.class,()->ModelClient.body(cfg,"摘要","low"));
        cfg.put("protocol","chat").put("model","gemini-decision-1");
        assertThrows(Exception.class,()->ModelClient.body(cfg,"摘要","low"));
        cfg.put("baseUrl","https://example.org/v1");
        assertFalse(ModelClient.body(cfg,"摘要","low").has("reasoning_effort"));
    }
    @Test public void truncatedResultsAreRejected() throws Exception {
        try{ModelClient.text(new JSONObject("{\"choices\":[{\"message\":{\"content\":\"partial\"},\"finish_reason\":\"length\"}]}"),"chat");fail("Should reject truncated output");}catch(Exception expected){assertTrue(expected.getMessage().contains("截断"));}
    }
    @Test public void responseParsersSupportAllThreeProtocols() throws Exception {
        assertEquals("OK",ModelClient.text(new JSONObject("{\"choices\":[{\"message\":{\"content\":\"OK\"},\"finish_reason\":\"stop\"}]}"),"chat"));
        assertEquals("OK",ModelClient.text(new JSONObject("{\"status\":\"completed\",\"output\":[{\"type\":\"message\",\"content\":[{\"type\":\"output_text\",\"text\":\"OK\"}]}]}"),"responses"));
        assertEquals("OK",ModelClient.text(new JSONObject("{\"content\":[{\"type\":\"text\",\"text\":\"OK\"}],\"stop_reason\":\"end_turn\"}"),"anthropic"));
    }
    @Test public void onlySecureCleanProviderRootsAreAccepted() throws Exception {
        assertEquals("https://provider.example/v1",ModelClient.validBase("https://provider.example/v1/"));
        for(String address:new String[]{"http://provider.example/v1","https://key:secret@provider.example/v1","https://provider.example/v1?key=secret","https://provider.example/v1/chat/completions"}){try{ModelClient.validBase(address);fail("Should reject unsafe address");}catch(Exception expected){}}
    }
}

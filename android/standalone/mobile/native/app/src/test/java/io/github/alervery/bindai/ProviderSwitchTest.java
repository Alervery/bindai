package io.github.alervery.bindai;

import org.json.JSONObject;
import org.junit.Test;
import static org.junit.Assert.*;

public final class ProviderSwitchTest {
    @Test public void gptSpeedIsOptInAndLimitedToSupportedModelsAndProtocols() throws Exception {
        String base = "https://api.openai.com/v1";
        JSONObject saved = new JSONObject().put("baseUrl", base).put("model", "gpt-6.1-sol")
            .put("apiKey", "fixture").put("protocol", "responses").put("effort", "low");
        assertFalse(ModelClient.body(saved, "probe", "low").has("service_tier"));
        for (String tier : new String[]{"priority", "ultrafast"}) {
            saved.put("gptServiceTier", tier);
            JSONObject routed = Vault.route(saved, base, "gpt-6-astra");
            assertEquals(tier, Vault.publicProfile(routed).getString("gptServiceTier"));
            assertEquals(tier, ModelClient.body(routed, "probe", "low").getString("service_tier"));
        }
        JSONObject luna = Vault.route(saved, base, "gpt-6-luna");
        assertEquals("default", luna.getString("gptServiceTier"));
        assertFalse(ModelClient.body(luna, "probe", "low").has("service_tier"));
        saved.put("baseUrl", "https://gateway.example/v1").put("protocol", "chat");
        assertFalse(ModelClient.body(saved, "probe", "low").has("service_tier"));
        saved.put("gptServiceTier", "priority");
        assertEquals("priority", ModelClient.body(saved, "probe", "low").getString("service_tier"));
        saved.put("model", "other-model");
        assertFalse(ModelClient.body(saved, "probe", "low").has("service_tier"));
        saved.put("model", "gpt-6.1-sol").put("baseUrl", ModelClient.DEEPSEEK_BASE);
        assertFalse(ModelClient.body(saved, "probe", "low").has("service_tier"));
    }

    @Test public void fourGptModelsShareOnlyTheirSavedOfficialKeyAndRetainReasoning() throws Exception {
        String base="https://api.openai.com/v1";
        JSONObject stored=new JSONObject().put("baseUrl",base).put("protocol","responses").put("model","gpt-6.1-sol")
            .put("apiKey","fixture-openai").put("effort","max").put("sendReasoning",true);
        for(String model:new String[]{"gpt-6.1-sol","gpt-6.1-terra","gpt-6-luna","gpt-6-astra"}){
            JSONObject picked=Vault.route(stored,base,model);
            assertEquals("fixture-openai",picked.getString("apiKey"));
            JSONObject body=ModelClient.body(picked,"fixture",picked.getString("effort"));
            assertEquals(model,body.getString("model"));
            assertEquals("max",body.getJSONObject("reasoning").getString("effort"));
            assertFalse(Vault.publicProfile(picked).has("apiKey"));
        }
        stored.put("model","gpt-6-luna").put("effort","none");
        assertEquals("low",Vault.route(stored,base,"gpt-6.1-sol").getString("effort"));
        assertEquals("none",Vault.route(stored,base,"gpt-6.1-terra").getString("effort"));
        assertThrows(Exception.class,()->Vault.route(stored,"https://other.example/v1","gpt-6.1-sol"));
        assertThrows(Exception.class,()->Vault.route(stored,base,"injected-model"));
    }
    @Test public void sameGoogleKeySupportsExplicitModelSwitchWithoutReenteringKey() throws Exception {
        JSONObject old=new JSONObject().put("baseUrl",ModelClient.GEMINI_BASE).put("protocol","chat")
            .put("model","models/gemini-3.8-flash").put("apiKey","fixture-google-key").put("sendReasoning",true)
            .put("effort","xhigh").put("maxOutputTokens",63000);
        assertThrows(Exception.class,()->ModelClient.body(old,"fixture","low"));
        assertThrows(Exception.class,()->Vault.route(old,ModelClient.GEMINI_BASE,"gemini-3.8-flash"));
        assertThrows(Exception.class,()->Vault.route(old,ModelClient.GEMINI_BASE,"gemini-decision-1"));
        assertThrows(Exception.class,()->Vault.route(old,"https://not-the-saved-endpoint.example","gemini-4-carbon"));
        JSONObject updated=Vault.route(old,ModelClient.GEMINI_BASE,"gemini-4-carbon");
        assertEquals("fixture-google-key",updated.getString("apiKey"));
        assertEquals("medium",updated.getString("effort"));
        assertEquals(32768, updated.getInt("maxOutputTokens"));
        assertEquals("gemini-4-carbon",ModelClient.body(updated,"fixture","medium").getString("model"));
        assertFalse(Vault.publicProfile(updated).has("apiKey"));
        assertEquals("models/gemini-3.8-flash",old.getString("model"));
    }
    @Test public void savedProviderDoesNotChangeItsSelectedModelOrLeakToOfficialBalance() throws Exception {
        JSONObject custom=new JSONObject().put("baseUrl","https://proxy.example/v1").put("protocol","deepseek")
            .put("model","custom-model").put("apiKey","fixture-unrelated-key").put("effort","high");
        assertFalse(AccountQuota.officialBalance(custom));
        assertThrows(Exception.class,()->Vault.route(custom,custom.getString("baseUrl"),"deepseek-flash"));
        assertEquals("high",Vault.route(custom,custom.getString("baseUrl"),"custom-model").getString("effort"));
        assertTrue(AccountQuota.officialBalance(new JSONObject(custom.toString()).put("baseUrl","https://api.deepseek.com/v1/")));
    }
}

package io.github.alervery.bindai;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.JSONObject;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class Vault {
    private final Context context;
    private static final String ALIAS="video-study-provider-v1";
    Vault(Context context){this.context=context;}
    SecretKey key() throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(store.containsAlias(ALIAS))return (SecretKey)store.getKey(ALIAS,null);
        KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return generator.generateKey();
    }
    JSONObject read() throws Exception {
        String encrypted=context.getSharedPreferences("provider-vault",Context.MODE_PRIVATE).getString("payload",null);
        if(encrypted==null)return new JSONObject().put("baseUrl","").put("protocol","chat").put("model","").put("apiKey","").put("sendReasoning",false);
        return decode(encrypted);
    }
    private JSONObject decode(String encrypted) throws Exception {
        JSONObject envelope=new JSONObject(encrypted);Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(envelope.getString("iv"),Base64.NO_WRAP)));
        return new JSONObject(new String(cipher.doFinal(Base64.decode(envelope.getString("data"),Base64.NO_WRAP)),java.nio.charset.StandardCharsets.UTF_8));
    }
    private static String profileKey(String base){return "profile:"+base;}
    static JSONObject publicProfile(JSONObject config)throws Exception{
        JSONObject safe=new JSONObject();for(String field:new String[]{"baseUrl","protocol","model","effort","sendReasoning","maxOutputTokens"})if(config.has(field))safe.put(field,config.get(field));
        safe.put("gptServiceTier", ModelClient.gptServiceTier(config));
        return safe.put("hasKey",!config.optString("apiKey").trim().isEmpty());
    }
    JSONObject publicSettings() throws Exception {
        JSONObject config=publicProfile(read());org.json.JSONArray profiles=new org.json.JSONArray();
        for(java.util.Map.Entry<String,?> entry:context.getSharedPreferences("provider-vault",Context.MODE_PRIVATE).getAll().entrySet()){
            if(entry.getKey().startsWith("profile:")&&entry.getValue() instanceof String){JSONObject stored=publicProfile(decode((String)entry.getValue()));if(stored.optBoolean("hasKey")&&!stored.optString("baseUrl").equals(config.optString("baseUrl")))profiles.put(stored);}
        }
        return config.put("savedProfiles",profiles);
    }
    synchronized JSONObject save(JSONObject incoming) throws Exception {
        JSONObject previous=read();String entered=incoming.optString("apiKey").trim();boolean deepseek=incoming.optString("protocol").equals("deepseek");String base=deepseek?ModelClient.DEEPSEEK_BASE:ModelClient.validBase(incoming.getString("baseUrl"));
        String archived=context.getSharedPreferences("provider-vault",Context.MODE_PRIVATE).getString(profileKey(base),null);
        String saved=base.equals(previous.optString("baseUrl"))?previous.optString("apiKey"):archived==null?"":decode(archived).optString("apiKey");
        if(entered.isEmpty()&&saved.isEmpty()&&!base.equals(previous.optString("baseUrl"))&&!previous.optString("apiKey").isEmpty())throw new Exception("更换供应商地址时，请重新填写密钥");
        String secret=entered.isEmpty()?saved:entered;
        if(secret.isEmpty()||secret.contains("\n")||secret.contains("\r"))throw new Exception("请填写有效的供应商密钥");
        String model=incoming.optString("model",deepseek?ModelClient.DEEPSEEK_MODEL:"").trim();if(model.isEmpty()||model.length()>200)throw new Exception("请填写供应商模型名称");
        String protocol=incoming.optString("protocol");if(!(protocol.equals("chat")||protocol.equals("responses")||protocol.equals("anthropic")||deepseek))throw new Exception("接口类型不正确");
        String effort=incoming.optString("effort","low");
        JSONObject config=new JSONObject().put("baseUrl",base).put("apiKey",secret).put("model",model).put("protocol",protocol).put("sendReasoning",!deepseek&&incoming.optBoolean("sendReasoning")).put("effort",effort);
        config.put("gptServiceTier", ModelClient.gptServiceTier(base, protocol, model, incoming.optString("gptServiceTier")));
        ModelClient.validateEffort(config,effort);
        String gemini = ModelClient.geminiPreset(config);
        if (!gemini.isEmpty()) {
            int max=incoming.optInt("maxOutputTokens",0);
            if(max<0||max>ModelClient.geminiCap(gemini))throw new Exception("输出额度超出当前 Gemini 模型支持的范围");
            config.put("model", gemini).put("effort", ModelClient.geminiEffort(config, effort)).put("sendReasoning", true);
            if(max>0)config.put("maxOutputTokens",max);
        }
        writeProfile(config,previous,!incoming.optBoolean("standby")||base.equals(previous.optString("baseUrl")));
        return publicSettings();
    }
    static JSONObject route(JSONObject saved,String base,String model) throws Exception {
        if(saved==null||!base.equals(saved.optString("baseUrl"))||saved.optString("apiKey").trim().isEmpty())
            throw new Exception("没有已保存的接口，请先保存此供应商的密钥");
        JSONObject result=new JSONObject(saved.toString());
        if(ModelClient.geminiBase(base)){
            String original=ModelClient.geminiId(saved.optString("model"));
            model=ModelClient.geminiId(model);
            result.put("model",model);
            String preset=ModelClient.geminiPreset(result);
            if(preset.isEmpty()&&!model.equals(original))throw new Exception("请选择已配置的 Gemini 模型");
            if(!preset.isEmpty()){
                String effort=saved.optString("effort");
                boolean retain=saved.optBoolean("sendReasoning")&&ModelClient.geminiHasEffort(model,effort);
                result.put("sendReasoning",retain).put("effort",ModelClient.geminiEffort(result,effort)).put("sendReasoning",true)
                    .put("maxOutputTokens",Math.min(ModelClient.geminiCap(model),Math.max(0,saved.optInt("maxOutputTokens",0))));
            }
        }else if(base.equals("https://api.openai.com/v1")&&ModelClient.gptModel(saved.optString("model"))&&ModelClient.gptModel(model)){
            result.put("model",model).put("protocol","responses").put("sendReasoning",true);
            if(result.optString("effort").equals("none")&&!java.util.Arrays.asList("gpt-6.1-terra","gpt-6-luna").contains(model))result.put("effort","low");
        }else if(!model.equals(saved.optString("model")))throw new Exception("请选择已保存的模型");
        ModelClient.validateEffort(result,result.optString("effort","low"));
        result.put("gptServiceTier", ModelClient.gptServiceTier(result));
        return result;
    }
    synchronized JSONObject select(JSONObject input)throws Exception{
        String base=input.getString("baseUrl"),model=input.getString("model");
        JSONObject previous=read();
        String archived=context.getSharedPreferences("provider-vault",Context.MODE_PRIVATE).getString(profileKey(base),null);
        JSONObject saved=base.equals(previous.optString("baseUrl"))?previous:archived==null?null:decode(archived);
        writeProfile(route(saved,base,model),previous,true);
        return publicSettings();
    }
    private void writeProfile(JSONObject config,JSONObject previous,boolean activate)throws Exception{
        String base=config.getString("baseUrl");
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key());
        JSONObject envelope=new JSONObject().put("iv",Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)).put("data",Base64.encodeToString(cipher.doFinal(config.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)),Base64.NO_WRAP));
        SharedPreferences prefs=context.getSharedPreferences("provider-vault",Context.MODE_PRIVATE);
        SharedPreferences.Editor editor=prefs.edit().putString(profileKey(base),envelope.toString());
        String previousPayload=prefs.getString("payload",null);
        if(activate){
            if(previousPayload!=null&&!base.equals(previous.optString("baseUrl")))editor.putString(profileKey(previous.optString("baseUrl")),previousPayload);
            editor.putString("payload",envelope.toString());
        }
        if(!editor.commit())throw new Exception("保存密钥失败");
    }
}

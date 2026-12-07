package io.github.alervery.bindai;

import android.content.Context;
import android.util.Base64;
import org.json.JSONObject;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import java.nio.charset.StandardCharsets;

final class CloudAsrVault {
    private final Context context;
    private final Vault vault;
    CloudAsrVault(Context context,Vault vault){this.context=context;this.vault=vault;}
    private JSONObject profiles() throws Exception {
        String value=context.getSharedPreferences("cloud-asr",0).getString("payload",null);
        if(value==null)return new JSONObject();JSONObject envelope=new JSONObject(value);
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,vault.key(),new GCMParameterSpec(128,Base64.decode(envelope.getString("iv"),Base64.NO_WRAP)));
        return new JSONObject(new String(cipher.doFinal(Base64.decode(envelope.getString("data"),Base64.NO_WRAP)),StandardCharsets.UTF_8));
    }
    JSONObject read() throws Exception {
        String id=context.getSharedPreferences("cloud-asr",0).getString("selected","dashscope");
        JSONObject stored=profiles().optJSONObject(id);return stored==null?CloudAsrClient.defaults(id):stored;
    }
    JSONObject publicSettings() throws Exception {JSONObject config=read();config.put("hasKey",!config.optString("apiKey").isEmpty());config.remove("apiKey");return config;}
    JSONObject save(JSONObject incoming) throws Exception {
        String id=incoming.getString("provider");JSONObject config=CloudAsrClient.defaults(id),all=profiles(),old=all.optJSONObject(id);
        String endpoint=ModelClient.validBase(incoming.getString("baseUrl"));CloudAsrClient.validateEndpoint(id,endpoint);
        String secret=incoming.optString("apiKey").trim();
        if(secret.isEmpty()&&old!=null&&endpoint.equals(old.optString("baseUrl")))secret=old.optString("apiKey");
        if(secret.isEmpty()||secret.contains("\n")||secret.contains("\r"))throw new Exception("请填写此转写服务的 API 密钥；更换地址需重新填写");
        String model=incoming.optString("model").trim();if(model.isEmpty()||model.length()>200||model.contains("\n"))throw new Exception("请填写转写模型名称");
        config.put("baseUrl",endpoint).put("model",model).put("apiKey",secret).put("enabled",incoming.optBoolean("enabled"));all.put(id,config);
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,vault.key());
        JSONObject envelope=new JSONObject().put("iv",Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)).put("data",Base64.encodeToString(cipher.doFinal(all.toString().getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP));
        if(!context.getSharedPreferences("cloud-asr",0).edit().putString("payload",envelope.toString()).putString("selected",id).commit())throw new Exception("保存转写配置失败");
        return publicSettings();
    }
}

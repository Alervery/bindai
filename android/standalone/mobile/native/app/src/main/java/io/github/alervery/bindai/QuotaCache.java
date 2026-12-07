package io.github.alervery.bindai;
import android.content.Context;
import android.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;
final class QuotaCache {
    private final Context context;private final Vault vault;
    QuotaCache(Context context,Vault vault){this.context=context;this.vault=vault;}
    private JSONObject read() throws Exception {String payload=context.getSharedPreferences("account-quota",0).getString("payload",null);if(payload==null)return new JSONObject();JSONObject envelope=new JSONObject(payload);Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,vault.key(),new GCMParameterSpec(128,Base64.decode(envelope.getString("iv"),Base64.NO_WRAP)));return new JSONObject(new String(cipher.doFinal(Base64.decode(envelope.getString("data"),Base64.NO_WRAP)),StandardCharsets.UTF_8));}
    synchronized JSONObject get(JSONObject provider,JSONObject cloud) throws Exception {JSONObject all=read(),result=new JSONObject();for(String id:new String[]{"deepseek","aliyun"}){JSONObject item=all.optJSONObject(id),config=id.equals("deepseek")?provider:cloud;if(item!=null&&item.optString("binding").equals(AccountQuota.binding(config)))result.put(id,item.getJSONObject("value"));}return result;}
    synchronized void put(String id,JSONObject value,JSONObject config) throws Exception {JSONObject all=read();all.put(id,new JSONObject().put("binding",AccountQuota.binding(config)).put("value",value));Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,vault.key());JSONObject envelope=new JSONObject().put("iv",Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)).put("data",Base64.encodeToString(cipher.doFinal(all.toString().getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP));if(!context.getSharedPreferences("account-quota",0).edit().putString("payload",envelope.toString()).commit())throw new Exception("额度查询记录保存失败");}
}

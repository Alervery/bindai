package io.github.alervery.bindai;
import android.content.Context;import java.io.File;import java.io.IOException;import org.json.JSONObject;import javax.net.ssl.HttpsURLConnection;
/** Public edition is local-first and contains no private cloud routing or pairing. */
public final class CloudLibrarySync {
 private CloudLibrarySync(){}
    static JSONObject standaloneRelease(JSONObject manifest, int installedCode) throws Exception {
        if (manifest.optInt("schema") != 1 || !manifest.has("standalone")) throw new IOException("更新清单格式不正确");
        if (manifest.isNull("standalone")) return new JSONObject().put("status", "unpublished");
        JSONObject item = manifest.getJSONObject("standalone");
        int code = item.getInt("versionCode");
        String name = item.getString("versionName");
        if (code <= 0 || !name.matches("[0-9][A-Za-z0-9.+_-]{0,63}") || !item.getString("sha256").matches("[a-f0-9]{64}")) {
            throw new IOException("独立版更新清单格式不正确");
        }
        String status = code > installedCode ? "available" : code == installedCode ? "current" : "ahead";
        return new JSONObject().put("status", status).put("versionName", name).put("versionCode", code);
    }


 static boolean paired(Context c){return false;}
 static JSONObject sync(Context c,File folder,Store store)throws Exception{throw new IOException("公开版使用本机学习库，可导出学习资料；没有预设的私人云服务。");}
 static JSONObject checkAndroidUpdate(Context context,int installedCode)throws Exception {
  HttpsURLConnection conn=(HttpsURLConnection)new java.net.URL("https://github.com/Alervery/bindai/releases/latest/download/android-updates.json").openConnection();
  conn.setConnectTimeout(10000);conn.setReadTimeout(10000);
  try{if(conn.getResponseCode()!=200)throw new IOException("无法检查更新，请访问公开发布页");java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();try(java.io.InputStream in=conn.getInputStream()){byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1){out.write(b,0,n);if(out.size()>65536)throw new IOException("更新清单过大");}}return standaloneRelease(new JSONObject(new String(out.toByteArray(),java.nio.charset.StandardCharsets.UTF_8)),installedCode);}finally{conn.disconnect();}
 }
}

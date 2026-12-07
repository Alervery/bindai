package io.github.alervery.bindai;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.Process;
import java.security.MessageDigest;
import org.json.JSONObject;

/** Explicit, device-local approval. A fresh installation never authorizes another app. */
final class LocalSharing {
    static final String CLIENT="tv.danmaku.bili";
    private static SharedPreferences preferences(Context context){return context.getSharedPreferences("local-library-sharing",Context.MODE_PRIVATE);}
    static boolean trusted(boolean enabled,String pinned,String current){return enabled&&pinned!=null&&pinned.matches("[a-f0-9]{64}")&&pinned.equals(current);}
    static boolean recordOnlyMethod(String method){return "sharingIndex".equals(method)||"reconcileRecord".equals(method);}
    private static String certificate(Context context) throws Exception {
        PackageInfo info=context.getPackageManager().getPackageInfo(CLIENT,Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES);
        Signature[] signatures=Build.VERSION.SDK_INT>=28?(info.signingInfo==null?null:info.signingInfo.getApkContentsSigners()):info.signatures;
        if(signatures==null||signatures.length!=1)throw new Exception("无法核对已安装整合版的身份");
        StringBuilder value=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(signatures[0].toByteArray()))value.append(String.format(java.util.Locale.ROOT,"%02x",b&255));return value.toString();
    }
    static synchronized JSONObject status(Context context) throws Exception {
        SharedPreferences p=preferences(context);String current="";try{current=certificate(context);}catch(Exception absent){}
        boolean enabled=p.getBoolean("enabled",false),present=!current.isEmpty(),authorized=trusted(enabled,p.getString("certificate",""),current);
        return new JSONObject().put("enabled",enabled).put("installed",present).put("authorized",authorized).put("message",!enabled?"同机共享未开启":authorized?"已允许本机整合版共享学习库":"整合版未安装或签名已变化，请重新授权");
    }
    static synchronized JSONObject set(Context context,boolean enabled) throws Exception {
        SharedPreferences.Editor edit=preferences(context).edit();
        if(enabled)edit.putString("certificate",certificate(context)).putBoolean("enabled",true);else edit.clear();
        if(!edit.commit())throw new Exception("共享设置保存失败，请重试");
        context.getContentResolver().notifyChange(Uri.parse("content://"+SharedLibraryProtocol.AUTHORITY),null);
        return status(context);
    }
    static synchronized void authenticate(Context context,int uid) {
        if(uid==Process.myUid())return;
        try {
            SharedPreferences p=preferences(context);if(!p.getBoolean("enabled",false))throw new SecurityException("同机共享未开启");
            String[] names=context.getPackageManager().getPackagesForUid(uid);boolean client=false;if(names!=null)for(String name:names)if(CLIENT.equals(name))client=true;
            if(!client||!trusted(true,p.getString("certificate",""),certificate(context)))throw new SecurityException("本机学习库访问未授权");
        }catch(SecurityException denied){throw denied;}catch(Exception failure){throw new SecurityException("本机学习库访问未授权");}
    }
}

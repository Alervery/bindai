package io.github.alervery.bindai;

import org.json.JSONArray;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.UUID;

/** Record-only, deterministic three-way merge. Contains no transport or account settings. */
final class LocalLibraryTransfer {
    static JSONObject entry(JSONObject input) throws Exception {
        JSONObject study=new JSONObject(input.getJSONObject("study").toString());
        if((input.has("transcript")&&!(input.opt("transcript") instanceof String))||(input.has("chat")&&!(input.opt("chat") instanceof JSONArray)))throw new Exception("学习资料字段格式无效");
        if(!study.getString("id").matches("[a-f0-9-]{36}"))throw new Exception("学习记录编号无效");
        study.getString("title");study.getString("createdAt");
        for(String key:new String[]{"_libraryRevision","contentHash","syncState","cloudRevision","_cloudRevision"})study.remove(key);
        String transcript=input.optString("transcript","");JSONArray chat=input.optJSONArray("chat");
        if(chat==null)chat=new JSONArray();
        if(transcript.length()>120000||chat.length()>40)throw new Exception("学习资料超过本机共享上限");
        JSONObject result=new JSONObject().put("study",study).put("transcript",transcript).put("chat",new JSONArray(chat.toString()));
        if(result.toString().getBytes(StandardCharsets.UTF_8).length>1024*1024)throw new Exception("单条学习资料超过 1 MiB");
        return result;
    }
    private static String canonical(Object value) throws Exception {
        if(value==null||value==JSONObject.NULL)return "null";
        if(value instanceof JSONObject){
            JSONObject object=(JSONObject)value;ArrayList<String> keys=new ArrayList<>();Iterator<String> iterator=object.keys();while(iterator.hasNext())keys.add(iterator.next());Collections.sort(keys);
            StringBuilder text=new StringBuilder("{");for(String key:keys){if(text.length()>1)text.append(',');text.append(JSONObject.quote(key)).append(':').append(canonical(object.get(key)));}return text.append('}').toString();
        }
        if(value instanceof JSONArray){JSONArray array=(JSONArray)value;StringBuilder text=new StringBuilder("[");for(int i=0;i<array.length();i++){if(i>0)text.append(',');text.append(canonical(array.get(i)));}return text.append(']').toString();}
        return value instanceof String?JSONObject.quote((String)value):String.valueOf(value);
    }
    static String hash(JSONObject value) throws Exception {
        if(value==null)return "";
        byte[] digest=MessageDigest.getInstance("SHA-256").digest(canonical(entry(value)).getBytes(StandardCharsets.UTF_8));StringBuilder text=new StringBuilder();for(byte b:digest)text.append(String.format(java.util.Locale.ROOT,"%02x",b&255));return text.toString();
    }
    static JSONObject reconcile(JSONObject local,JSONObject remote,String base,String peer) throws Exception {
        if(!base.isEmpty()&&!base.matches("[a-f0-9]{64}"))throw new Exception("共享检查点无效");
        if(!peer.matches("[a-f0-9-]{36}"))throw new Exception("共享设备标识无效");
        if(local!=null)local=entry(local);if(remote!=null)remote=entry(remote);
        if(local!=null&&remote!=null&&!local.getJSONObject("study").getString("id").equals(remote.getJSONObject("study").getString("id")))throw new Exception("共享记录编号不一致");
        String left=hash(local),right=hash(remote);JSONArray entries=new JSONArray();boolean conflict=false;
        if(local==null){if(remote!=null)entries.put(remote);}
        else if(remote==null)entries.put(local);
        else if(left.equals(right)||left.equals(base))entries.put(remote);
        else if(right.equals(base))entries.put(local);
        else {
            conflict=true;entries.put(remote);JSONObject copy=entry(local);JSONObject study=copy.getJSONObject("study");String original=study.getString("id");
            study.put("id",UUID.nameUUIDFromBytes((peer+":"+original+":"+left+":"+right).getBytes(StandardCharsets.UTF_8)).toString());
            study.put("conflictOf",original).put("title",study.getString("title")+"（同机共享冲突副本）");
            if(study.has("deletedAt")){study.put("conflictDeletedAt",study.get("deletedAt"));study.remove("deletedAt");}
            entries.put(copy);
        }
        return new JSONObject().put("entries",entries).put("conflict",conflict);
    }
}

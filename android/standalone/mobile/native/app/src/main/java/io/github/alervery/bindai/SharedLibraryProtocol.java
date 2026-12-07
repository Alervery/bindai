package io.github.alervery.bindai;

import org.json.JSONObject;
import org.json.JSONArray;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.charset.CodingErrorAction;

/** One bounded UTF-8 JSON request and response per reliable socket. No settings API. */
final class SharedLibraryProtocol {
    static final String AUTHORITY="io.github.alervery.bindai.library";
    static final int MAX_FRAME_BYTES=8*1024*1024;
    private SharedLibraryProtocol(){}
    static JSONObject readFrame(InputStream stream) throws Exception {
        DataInputStream input=new DataInputStream(stream);int size=input.readInt();
        if(size<=0||size>MAX_FRAME_BYTES)throw new IOException("Invalid library frame length");
        byte[] bytes=new byte[size];input.readFully(bytes);
        String text=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
        return new JSONObject(text);
    }
    static void writeFrame(OutputStream stream,JSONObject data) throws Exception {
        byte[] bytes=data.toString().getBytes(StandardCharsets.UTF_8);if(bytes.length>MAX_FRAME_BYTES)throw new IOException("Library response too large");
        DataOutputStream output=new DataOutputStream(stream);output.writeInt(bytes.length);output.write(bytes);output.flush();
    }
    static JSONObject error(String code,String message) {
        try{return new JSONObject().put("ok",false).put("code",code).put("error",message);}catch(Exception impossible){throw new IllegalStateException(impossible);}
    }
    private static Long expected(JSONObject args) throws Exception {
        if(!args.has("expectedRevision"))return null;Object value=args.get("expectedRevision");
        if(!(value instanceof Number)||((Number)value).doubleValue()!=((Number)value).longValue()||((Number)value).longValue()<0)throw new Store.Failure("BAD_REQUEST","记录版本不正确");
        return ((Number)value).longValue();
    }
    static JSONObject exchange(Store store,JSONObject request) {
        try {
            String method=request.getString("method");JSONObject args=request.optJSONObject("args");if(args==null){if(request.has("args"))throw new Store.Failure("BAD_REQUEST","学习库参数不正确");args=new JSONObject();}
            JSONObject result;
            // Include the result lists in the same transaction as its write/revision.
            synchronized(store){switch(method){
                case "sharingIndex":JSONArray index=new JSONArray();for(boolean trash:new boolean[]{false,true}){JSONArray rows=store.list(trash);for(int i=0;i<rows.length();i++){String recordId=rows.getJSONObject(i).getString("id");index.put(new JSONObject().put("id",recordId).put("hash",LocalLibraryTransfer.hash(store.sharedRead(recordId))));}}result=new JSONObject().put("records",index);break;
                case "reconcileRecord":String recordId=args.getString("id");JSONObject local=args.optJSONObject("entry");if(local!=null&&!recordId.equals(local.getJSONObject("study").getString("id")))throw new Store.Failure("BAD_REQUEST","共享记录编号不一致");JSONObject decision=LocalLibraryTransfer.reconcile(local,store.sharedRead(recordId),args.optString("baseHash"),args.getString("peer"));JSONArray entries=decision.getJSONArray("entries");for(int i=0;i<entries.length();i++){JSONObject entry=entries.getJSONObject(i);String incomingId=entry.getJSONObject("study").getString("id");JSONObject existing=store.sharedRead(incomingId);if(!incomingId.equals(recordId)&&existing!=null&&!LocalLibraryTransfer.hash(existing).equals(LocalLibraryTransfer.hash(entry)))throw new Store.Failure("CONFLICT","冲突副本已变化，原资料已保留");store.sharedPut(entry);}result=decision;break;
                case "init":result=new JSONObject().put("records",store.list()).put("trash",store.list(true)).put("draft",store.draft());break;
                case "load":result=store.load(args.getString("id"));break;
                case "save":long saved=store.save(args.getJSONObject("study"),args.has("transcript")?args.getString("transcript"):null,expected(args),true,args.optBoolean("overwrite"));result=new JSONObject().put("records",store.list()).put("trash",store.list(true)).put("revision",saved);break;
                case "duplicates":result=new JSONObject().put("matches",store.duplicates(args.optString("url"),args.optString("sourceId"),args.optString("transcript")));break;
                case "recordAction":long managed=store.manage(args.getString("id"),args.getString("action"),expected(args),true);result=new JSONObject().put("records",store.list()).put("trash",store.list(true)).put("revision",managed);break;
                case "chat":long chatted=store.saveChat(args.getString("id"),args.getJSONArray("messages"),expected(args),true);result=new JSONObject().put("ok",true).put("revision",chatted);break;
                case "draft":store.draft(args);result=new JSONObject().put("ok",true);break;
                default:throw new Store.Failure("BAD_REQUEST","不支持的学习库操作");
            }}
            return new JSONObject().put("ok",true).put("result",result);
        } catch(Store.Failure failure){return error(failure.code,failure.getMessage());}
        catch(org.json.JSONException failure){return error("BAD_REQUEST","学习库数据格式不正确");}
        catch(Exception failure){return error("READ_WRITE_FAILED","学习库读写失败，请重试");}
    }
}

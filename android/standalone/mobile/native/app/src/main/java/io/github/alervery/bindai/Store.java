package io.github.alervery.bindai;

import android.content.Context;
import android.net.Uri;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Iterator;

/** The original studies directory remains the only learning library. */
final class Store {
    private static Store instance;
    private static final String REVISION="_libraryRevision";
    private final File directory;
    private final Runnable changed;

    static synchronized Store get(Context context) {
        if(instance==null){Context app=context.getApplicationContext();instance=new Store(new File(app.getFilesDir(),"studies"),()->app.getContentResolver().notifyChange(Uri.parse("content://"+SharedLibraryProtocol.AUTHORITY),null));}
        return instance;
    }
    Store(File folder){this(folder,null);}
    private Store(File folder,Runnable changed){directory=folder;directory.mkdirs();this.changed=changed;}
    static final class Failure extends Exception {
        final String code;
        Failure(String code,String message){super(message);this.code=code;}
    }
    private String id(String value) throws Failure {if(value==null||!value.matches("[a-f0-9-]{36}"))throw new Failure("BAD_REQUEST","记录编号不正确");return value;}
    private File note(String name){return new File(directory,name+".json");}
    private JSONObject existing(String name) throws Exception {File file=note(name);if(!file.isFile())throw new Failure("NOT_FOUND","记录不存在，请刷新学习库");return new JSONObject(read(file));}
    private long revision(JSONObject study){return Math.max(0,study.optLong(REVISION,0));}
    private void checkRevision(JSONObject study,Long expected,boolean required) throws Failure {
        if((required&&expected==null)||(expected!=null&&expected.longValue()!=revision(study)))throw new Failure("CONFLICT","记录已改变，请重新打开记录后再保存；当前内容已保留");
    }
    private void write(File file,String text) throws Exception {
        File temporary=File.createTempFile(".library-",".tmp",directory);
        try {
            try(FileOutputStream output=new FileOutputStream(temporary)){output.write(text.getBytes(StandardCharsets.UTF_8));output.getFD().sync();}
            try{Files.move(temporary.toPath(),file.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);}
            catch(AtomicMoveNotSupportedException unsupported){Files.move(temporary.toPath(),file.toPath(),StandardCopyOption.REPLACE_EXISTING);}
        } finally {Files.deleteIfExists(temporary.toPath());}
    }
    private String read(File file) throws Exception {return new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8);}
    private void notifyChanged(){if(changed!=null)try{changed.run();}catch(RuntimeException ignored){/* A committed record must not be reported as a failed write. */}}
    JSONObject syncCloud(Context context)throws Exception {
        JSONObject result=CloudLibrarySync.sync(context,directory,this);
        if(result.optInt("pulled")>0)notifyChanged();
        return result;
    }
    synchronized JSONArray list() throws Exception {return list(false);}
    synchronized JSONArray list(boolean trash) throws Exception {
        ArrayList<JSONObject> records=new ArrayList<>();File[] files=directory.listFiles((dir,name)->name.endsWith(".json")&&!name.endsWith(".chat.json"));
        if(files!=null)for(File file:files){try {JSONObject d=new JSONObject(read(file));if(!d.optString("deletedAt").isEmpty()!=trash)continue;records.add(new JSONObject().put("id",d.getString("id")).put("title",d.getString("title")).put("createdAt",d.getString("createdAt")).put("model",d.optString("model")).put("coverUrl",d.optString("coverUrl")).put("favorite",d.optBoolean("favorite")).put("private",d.optBoolean("private")).put("deletedAt",d.optString("deletedAt")).put("revision",revision(d)));}catch(Exception ignored){}}
        records.sort(Comparator.comparing((JSONObject d)->d.optString("createdAt")).reversed());JSONArray array=new JSONArray();for(JSONObject record:records)array.put(record);return array;
    }
    synchronized JSONObject load(String value) throws Exception {String name=id(value);JSONObject study=existing(name);File original=new File(directory,name+".txt");return new JSONObject().put("study",study).put("transcript",original.exists()?read(original):"").put("chat",chat(name)).put("revision",revision(study));}
    synchronized JSONArray chat(String value) throws Exception {File file=new File(directory,id(value)+".chat.json");return file.exists()?new JSONArray(read(file)):new JSONArray();}
    synchronized long save(JSONObject study,String transcript) throws Exception {return save(study,transcript,null,false,false);}
    synchronized long save(JSONObject study,String transcript,Long expected,boolean requireRevision,boolean clearChat) throws Exception {
        String name=id(study.getString("id"));boolean exists=note(name).isFile();JSONObject old=exists?existing(name):new JSONObject();
        if(exists)checkRevision(old,expected,requireRevision);else if(expected!=null&&expected!=0)throw new Failure("CONFLICT","记录不存在，请刷新学习库");
        if(clearChat&&!exists)throw new Failure("NOT_FOUND","旧记录不存在，请选择新建记录");
        if(transcript!=null&&transcript.length()>120000)throw new Failure("BAD_REQUEST","原文过长");
        JSONObject merged=new JSONObject(old.toString());Iterator<String> keys=study.keys();
        while(keys.hasNext()){String key=keys.next();if(REVISION.equals(key)||(exists&&(key.equals("favorite")||key.equals("private")||key.equals("deletedAt")||key.equals("coverUrl"))))continue;merged.put(key,study.get(key));}
        // A stale full study must not restore flags removed by a concurrent record action.
        if(exists)for(String flag:new String[]{"favorite","private","deletedAt"}){if(old.has(flag))merged.put(flag,old.get(flag));else merged.remove(flag);}
        merged.getString("title");merged.getString("createdAt");long next=revision(old)+1;merged.put(REVISION,next);
        File original=new File(directory,name+".txt"),chatFile=new File(directory,name+".chat.json");
        String previousOriginal=original.exists()?read(original):null,previousChat=chatFile.exists()?read(chatFile):null;
        try {
            if(transcript!=null)write(original,transcript);
            if(clearChat)write(chatFile,"[]");
            write(note(name),merged.toString());
        } catch(Exception error) {
            // The JSON record is the commit point. Restore accompanying files on failure.
            try{if(transcript!=null){if(previousOriginal==null)Files.deleteIfExists(original.toPath());else write(original,previousOriginal);}if(clearChat){if(previousChat==null)Files.deleteIfExists(chatFile.toPath());else write(chatFile,previousChat);}}catch(Exception rollback){error.addSuppressed(rollback);}
            throw error;
        }
        notifyChanged();return next;
    }
    synchronized JSONArray duplicates(String url,String sourceId,String transcript) throws Exception {
        String link=VideoIdentity.linkKey(url),fingerprint=VideoIdentity.fingerprint(transcript);JSONArray matches=new JSONArray();
        JSONArray records=list();for(int i=0;i<records.length();i++){
            JSONObject item=records.getJSONObject(i);String recordId=id(item.getString("id"));JSONObject old=existing(recordId);String reason="";
            if(!link.isEmpty()&&link.equals(VideoIdentity.linkKey(old.optString("sourceUrl"))))reason="相同视频链接";
            JSONArray aliases=old.optJSONArray("sourceAliases");if(reason.isEmpty()&&aliases!=null)for(int j=0;j<aliases.length();j++)if(!link.isEmpty()&&link.equals(VideoIdentity.linkKey(aliases.optString(j)))){reason="相同分享链接";break;}
            if(reason.isEmpty()&&!sourceId.isEmpty()&&sourceId.equals(old.optString("sourceId")))reason="同一视频编号";
            if(reason.isEmpty()&&!fingerprint.isEmpty()&&fingerprint.equals(VideoIdentity.fingerprint(new File(directory,recordId+".txt").exists()?read(new File(directory,recordId+".txt")):"")))reason="原文内容一致，可能是同一个视频";
            if(!reason.isEmpty()){JSONObject match=new JSONObject(item.toString()).put("reason",reason);if(item.optBoolean("private"))match.put("title","隐私学习记录");matches.put(match);if(matches.length()>=8)break;}
        }
        return matches;
    }
    synchronized void replaceSummary(JSONObject study,String transcript) throws Exception {save(study,transcript,null,false,true);}
    synchronized long saveChat(String value,JSONArray messages) throws Exception {return saveChat(value,messages,null,false);}
    synchronized long saveChat(String value,JSONArray messages,Long expected,boolean requireRevision) throws Exception {
        if(messages.length()>40)throw new Failure("BAD_REQUEST","对话记录过多");String name=id(value);JSONObject study=existing(name);checkRevision(study,expected,requireRevision);long next=revision(study)+1;study.put(REVISION,next);
        File chatFile=new File(directory,name+".chat.json");String previous=chatFile.exists()?read(chatFile):null;
        try{write(chatFile,messages.toString());write(note(name),study.toString());}catch(Exception error){try{if(previous==null)Files.deleteIfExists(chatFile.toPath());else write(chatFile,previous);}catch(Exception rollback){error.addSuppressed(rollback);}throw error;}
        notifyChanged();return next;
    }
    synchronized void cover(String value,String coverUrl) throws Exception {String name=id(value);JSONObject study=existing(name);study.put("coverUrl",coverUrl);write(note(name),study.toString());notifyChanged();}
    synchronized long manage(String value,String action) throws Exception {return manage(value,action,null,false);}
    synchronized long manage(String value,String action,Long expected,boolean requireRevision) throws Exception {
        String name=id(value);JSONObject study=existing(name);checkRevision(study,expected,requireRevision);
        switch(action){
            case "favorite":study.put("favorite",!study.optBoolean("favorite"));break;
            case "private":study.put("private",!study.optBoolean("private"));break;
            case "trash":study.put("deletedAt",java.time.Instant.now().toString());break;
            case "restore":study.remove("deletedAt");break;
            default:throw new Failure("BAD_REQUEST","不支持的记录操作");
        }
        long next=revision(study)+1;study.put(REVISION,next);write(note(name),study.toString());notifyChanged();return next;
    }
    synchronized JSONObject draft() throws Exception {File file=new File(directory,"draft.tmp");return file.exists()?new JSONObject(read(file)):new JSONObject();}
    synchronized void draft(JSONObject data) throws Exception {write(new File(directory,"draft.tmp"),data.toString());notifyChanged();}

    synchronized JSONObject sharedRead(String value) throws Exception {
        String name=id(value);return note(name).isFile()?LocalLibraryTransfer.entry(load(name)):null;
    }
    synchronized boolean sharedPut(JSONObject input) throws Exception {
        JSONObject value=LocalLibraryTransfer.entry(input);String name=id(value.getJSONObject("study").getString("id"));JSONObject previous=sharedRead(name);
        if(LocalLibraryTransfer.hash(previous).equals(LocalLibraryTransfer.hash(value)))return false;
        JSONObject study=value.getJSONObject("study");long next=previous==null?1:revision(existing(name))+1;study.put(REVISION,next);
        File original=new File(directory,name+".txt"),chatFile=new File(directory,name+".chat.json");
        String oldText=original.exists()?read(original):null,oldChat=chatFile.exists()?read(chatFile):null;
        try {write(original,value.getString("transcript"));write(chatFile,value.getJSONArray("chat").toString());write(note(name),study.toString());}
        catch(Exception failure){try{if(oldText==null){if(original.exists()&&!original.delete())throw new java.io.IOException("Rollback failed");}else write(original,oldText);if(oldChat==null){if(chatFile.exists()&&!chatFile.delete())throw new java.io.IOException("Rollback failed");}else write(chatFile,oldChat);}catch(Exception rollback){failure.addSuppressed(rollback);}throw failure;}
        notifyChanged();
        return true;
    }
}

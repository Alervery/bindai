package io.github.alervery.bindai;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import org.json.JSONObject;
import org.json.JSONArray;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.Assert.*;

public class SharedLibraryTest {
    @Rule public TemporaryFolder temporary=new TemporaryFolder();
    private static final String ID="00000000-0000-4000-8000-000000000001";
    private Store store() throws Exception{return new Store(temporary.newFolder());}
    private JSONObject note() throws Exception{return new JSONObject().put("id",ID).put("title","共享记录").put("createdAt","2026-11-06T00:00:00Z").put("sourceUrl","https://bilibili.com/video/av42");}
    private JSONObject request(String method,JSONObject args) throws Exception{return new JSONObject().put("method",method).put("args",args);}
    private JSONObject exchange(Store store,String method,JSONObject args) throws Exception{return SharedLibraryProtocol.exchange(store,request(method,args));}
    private JSONObject result(Store store,String method,JSONObject args) throws Exception{JSONObject response=exchange(store,method,args);assertTrue(response.toString(),response.getBoolean("ok"));return response.getJSONObject("result");}

    @Test public void automaticCoverMetadataPreservesLoadedContentRevision() throws Exception {
        Store store=store();JSONObject initial=note();long version=store.save(initial,"原文",null,true,false);
        store.cover(ID,"https://i0.hdslb.com/test.jpg");assertEquals(version,store.load(ID).getLong("revision"));
        initial.put("summary","稍后补充的内容").put("coverUrl","");store.save(initial,null,version,true,false);
        assertEquals("https://i0.hdslb.com/test.jpg",store.load(ID).getJSONObject("study").getString("coverUrl"));
    }

    @Test public void legacyRecordsAreReadWithoutRewritingAnyFile() throws Exception {
        File folder=temporary.newFolder();File file=new File(folder,ID+".json");String legacy=note().put("unknownLearningField",new JSONObject().put("preserve",true)).toString(2);
        Files.write(file.toPath(),legacy.getBytes(StandardCharsets.UTF_8));Store store=new Store(folder);
        JSONObject init=result(store,"init",new JSONObject());assertEquals(3,init.length());assertFalse(init.has("settings"));assertFalse(init.has("provider"));assertEquals(0,init.getJSONArray("records").getJSONObject(0).getLong("revision"));
        assertEquals(0,result(store,"load",new JSONObject().put("id",ID)).getLong("revision"));assertEquals(legacy,new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8));assertEquals(1,folder.list().length);
    }
    @Test public void partialSavePreservesUnknownFieldsFlagsTranscriptAndChat() throws Exception {
        Store store=store();store.save(note().put("unknown",new JSONObject().put("deep","保留")).put("favorite",true).put("private",true).put("deletedAt","2026-11-06T01:00:00Z"),"完整原文");store.saveChat(ID,new JSONArray().put(new JSONObject().put("text","旧对话")));
        long before=store.load(ID).getLong("revision");JSONObject incoming=new JSONObject().put("id",ID).put("summary","新总结").put("favorite",false).put("private",false).put("deletedAt","").put("_libraryRevision",9999);
        JSONObject saved=result(store,"save",new JSONObject().put("study",incoming).put("expectedRevision",before));assertEquals(before+1,saved.getLong("revision"));JSONObject loaded=store.load(ID),study=loaded.getJSONObject("study");
        assertEquals("保留",study.getJSONObject("unknown").getString("deep"));assertTrue(study.getBoolean("favorite"));assertTrue(study.getBoolean("private"));assertFalse(study.getString("deletedAt").isEmpty());assertEquals("完整原文",loaded.getString("transcript"));assertEquals(1,loaded.getJSONArray("chat").length());
    }
    @Test public void oldSaveCannotRestoreAFlagRemovedByRecordAction() throws Exception {
        Store store=store();JSONObject original=note().put("deletedAt","old");store.save(original,"原文");store.manage(ID,"restore");store.save(original,"原文");assertFalse(store.load(ID).getJSONObject("study").has("deletedAt"));assertEquals(1,store.list().length());
    }
    @Test public void missingOrStaleRevisionRejectsBeforeAnyWrite() throws Exception {
        Store store=store();store.save(note(),"原文");String before=store.load(ID).toString();
        for(JSONObject args:new JSONObject[]{new JSONObject().put("study",note()).put("transcript","错误覆盖"),new JSONObject().put("study",note()).put("transcript","错误覆盖").put("expectedRevision",0)}){JSONObject response=exchange(store,"save",args);assertEquals("CONFLICT",response.getString("code"));assertEquals(before,store.load(ID).toString());}
        assertEquals("CONFLICT",exchange(store,"chat",new JSONObject().put("id",ID).put("messages",new JSONArray())).getString("code"));assertEquals("CONFLICT",exchange(store,"recordAction",new JSONObject().put("id",ID).put("action","trash").put("expectedRevision",0)).getString("code"));assertEquals(before,store.load(ID).toString());
    }
    @Test public void mutationsAdvanceRevisionAndOnlyAllowOriginalActions() throws Exception {
        Store store=store();assertEquals(1,result(store,"save",new JSONObject().put("study",note()).put("transcript","原文")).getLong("revision"));
        assertEquals(2,result(store,"recordAction",new JSONObject().put("id",ID).put("action","favorite").put("expectedRevision",1)).getLong("revision"));
        assertEquals(3,result(store,"chat",new JSONObject().put("id",ID).put("messages",new JSONArray().put(new JSONObject().put("text","问题"))).put("expectedRevision",2)).getLong("revision"));
        assertEquals("BAD_REQUEST",exchange(store,"recordAction",new JSONObject().put("id",ID).put("action","delete").put("expectedRevision",3)).getString("code"));assertEquals(3,store.load(ID).getLong("revision"));
        result(store,"recordAction",new JSONObject().put("id",ID).put("action","trash").put("expectedRevision",3));assertEquals(0,store.list().length());assertEquals(1,store.list(true).length());result(store,"recordAction",new JSONObject().put("id",ID).put("action","restore").put("expectedRevision",4));assertEquals(1,store.list().length());assertEquals("原文",store.load(ID).getString("transcript"));
    }
    @Test public void concurrentCasAcceptsExactlyOneWriter() throws Exception {
        Store store=store();store.save(note(),"原文");CountDownLatch start=new CountDownLatch(1),done=new CountDownLatch(2);AtomicInteger success=new AtomicInteger(),conflict=new AtomicInteger();
        for(int i=0;i<2;i++)new Thread(()->{try{start.await();JSONObject response=exchange(store,"recordAction",new JSONObject().put("id",ID).put("action","favorite").put("expectedRevision",1));if(response.getBoolean("ok"))success.incrementAndGet();else if("CONFLICT".equals(response.getString("code")))conflict.incrementAndGet();}catch(Exception failure){throw new RuntimeException(failure);}finally{done.countDown();}}).start();
        start.countDown();assertTrue(done.await(5,java.util.concurrent.TimeUnit.SECONDS));assertEquals(1,success.get());assertEquals(1,conflict.get());assertEquals(2,store.load(ID).getLong("revision"));assertTrue(store.load(ID).getJSONObject("study").getBoolean("favorite"));
    }
    @Test public void transcriptAndChatLimitsHaveNoPartialWrites() throws Exception {
        Store store=store();store.save(note(),"原文");JSONArray tooMany=new JSONArray();for(int i=0;i<41;i++)tooMany.put(new JSONObject().put("text","问题"));
        assertEquals("BAD_REQUEST",exchange(store,"chat",new JSONObject().put("id",ID).put("expectedRevision",1).put("messages",tooMany)).getString("code"));assertEquals("BAD_REQUEST",exchange(store,"save",new JSONObject().put("study",note()).put("expectedRevision",1).put("transcript","字".repeat(120001))).getString("code"));assertEquals(1,store.load(ID).getLong("revision"));assertEquals("原文",store.load(ID).getString("transcript"));assertEquals(0,store.chat(ID).length());
    }
    @Test public void framedJsonSupportsMoreThanBinderLimitAndChinese() throws Exception {
        JSONObject payload=new JSONObject().put("text","中".repeat(500000));ByteArrayOutputStream output=new ByteArrayOutputStream();SharedLibraryProtocol.writeFrame(output,payload);byte[] encoded=output.toByteArray();assertTrue(encoded.length>1024*1024);assertEquals(payload.getString("text"),SharedLibraryProtocol.readFrame(new ByteArrayInputStream(encoded)).getString("text"));int size=encoded.length-4;assertEquals((size>>>24)&255,encoded[0]&255);assertEquals(size&255,encoded[3]&255);
    }
    @Test public void malformedFramesAreRejectedBeforeLargeAllocation() throws Exception {
        for(int size:new int[]{0,-1,SharedLibraryProtocol.MAX_FRAME_BYTES+1}){ByteArrayOutputStream output=new ByteArrayOutputStream();new DataOutputStream(output).writeInt(size);assertThrows(Exception.class,()->SharedLibraryProtocol.readFrame(new ByteArrayInputStream(output.toByteArray())));}
        assertThrows(Exception.class,()->SharedLibraryProtocol.readFrame(new ByteArrayInputStream(new byte[]{0,0,0,2,123})));assertThrows(Exception.class,()->SharedLibraryProtocol.readFrame(new ByteArrayInputStream(new byte[]{0,0,0,1,(byte)0xff})));
        ByteArrayOutputStream output=new ByteArrayOutputStream();assertThrows(Exception.class,()->SharedLibraryProtocol.writeFrame(output,new JSONObject().put("text","x".repeat(SharedLibraryProtocol.MAX_FRAME_BYTES))));assertEquals(0,output.size());
    }
    @Test public void unknownOrPrivateBridgeMethodsAndBadRevisionsAreRejected() throws Exception {
        Store store=store();for(String method:new String[]{"settings","cloudAsrSettings","login","openExternal","infer"})assertEquals("BAD_REQUEST",exchange(store,method,new JSONObject()).getString("code"));
        assertEquals("BAD_REQUEST",exchange(store,"load",new JSONObject().put("id","../../private")).getString("code"));assertEquals("NOT_FOUND",exchange(store,"load",new JSONObject().put("id",ID)).getString("code"));
        for(Object revision:new Object[]{"1",-1,1.5,JSONObject.NULL})assertEquals("BAD_REQUEST",exchange(store,"save",new JSONObject().put("study",note()).put("expectedRevision",revision)).getString("code"));
    }
}

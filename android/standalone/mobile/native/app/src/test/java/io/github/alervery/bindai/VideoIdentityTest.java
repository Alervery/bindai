package io.github.alervery.bindai;
import org.junit.Test;
import static org.junit.Assert.*;
import java.nio.file.Files;
import org.json.JSONObject;
import org.json.JSONArray;

public class VideoIdentityTest {
    private Store store() throws Exception { return new Store(Files.createTempDirectory("bindai-duplicates-").toFile()); }
    private JSONObject note(String id,String url) throws Exception { return new JSONObject().put("id",id).put("title","测试记录").put("createdAt","2026-10-07T00:00:00Z").put("model","fixture").put("sourceUrl",url); }
    private final String id="00000000-0000-4000-8000-000000000001";
    @Test public void linkTrackingAndPartIdentity() {
        assertEquals(VideoIdentity.linkKey("https://www.bilibili.com/video/BV1test/?p=1&spm=abc"),VideoIdentity.linkKey("http://bilibili.com/video/BV1test/"));
        assertNotEquals(VideoIdentity.linkKey("https://bilibili.com/video/BV1test/?p=2"),VideoIdentity.linkKey("https://bilibili.com/video/BV1test/?p=3"));
        assertEquals(VideoIdentity.linkKey("https://youtu.be/abc"),VideoIdentity.linkKey("https://www.youtube.com/watch?v=abc&tracking=x"));
        assertNotEquals(VideoIdentity.linkKey("https://example.com/watch?id=1"),VideoIdentity.linkKey("https://example.com/watch?id=2"));
    }
    @Test public void exactNormalizedTranscriptIsOnlyPossibleMatch() throws Exception {
        Store store=store();String text="知识点完整解释与具体例子。".repeat(12);
        store.save(note(id,"https://bilibili.com/video/BV1test/"),"[00:00:00] "+text);
        JSONArray results=store.duplicates("https://www.youtube.com/watch?v=abc","","[00:01:00] "+text);
        assertEquals(1,results.length());assertTrue(results.getJSONObject(0).getString("reason").contains("可能"));
        assertEquals(0,store.duplicates("https://www.youtube.com/watch?v=other","","完全不同的内容。".repeat(20)).length());
        assertEquals("",VideoIdentity.fingerprint("大家好，谢谢观看"));
    }
    @Test public void aliasesAndResolvedSourceIdMatchWithoutTitleGuessing() throws Exception {
        Store store=store();JSONObject previous=note(id,"https://bilibili.com/video/BV1test/?p=2").put("sourceAliases",new JSONArray().put("https://b23.tv/AbC")).put("sourceId","bilibili:42:100");
        store.save(previous,"完整原文");
        assertEquals(1,store.duplicates("https://b23.tv/AbC","","").length());
        assertEquals(1,store.duplicates("https://bilibili.com/video/av42/?p=2","bilibili:42:100","").length());
        assertEquals(0,store.duplicates("https://bilibili.com/video/BVother/","","").length());
    }
    @Test public void explicitReplacementKeepsIdAndResetsOldConversation() throws Exception {
        Store store=store();store.save(note(id,"https://bilibili.com/video/BV1test/"),"旧原文");store.saveChat(id,new JSONArray().put(new JSONObject().put("text","旧对话")));
        JSONObject updated=note(id,"https://bilibili.com/video/BV1test/").put("summary","新总结");store.replaceSummary(updated,"新原文");
        assertEquals("新总结",store.load(id).getJSONObject("study").getString("summary"));assertEquals(0,store.chat(id).length());assertEquals(1,store.list().length());
    }
    @Test public void libraryFlagsTrashAndRestorePreserveLearningData() throws Exception {
        Store store=store();store.save(note(id,"https://bilibili.com/video/BV1test/").put("actionPlan",new JSONObject().put("principle","练习")),"完整原文");
        store.saveChat(id,new JSONArray().put(new JSONObject().put("text","保留对话")));
        store.cover(id,"https://example.invalid/cover.jpg");assertEquals("https://example.invalid/cover.jpg",store.list().getJSONObject(0).getString("coverUrl"));
        store.manage(id,"favorite");store.manage(id,"private");
        assertTrue(store.list().getJSONObject(0).getBoolean("favorite"));
        assertEquals("隐私学习记录",store.duplicates("https://bilibili.com/video/BV1test/","","").getJSONObject(0).getString("title"));
        store.manage(id,"trash");assertEquals(0,store.list().length());assertEquals(1,store.list(true).length());
        assertEquals(0,store.duplicates("https://bilibili.com/video/BV1test/","","").length());
        store.manage(id,"restore");assertEquals(1,store.list().length());assertEquals(0,store.list(true).length());
        JSONObject restored=store.load(id);assertEquals("完整原文",restored.getString("transcript"));assertEquals(1,restored.getJSONArray("chat").length());
        assertTrue(restored.getJSONObject("study").getBoolean("private"));assertTrue(restored.getJSONObject("study").has("actionPlan"));assertEquals("https://example.invalid/cover.jpg",restored.getJSONObject("study").getString("coverUrl"));
    }
}

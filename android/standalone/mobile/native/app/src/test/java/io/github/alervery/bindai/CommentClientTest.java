package io.github.alervery.bindai;
import org.junit.Test;
import static org.junit.Assert.*;
import org.json.*;

public class CommentClientTest {
    private JSONObject row(int id) throws Exception{return new JSONObject().put("rpid",id).put("parent",0).put("rcount",0).put("member",new JSONObject().put("mid",42)).put("content",new JSONObject().put("message","正文"+id));}
    private JSONObject ok(JSONObject data) throws Exception{return new JSONObject().put("code",0).put("data",data);}
    @Test public void twoGroupsAndAllReplyPagesRemainSeparate() throws Exception {
        final int[] replyPages={0};CommentClient.Fetch fetch=(endpoint,args)->{
            JSONArray rows=new JSONArray();
            if(endpoint.equals("x/v2/reply/reply")){replyPages[0]++;int first=args.getInt("pn")==1?1000:1020,limit=args.getInt("pn")==1?20:5;for(int i=0;i<limit;i++)rows.put(row(first+i));return ok(new JSONObject().put("replies",rows).put("page",new JSONObject().put("count",25)));}
            boolean hot=endpoint.endsWith("main");if(hot)assertEquals(3,args.getInt("mode"));else{assertEquals(0,args.getInt("sort"));assertEquals(1,args.getInt("nohot"));}
            int start=hot?100:100+(args.getInt("pn")-1)*20;for(int i=0;i<20;i++){JSONObject item=row(start+i);if(start+i==100)item.put("rcount",25);rows.put(item);}
            return ok(new JSONObject().put("replies",rows).put("cursor",new JSONObject().put("next",2)));
        };
        JSONObject sample=CommentClient.collect(fetch,12,42,"https://www.bilibili.com/video/BVtest/","测试",()->false,text->{});
        assertEquals(20,sample.getJSONObject("hot").getJSONArray("rootIds").length());assertEquals(40,sample.getJSONObject("latest").getJSONArray("rootIds").length());
        assertEquals(20,sample.getInt("overlapCount"));assertEquals(65,sample.getInt("uniqueCount"));assertEquals(2,replyPages[0]);
        assertTrue(sample.getJSONObject("latest").getBoolean("allRepliesRead"));assertTrue(sample.getJSONObject("threads").getJSONObject("100").getJSONObject("root").getBoolean("isUp"));
    }
    @Test public void missingRepliesAreNotComplete() throws Exception {
        JSONObject result=CommentClient.thread((endpoint,args)->ok(new JSONObject().put("replies",new JSONArray()).put("page",new JSONObject().put("count",4))),12,42,row(1).put("rcount",4),()->false,text->{});
        assertFalse(result.getBoolean("replyComplete"));assertEquals(4,result.getInt("reportedReplies"));
    }
    @Test public void closedCommentsReturnExplicitIncompleteStatus() throws Exception {
        JSONObject result=CommentClient.roots((endpoint,args)->new JSONObject().put("code",12002),12,false,()->false);
        assertFalse(result.getBoolean("complete"));assertTrue(result.getString("issue").contains("12002"));
    }
    @Test public void cancellationPreventsAnyNetworkRequest() throws Exception {
        try{CommentClient.roots((endpoint,args)->{fail("must not fetch");return null;},12,false,()->true);fail("must cancel");}catch(InterruptedException expected){assertEquals("已取消",expected.getMessage());}
    }
}

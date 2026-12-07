package io.github.alervery.bindai;
import org.junit.Test;
import static org.junit.Assert.*;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;

public class ModelStreamTest {
    private String read(String protocol,String events,ArrayList<String> chunks) throws Exception {
        return ModelClient.readStream(new ByteArrayInputStream(events.getBytes(StandardCharsets.UTF_8)),protocol,chunks::add,()->false);
    }
    @Test public void chatEmitsActualDeltasAndCompletes() throws Exception {
        ArrayList<String> chunks=new ArrayList<>();String result=read("deepseek",": keepalive\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"你好\"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"reasoning_content\":\"not visible\",\"content\":\"世界\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n",chunks);
        assertEquals("你好世界",result);assertEquals(2,chunks.size());assertEquals("你好",chunks.get(0));
    }
    @Test public void responsesAndMessagesProtocolsEmitOnlyVisibleText() throws Exception {
        ArrayList<String> chunks=new ArrayList<>();
        assertEquals("答案",read("responses","data: {\"type\":\"response.output_text.delta\",\"delta\":\"答案\"}\n\ndata: {\"type\":\"response.completed\",\"response\":{\"status\":\"completed\"}}\n\n",chunks));
        assertEquals("内容",read("anthropic","data: {\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_delta\",\"text\":\"内容\"}}\n\ndata: {\"type\":\"message_stop\"}\n\n",new ArrayList<>()));
    }
    @Test public void streamLimitPreservesUsageAndFilterIsNotRetriedAsLength() throws Exception {
        String event="data: {\"choices\":[{\"finish_reason\":\"length\"}],\"usage\":{\"prompt_tokens\":10000,\"completion_tokens\":32768}}\n\n";
        Exception error=assertThrows(ModelClient.OutputLimitException.class,()->read("deepseek",event,new ArrayList<>()));assertTrue(error.getMessage().contains("32768"));
        Exception filtered=assertThrows(Exception.class,()->read("chat","data: {\"choices\":[{\"finish_reason\":\"content_filter\"}]}\n\n",new ArrayList<>()));assertFalse(filtered instanceof ModelClient.OutputLimitException);
    }
    @Test public void earlyDisconnectAndTruncationFailInsteadOfCompletingPartialOutput() throws Exception {
        String partial="data: {\"choices\":[{\"delta\":{\"content\":\"半成品\"}}]}\n\n";
        try{read("chat",partial,new ArrayList<>());fail("EOF must fail");}catch(Exception e){assertTrue(e.getMessage().contains("中断"));}
        try{read("chat",partial+"data: {\"choices\":[{\"finish_reason\":\"length\"}]}\n\n",new ArrayList<>());fail("Truncation must fail");}catch(Exception e){assertTrue(e.getMessage().contains("截断"));}
    }
}

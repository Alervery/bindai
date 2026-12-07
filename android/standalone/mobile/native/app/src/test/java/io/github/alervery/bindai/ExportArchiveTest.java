package io.github.alervery.bindai;
import org.junit.Test;
import static org.junit.Assert.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.ByteArrayInputStream;
import java.util.zip.ZipInputStream;

public class ExportArchiveTest {
    @Test public void archivePreservesUnicodeFilesAndContents() throws Exception {
        JSONArray input=new JSONArray().put(new JSONObject().put("name","001-中文.md").put("text","# 中文\n完整内容"))
            .put(new JSONObject().put("name","002-中文.md").put("text","另一个同名笔记"));
        ByteArrayOutputStream output=new ByteArrayOutputStream();ExportArchive.write(output,ExportArchive.checkedFiles(input));
        try(ZipInputStream zip=new ZipInputStream(new ByteArrayInputStream(output.toByteArray()))){
            assertEquals("001-中文.md",zip.getNextEntry().getName());ByteArrayOutputStream body=new ByteArrayOutputStream();byte[] bytes=new byte[1024];int n;while((n=zip.read(bytes))!=-1)body.write(bytes,0,n);assertEquals("# 中文\n完整内容",body.toString("UTF-8"));
            assertEquals("002-中文.md",zip.getNextEntry().getName());assertNull(zip.getNextEntry());
        }
    }
    @Test public void unsafeNamesCannotCreateArchiveDirectoriesAndDuplicatesAreRejected() throws Exception {
        JSONArray safe=ExportArchive.checkedFiles(new JSONArray().put(new JSONObject().put("name","../目录/记录.md").put("text","正文")));
        assertFalse(safe.getJSONObject(0).getString("name").contains("/"));
        try{ExportArchive.checkedFiles(new JSONArray().put(new JSONObject().put("name","a.md").put("text","一")).put(new JSONObject().put("name","a.md").put("text","二")));fail("Duplicate entries must fail");}catch(Exception expected){assertTrue(expected.getMessage().contains("重复"));}
    }
}

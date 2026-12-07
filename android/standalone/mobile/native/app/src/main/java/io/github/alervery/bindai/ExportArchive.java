package io.github.alervery.bindai;
import org.json.JSONArray;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.io.OutputStream;
import java.util.HashSet;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

final class ExportArchive {
    static JSONArray checkedFiles(JSONArray files) throws Exception {
        if(files.length()==0||files.length()>200)throw new Exception("请选择1至200条记录");
        JSONArray result=new JSONArray();HashSet<String> names=new HashSet<>();long total=0;
        for(int i=0;i<files.length();i++){
            JSONObject file=files.getJSONObject(i);String name=file.getString("name").replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]","_");String text=file.getString("text");
            if(name.isEmpty()||!(name.endsWith(".md")||name.endsWith(".txt"))||!names.add(name))throw new Exception("导出文件名不正确或重复");
            total+=text.getBytes(StandardCharsets.UTF_8).length;if(total>20*1024*1024)throw new Exception("本次导出超过20MB，请分批选择");
            result.put(new JSONObject().put("name",name).put("text",text));
        }
        return result;
    }
    static void write(OutputStream output,JSONArray files) throws Exception {
        try(ZipOutputStream zip=new ZipOutputStream(output)){
            for(int i=0;i<files.length();i++){JSONObject file=files.getJSONObject(i);zip.putNextEntry(new ZipEntry(file.getString("name")));zip.write(file.getString("text").getBytes(StandardCharsets.UTF_8));zip.closeEntry();}
        }
    }
}

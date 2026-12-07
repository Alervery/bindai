package io.github.alervery.bindai;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;
import org.json.JSONArray;
import org.json.JSONObject;

final class AiDiagnosticStore {
    private final File directory;
    AiDiagnosticStore(File directory) { this.directory=directory; }
    synchronized void save(JSONObject record) throws Exception {
        String id=record.getString("id");
        if(!id.matches("[A-Za-z0-9-]{1,100}"))throw new Exception("诊断记录编号无效");
        if(!directory.isDirectory()&&!directory.mkdirs())throw new Exception("无法创建诊断记录目录");
        JSONObject saved=new JSONObject(record.toString()).put("schemaVersion",1).put("appVersion",BuildConfig.VERSION_NAME).put("versionCode",BuildConfig.VERSION_CODE);
        File temporary=new File(directory,id+".tmp"),target=new File(directory,id+".json");
        Files.write(temporary.toPath(),saved.toString(2).getBytes(StandardCharsets.UTF_8));
        Files.move(temporary.toPath(),target.toPath(),StandardCopyOption.REPLACE_EXISTING);
    }
    synchronized JSONArray files() throws Exception {
        JSONArray result=new JSONArray();
        File[] records=directory.listFiles((dir,name)->name.endsWith(".json"));
        if(records==null)return result;
        Arrays.sort(records,(a,b)->b.getName().compareTo(a.getName()));
        for(File record:records)result.put(new JSONObject().put("name",record.getName()).put("text",new String(Files.readAllBytes(record.toPath()),StandardCharsets.UTF_8)));
        return result;
    }
}

package io.github.alervery.bindai;

import org.json.JSONObject;
import org.json.JSONArray;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

/** HTTP adapters only. There is no on-device speech recognition engine. */
final class CloudAsrClient {
    interface Writer { void write(OutputStream out) throws Exception; }
    interface Transport { byte[] request(String method,String url,Map<String,String> headers,Writer body) throws Exception; }
    interface Pause { void waitFor(long milliseconds) throws Exception; }
    private final Transport transport;
    private final Pause pause;
    private final BooleanSupplier obsolete;
    private volatile boolean cancelled;
    private volatile HttpURLConnection active;
    private String diagnosticResponse="",diagnosticStage="准备云转写";
    CloudAsrClient(BooleanSupplier obsolete){this.obsolete=obsolete;transport=this::http;pause=Thread::sleep;}
    CloudAsrClient(Transport transport,Pause pause,BooleanSupplier obsolete){this.transport=transport;this.pause=pause;this.obsolete=obsolete;}
    void cancel(){cancelled=true;HttpURLConnection c=active;if(c!=null)c.disconnect();}
    private void check() throws Exception {if(cancelled||obsolete.getAsBoolean())throw new Exception("已停止等待转写；已提交的云任务可能仍计费");}
    static JSONObject defaults(String provider) throws Exception {
        String base,model;
        switch(provider){
            case "dashscope":base="https://dashscope.aliyuncs.com/api/v1";model="paraformer-v2";break;
            case "groq":base="https://api.groq.com/openai/v1";model="whisper-large-v3";break;
            case "elevenlabs":base="https://api.elevenlabs.io/v1";model="scribe_v2";break;
            case "deepgram":base="https://api.deepgram.com/v1";model="nova-3";break;
            case "custom":base="https://your-provider.example/v1";model="whisper-1";break;
            default:throw new Exception("不支持的转写协议");
        }
        return new JSONObject().put("provider",provider).put("baseUrl",base).put("model",model).put("enabled",false).put("apiKey","");
    }
    static void validateEndpoint(String provider,String endpoint) throws Exception {
        defaults(provider);URI uri=new URI(ModelClient.validBase(endpoint));String host=uri.getHost();
        if(provider.equals("dashscope")&&!(host.equals("dashscope.aliyuncs.com")||host.equals("dashscope-intl.aliyuncs.com")||host.endsWith(".maas.aliyuncs.com")))throw new Exception("百炼配置须使用官方 DashScope 或业务空间域名");
    }
    static String line(double seconds,String text){if(!Double.isFinite(seconds)||seconds<0)return text.trim()+"\n";long t=(long)seconds;return String.format(Locale.ROOT,"[%02d:%02d:%02d] %s\n",t/3600,t/60%60,t%60,text.trim());}
    static String parse(JSONObject data,String provider) throws Exception {
        StringBuilder text=new StringBuilder();
        if(provider.equals("dashscope")){
            JSONArray transcripts=data.getJSONArray("transcripts");
            for(int i=0;i<transcripts.length();i++){JSONObject item=transcripts.getJSONObject(i);if(item.optInt("channel_id",0)!=0)continue;JSONArray sentences=item.optJSONArray("sentences");
                if(sentences==null||sentences.length()==0){text.append(item.optString("text").trim()).append('\n');continue;}
                for(int j=0;j<sentences.length();j++){JSONObject sentence=sentences.getJSONObject(j);String value=sentence.optString("text").trim();if(!value.isEmpty())text.append(line(sentence.has("begin_time")?sentence.optDouble("begin_time",-1)/1000:-1,value));}
            }
        }else if(provider.equals("deepgram")){
            JSONObject alt=data.getJSONObject("results").getJSONArray("channels").getJSONObject(0).getJSONArray("alternatives").getJSONObject(0);
            JSONArray paragraphs=alt.optJSONObject("paragraphs")==null?null:alt.getJSONObject("paragraphs").optJSONArray("paragraphs");
            if(paragraphs!=null)for(int i=0;i<paragraphs.length();i++){JSONArray sentences=paragraphs.getJSONObject(i).optJSONArray("sentences");if(sentences!=null)for(int j=0;j<sentences.length();j++){JSONObject sentence=sentences.getJSONObject(j);text.append(line(sentence.optDouble("start",-1),sentence.optString("text")));}}
            if(text.length()==0)text.append(alt.optString("transcript"));
        }else if(provider.equals("elevenlabs")){
            JSONArray words=data.optJSONArray("words");StringBuilder sentence=new StringBuilder();double start=-1,last=-1;
            if(words!=null)for(int i=0;i<words.length();i++){JSONObject word=words.getJSONObject(i);String value=word.optString("text");double time=word.optDouble("start",-1);if(sentence.length()>0&&time>=0&&start>=0&&time-start>=15){text.append(line(start,sentence.toString()));sentence.setLength(0);start=-1;}if(start<0&&time>=0)start=time;sentence.append(value);last=time;}
            if(sentence.length()>0)text.append(line(start,sentence.toString()));if(text.length()==0)text.append(data.optString("text"));
        }else {
            JSONArray segments=data.optJSONArray("segments");if(segments!=null)for(int i=0;i<segments.length();i++){JSONObject segment=segments.getJSONObject(i);String value=segment.optString("text").trim();if(!value.isEmpty())text.append(line(segment.optDouble("start",-1),value));}
            if(text.length()==0)text.append(data.optString("text"));
        }
        String value=text.toString().trim();if(value.isEmpty())throw new Exception("转写结果没有讲话文字，请核对音频");if(value.length()>120000)throw new Exception("转写稿超过120000字，请分段处理");return value;
    }
    JSONObject transcribe(JSONObject config,File audio,Consumer<String> progress) throws Exception {
        try{return transcribeRequest(config,audio,progress);}
        catch(AiResponseFailure failure){throw failure;}
        catch(Exception failure){AiResponseFailure captured=new AiResponseFailure(failure,diagnosticResponse,"",0,!diagnosticResponse.isEmpty());captured.diagnostic.put("stage",diagnosticStage);throw captured;}
    }
    private byte[] request(String method,String url,Map<String,String> headers,Writer body) throws Exception {
        diagnosticStage=stage(method,url);diagnosticResponse="";
        byte[] response=transport.request(method,url,headers,body);
        // Upload policies contain temporary credentials, not AI output. Never put them in diagnostics.
        if(!diagnosticStage.equals("获取上传凭证")&&!diagnosticStage.equals("上传音轨"))diagnosticResponse=new String(response,StandardCharsets.UTF_8);
        return response;
    }
    private JSONObject transcribeRequest(JSONObject config,File audio,Consumer<String> progress) throws Exception {
        check();String provider=config.getString("provider"),base=ModelClient.validBase(config.getString("baseUrl")),key=config.optString("apiKey"),model=config.getString("model");validateEndpoint(provider,base);
        if(key.isEmpty())throw new Exception("请先保存云转写 API 密钥");if(audio.length()==0)throw new Exception("音轨为空");
        long limit=provider.equals("groq")?25*1024*1024L:256*1024*1024L;if(audio.length()>limit)throw new Exception("音轨超过当前转写服务的上传限制，请分段或更换服务");
        String result;
        if(provider.equals("dashscope"))result=dashscope(base,key,model,audio,progress);
        else {
            progress.accept("正在上传音轨并等待云端转写…");Map<String,String> headers=new LinkedHashMap<>();byte[] response;
            if(provider.equals("deepgram")){headers.put("Authorization","Token "+key);headers.put("Content-Type",mime(audio));response=request("POST",base+"/listen?model="+encode(model)+"&language=zh&smart_format=true&paragraphs=true",headers,out->copy(audio,out));}
            else {headers.put(provider.equals("elevenlabs")?"xi-api-key":"Authorization",provider.equals("elevenlabs")?key:"Bearer "+key);Map<String,String> fields=new LinkedHashMap<>();fields.put(provider.equals("elevenlabs")?"model_id":"model",model);if(!provider.equals("elevenlabs"))fields.put("response_format","verbose_json");response=multipart(base+(provider.equals("elevenlabs")?"/speech-to-text":"/audio/transcriptions"),headers,fields,audio);}
            check();result=parse(new JSONObject(new String(response,StandardCharsets.UTF_8)),provider);
        }
        return new JSONObject().put("transcript",result).put("sourceMode","cloud-asr").put("asrProvider",provider).put("asrModel",model);
    }
    private String dashscope(String base,String key,String model,File audio,Consumer<String> progress) throws Exception {
        progress.accept("正在准备百炼临时上传…");Map<String,String> auth=new LinkedHashMap<>();auth.put("Authorization","Bearer "+key);
        JSONObject policy=json("GET",base+"/uploads?action=getPolicy&model="+encode(model),auth,null).getJSONObject("data");
        if(audio.length()>policy.optLong("max_file_size_mb",256)*1024*1024)throw new Exception("音轨超过百炼当前模型的上传限制");
        String upload=policy.getString("upload_host");trustedAliUrl(upload);String object=policy.getString("upload_dir")+"/"+UUID.randomUUID()+suffix(audio);
        Map<String,String> fields=new LinkedHashMap<>();fields.put("OSSAccessKeyId",policy.getString("oss_access_key_id"));fields.put("policy",policy.getString("policy"));fields.put("Signature",policy.getString("signature"));fields.put("key",object);fields.put("x-oss-object-acl",policy.optString("x_oss_object_acl","private"));fields.put("x-oss-forbid-overwrite",policy.optString("x_oss_forbid_overwrite","true"));fields.put("success_action_status","200");
        progress.accept("正在上传音轨到百炼临时存储…");multipart(upload,new LinkedHashMap<>(),fields,audio);check();
        JSONObject parameters=new JSONObject().put("channel_id",new JSONArray().put(0));if(model.startsWith("paraformer"))parameters.put("timestamp_alignment_enabled",true);
        JSONObject body=new JSONObject().put("model",model).put("input",new JSONObject().put("file_urls",new JSONArray().put("oss://"+object))).put("parameters",parameters);
        auth.put("X-DashScope-Async","enable");auth.put("X-DashScope-OssResourceResolve","enable");
        JSONObject submitted=json("POST",base+"/services/audio/asr/transcription",auth,body);String task=submitted.getJSONObject("output").getString("task_id");
        if(!task.matches("[A-Za-z0-9_-]{1,200}"))throw new Exception("转写任务编号无效");auth.remove("X-DashScope-Async");auth.remove("X-DashScope-OssResourceResolve");
        for(int poll=0;poll<600;poll++){
            check();progress.accept("云端转写中，已等待 "+(poll*3)+" 秒…");JSONObject output=json("GET",base+"/tasks/"+task,auth,null).getJSONObject("output");String status=output.optString("task_status");
            if(status.equals("SUCCEEDED")){JSONObject row=output.getJSONArray("results").getJSONObject(0);if(!row.optString("subtask_status").equals("SUCCEEDED"))throw failure("文件转写失败",0,row);String address=row.getString("transcription_url");trustedAliUrl(address);JSONObject result=json("GET",address,Collections.emptyMap(),null);check();return parse(result,"dashscope");}
            if(status.equals("FAILED")||status.equals("CANCELED"))throw failure("云端任务"+status,0,output);
            if(!status.equals("PENDING")&&!status.equals("RUNNING"))throw new Exception("云端返回未知任务状态，已停止等待");pause.waitFor(3000);
        }
        throw new Exception("转写等待超过30分钟；云端任务可能继续，未自动重新提交");
    }
    static void trustedAliUrl(String url) throws Exception {URI uri=new URI(url);String host=uri.getHost();if(!"https".equalsIgnoreCase(uri.getScheme())||host==null||uri.getUserInfo()!=null||!host.endsWith(".aliyuncs.com"))throw new Exception("百炼返回的文件地址不受支持");}
    private static String encode(String value){try{return java.net.URLEncoder.encode(value,"UTF-8");}catch(java.io.UnsupportedEncodingException impossible){throw new AssertionError(impossible);}}
    private JSONObject json(String method,String url,Map<String,String> headers,JSONObject body) throws Exception {
        check();Map<String,String> copy=new LinkedHashMap<>(headers);if(body!=null||headers.containsKey("Authorization"))copy.put("Content-Type","application/json");byte[] bytes=request(method,url,copy,body==null?null:out->out.write(body.toString().getBytes(StandardCharsets.UTF_8)));check();JSONObject result=new JSONObject(new String(bytes,StandardCharsets.UTF_8));if(result.has("code")||result.has("error"))throw failure(stage(method,url),0,result);return result;
    }
    private byte[] multipart(String url,Map<String,String> headers,Map<String,String> fields,File file) throws Exception {
        String boundary="bindai-"+UUID.randomUUID();Map<String,String> copy=new LinkedHashMap<>(headers);copy.put("Content-Type","multipart/form-data; boundary="+boundary);
        return request("POST",url,copy,out->{for(Map.Entry<String,String> entry:fields.entrySet())out.write(("--"+boundary+"\r\nContent-Disposition: form-data; name=\""+entry.getKey()+"\"\r\n\r\n"+entry.getValue()+"\r\n").getBytes(StandardCharsets.UTF_8));out.write(("--"+boundary+"\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio"+suffix(file)+"\"\r\nContent-Type: "+mime(file)+"\r\n\r\n").getBytes(StandardCharsets.UTF_8));copy(file,out);out.write(("\r\n--"+boundary+"--\r\n").getBytes(StandardCharsets.UTF_8));});
    }
    static String suffix(File file){String name=file.getName().toLowerCase(java.util.Locale.ROOT);for(String ext:new String[]{".mp4",".m4a",".mp3",".wav",".flac",".ogg",".webm",".aac"})if(name.endsWith(ext))return ext;throw new IllegalArgumentException("请选择 MP4、M4A、MP3、WAV、FLAC、OGG、WebM 或 AAC 文件");}
    static String mime(File file){switch(suffix(file)){case ".mp4":return "video/mp4";case ".webm":return "video/webm";case ".mp3":return "audio/mpeg";case ".wav":return "audio/wav";case ".flac":return "audio/flac";case ".ogg":return "audio/ogg";case ".aac":return "audio/aac";default:return "audio/mp4";}}
    private void copy(File file,OutputStream out) throws Exception {try(InputStream in=new FileInputStream(file)){byte[] b=new byte[65536];int n;while((n=in.read(b))!=-1){check();out.write(b,0,n);}}}
    static String stage(String method,String url){
        if(url.contains("/uploads?"))return "获取上传凭证";
        if(url.contains("/services/audio/asr/transcription"))return "提交云转写";
        if(url.contains("/tasks/"))return "查询云转写任务";
        try{if(new URI(url).getHost().endsWith(".aliyuncs.com"))return method.equals("GET")?"下载转写结果":"上传音轨";}catch(Exception ignored){}
        return "云转写请求";
    }
    static JSONObject errorFields(String raw){
        try{return new JSONObject(raw);}catch(Exception ignored){}
        JSONObject value=new JSONObject();try{for(String tag:new String[]{"Code","RequestId"}){java.util.regex.Matcher found=java.util.regex.Pattern.compile("<"+tag+">([A-Za-z0-9._-]{1,120})</"+tag+">").matcher(raw);if(found.find())value.put(tag.equals("Code")?"code":"request_id",found.group(1));}}catch(Exception ignored){}return value;
    }
    static Exception failure(String stage,int status,JSONObject raw){
        JSONObject nested=raw.optJSONObject("error");String code=(nested==null?raw:nested).optString("code");String request=raw.optString("request_id");
        if(!code.matches("[A-Za-z0-9._-]{1,120}"))code="";if(!request.matches("[A-Za-z0-9_-]{1,120}"))request="";
        String hint="请核对对应步骤的权限、模型和额度";
        if(code.equals("SignatureDoesNotMatch"))hint="文件链接或上传签名不匹配，不代表 API 密钥无效";
        else if(code.contains("InvalidApiKey"))hint="请核对密钥与北京/新加坡接口地域是否一致";
        else if(code.equals("AccessDenied.Unpurchased"))hint="请在百炼开通模型服务并确认协议";
        else if(code.equals("Model.AccessDenied")||code.equals("Workspace.AccessDenied"))hint="请核对业务空间和模型调用权限";
        else if(code.contains("DownloadFailed"))hint="云端无法读取音轨，请核对上传及文件链接";
        return new Exception(stage+"失败"+(status>0?"（HTTP "+status+"）":"")+(code.isEmpty()?"":" · "+code)+"。"+hint+(request.isEmpty()?"":"。请求编号："+request));
    }
    private byte[] http(String method,String url,Map<String,String> headers,Writer body) throws Exception {
        check();URI uri=new URI(url);if(!"https".equalsIgnoreCase(uri.getScheme())||uri.getHost()==null||uri.getUserInfo()!=null)throw new Exception("转写只允许 HTTPS");
        HttpURLConnection c=(HttpURLConnection)uri.toURL().openConnection();active=c;
        ByteArrayOutputStream raw=new ByteArrayOutputStream();int status=0;boolean complete=false;
        try {
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(30000);c.setReadTimeout(240000);c.setRequestMethod(method);
            for(Map.Entry<String,String> h:headers.entrySet())c.setRequestProperty(h.getKey(),h.getValue());
            if(body!=null){c.setDoOutput(true);c.setChunkedStreamingMode(65536);try(OutputStream out=c.getOutputStream()){body.write(out);}}
            status=c.getResponseCode();InputStream source=status>=200&&status<300?c.getInputStream():c.getErrorStream();
            if(source!=null)try(InputStream in=source){byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1){raw.write(b,0,n);check();if(raw.size()>4_000_000)throw new Exception("转写响应过大，请分段");}}
            complete=true;
            if(status<200||status>=300)throw failure(stage(method,url),status,errorFields(new String(raw.toByteArray(),StandardCharsets.UTF_8)));
            return raw.toByteArray();
        } catch(Exception failure) {
            AiResponseFailure captured=new AiResponseFailure(failure,new String(raw.toByteArray(),StandardCharsets.UTF_8),"",status,complete);
            captured.diagnostic.put("stage",stage(method,url));throw captured;
        } finally {active=null;c.disconnect();}
    }
}

package io.github.alervery.bindai;

import org.json.JSONArray;
import org.json.JSONObject;
import java.net.URI;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;

final class ModelClient {
    static final String DEEPSEEK_BASE="https://api.deepseek.com";
    static final String DEEPSEEK_MODEL="deepseek-flash";
    static final String GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/openai";
    static boolean geminiBase(String base){return GEMINI_BASE.equals(base.trim().replaceFirst("/+$",""));}
    static String geminiId(String model){return model.trim().replaceFirst("^models/","");}
    static String geminiPreset(JSONObject config) {
        if (!geminiBase(config.optString("baseUrl"))) return "";
        String model = geminiId(config.optString("model"));
        switch (model) {
            case "gemini-4-carbon":
            case "gemini-4-hydrogen":
            case "gemini-4-neon":
            case "gemini-decision-1": return model;
            default: return "";
        }
    }
    static boolean retiredGemini(JSONObject config){
        return geminiBase(config.optString("baseUrl"))&&geminiId(config.optString("model")).equals("gemini-3.8-flash");
    }
    static int geminiCap(String model){return model.equals("gemini-4-carbon")?32768:65536;}
    static boolean geminiHasEffort(String model,String effort){
        return effort.equals("low")||effort.equals("medium")||effort.equals("high")||
            (effort.equals("xhigh")&&!model.equals("gemini-4-carbon"));
    }
    static String geminiEffort(JSONObject config, String requested) throws Exception {
        if(retiredGemini(config))throw new Exception("Gemini 3.8 Flash 已移出，请切换到其他总结模型");
        String model = geminiPreset(config);
        if (model.isEmpty()) return requested;
        if (model.equals("gemini-decision-1")) throw new Exception("Gemini Decision 1 仅支持分类，不支持总结");
        if (!config.optString("protocol").equals("chat")) throw new Exception("Gemini API 需要使用 Chat Completions 协议");
        boolean extended = model.equals("gemini-4-hydrogen") || model.equals("gemini-4-neon");
        if (!config.optBoolean("sendReasoning")) return extended ? "high" : "medium";
        if (!geminiHasEffort(model,requested)) throw new Exception("当前 Gemini 模型不支持这个思考档位");
        return requested;
    }
    private volatile HttpURLConnection active;
    private volatile boolean cancelled=false;
    void cancel(){cancelled=true;if(active!=null)active.disconnect();}
    static String validBase(String value) throws Exception {
        URI uri=new URI(value.trim());if(!"https".equalsIgnoreCase(uri.getScheme())||uri.getHost()==null||uri.getUserInfo()!=null||uri.getQuery()!=null||uri.getFragment()!=null)throw new Exception("请填写不含密钥参数的 HTTPS 接口根地址");
        String base=uri.toString().replaceAll("/+$","");if(base.matches(".*(/chat/completions|/responses|/messages)$"))throw new Exception("填写接口根地址，不含具体调用路径");return base;
    }
    static boolean isDeepSeek(JSONObject config){if(config.optString("protocol").equals("deepseek"))return true;try{return config.optString("protocol").equals("chat")&&"api.deepseek.com".equalsIgnoreCase(new URI(config.optString("baseUrl")).getHost());}catch(Exception ignored){return false;}}
    static int defaultBudget(JSONObject config){return isDeepSeek(config)?(config.optBoolean("deepseekThinking")?65536:8192):65536;}
    static final class OutputLimitException extends Exception {OutputLimitException(String message){super(message);}}
    static OutputLimitException outputLimit(JSONObject data){JSONObject usage=data.optJSONObject("usage");String counts="";if(usage!=null){if(usage.opt("prompt_tokens") instanceof Number)counts+="；输入 "+usage.optLong("prompt_tokens")+" Token";if(usage.opt("completion_tokens") instanceof Number)counts+="；输出 "+usage.optLong("completion_tokens")+" Token";}return new OutputLimitException("[OUTPUT_LIMIT] 模型输出达到本次额度，内容被截断"+counts);}
    static JSONObject requestConfig(JSONObject config,JSONObject input) throws Exception {JSONObject result=new JSONObject(config.toString());if(isDeepSeek(config)){result.put("deepseekThinking",input.optBoolean("deepseekThinking",false));int limit=input.optInt("maxOutputTokens",defaultBudget(result));if(limit<8192||limit>65536)throw new Exception("输出额度设置无效");result.put("maxOutputTokens",limit);}return result;}
    static boolean validEffort(String effort){return java.util.Arrays.asList("none","low","medium","high","xhigh","max").contains(effort);}
    static boolean gptModel(String model){return java.util.Arrays.asList("gpt-6.1-sol","gpt-6.1-terra","gpt-6-luna","gpt-6-astra").contains(model);}
    private static boolean ultrafastModel(String model) {
        return java.util.Arrays.asList("gpt-6.1-sol", "gpt-6-astra", "gpt-6.2-sol", "gpt-6.2-astra").contains(model);
    }
    private static boolean supportsGptFast(String base, String protocol, String model) {
        if (!"responses".equals(protocol) && !"chat".equals(protocol)) return false;
        if (!gptModel(model) && !ultrafastModel(model)) return false;
        try {
            String host = java.net.URI.create(base).getHost();
            return host != null && !"api.deepseek.com".equalsIgnoreCase(host) &&
                !"generativelanguage.googleapis.com".equalsIgnoreCase(host) && !"api.anthropic.com".equalsIgnoreCase(host);
        } catch (IllegalArgumentException ignored) {
            return false;
        }
    }
    static String gptServiceTier(String base, String protocol, String model, String requested) {
        if (!supportsGptFast(base, protocol, model)) return "default";
        if ("priority".equals(requested)) return "priority";
        if ("ultrafast".equals(requested) && "responses".equals(protocol) && ultrafastModel(model)) return "ultrafast";
        return "default";
    }
    static String gptServiceTier(JSONObject config) {
        return gptServiceTier(config.optString("baseUrl"), config.optString("protocol"),
            config.optString("model"), config.optString("gptServiceTier"));
    }
    static void validateEffort(JSONObject config,String effort)throws Exception{
        if(!validEffort(effort))throw new Exception("推理档位不正确");
        geminiEffort(config, effort);
        if(config.optBoolean("sendReasoning")&&gptModel(config.optString("model"))&&effort.equals("none")&&
          !java.util.Arrays.asList("gpt-6.1-terra","gpt-6-luna").contains(config.optString("model")))
            throw new Exception("当前模型不支持 none 思考程度，请选择 low 或更高档位");
    }
    static JSONObject body(JSONObject config,String prompt,String effort) throws Exception {
        validateEffort(config,effort);
        String protocol=config.getString("protocol");JSONArray messages=new JSONArray().put(new JSONObject().put("role","user").put("content",prompt));
        JSONObject body=new JSONObject().put("model",config.getString("model")).put("stream",false);
        String tier = gptServiceTier(config);
        if (!"default".equals(tier)) body.put("service_tier", tier);
        if(protocol.equals("responses")){body.put("input",messages).put("store",false);if(config.optBoolean("sendReasoning"))body.put("reasoning",new JSONObject().put("effort",effort));}
        else {body.put("messages",messages);if(protocol.equals("deepseek")){body.put("thinking",new JSONObject().put("type","disabled")).put("max_tokens",config.optInt("maxOutputTokens",defaultBudget(config)));}else if(protocol.equals("anthropic")){body.put("max_tokens",10000);if(config.optBoolean("sendReasoning"))body.put("output_config",new JSONObject().put("effort",effort));}else if(config.optBoolean("sendReasoning"))body.put("reasoning_effort",effort);}
        if(isDeepSeek(config)){boolean thinking=config.optBoolean("deepseekThinking");body.put("thinking",new JSONObject().put("type",thinking?"enabled":"disabled")).put("max_tokens",config.optInt("maxOutputTokens",defaultBudget(config)));body.remove("reasoning_effort");if(thinking)body.put("reasoning_effort",effort.equals("low")?"low":"high");}
        String gemini = geminiPreset(config);
        if (!gemini.isEmpty()) {
            body.put("model", gemini).put("reasoning_effort", geminiEffort(config, effort));
            int limit = config.optInt("maxOutputTokens", 0);
            if (limit > geminiCap(gemini) || limit < 0)
                throw new Exception("输出额度超出当前 Gemini 模型支持的范围");
            if (limit > 0) body.put("max_tokens", limit);
        }
        return body;
    }
    static String text(JSONObject data,String protocol) throws Exception {
        if(!data.isNull("error")||data.optString("status").equals("incomplete")||data.optString("status").equals("failed")||data.optString("stop_reason").equals("max_tokens"))throw new Exception("供应商返回错误或输出被截断");
        StringBuilder text=new StringBuilder();
        if(protocol.equals("chat")||protocol.equals("deepseek")){
            JSONObject choice=data.getJSONArray("choices").getJSONObject(0);if(choice.optString("finish_reason").equals("length"))throw outputLimit(data);
            Object content=choice.getJSONObject("message").get("content");if(content instanceof String)text.append(content);else if(content instanceof JSONArray)append((JSONArray)content,"text",text);
        }else if(protocol.equals("anthropic"))append(data.getJSONArray("content"),"text",text);
        else {if(data.has("output_text"))text.append(data.optString("output_text"));else {JSONArray output=data.getJSONArray("output");for(int i=0;i<output.length();i++){JSONObject item=output.getJSONObject(i);if(item.optString("type").equals("message"))append(item.optJSONArray("content"),"output_text",text);}}}
        if(text.toString().trim().isEmpty())throw new Exception("没有模型正文，请检查接口类型和模型名称");return text.toString();
    }
    private static void append(JSONArray items,String type,StringBuilder text){if(items==null)return;for(int i=0;i<items.length();i++){JSONObject item=items.optJSONObject(i);if(item!=null&&item.optString("type").equals(type))text.append(item.optString("text"));}}
    String ask(JSONObject config,String prompt,String effort) throws Exception {
        return ask(config,prompt,effort,null);
    }
    String ask(JSONObject config,String prompt,String effort,java.util.function.Consumer<String> delta) throws Exception {
        if(config.optString("apiKey").isEmpty())throw new Exception("请先在设置中保存供应商密钥");
        cancelled=false;String protocol=config.getString("protocol");String path=protocol.equals("responses")?"/responses":protocol.equals("anthropic")?"/messages":"/chat/completions";
        HttpURLConnection connection=(HttpURLConnection)new URI(validBase(config.getString("baseUrl"))+path).toURL().openConnection();active=connection;
        ByteArrayOutputStream raw=new ByteArrayOutputStream();StringBuilder partial=new StringBuilder();int status=0;boolean complete=false;
        try {
            connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(30000);connection.setReadTimeout(240000);connection.setRequestMethod("POST");connection.setDoOutput(true);connection.setRequestProperty("Content-Type","application/json");
            if(protocol.equals("anthropic")){connection.setRequestProperty("x-api-key",config.getString("apiKey"));connection.setRequestProperty("anthropic-version","2023-06-01");}else connection.setRequestProperty("Authorization","Bearer "+config.getString("apiKey"));
            JSONObject request=body(config,prompt,effort);if(delta!=null){request.put("stream",true);connection.setRequestProperty("Accept","text/event-stream");}
            byte[] bytes=request.toString().getBytes(StandardCharsets.UTF_8);connection.setFixedLengthStreamingMode(bytes.length);try(java.io.OutputStream out=connection.getOutputStream()){out.write(bytes);}
            status=connection.getResponseCode();
            boolean streaming=delta!=null&&connection.getContentType()!=null&&connection.getContentType().contains("text/event-stream");
            if(status>=200&&status<300&&streaming)try(java.io.InputStream in=AiResponseFailure.capture(connection.getInputStream(),raw)){
                String answer=readStream(in,protocol,piece->{partial.append(piece);delta.accept(piece);},()->cancelled);complete=true;return answer;
            }
            java.io.InputStream source=status>=200&&status<300?connection.getInputStream():connection.getErrorStream();
            if(source!=null)try(java.io.InputStream in=source){byte[] buffer=new byte[8192];int n;while((n=in.read(buffer))!=-1){raw.write(buffer,0,n);if(cancelled)throw new Exception("已取消");if(raw.size()>4_000_000)throw new Exception("供应商响应过大");}}
            complete=true;
            if(status<200||status>=300)throw new Exception("供应商请求失败（"+status+"），请检查密钥、模型、网络和额度");
            if(cancelled)throw new Exception("已取消");String answer=text(new JSONObject(new String(raw.toByteArray(),StandardCharsets.UTF_8)),protocol);if(delta!=null)delta.accept(answer);return answer;
        } catch(Exception exception){
            Exception display=exception;
            if(exception instanceof OutputLimitException){String model=config.optString("model").replaceAll("[^A-Za-z0-9_.:/-]","?");if(model.length()>100)model=model.substring(0,100);display=new OutputLimitException(exception.getMessage()+"；模型 "+model+(isDeepSeek(config)?"；本次上限 "+config.optInt("maxOutputTokens",defaultBudget(config))+" Token":""));}
            else if(exception instanceof java.io.IOException)display=new Exception(cancelled?"已取消":"供应商连接失败，请检查手机网络和接口地址",exception);
            else if(exception instanceof org.json.JSONException)display=new Exception("数据格式不正确，请检查供应商接口类型",exception);
            throw new AiResponseFailure(display,new String(raw.toByteArray(),StandardCharsets.UTF_8),partial.toString(),status,complete);
        }
        finally{active=null;connection.disconnect();}
    }
    static String readStream(java.io.InputStream in,String protocol,java.util.function.Consumer<String> delta,java.util.function.BooleanSupplier cancelled) throws Exception {
        java.io.BufferedReader reader=new java.io.BufferedReader(new java.io.InputStreamReader(in,StandardCharsets.UTF_8));StringBuilder event=new StringBuilder(),answer=new StringBuilder();String line;int total=0;boolean complete=false;
        while((line=reader.readLine())!=null){
            if(cancelled.getAsBoolean())throw new Exception("已取消");total+=line.length();if(total>4_000_000)throw new Exception("供应商响应过大");
            if(!line.isEmpty()){if(line.startsWith("data:")){if(event.length()>0)event.append('\n');event.append(line.substring(5).trim());}continue;}
            if(event.length()==0)continue;String payload=event.toString();event.setLength(0);
            if(payload.equals("[DONE]")){complete=true;break;}
            JSONObject data=new JSONObject(payload);String type=data.optString("type"),piece="";
            if(!data.isNull("error")||type.equals("error")||type.equals("response.failed")||type.equals("response.incomplete"))throw new Exception("供应商输出中断，当前内容尚未保存");
            if(protocol.equals("chat")||protocol.equals("deepseek")){
                JSONArray choices=data.optJSONArray("choices");if(choices!=null&&choices.length()>0){JSONObject choice=choices.getJSONObject(0);String finish=choice.optString("finish_reason");if(finish.equals("length"))throw outputLimit(data);if(finish.equals("content_filter"))throw new Exception("供应商内容过滤中止了输出，当前内容尚未保存");if(finish.equals("stop"))complete=true;JSONObject d=choice.optJSONObject("delta");if(d!=null)piece=d.optString("content","");}
            }else if(protocol.equals("responses")){
                if(type.equals("response.output_text.delta"))piece=data.optString("delta");
                if(type.equals("response.completed")){JSONObject response=data.optJSONObject("response");if(response!=null&&!response.optString("status","completed").equals("completed"))throw new Exception("供应商输出未完成");if(answer.length()==0&&response!=null)piece=text(response,protocol);complete=true;}
            }else{
                JSONObject d=data.optJSONObject("delta");if(type.equals("content_block_delta")&&d!=null&&d.optString("type").equals("text_delta"))piece=d.optString("text");
                if(type.equals("content_block_start")){JSONObject block=data.optJSONObject("content_block");if(block!=null&&block.optString("type").equals("text"))piece=block.optString("text");}
                if(type.equals("message_delta")&&d!=null&&d.optString("stop_reason").equals("max_tokens"))throw new Exception("输出被截断，当前内容尚未保存");
                if(type.equals("message_stop"))complete=true;
            }
            if(!piece.isEmpty()){answer.append(piece);delta.accept(piece);}
        }
        if(cancelled.getAsBoolean())throw new Exception("已取消");if(!complete)throw new Exception("连接提前中断，当前内容尚未保存");if(answer.toString().trim().isEmpty())throw new Exception("没有模型正文");return answer.toString();
    }
}

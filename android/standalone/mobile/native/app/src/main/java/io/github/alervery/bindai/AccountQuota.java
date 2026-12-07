package io.github.alervery.bindai;
import org.json.*;
import java.net.*;
import java.io.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

final class AccountQuota {
    static final String ALI_URL="https://bailian.console.aliyun.com/cn-beijing/costing-balance/free-quota?model=paraformer-v2";
    static String binding(JSONObject config) throws Exception {String value=config.optString("provider")+"|"+config.optString("protocol")+"|"+config.optString("baseUrl")+"|"+config.optString("model")+"|"+config.optString("apiKey");byte[] hash=MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));StringBuilder out=new StringBuilder();for(byte b:hash)out.append(String.format(Locale.ROOT,"%02x",b&255));return out.toString();}
    static boolean aliSupported(JSONObject config){try{String host=new URI(config.optString("baseUrl")).getHost();return config.optString("provider").equals("dashscope")&&config.optString("model").equals("paraformer-v2")&&host!=null&&(host.equals("dashscope.aliyuncs.com")||host.endsWith(".cn-beijing.maas.aliyuncs.com"));}catch(Exception ignored){return false;}}
    static String amount(JSONObject row,String name) throws Exception {BigDecimal value=new BigDecimal(row.getString(name));if(value.signum()<0)throw new Exception("余额数据无效");return value.toPlainString();}
    static JSONObject parseBalance(JSONObject data,long now) throws Exception {JSONArray rows=data.getJSONArray("balance_infos"),result=new JSONArray();if(rows.length()==0||rows.length()>4)throw new Exception("未取得余额数据");for(int i=0;i<rows.length();i++){JSONObject row=rows.getJSONObject(i);String currency=row.getString("currency");if(!currency.equals("CNY")&&!currency.equals("USD"))throw new Exception("余额币种不受支持");result.put(new JSONObject().put("currency",currency).put("total",amount(row,"total_balance")).put("granted",amount(row,"granted_balance")).put("paid",amount(row,"topped_up_balance")));}return new JSONObject().put("rows",result).put("available",data.getBoolean("is_available")).put("checkedAt",now).put("source","deepseek-api");}
    static boolean officialBalance(JSONObject config){
        try {
            URI url=new URI(config.optString("baseUrl"));String protocol=config.optString("protocol");
            return ("deepseek".equals(protocol)||"chat".equals(protocol))&&"https".equalsIgnoreCase(url.getScheme())&&
                "api.deepseek.com".equalsIgnoreCase(url.getHost())&&(url.getPort()==-1||url.getPort()==443)&&
                url.getRawPath().matches("(?:/v1)?/*")&&url.getUserInfo()==null&&url.getRawQuery()==null&&url.getRawFragment()==null;
        }catch(Exception ignored){return false;}
    }
    static JSONObject deepSeek(JSONObject config) throws Exception {if(!officialBalance(config))throw new Exception("此余额查询仅支持官方 DeepSeek 接口");String key=config.optString("apiKey");if(key.isEmpty())throw new Exception("请先保存 DeepSeek 密钥");HttpURLConnection connection=(HttpURLConnection)new URL("https://api.deepseek.com/user/balance").openConnection();try{connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(10000);connection.setReadTimeout(10000);connection.setRequestProperty("Authorization","Bearer "+key);int status=connection.getResponseCode();if(status!=200)throw new Exception("DeepSeek 余额查询失败（HTTP "+status+"），请核对密钥与网络");try(InputStream input=connection.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] buffer=new byte[4096];int n;while((n=input.read(buffer))!=-1){out.write(buffer,0,n);if(out.size()>65536)throw new Exception("余额响应过大");}return parseBalance(new JSONObject(out.toString("UTF-8")),System.currentTimeMillis());}}finally{connection.disconnect();}}
    static double quantity(String text) throws Exception {String value=text.replace(",","").trim().toUpperCase(Locale.ROOT);double scale=1;if(value.endsWith("K")){scale=1000;value=value.substring(0,value.length()-1);}else if(value.endsWith("M")){scale=1000000;value=value.substring(0,value.length()-1);}double result=Double.parseDouble(value)*scale;if(!Double.isFinite(result)||result<0)throw new Exception("额度数据无效");return result;}
    static JSONObject parseAli(JSONArray cells,long now) throws Exception {if(cells.length()<4||!cells.getString(0).trim().equals("paraformer-v2"))throw new Exception("未取得 Paraformer-v2 额度");String quota=cells.getString(2),validity=cells.getString(3);java.util.regex.Matcher match=java.util.regex.Pattern.compile("剩\\s*([0-9.,]+[KkMm]?)\\s*/\\s*共\\s*([0-9.,]+[KkMm]?)").matcher(quota);if(!match.find())throw new Exception("无法读取本页额度，请在控制台查看");double remaining=quantity(match.group(1)),total=quantity(match.group(2));if(total<=0||remaining>total)throw new Exception("额度数据无效");long expires=0;if(validity.contains("每月1日")){Calendar next=Calendar.getInstance(TimeZone.getTimeZone("Asia/Shanghai"));next.setTimeInMillis(now);next.add(Calendar.MONTH,1);next.set(Calendar.DAY_OF_MONTH,1);next.set(Calendar.HOUR_OF_DAY,0);next.set(Calendar.MINUTE,0);next.set(Calendar.SECOND,0);next.set(Calendar.MILLISECOND,0);expires=next.getTimeInMillis();}return new JSONObject().put("model","paraformer-v2").put("remainingSeconds",remaining).put("totalSeconds",total).put("approximate",match.group(1).matches(".*[KkMm]$")).put("validity",validity).put("expiresAt",expires).put("checkedAt",now).put("source","aliyun-console");}
}

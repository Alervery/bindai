package io.github.alervery.bindai;

import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Rect;
import android.net.Uri;
import android.webkit.WebView;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebChromeClient;
import android.webkit.WebViewClient;
import android.webkit.CookieManager;
import android.webkit.SslErrorHandler;
import android.net.http.SslError;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.view.WindowManager;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.window.layout.WindowInfoTracker;
import androidx.window.layout.WindowLayoutInfo;
import androidx.window.layout.FoldingFeature;
import androidx.window.java.layout.WindowInfoTrackerCallbackAdapter;
import androidx.core.util.Consumer;
import org.json.JSONObject;
import org.json.JSONArray;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private WebView web;
    private Vault vault;
    private CloudAsrVault cloudVault;
    private volatile CloudAsrClient cloudClient;
    private final CloudAudioSource cloudAudio=new CloudAudioSource();
    private QuotaCache quotaCache;
    private JavaScriptReplyProxy quotaReply;
    private String quotaId,quotaBinding;
    private Store store;
    private final java.util.Map<String,Long> libraryRevisions=new java.util.HashMap<>();
    private android.database.ContentObserver libraryObserver;
    private AiDiagnosticStore aiDiagnostics;
    private final ModelClient models=new ModelClient();
    private final ModelClient featureModels=new ModelClient();
    private final ExecutorService featureWork=Executors.newSingleThreadExecutor();
    private final ExecutorService diagnosticWork=Executors.newSingleThreadExecutor();
    private final ExecutorService work=Executors.newSingleThreadExecutor();
    private WindowInfoTrackerCallbackAdapter tracker;
    private Consumer<WindowLayoutInfo> foldListener;
    private String incomingShare="";
    private boolean clipboardCheckPending=true;
    private boolean clipboardWebReady=false;
    private volatile String inputSession="";
    private WindowLayoutInfo latestFold;
    private JavaScriptReplyProxy pickerReply;
    private String pickerId;
    private JavaScriptReplyProxy exportReply;
    private String exportId,exportText,exportName;
    private JSONArray exportFiles;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);vault=new Vault(this);cloudVault=new CloudAsrVault(this,vault);store=Store.get(this);aiDiagnostics=new AiDiagnosticStore(new java.io.File(getExternalFilesDir(null)==null?getFilesDir():getExternalFilesDir(null),"ai-diagnostics"));quotaCache=new QuotaCache(this,vault);incomingShare=share(getIntent());
        FrameLayout root=new FrameLayout(this);root.setBackgroundColor(Color.rgb(247,249,252));web=new WebView(this);root.addView(web,new FrameLayout.LayoutParams(-1,-1));setContentView(root);
        root.setOnApplyWindowInsetsListener((view,insets)->{if(android.os.Build.VERSION.SDK_INT>=30){android.graphics.Insets bars=insets.getInsets(android.view.WindowInsets.Type.systemBars());view.setPadding(bars.left,bars.top,bars.right,bars.bottom);}else view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets;});root.requestApplyInsets();
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);if(android.os.Build.VERSION.SDK_INT>=29)web.getSettings().setForceDark(android.webkit.WebSettings.FORCE_DARK_OFF);if(android.os.Build.VERSION.SDK_INT>=33)web.getSettings().setAlgorithmicDarkeningAllowed(false);web.getSettings().setMediaPlaybackRequiresUserGesture(false);web.getSettings().setTextZoom((int)(100*getResources().getConfiguration().fontScale));web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);CookieManager.getInstance().setAcceptCookie(true);CookieManager.getInstance().setAcceptThirdPartyCookies(web,true);
        // The mobile Bilibili iframe redirects to mbplayer, which ignored t in live checks.
        String webAgent=web.getSettings().getUserAgentString();java.util.regex.Matcher chrome=java.util.regex.Pattern.compile("Chrome/[0-9.]+").matcher(webAgent);
        web.getSettings().setUserAgentString("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "+(chrome.find()?chrome.group():"Chrome/131.0.0.0")+" Safari/537.36");
        web.setWebChromeClient(new WebChromeClient());
        WebViewAssetLoader assets=new WebViewAssetLoader.Builder().addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){return assets.shouldInterceptRequest(request.getUrl());}
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){if(!request.isForMainFrame())return false;Uri uri=request.getUrl();if("https".equals(uri.getScheme())&&"appassets.androidplatform.net".equals(uri.getHost()))return false;if("https".equals(uri.getScheme())){try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}catch(Exception ignored){}}return true;}
            @Override public void onPageFinished(WebView view,String url){if(url.startsWith("https://appassets.androidplatform.net")&&latestFold!=null)sendFold(latestFold);}
            @Override public void onReceivedSslError(WebView view,SslErrorHandler handler,SslError error){handler.cancel();}
        });
        if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){Toast.makeText(this,"请更新 Android System WebView 后再打开本应用",Toast.LENGTH_LONG).show();finish();return;}
        // Restrict native access to our bundled main frame. Remote video frames receive no bridge.
        WebViewCompat.addWebMessageListener(web,"AndroidBridge",Collections.singleton("https://appassets.androidplatform.net"),(view,message,origin,isMainFrame,reply)->{
            if(!isMainFrame)return;
            try{JSONObject request=new JSONObject(message.getData());String id=request.getString("id");String method=request.getString("method");JSONObject args=request.optJSONObject("args");if(args==null)args=new JSONObject();
                if(method.equals("cancel")){if(args.has("session"))inputSession=args.optString("session");models.cancel();featureModels.cancel();cloudAudio.cancel();if(cloudClient!=null)cloudClient.cancel();respond(reply,id,new JSONObject().put("ok",true),null);return;}
                if(method.equals("clipboard")){
                    try {
                        android.content.ClipboardManager clipboard=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
                        if(clipboard==null||!clipboard.hasPrimaryClip())throw new Exception("剪贴板为空，请手动粘贴");
                        android.content.ClipData clip=clipboard.getPrimaryClip();
                        if(clip==null||clip.getItemCount()==0)throw new Exception("无法读取剪贴板，请手动粘贴");
                        CharSequence text=clip.getItemAt(0).coerceToText(this);
                        respond(reply,id,new JSONObject().put("text",text==null?"":text.toString()),null);
                    }catch(Exception denied){respond(reply,id,null,"无法读取剪贴板，请长按输入框手动粘贴");}
                    return;
                }
                if(method.equals("keepAwake")){if(args.optBoolean("enabled"))getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);respond(reply,id,new JSONObject().put("ok",true),null);return;}
                if(method.equals("clipboardReady")){clipboardWebReady=true;clipboardCheckPending=args.optBoolean("check",true);checkForegroundClipboard();respond(reply,id,new JSONObject().put("ok",true),null);return;}
                if(method.equals("saveAiDiagnostic")){final JSONObject diagnosticRecord=args.getJSONObject("record");diagnosticWork.execute(()->{try{aiDiagnostics.save(diagnosticRecord);respond(reply,id,new JSONObject().put("saved",true),null);}catch(Exception failure){respond(reply,id,null,failure.getMessage());}});return;}
                if(method.equals("exportAiDiagnostics")){diagnosticWork.execute(()->{try{
                    JSONArray files=aiDiagnostics.files();
                    if(files.length()==0){respond(reply,id,new JSONObject().put("empty",true),null);return;}
                    runOnUiThread(()->{if(exportReply!=null){respond(reply,id,null,"已有文件保存窗口");return;}try{
                        exportFiles=files;exportText=null;exportReply=reply;exportId=id;exportName="AI-failures-"+System.currentTimeMillis()+".zip";
                        startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/zip").putExtra(Intent.EXTRA_TITLE,exportName),22);
                    }catch(Exception failure){exportReply=null;exportFiles=null;respond(reply,id,null,failure.getMessage());}});
                }catch(Exception failure){respond(reply,id,null,failure.getMessage());}});return;}
                if(method.equals("exportZip")){try{
                    if(exportReply!=null)throw new Exception("已有文件保存窗口");JSONArray files=ExportArchive.checkedFiles(args.getJSONArray("files"));
                    exportFiles=files;exportText=null;exportReply=reply;exportId=id;exportName=args.optString("filename","学习记录.zip").replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]","_");
                    try{startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/zip").putExtra(Intent.EXTRA_TITLE,exportName),22);}catch(Exception failure){exportReply=null;exportFiles=null;throw failure;}return;
                }catch(Exception failure){respond(reply,id,null,failure.getMessage());return;}}
                if(method.equals("copyText")||method.equals("shareText")||method.equals("exportText")){try{
                    String text=args.getString("text");if(text.isEmpty()||text.length()>600000)throw new Exception("内容为空或过长，请减少导出部分");
                    if(method.equals("copyText")){android.content.ClipboardManager manager=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);manager.setPrimaryClip(android.content.ClipData.newPlainText("学习记录",text));respond(reply,id,new JSONObject().put("copied",true),null);return;}
                    if(method.equals("shareText")){if(text.getBytes(StandardCharsets.UTF_8).length>300000)throw new Exception("分享文字过长，请使用导出文件");Intent send=new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,text).putExtra(Intent.EXTRA_SUBJECT,args.optString("title","学习记录"));startActivity(Intent.createChooser(send,"分享学习记录"));respond(reply,id,new JSONObject().put("opened",true),null);return;}
                    if(exportReply!=null)throw new Exception("已有文件保存窗口");exportFiles=null;exportReply=reply;exportId=id;exportText=text;exportName=args.optString("filename","学习记录.txt").replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]","_");
                    Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(exportName.endsWith(".md")?"text/markdown":"text/plain").putExtra(Intent.EXTRA_TITLE,exportName);
                    try{startActivityForResult(save,22);}catch(Exception failure){exportReply=null;exportText=null;throw failure;}return;
                }catch(Exception failure){respond(reply,id,null,failure.getMessage()==null?"分享或导出未完成，请重试":failure.getMessage());return;}}
                if(method.equals("openExternal")){try{java.net.URI destination=new java.net.URI(args.getString("url"));if(!"https".equalsIgnoreCase(destination.getScheme())||destination.getHost()==null||destination.getUserInfo()!=null)throw new Exception("只支持官方 HTTPS 网页");startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(destination.toString())));respond(reply,id,new JSONObject().put("opened",true),null);}catch(Exception failure){respond(reply,id,null,"无法打开网页，请在浏览器中访问官网");}return;}
                if(method.equals("login")){if(!"bilibili".equals(args.optString("platform","bilibili"))){respond(reply,id,null,"当前版本仅支持B站登录");return;}startActivity(new Intent(this,LoginActivity.class));respond(reply,id,new JSONObject().put("opened",true),null);return;}
                if(method.equals("aliQuotaOpen")){if(quotaReply!=null)throw new Exception("已有额度查询窗口");JSONObject config=cloudVault.read();if(!AccountQuota.aliSupported(config))throw new Exception("此额度读取支持百炼北京区 Paraformer-v2");quotaReply=reply;quotaId=id;quotaBinding=AccountQuota.binding(config);try{startActivityForResult(new Intent(this,AliQuotaActivity.class),24);}catch(Exception failure){quotaReply=null;throw failure;}return;}
                if(method.equals("localSharingStatus")){respond(reply,id,LocalSharing.status(this),null);return;}
                if(method.equals("localSharingSet")){configureLocalSharing(reply,id,args.optBoolean("enabled"));return;}
                if(method.equals("finish")){respond(reply,id,new JSONObject().put("ok",true),null);finish();return;}

                if(method.equals("import")){if(pickerReply!=null)throw new Exception("已有文件选择窗口");pickerReply=reply;pickerId=id;Intent picker=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");startActivityForResult(picker,21);return;}
                final JSONObject input=args;
                if(method.equals("featureInfer")){featureWork.execute(()->{try{String taskSession=input.optString("session");if(!taskSession.equals(inputSession))throw new Exception("已取消");String prompt=input.getString("prompt");if(prompt.length()>180000)throw new Exception("资料过长，请分段");String effort=input.optString("effort","low");if(!ModelClient.validEffort(effort))throw new Exception("推理档位不正确");JSONObject config=ModelClient.requestConfig(vault.read(),input);String text=featureModels.ask(config,prompt,effort);if(!taskSession.equals(inputSession))throw new Exception("已取消");respond(reply,id,new JSONObject().put("text",text).put("model",config.getString("model")),null);}catch(Exception failure){respond(reply,id,null,failure.getMessage(),failure);}});return;}
                work.execute(()->{try{if(input.has("session")&&!input.optString("session").equals(inputSession))throw new Exception("当前输入已改变，已忽略旧请求");JSONObject result;
                    switch(method){
                        case "init":if(input.optBoolean("libraryOnly")){result=new JSONObject().put("records",store.list()).put("trash",store.list(true));break;}result=new JSONObject().put("systemDark",systemDark()).put("settings",vault.publicSettings()).put("cloudAsr",cloudVault.publicSettings()).put("records",store.list()).put("trash",store.list(true)).put("draft",store.draft()).put("biliLoggedIn",BilibiliClient.hasLogin()).put("appInfo",new JSONObject().put("versionName",BuildConfig.VERSION_NAME).put("versionCode",BuildConfig.VERSION_CODE)).put("shareText",incomingShare);incomingShare="";break;
                        case "syncLibrary":result=store.syncCloud(this).put("records",store.list()).put("trash",store.list(true));break;
                        case "checkAndroidUpdate":result=CloudLibrarySync.checkAndroidUpdate(this,BuildConfig.VERSION_CODE);break;
                        case "quotaCache":result=quotaCache.get(vault.read(),cloudVault.read());break;
                        case "deepseekBalance":JSONObject balanceConfig=vault.read();result=AccountQuota.deepSeek(balanceConfig);if(!AccountQuota.binding(balanceConfig).equals(AccountQuota.binding(vault.read())))throw new Exception("供应商设置已改变，请重新刷新余额");quotaCache.put("deepseek",result,balanceConfig);break;
                        case "cloudAsrStatus":result=cloudVault.publicSettings();break;
                        case "cloudAsrSettings":result=cloudVault.save(input);break;
                        case "cloudTranscribeBili":
                        case "cloudTranscribeVideo":
                            JSONObject asrConfig=cloudVault.read();if(!asrConfig.optBoolean("enabled")||asrConfig.optString("apiKey").isEmpty())throw new Exception("请在设置中保存云转写密钥并开启无字幕转写");
                            JSONObject video=input.getJSONObject("video");String platform=video.optString("platform","bilibili");if(!platform.equals("bilibili")&&!platform.equals("youtube"))throw new Exception("当前版本支持B站和YouTube视频转写");String asrSession=input.optString("session");
                            java.util.function.Consumer<String> asrProgress=text->runOnUiThread(()->{try{if(asrSession.equals(inputSession)&&!isDestroyed())reply.postMessage(new JSONObject().put("id",id).put("progress",new JSONObject().put("message",text)).toString());}catch(Exception ignored){}});
                            java.io.File audio=null;try{
                                audio=cloudAudio.downloadCandidates(getCacheDir(),platform.equals("youtube")?YoutubeClient.audioUrls(video.getString("sourceUrl"),()->!asrSession.equals(inputSession)):BilibiliClient.audioUrls(video),platform,()->!asrSession.equals(inputSession),asrProgress);
                                cloudClient=new CloudAsrClient(()->!asrSession.equals(inputSession));JSONObject converted=cloudClient.transcribe(asrConfig,audio,asrProgress);
                                if(!asrSession.equals(inputSession))throw new Exception("已取消");
                                video.put("transcript",converted.getString("transcript")).put("sourceMode","cloud-asr").put("asrProvider",converted.getString("asrProvider")).put("asrModel",converted.getString("asrModel")).put("needsTranscription",false);result=video;
                            }finally{cloudClient=null;if(audio!=null)audio.delete();}
                            break;
                        case "settings":result=vault.save(input);break;
                        case "switchModelRoute":result=vault.select(input);break;
                        case "test":String answer=models.ask(vault.read(),"Reply with exactly OK.",vault.read().optString("effort","low"));result=new JSONObject().put("ok",!answer.trim().isEmpty());break;
                        case "inspectSubtitles":String inspectUrl=input.getString("url");result=YoutubeClient.supports(inspectUrl)?new JSONObject().put("hasSubtitles",YoutubeClient.tracks(YoutubeClient.player((endpoint,body)->YoutubeClient.request(endpoint,body,()->false),YoutubeClient.videoId(inspectUrl))).length()>0):BilibiliClient.inspectSubtitles(inspectUrl);break;
                        case "readComments":String commentSession=input.optString("session");result=CommentClient.read(input.getString("url"),()->!commentSession.equals(inputSession),text->runOnUiThread(()->{try{if(commentSession.equals(inputSession)&&!isDestroyed())reply.postMessage(new JSONObject().put("id",id).put("progress",new JSONObject().put("message",text)).toString());}catch(Exception ignored){}}));break;
                        case "subtitles":String subtitleUrl=input.getString("url");result=YoutubeClient.supports(subtitleUrl)?YoutubeClient.read(subtitleUrl,()->!input.optString("session").equals(inputSession)):BilibiliClient.read(subtitleUrl);break;
                        case "cover":String coverId=input.getString("id");JSONObject coverRecord=store.load(coverId);long coverBefore=coverRecord.optLong("revision");String coverUrl=BilibiliClient.cover(coverRecord.getJSONObject("study").optString("sourceUrl"));if(!coverUrl.isEmpty()){store.cover(coverId,coverUrl);long coverAfter=store.load(coverId).optLong("revision");if(libraryRevisions.containsKey(coverId)&&libraryRevisions.get(coverId)==coverBefore&&coverAfter==coverBefore+1)libraryRevisions.put(coverId,coverAfter);}result=new JSONObject().put("coverUrl",coverUrl);break;
                        case "recordAction":String managedId=input.getString("id");long managedRevision=store.manage(managedId,input.getString("action"));if(libraryRevisions.containsKey(managedId)&&managedRevision==libraryRevisions.get(managedId)+1)libraryRevisions.put(managedId,managedRevision);result=new JSONObject().put("records",store.list()).put("trash",store.list(true));break;
                        case "duplicates":JSONArray duplicateMatches=store.duplicates(input.optString("url"),input.optString("sourceId"),input.optString("transcript"));for(int candidate=0;candidate<duplicateMatches.length();candidate++){JSONObject match=duplicateMatches.getJSONObject(candidate);libraryRevisions.putIfAbsent(match.getString("id"),match.optLong("revision"));}result=new JSONObject().put("matches",duplicateMatches);break;
                        case "infer":String prompt=input.getString("prompt");if(prompt.length()>180000)throw new Exception("资料过长，请分段");String effort=input.optString("effort","low");if(!ModelClient.validEffort(effort))throw new Exception("推理档位不正确");JSONObject config=ModelClient.requestConfig(vault.read(),input);result=new JSONObject().put("text",models.ask(config,prompt,effort,input.optBoolean("stream")?piece->runOnUiThread(()->{try{if(!isFinishing()&&!isDestroyed()&&input.optString("session").equals(inputSession))reply.postMessage(new JSONObject().put("id",id).put("delta",piece).toString());}catch(Exception ignored){}}):null)).put("model",config.getString("model"));break;
                        case "load":result=store.load(input.getString("id"));libraryRevisions.put(input.getString("id"),result.optLong("revision"));break;
                        case "save":JSONObject study=input.getJSONObject("study");String raw=input.getString("transcript");if(raw.length()>120000)throw new Exception("原文过长");String savedId=study.getString("id");long savedRevision=store.save(study,raw,libraryRevisions.get(savedId),true,input.optBoolean("overwrite"));libraryRevisions.put(savedId,savedRevision);result=new JSONObject().put("records",store.list()).put("trash",store.list(true)).put("revision",savedRevision);break;
                        case "draft":store.draft(input);result=new JSONObject().put("ok",true);break;
                        case "chat":String chatId=input.getString("id");long chatRevision=store.saveChat(chatId,input.getJSONArray("messages"),libraryRevisions.get(chatId),true);libraryRevisions.put(chatId,chatRevision);result=new JSONObject().put("ok",true).put("revision",chatRevision);break;
                        default:throw new Exception("不支持的操作");
                    }
                    respond(reply,id,result,null);
                }catch(Exception exception){respond(reply,id,null,exception instanceof org.json.JSONException?"数据格式不正确，请检查供应商接口类型":exception.getMessage()==null?"操作失败，请重试":exception.getMessage(),exception);}});
            }catch(Exception exception){Toast.makeText(this,"请求格式不正确",Toast.LENGTH_SHORT).show();}
        });
        tracker=new WindowInfoTrackerCallbackAdapter(WindowInfoTracker.getOrCreate(this));foldListener=info->{latestFold=info;web.post(()->sendFold(info));};tracker.addWindowLayoutInfoListener(this,getMainExecutorCompat(),foldListener);
        web.loadUrl("https://appassets.androidplatform.net/assets/web/index.html");
        libraryObserver=new android.database.ContentObserver(new android.os.Handler(android.os.Looper.getMainLooper())){@Override public void onChange(boolean selfChange){if(web!=null&&!isDestroyed())web.evaluateJavascript("window.dispatchEvent(new CustomEvent('appresume',{detail:{libraryOnly:true}}));",null);}};
        getContentResolver().registerContentObserver(Uri.parse("content://"+SharedLibraryProtocol.AUTHORITY),true,libraryObserver);
    }
    private java.util.concurrent.Executor getMainExecutorCompat(){return command->runOnUiThread(command);}
    private void respond(JavaScriptReplyProxy reply,String id,JSONObject result,String error){respond(reply,id,result,error,null);}
    private void respond(JavaScriptReplyProxy reply,String id,JSONObject result,String error,Exception failure){runOnUiThread(()->{if(isFinishing()||isDestroyed())return;try {JSONObject event=new JSONObject().put("id",id);if(error!=null)event.put("error",error);else event.put("result",result);if(failure instanceof AiResponseFailure)event.put("diagnostic",((AiResponseFailure)failure).diagnostic);reply.postMessage(event.toString());}catch(Exception ignored){}});}
    private void sendFold(WindowLayoutInfo info){if(web==null)return;try {JSONObject data=new JSONObject().put("separating",false);for(androidx.window.layout.DisplayFeature feature:info.getDisplayFeatures())if(feature instanceof FoldingFeature){FoldingFeature fold=(FoldingFeature)feature;Rect bounds=fold.getBounds();int[] location=new int[2];web.getLocationInWindow(location);float density=getResources().getDisplayMetrics().density;data.put("separating",fold.isSeparating()).put("orientation",fold.getOrientation()==FoldingFeature.Orientation.VERTICAL?"vertical":"horizontal").put("x",(bounds.left-location[0])/density).put("y",(bounds.top-location[1])/density).put("width",bounds.width()/density).put("height",bounds.height()/density);break;}web.evaluateJavascript("window.__fold="+data+";window.dispatchEvent(new CustomEvent('foldchange',{detail:window.__fold}));",null);}catch(Exception ignored){}}
    private String share(Intent intent){return Intent.ACTION_SEND.equals(intent.getAction())&&intent.getStringExtra(Intent.EXTRA_TEXT)!=null?intent.getStringExtra(Intent.EXTRA_TEXT):"";}
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);incomingShare=share(intent);if(web!=null){String shared=incomingShare;incomingShare="";web.evaluateJavascript("window.dispatchEvent(new CustomEvent('sharedvideo',{detail:"+JSONObject.quote(shared)+"}));",null);}}
    @Override protected void onResume(){super.onResume();if(web!=null)web.evaluateJavascript("window.dispatchEvent(new Event('appresume'));",null);}
    @Override protected void onPause(){clipboardCheckPending=true;super.onPause();}
    private void checkForegroundClipboard(){if(clipboardWebReady&&clipboardCheckPending&&web!=null&&web.hasWindowFocus()){clipboardCheckPending=false;web.evaluateJavascript("window.dispatchEvent(new Event('clipboardcheck'));",null);}}
    @Override public void onWindowFocusChanged(boolean focused){super.onWindowFocusChanged(focused);if(focused)checkForegroundClipboard();}
    private static boolean systemDark(){return (android.content.res.Resources.getSystem().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;}
    @Override public void onConfigurationChanged(Configuration config){super.onConfigurationChanged(config);web.getSettings().setTextZoom((int)(100*config.fontScale));web.evaluateJavascript("window.dispatchEvent(new CustomEvent('bindai-system-theme',{detail:{dark:"+systemDark()+"}}));",null);}
    @Override public void onBackPressed(){web.evaluateJavascript("window.dispatchEvent(new Event('nativeback'));",null);}
    @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);if(request==24&&quotaReply!=null){JavaScriptReplyProxy destination=quotaReply;String id=quotaId,binding=quotaBinding;quotaReply=null;if(result!=RESULT_OK||data==null){try{respond(destination,id,new JSONObject().put("cancelled",true),null);}catch(Exception ignored){}return;}work.execute(()->{try{JSONObject config=cloudVault.read();if(!binding.equals(AccountQuota.binding(config)))throw new Exception("转写设置已改变，请重新读取额度");JSONObject quota=new JSONObject(data.getStringExtra("quota"));quotaCache.put("aliyun",quota,config);respond(destination,id,quota,null);}catch(Exception failure){respond(destination,id,null,failure.getMessage());}});return;}if(request==22&&exportReply!=null){JavaScriptReplyProxy destination=exportReply;String requestId=exportId,content=exportText,name=exportName;JSONArray files=exportFiles;exportReply=null;exportText=null;exportFiles=null;if(result!=RESULT_OK||data==null){try{respond(destination,requestId,new JSONObject().put("cancelled",true),null);}catch(Exception ignored){}return;}android.net.Uri uri=data.getData();work.execute(()->{try{try(java.io.OutputStream output=getContentResolver().openOutputStream(uri)){if(output==null)throw new Exception("文件无法写入");if(files!=null)ExportArchive.write(output,files);else output.write(content.getBytes(StandardCharsets.UTF_8));}respond(destination,requestId,new JSONObject().put("saved",true).put("filename",name),null);}catch(Exception failure){respond(destination,requestId,null,"保存文件失败，请重新选择位置");}});return;}if(request!=21||pickerReply==null)return;JavaScriptReplyProxy reply=pickerReply;String id=pickerId;pickerReply=null;if(result!=RESULT_OK||data==null){respond(reply,id,null,"已取消文件选择");return;}work.execute(()->{try(java.io.InputStream input=getContentResolver().openInputStream(data.getData())){java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();byte[] buffer=new byte[8192];int n;while((n=input.read(buffer))!=-1){out.write(buffer,0,n);if(out.size()>1_000_000)throw new Exception("文件超过1MB，请分段导入");}String text=new String(out.toByteArray(),StandardCharsets.UTF_8).replace("\uFEFF","");respond(reply,id,new JSONObject().put("text",text),null);}catch(Exception exception){respond(reply,id,null,"读取文件失败，请选择 UTF-8 编码的 TXT、SRT 或 VTT");}});}
    @Override protected void onDestroy(){if(libraryObserver!=null)getContentResolver().unregisterContentObserver(libraryObserver);cloudAudio.cancel();if(cloudClient!=null)cloudClient.cancel();models.cancel();featureModels.cancel();featureWork.shutdownNow();work.shutdownNow();diagnosticWork.shutdown();if(tracker!=null&&foldListener!=null)tracker.removeWindowLayoutInfoListener(foldListener);if(web!=null)web.destroy();super.onDestroy();}

    private void configureLocalSharing(JavaScriptReplyProxy reply,String id,boolean enabled) throws Exception {
        if(!enabled){respond(reply,id,LocalSharing.set(this,false),null);return;}
        if(!LocalSharing.status(this).optBoolean("installed"))throw new Exception("请先安装支持同机共享的 B 站整合版");
        new android.app.AlertDialog.Builder(this).setTitle("开启同机学习库共享？")
            .setMessage("允许这台手机安装的 B 站整合版与绊代酱交换总结、原文、问答、收藏和回收站。两端保留本地副本，冲突保留副本。模型密钥与账号配置不共享。")
            .setPositiveButton("开启共享",(dialog,which)->{try{respond(reply,id,LocalSharing.set(this,true),null);}catch(Exception failure){respond(reply,id,null,failure.getMessage());}})
            .setNegativeButton("取消",(dialog,which)->{try{respond(reply,id,LocalSharing.status(this),null);}catch(Exception failure){respond(reply,id,null,failure.getMessage());}})
            .setOnCancelListener(dialog->{try{respond(reply,id,LocalSharing.status(this),null);}catch(Exception failure){respond(reply,id,null,failure.getMessage());}}).show();
    }
}

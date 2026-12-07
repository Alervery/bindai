package io.github.alervery.bindai;
import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.widget.LinearLayout;
import android.widget.Button;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.CookieManager;
import android.webkit.SslErrorHandler;
import android.net.http.SslError;

public final class LoginActivity extends Activity {
    private WebView web;
    @Override public void onCreate(Bundle state){super.onCreate(state);LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(Color.WHITE);Button done=new Button(this);String platformName="B站";done.setText("完成"+platformName+"官网登录 · 返回学习");done.setOnClickListener(v->{CookieManager.getInstance().flush();finish();});root.addView(done,new LinearLayout.LayoutParams(-1,56));android.widget.TextView hint=new android.widget.TextView(this);hint.setText("这是"+platformName+"官方页面。可使用官方页面提供的扫码或验证码登录。完成后返回，重新读取视频。");hint.setPadding(16,10,16,10);root.addView(hint);web=new WebView(this);web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);        CookieManager.getInstance().setAcceptCookie(true);web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,android.webkit.WebResourceRequest request){if(!request.isForMainFrame())return false;String upgraded=LoginNavigation.httpsRedirect(request.getUrl().toString());if(upgraded==null)return false;CookieManager.getInstance().flush();view.loadUrl(upgraded);return true;}
            @Override public boolean shouldOverrideUrlLoading(WebView view,String url){String upgraded=LoginNavigation.httpsRedirect(url);if(upgraded==null)return false;CookieManager.getInstance().flush();view.loadUrl(upgraded);return true;}
            @Override public void onReceivedSslError(WebView view,SslErrorHandler handler,SslError error){handler.cancel();}});root.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(root);web.loadUrl("https://passport.bilibili.com/login");}

    @Override protected void onDestroy(){if(web!=null)web.destroy();super.onDestroy();}
}

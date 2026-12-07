package io.github.alervery.bindai;
import org.junit.Test;
import static org.junit.Assert.*;
public class LoginNavigationTest {
    @Test public void upgradesBiliCallback(){assertEquals("https://passport.bilibili.com/login?callback=null",LoginNavigation.httpsRedirect("http://passport.bilibili.com/login?callback=null"));}
    @Test public void preservesEncodedCallbackAndFragment(){assertEquals("https://passport.bilibili.com/login?returnUrl=%2Fvideo%3Fa%3D1#done",LoginNavigation.httpsRedirect("http://passport.bilibili.com:80/login?returnUrl=%2Fvideo%3Fa%3D1#done"));assertNull(LoginNavigation.httpsRedirect("http://www.douyin.com/"));}
    @Test public void ignoresHttpsUnknownHostsCredentialsAndPorts(){for(String url:new String[]{"https://www.xiaohongshu.com/","http://xiaohongshu.com.evil.test/","http://evilxiaohongshu.com/","http://user@www.xiaohongshu.com/","http://www.xiaohongshu.com:8080/","not a url"})assertNull(LoginNavigation.httpsRedirect(url));}
}

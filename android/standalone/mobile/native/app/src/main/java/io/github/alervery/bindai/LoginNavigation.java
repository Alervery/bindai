package io.github.alervery.bindai;
import java.net.URI;
import java.util.Locale;

final class LoginNavigation {
    /** Upgrade official main-frame redirects, preserving the login callback path and query. */
    static String httpsRedirect(String raw) {
        try {
            URI uri=new URI(raw);
            if(!"http".equalsIgnoreCase(uri.getScheme())||uri.getUserInfo()!=null||(uri.getPort()!=-1&&uri.getPort()!=80))return null;
            String host=uri.getHost();if(host==null)return null;host=host.toLowerCase(Locale.ROOT);
            boolean official=false;
            for(String domain:new String[]{"bilibili.com"})
                if(host.equals(domain)||host.endsWith("."+domain))official=true;
            if(!official)return null;
            return "https://"+host+(uri.getRawPath()==null?"":uri.getRawPath())+(uri.getRawQuery()==null?"":"?"+uri.getRawQuery())+(uri.getRawFragment()==null?"":"#"+uri.getRawFragment());
        } catch(Exception invalid) { return null; }
    }
}

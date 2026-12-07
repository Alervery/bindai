package io.github.alervery.bindai;

import org.json.JSONObject;
import org.junit.Test;
import static org.junit.Assert.*;

public class AndroidReleaseTest {
    private JSONObject release(int code) throws Exception {
        return new JSONObject().put("versionName", "1.0.55").put("versionCode", code)
            .put("sha256", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef");
    }

    @Test public void comparesStandaloneBuildEvenWhenEmbeddedHasHigherCode() throws Exception {
        JSONObject json = new JSONObject().put("schema", 1).put("standalone", release(56))
            .put("embedded", release(9000000));
        assertEquals("available", CloudLibrarySync.standaloneRelease(json, 55).getString("status"));
        assertEquals("current", CloudLibrarySync.standaloneRelease(json, 56).getString("status"));
        assertEquals("ahead", CloudLibrarySync.standaloneRelease(json, 57).getString("status"));
        json.put("standalone", JSONObject.NULL);
        assertEquals("unpublished", CloudLibrarySync.standaloneRelease(json, 55).getString("status"));
        json.remove("standalone");
        assertThrows(Exception.class, () -> CloudLibrarySync.standaloneRelease(json, 55));
        json.put("standalone", release(56).put("sha256", ""));
        assertThrows(Exception.class, () -> CloudLibrarySync.standaloneRelease(json, 55));
    }
}

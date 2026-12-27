package io.github.dawidofski.finas;

import android.annotation.SuppressLint;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Build;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Iterator;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The totals, for other apps on this phone that the owner switched on by hand. An app that was not is written down as having asked, and
 * is told nothing else. It is known by its name and its signing key together, so another app that takes the name has to ask again.
 */
public final class Share extends ContentProvider {
    static final Uri SUMMARY = Uri.parse("content://io.github.dawidofski.finas.share/summary");
    private static final int MOST = 20;

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("share", Context.MODE_PRIVATE);
    }

    private static JSONObject asked(Context c) {
        try {
            return new JSONObject(prefs(c).getString("apps", "{}"));
        } catch (JSONException e) {
            return new JSONObject(); // nobody is allowed
        }
    }

    /** The page's newest totals. Those who may read them are told only when something in them changed. */
    static void put(Context c, String json) {
        boolean same = json.equals(prefs(c).getString("json", ""));
        prefs(c).edit().putString("json", json).putLong("at", System.currentTimeMillis()).apply();
        if (!same) c.getContentResolver().notifyChange(SUMMARY, null);
    }

    static synchronized String apps(Context c) throws JSONException {
        JSONObject all = asked(c);
        JSONArray out = new JSONArray();
        for (Iterator<String> i = all.keys(); i.hasNext(); ) {
            String id = i.next();
            out.put(new JSONObject().put("id", id).put("name", all.getJSONObject(id).getString("name")).put("on", all.getJSONObject(id).getBoolean("on")));
        }
        return out.toString();
    }

    static synchronized void allow(Context c, String id, boolean on) throws JSONException {
        JSONObject all = asked(c);
        if (!all.has(id)) return;
        all.getJSONObject(id).put("on", on);
        prefs(c).edit().putString("apps", all.toString()).commit();
        c.getContentResolver().notifyChange(SUMMARY, null);
    }

    static synchronized boolean any(Context c) {
        JSONObject all = asked(c);
        for (Iterator<String> i = all.keys(); i.hasNext(); ) {
            JSONObject one = all.optJSONObject(i.next());
            if (one != null && one.optBoolean("on")) return true;
        }
        return false;
    }

    private static synchronized boolean may(Context c, String id) {
        try {
            PackageManager m = c.getPackageManager();
            String key = key(m, id);
            JSONObject all = asked(c), one = all.optJSONObject(id);
            if (one != null && one.getString("key").equals(key)) return one.getBoolean("on");
            if (one == null && all.length() >= MOST && !makeRoom(all)) return false;
            String name = m.getApplicationLabel(m.getApplicationInfo(id, 0)).toString().trim();
            all.put(id, new JSONObject().put("key", key).put("name", name.substring(0, Math.min(40, name.length()))).put("on", false));
            prefs(c).edit().putString("apps", all.toString()).commit();
        } catch (PackageManager.NameNotFoundException | JSONException e) {
            return false;
        }
        return false;
    }

    private static boolean makeRoom(JSONObject all) throws JSONException {
        for (Iterator<String> i = all.keys(); i.hasNext(); ) {
            String id = i.next();
            if (all.getJSONObject(id).getBoolean("on")) continue;
            all.remove(id);
            return true;
        }
        return false;
    }

    @SuppressWarnings("deprecation")
    @SuppressLint("PackageManagerGetSignatures")
    private static String key(PackageManager m, String id) throws PackageManager.NameNotFoundException {
        PackageInfo p = m.getPackageInfo(id, Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES);
        Signature[] by = Build.VERSION.SDK_INT >= 28 ? (p.signingInfo == null ? null : p.signingInfo.getApkContentsSigners()) : p.signatures;
        if (by == null || by.length == 0) throw new PackageManager.NameNotFoundException(id);
        try {
            MessageDigest d = MessageDigest.getInstance("SHA-256");
            for (Signature s : by) d.update(s.toByteArray());
            StringBuilder out = new StringBuilder();
            for (byte b : d.digest()) out.append(String.format(Locale.ROOT, "%02x", b));
            return out.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @Override public boolean onCreate() {
        return true;
    }

    /** One row: status is ok, not_allowed or not_ready. json and at (when it was worked out) are there only with ok. */
    @Override public Cursor query(Uri uri, String[] columns, String where, String[] args, String order) {
        if (!SUMMARY.equals(uri)) throw new IllegalArgumentException("Only " + SUMMARY);
        Context c = getContext();
        String who = getCallingPackage(); // Android checks that it is really theirs
        MatrixCursor out = new MatrixCursor(new String[] {"status", "json", "at"}, 1);
        out.setNotificationUri(c.getContentResolver(), SUMMARY);
        if (who == null || !may(c, who)) {
            out.addRow(new Object[] {"not_allowed", null, null});
            return out;
        }
        String json = prefs(c).getString("json", "");
        // A new day has begun and nothing has worked it out yet: do it now, and say so when it is done.
        if (!json.contains("\"date\":\"" + new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date()) + "\"")) Engine.run(c, null);
        if (json.isEmpty()) out.addRow(new Object[] {"not_ready", null, null});
        else out.addRow(new Object[] {"ok", json, prefs(c).getLong("at", 0)});
        return out;
    }

    @Override public String getType(Uri uri) { return "vnd.android.cursor.item/vnd.io.github.dawidofski.finas.summary"; }
    @Override public Uri insert(Uri uri, ContentValues v) { throw new UnsupportedOperationException("Read only"); }
    @Override public int update(Uri uri, ContentValues v, String where, String[] args) { throw new UnsupportedOperationException("Read only"); }
    @Override public int delete(Uri uri, String where, String[] args) { throw new UnsupportedOperationException("Read only"); }
}

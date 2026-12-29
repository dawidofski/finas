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
 * The totals, for other apps on this phone that the owner switched on by hand, single payments for those with the second switch on
 * too, and savings and income for those with the third. An app that was not is written down as having asked, and is told nothing else. It is known by its name and its signing key
 * together, so another app that takes the name has to ask again. Read only.
 */
public final class Share extends ContentProvider {
    static final Uri SUMMARY = Uri.parse("content://io.github.dawidofski.finas.share/summary");
    /** These need the second switch. */
    static final Uri PAYMENTS = Uri.parse("content://io.github.dawidofski.finas.share/payments"), RECURRING = Uri.parse("content://io.github.dawidofski.finas.share/recurring"), COVER = Uri.parse("content://io.github.dawidofski.finas.share/cover");
    /** These need the third. */
    static final Uri WEALTH = Uri.parse("content://io.github.dawidofski.finas.share/wealth"), INCOME = Uri.parse("content://io.github.dawidofski.finas.share/income");
    private static final Uri[] ALL = {SUMMARY, PAYMENTS, RECURRING, COVER, WEALTH, INCOME};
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

    /** The page's newest payments and what goes with them. Each answer's readers are told only when that answer changed. */
    static synchronized void detail(Context c, String json) throws JSONException {
        JSONObject now = new JSONObject(json), was = kept(c, "detail");
        boolean hidden = now.getBoolean("hidden"), fresh = was == null || !now.getString("date").equals(was.getString("date")) || hidden != was.getBoolean("hidden");
        boolean pays = !hidden && Rows.of(c).put((JSONArray) now.remove("payments"));
        SharedPreferences.Editor e = prefs(c).edit().putString("detail", now.toString()).putLong("detailAt", System.currentTimeMillis());
        if (!hidden && !prefs(c).contains("began")) e.putLong("began", Rows.of(c).newest());
        e.commit();
        if (fresh || pays) tell(c, PAYMENTS);
        if (fresh || (!hidden && differs(now, was, "recurring"))) tell(c, RECURRING);
        if (fresh || (!hidden && (differs(now, was, "cover") || differs(now, was, "reading")))) tell(c, COVER);
    }

    /** The page's newest savings and income: {date, hidden, wealth: {head, items}, income: {head, items}}. */
    static synchronized void wealth(Context c, String json) throws JSONException {
        JSONObject now = new JSONObject(json), was = kept(c, "wealth");
        prefs(c).edit().putString("wealth", now.toString()).putLong("wealthAt", System.currentTimeMillis()).commit();
        boolean hidden = now.getBoolean("hidden"), fresh = was == null || !now.getString("date").equals(was.getString("date")) || hidden != was.getBoolean("hidden");
        if (fresh || (!hidden && differs(now, was, "wealth"))) tell(c, WEALTH);
        if (fresh || (!hidden && differs(now, was, "income"))) tell(c, INCOME);
    }

    private static boolean differs(JSONObject a, JSONObject b, String what) {
        return !String.valueOf(a.opt(what)).equals(String.valueOf(b.opt(what)));
    }

    /** What the page last gave, without the payments themselves, or null when there is none yet. */
    private static JSONObject kept(Context c, String what) {
        try {
            String s = prefs(c).getString(what, "");
            return s.isEmpty() ? null : new JSONObject(s);
        } catch (JSONException e) {
            return null;
        }
    }

    private static void tell(Context c, Uri... which) {
        for (Uri u : which) c.getContentResolver().notifyChange(u, null);
    }

    static synchronized String apps(Context c) throws JSONException {
        JSONObject all = asked(c);
        JSONArray out = new JSONArray();
        for (Iterator<String> i = all.keys(); i.hasNext(); ) {
            String id = i.next();
            out.put(new JSONObject().put("id", id).put("name", all.getJSONObject(id).getString("name")).put("on", all.getJSONObject(id).getBoolean("on")).put("pays", all.getJSONObject(id).optBoolean("pays")).put("wealth", all.getJSONObject(id).optBoolean("wealth")));
        }
        return out.toString();
    }

    static synchronized void allow(Context c, String id, boolean on) throws JSONException {
        JSONObject all = asked(c);
        if (!all.has(id)) return;
        all.getJSONObject(id).put("on", on);
        if (!on) { // switched on again later, it starts with the totals only
            all.getJSONObject(id).remove("pays");
            all.getJSONObject(id).remove("wealth");
        }
        prefs(c).edit().putString("apps", all.toString()).commit();
        tell(c, ALL);
    }

    static void allowPays(Context c, String id, boolean on) throws JSONException { also(c, id, "pays", on, "detail", PAYMENTS, RECURRING, COVER); }
    static void allowWealth(Context c, String id, boolean on) throws JSONException { also(c, id, "wealth", on, "wealth", WEALTH, INCOME); }

    private static synchronized void also(Context c, String id, String what, boolean on, String json, Uri... paths) throws JSONException {
        JSONObject all = asked(c);
        if (!all.has(id) || !all.getJSONObject(id).getBoolean("on")) return;
        all.getJSONObject(id).put(what, on);
        // What was worked out while nobody could have it is out of date.
        prefs(c).edit().putString("apps", all.toString()).remove(json).commit();
        tell(c, paths);
    }

    static synchronized boolean any(Context c) {
        JSONObject all = asked(c);
        for (Iterator<String> i = all.keys(); i.hasNext(); ) {
            JSONObject one = all.optJSONObject(i.next());
            if (one != null && one.optBoolean("on")) return true;
        }
        return false;
    }

    private static synchronized boolean may(Context c, String id, String also) {
        try {
            PackageManager m = c.getPackageManager();
            String key = key(m, id);
            JSONObject all = asked(c), one = all.optJSONObject(id);
            if (one != null && one.getString("key").equals(key)) return one.getBoolean("on") && (also == null || one.optBoolean(also));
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

    /**
     * The first row is about the answer: status is ok, not_allowed, not_ready or, for all but the totals, hidden. Its json and at (when it
     * was worked out) are there only with ok. For the totals that is all. The others have a row for each thing after it, with status item
     * or deleted, so that no number of payments is too many for one row.
     */
    @Override public Cursor query(Uri uri, String[] columns, String where, String[] args, String order) {
        Uri path = uri.buildUpon().clearQuery().build();
        boolean totals = SUMMARY.equals(uri), wealth = WEALTH.equals(path) || INCOME.equals(path);
        if (!totals && !wealth && !PAYMENTS.equals(path) && !RECURRING.equals(path) && !COVER.equals(path)) throw new IllegalArgumentException("Only " + java.util.Arrays.toString(ALL));
        Context c = getContext();
        String who = getCallingPackage(); // Android checks that it is really theirs
        MatrixCursor out = new MatrixCursor(new String[] {"status", "json", "at"}, 1);
        out.setNotificationUri(c.getContentResolver(), path);
        if (who == null || !may(c, who, totals ? null : wealth ? "wealth" : "pays")) {
            out.addRow(new Object[] {"not_allowed", null, null});
            return out;
        }
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date());
        if (wealth) return wealth(c, path, today, out);
        if (!totals) return detail(c, path, uri, today, out);
        String json = prefs(c).getString("json", "");
        if (json.contains("\"date\":\"" + today + "\"")) out.addRow(new Object[] {"ok", json, prefs(c).getLong("at", 0)});
        else notReady(c, out);
        return out;
    }

    /** A new day has begun and nothing has worked it out yet: do it now. Those who watch the path are told when it is done. */
    private static void notReady(Context c, MatrixCursor out) {
        Engine.run(c, null);
        out.addRow(new Object[] {"not_ready", null, null});
    }

    /** True when there is nothing to give, and the answer says why. */
    private static boolean none(Context c, JSONObject d, String today, MatrixCursor out) {
        if (d == null || !today.equals(d.optString("date"))) notReady(c, out);
        else if (d.optBoolean("hidden", true)) out.addRow(new Object[] {"hidden", null, null});
        else return false;
        return true;
    }

    private static synchronized Cursor wealth(Context c, Uri path, String today, MatrixCursor out) {
        JSONObject d = kept(c, "wealth");
        if (none(c, d, today, out)) return out;
        try {
            JSONObject one = d.getJSONObject(path.getLastPathSegment());
            JSONArray l = one.getJSONArray("items");
            long at = prefs(c).getLong("wealthAt", 0);
            out.addRow(new Object[] {"ok", one.getJSONObject("head").put("v", 1).put("date", today).put("count", l.length()).toString(), at});
            for (int i = 0; i < l.length(); i++) out.addRow(new Object[] {"item", l.getJSONObject(i).toString(), at});
            return out;
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private static synchronized Cursor detail(Context c, Uri path, Uri asked, String today, MatrixCursor out) {
        String from = day(asked, "from", "0000-00-00"), to = day(asked, "to", "9999-99-99"), since = asked.getQueryParameter("changedSince");
        if (since != null && !since.matches("\\d{1,18}")) throw new IllegalArgumentException("changedSince is a moment in milliseconds");
        JSONObject d = kept(c, "detail");
        if (none(c, d, today, out)) return out;
        try {
            JSONObject head = new JSONObject().put("v", 1).put("date", today);
            long at = prefs(c).getLong("detailAt", 0);
            MatrixCursor rows = new MatrixCursor(out.getColumnNames());
            if (PAYMENTS.equals(path)) {
                int n = Rows.of(c).into(rows, from, to, since == null ? null : Long.valueOf(since));
                head.put("count", n).put("first", d.get("first")).put("timesFrom", d.get("timesFrom")).put("moment", Math.max(Rows.of(c).newest(), prefs(c).getLong("began", 0)))
                    .put("completeSince", Math.max(prefs(c).getLong("began", 0), System.currentTimeMillis() - Rows.KEEP_GONE_MS));
            } else {
                JSONArray l = d.getJSONArray(RECURRING.equals(path) ? "recurring" : "cover");
                head.put("count", l.length());
                if (COVER.equals(path)) head.put("reading", d.get("reading")).put("knownFrom", d.get("knownFrom"));
                for (int i = 0; i < l.length(); i++) rows.addRow(new Object[] {"item", l.getJSONObject(i).toString(), at});
            }
            out.addRow(new Object[] {"ok", head.toString(), at});
            while (rows.moveToNext()) out.addRow(new Object[] {rows.getString(0), rows.getString(1), rows.getLong(2)});
            return out;
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String day(Uri asked, String name, String none) {
        String d = asked.getQueryParameter(name);
        if (d == null) return none;
        if (!d.matches("\\d{4}-\\d{2}-\\d{2}")) throw new IllegalArgumentException(name + " is a day: YYYY-MM-DD");
        return d;
    }

    @Override public String getType(Uri uri) { return "vnd.android.cursor.item/vnd.io.github.dawidofski.finas." + uri.getLastPathSegment(); }
    @Override public Uri insert(Uri uri, ContentValues v) { throw new UnsupportedOperationException("Read only"); }
    @Override public int update(Uri uri, ContentValues v, String where, String[] args) { throw new UnsupportedOperationException("Read only"); }
    @Override public int delete(Uri uri, String where, String[] args) { throw new UnsupportedOperationException("Read only"); }
}

package io.github.dawidofski.finas;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The notifications of the bank and of Google Wallet as they were, in this app's private storage. They are not interpreted here: the page does that. */
final class Store extends SQLiteOpenHelper {
    private static final long KEEP_MS = 90L * 24 * 60 * 60 * 1000;
    /** The same words again this soon are the same notification shown again, not a second payment. */
    private static final long REPEAT_MS = 60_000;

    private static Store one;

    static synchronized Store of(Context context) {
        if (one == null) one = new Store(context.getApplicationContext());
        return one;
    }

    private Store(Context context) {
        super(context, "notices", null, 2);
    }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE notice (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, ms INTEGER NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, src TEXT NOT NULL DEFAULT 'ing')");
        db.execSQL("CREATE TABLE tap (n INTEGER PRIMARY KEY AUTOINCREMENT, what TEXT NOT NULL)");
    }

    @Override public void onUpgrade(SQLiteDatabase db, int from, int to) {
        if (from < 2) db.execSQL("ALTER TABLE notice ADD COLUMN src TEXT NOT NULL DEFAULT 'ing'");
    }

    /** False when it is the same one shown again. */
    synchronized boolean add(String key, long when, long posted, String title, String text, String src) {
        SQLiteDatabase db = getWritableDatabase();
        // Hidden ones all say the same, so two of them are not one shown twice.
        if (!Listener.hidden(text)) try (Cursor c = db.rawQuery("SELECT 1 FROM notice WHERE title = ? AND text = ? AND src = ? AND abs(ms - ?) < " + REPEAT_MS,
                new String[] {title, text, src, String.valueOf(posted)})) {
            if (c.moveToFirst()) return false;
        }
        ContentValues v = new ContentValues();
        v.put("id", hash(key + "|" + (when > 0 ? when : posted) + "|" + title + "|" + text));
        v.put("ms", posted);
        v.put("title", title);
        v.put("text", text);
        v.put("src", src);
        boolean fresh = db.insertWithOnConflict("notice", null, v, SQLiteDatabase.CONFLICT_IGNORE) != -1;
        db.delete("notice", "ms < ?", new String[] {String.valueOf(System.currentTimeMillis() - KEEP_MS)});
        return fresh;
    }

    /** Those after number n, as the page reads them. */
    synchronized String after(long n) {
        SimpleDateFormat day = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.ROOT);
        JSONArray out = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT n, id, ms, title, text, src FROM notice WHERE n > ? ORDER BY n", new String[] {String.valueOf(n)})) {
            while (c.moveToNext()) {
                out.put(new JSONObject().put("n", c.getLong(0)).put("id", c.getString(1)).put("at", day.format(new Date(c.getLong(2)))).put("title", c.getString(3)).put("text", c.getString(4)).put("src", c.getString(5)).put("hidden", Listener.hidden(c.getString(4))));
            }
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
        return out.toString();
    }

    /** When the newest one came in, or 0. */
    synchronized long newest() {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT max(ms) FROM notice", null)) {
            return c.moveToFirst() && !c.isNull(0) ? c.getLong(0) : 0;
        }
    }

    /** An answer given on a notification, kept until the page has dealt with it. */
    synchronized void tap(String what) {
        ContentValues v = new ContentValues();
        v.put("what", what);
        getWritableDatabase().insert("tap", null, v);
    }

    synchronized String taps() {
        JSONArray out = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT what FROM tap ORDER BY n", null)) {
            while (c.moveToNext()) out.put(c.getString(0));
        }
        if (out.length() > 0) getWritableDatabase().delete("tap", null, null);
        return out.toString();
    }

    private static String hash(String s) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder out = new StringBuilder();
            for (int i = 0; i < 12; i++) out.append(String.format(Locale.ROOT, "%02x", d[i]));
            return out.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}

package io.github.dawidofski.finas.companion;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** The bank's notifications as they were, in this app's private storage. They are not interpreted here: the finance app does that. */
final class Store extends SQLiteOpenHelper {
    static final class Notice {
        String id, at, title, text;
    }

    /** The first line of the file handed over; src/notifications/store.ts looks for exactly this. */
    static final String HEADING = "Finance companion,1";
    private static final long KEEP_MS = 45L * 24 * 60 * 60 * 1000;
    /** The same words again this soon are the same notification shown again, not a second payment. */
    private static final long REPEAT_MS = 60_000;

    private static Store one;

    static synchronized Store of(Context context) {
        if (one == null) one = new Store(context.getApplicationContext());
        return one;
    }

    private Store(Context context) {
        super(context, "notices", null, 1);
    }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE notice (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, ms INTEGER NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL)");
    }

    @Override public void onUpgrade(SQLiteDatabase db, int from, int to) { }

    synchronized void add(String key, long when, long posted, String title, String text) {
        SQLiteDatabase db = getWritableDatabase();
        try (Cursor c = db.rawQuery("SELECT 1 FROM notice WHERE title = ? AND text = ? AND abs(ms - ?) < " + REPEAT_MS,
                new String[] {title, text, String.valueOf(posted)})) {
            if (c.moveToFirst()) return;
        }
        ContentValues v = new ContentValues();
        v.put("id", hash(key + "|" + (when > 0 ? when : posted) + "|" + title + "|" + text));
        v.put("ms", posted);
        v.put("title", title);
        v.put("text", text);
        db.insertWithOnConflict("notice", null, v, SQLiteDatabase.CONFLICT_IGNORE);
        db.delete("notice", "ms < ?", new String[] {String.valueOf(System.currentTimeMillis() - KEEP_MS)});
    }

    /** Oldest first. */
    synchronized List<Notice> all() {
        SimpleDateFormat day = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.ROOT);
        List<Notice> out = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id, ms, title, text FROM notice ORDER BY ms, n", null)) {
            while (c.moveToNext()) {
                Notice n = new Notice();
                n.id = c.getString(0);
                n.at = day.format(new Date(c.getLong(1)));
                n.title = c.getString(2);
                n.text = c.getString(3);
                out.add(n);
            }
        }
        return out;
    }

    /** The number of the newest row ever stored; it only goes up, so it says whether anything is new since the last hand-over. */
    synchronized long newest() {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT max(n) FROM notice", null)) {
            return c.moveToFirst() && !c.isNull(0) ? c.getLong(0) : 0;
        }
    }

    synchronized void clear() {
        getWritableDatabase().delete("notice", null, null);
    }

    byte[] file() {
        StringBuilder s = new StringBuilder(HEADING).append('\n');
        for (Notice n : all()) s.append(n.id).append(',').append(n.at).append(',').append(cell(n.title)).append(',').append(cell(n.text)).append('\n');
        return s.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static String cell(String s) {
        return '"' + s.replaceAll("\\s+", " ").trim().replace("\"", "\"\"") + '"';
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

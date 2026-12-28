package io.github.dawidofski.finas;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The single payments as they were last given out, and when each was last different. That is how a reader can ask for what changed. Of a
 * payment that is gone only its id and its time are kept, for ninety days.
 */
final class Rows extends SQLiteOpenHelper {
    static final long KEEP_GONE_MS = 90L * 24 * 60 * 60 * 1000;
    private static Rows one;

    static synchronized Rows of(Context c) {
        if (one == null) one = new Rows(c.getApplicationContext());
        return one;
    }

    private Rows(Context c) {
        super(c, "share", null, 1);
    }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE pay (id TEXT PRIMARY KEY, at TEXT NOT NULL, json TEXT NOT NULL, changed INTEGER NOT NULL, gone INTEGER NOT NULL)");
    }

    @Override public void onUpgrade(SQLiteDatabase db, int from, int to) { }

    /** The moment of the newest change. Every change gets a later one than all before it, also when the clock is set back. */
    synchronized long newest() {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT max(changed) FROM pay", null)) {
            return c.moveToFirst() && !c.isNull(0) ? c.getLong(0) : 0;
        }
    }

    /** Takes in all payments there are now. True when anything differs from before. */
    synchronized boolean put(JSONArray now) throws JSONException {
        long time = System.currentTimeMillis(), stamp = Math.max(time, newest() + 1);
        SQLiteDatabase db = getWritableDatabase();
        Map<String, String> had = new HashMap<>();
        List<String> gone = new ArrayList<>();
        try (Cursor c = db.rawQuery("SELECT id, json, gone FROM pay", null)) {
            while (c.moveToNext()) if (c.getInt(2) == 0) had.put(c.getString(0), c.getString(1)); else gone.add(c.getString(0));
        }
        boolean differs = false;
        db.beginTransaction();
        try {
            for (int i = 0; i < now.length(); i++) {
                JSONObject p = now.getJSONObject(i);
                String id = p.getString("id"), json = p.toString();
                if (json.equals(had.remove(id))) continue;
                write(db, id, p.getString("at"), json, stamp, 0);
                differs = true;
            }
            for (Map.Entry<String, String> e : had.entrySet()) {
                String at = new JSONObject(e.getValue()).getString("at");
                write(db, e.getKey(), at, new JSONObject().put("id", e.getKey()).put("at", at).put("deleted", true).toString(), stamp, 1);
                differs = true;
            }
            if (!gone.isEmpty()) db.delete("pay", "gone = 1 AND changed < ?", new String[] {String.valueOf(time - KEEP_GONE_MS)});
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
        return differs;
    }

    private static void write(SQLiteDatabase db, String id, String at, String json, long changed, int gone) {
        ContentValues v = new ContentValues();
        v.put("id", id);
        v.put("at", at);
        v.put("json", json);
        v.put("changed", changed);
        v.put("gone", gone);
        db.insertWithOnConflict("pay", null, v, SQLiteDatabase.CONFLICT_REPLACE);
    }

    /** Adds the payments of these days, oldest first: all that there are, or, with `since`, those that changed or went after it. */
    synchronized int into(MatrixCursor out, String from, String to, Long since) {
        String where = "substr(at, 1, 10) >= ? AND substr(at, 1, 10) <= ? AND " + (since == null ? "gone = 0" : "changed > " + since);
        int n = 0;
        try (Cursor c = getReadableDatabase().rawQuery("SELECT gone, json, changed FROM pay WHERE " + where + " ORDER BY at, id", new String[] {from, to})) {
            for (; c.moveToNext(); n++) out.addRow(new Object[] {c.getInt(0) == 0 ? "item" : "deleted", c.getString(1), c.getLong(2)});
        }
        return n;
    }
}

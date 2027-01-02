package io.github.dawidofski.finas;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** What the page can ask of the phone. phone/src/bridge.ts has the other end. Android calls these off the main thread. */
public final class Bridge {
    private static final String TODAY = "today";
    private final Context c;
    private final Main main;
    private final Runnable done;

    Bridge(Context c, Main main, Runnable done) {
        this.c = c.getApplicationContext();
        this.main = main;
        this.done = done;
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("phone", Context.MODE_PRIVATE);
    }

    @JavascriptInterface public String load() { return Keep.load(c); }
    @JavascriptInterface public int rev() { return Keep.rev(); }
    @JavascriptInterface public int save(String json, int seen) { return Keep.save(c, json, seen); }
    @JavascriptInterface public String notices(double after) { return Store.of(c).after((long) after); }
    @JavascriptInterface public String actions() { return Store.of(c).taps(); }
    @JavascriptInterface public void done() { if (done != null) done.run(); }

    @JavascriptInterface public void widget(String json) {
        prefs(c).edit().putString("widget", json).apply();
        Widget.all(c);
    }

    /** The totals for other apps, who has asked for them, and who may have them. */
    @JavascriptInterface public void share(String json) { Share.put(c, json); }
    @JavascriptInterface public String apps() throws JSONException { return Share.apps(c); }
    @JavascriptInterface public void allow(String id, boolean on) throws JSONException { Share.allow(c, id, on); }

    /** The single payments, for apps that were switched on for those as well. */
    @JavascriptInterface public void detail(String json) throws JSONException { Share.detail(c, json); }
    @JavascriptInterface public void allowPays(String id, boolean on) throws JSONException { Share.allowPays(c, id, on); }

    /** Savings and income, for apps that were switched on for those as well. */
    @JavascriptInterface public void wealth(String json) throws JSONException { Share.wealth(c, json); }
    @JavascriptInterface public void allowWealth(String id, boolean on) throws JSONException { Share.allowWealth(c, id, on); }

    /** Trading 212: whether there is a key, what it brought in, and a way to give or forget it. The key itself never comes back. */
    @JavascriptInterface public String stocks() throws JSONException { return Stocks.status(c); }
    @JavascriptInterface public String stocksGot() { return Stocks.got(c); }
    @JavascriptInterface public void stocksTaken(double n) throws JSONException { Stocks.taken(c, (long) n); }
    @JavascriptInterface public void stocksWhole() { Stocks.whole(c); }
    @JavascriptInterface public void stocksForget() { Stocks.forget(c); }
    @JavascriptInterface public void stocksConnect(String key, String secret) {
        if (main == null) return;
        new Thread(() -> {
            String how = Stocks.connect(c, key, secret);
            main.runOnUiThread(() -> main.say("stocks", how));
        }).start();
    }

    /** Whether Google Wallet is read too. The page keeps the choice; this is so that the listener knows it. */
    @JavascriptInterface public void wallet(boolean on) {
        if (prefs(c).getBoolean("wallet", false) == on) return;
        prefs(c).edit().putBoolean("wallet", on).commit();
        if (on) Listener.again();
    }

    private String version() {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "";
        }
    }

    private boolean has(int app) {
        try {
            c.getPackageManager().getPackageInfo(c.getString(app), 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    @JavascriptInterface public String status() throws JSONException {
        android.content.SharedPreferences p = prefs(c);
        SimpleDateFormat day = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
        JSONObject gap = p.contains("gapFrom") ? new JSONObject().put("from", day.format(new Date(p.getLong("gapFrom", 0)))).put("to", day.format(new Date(p.getLong("gapTo", 0)))) : null;
        return new JSONObject().put("access", Listener.reading(c)).put("deaf", Listener.allowed(c) && Listener.deaf(c)).putOpt("gap", gap).put("bank", has(R.string.bank_package)).put("wallet", has(R.string.wallet_package)).put("version", version()).put("hiding", Listener.hiding()).put("tell", c.getSystemService(NotificationManager.class).areNotificationsEnabled())
            .put("now", new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.ROOT).format(new Date())).toString();
    }

    @JavascriptInterface public void tell(String json) throws JSONException {
        JSONObject t = new JSONObject(json);
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel("payments", c.getString(R.string.channel), NotificationManager.IMPORTANCE_DEFAULT));
        // Only one says what is left today: an earlier amount beside it would be wrong. What it asked is still asked in the app.
        String id = t.getBoolean("tile") ? TODAY : t.getString("id"), body = t.getString("body");
        if (t.getBoolean("tile")) prefs(c).edit().putString(TODAY, t.getString("id")).apply();
        Notification.Builder b = new Notification.Builder(c, "payments").setSmallIcon(R.drawable.flower).setColor(0xff1d3e9e).setContentTitle(t.getString("title")).setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body)).setAutoCancel(true).setContentIntent(open(c, t.getString("open"))).setVisibility(Notification.VISIBILITY_PRIVATE);
        if (t.getBoolean("tile")) b.setLargeIcon(Widget.tile(c));
        JSONArray l = t.getJSONArray("actions");
        for (int i = 0; i < l.length(); i++) {
            String what = l.getJSONObject(i).getString("do");
            PendingIntent p = what.startsWith("open|") ? open(c, what.substring(5)) : PendingIntent.getBroadcast(c, 0,
                new Intent(c, Wake.class).setAction(Wake.TAP).setData(Uri.fromParts("do", what, null)).putExtra("do", what).putExtra("id", id), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            b.addAction(new Notification.Action.Builder(null, l.getJSONObject(i).getString("label"), p).build());
        }
        m.notify(id, 1, b.build());
    }

    @JavascriptInterface public void untell(String id) {
        c.getSystemService(NotificationManager.class).cancel(id.equals(prefs(c).getString(TODAY, "")) ? TODAY : id, 1);
    }

    static PendingIntent open(Context c, String where) {
        return PendingIntent.getActivity(c, 0, new Intent(c, Main.class).setData(Uri.fromParts("open", where, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @JavascriptInterface public void ask(String what) { if (main != null) main.runOnUiThread(() -> main.ask(what)); }
    @JavascriptInterface public void saveFile(String name, String text) { if (main != null) main.runOnUiThread(() -> main.saveFile(name, text)); }
    @JavascriptInterface public void openFile() { if (main != null) main.runOnUiThread(main::openFile); }

    @JavascriptInterface public boolean overwrite(String text) {
        String uri = prefs(c).getString("backup", null);
        return uri != null && write(c, Uri.parse(uri), text);
    }

    static boolean write(Context c, Uri to, String text) {
        try (OutputStream out = c.getContentResolver().openOutputStream(to, "wt")) {
            if (out == null) return false;
            out.write(text.getBytes(StandardCharsets.UTF_8));
            return true;
        } catch (IOException | RuntimeException e) { // moved, deleted, or no longer allowed
            return false;
        }
    }
}

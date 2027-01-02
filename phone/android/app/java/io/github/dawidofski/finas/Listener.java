package io.github.dawidofski.finas;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/** Android hands this every app's notifications. All but the bank's, and Google Wallet's if the owner switched that on, are dropped on the first line, unread and unstored. */
public final class Listener extends NotificationListenerService {
    private static volatile boolean connected;
    private static volatile Listener live;

    static boolean allowed(Context c) {
        if (connected) return true;
        String on = Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners");
        if (on != null) for (String one : on.split(":")) if (new ComponentName(c, Listener.class).equals(ComponentName.unflattenFromString(one))) return true;
        return false;
    }

    /** Allowed is not enough: Android may have stopped this service for memory and never started it again. Then nothing arrives. */
    static boolean deaf(Context c) {
        return !connected && Bridge.prefs(c).getBoolean("deaf", false);
    }

    static boolean reading(Context c) {
        return allowed(c) && !deaf(c);
    }

    private static boolean checking;

    /**
     * Makes sure this service runs. Android normally starts it again within a moment; when it has not, it will not. requestRebind alone
     * does nothing then, because Android still has it down as bound. Starting it from here completes the connection Android still holds;
     * if not, letting go first makes the request count. Main thread only.
     */
    static void nudge(Context any) {
        Context c = any.getApplicationContext();
        if (connected) heard(c, true);
        if (connected || checking || !allowed(c)) return;
        checking = true;
        Handler h = new Handler(Looper.getMainLooper());
        h.postDelayed(() -> {
            if (connected || !allowed(c)) {
                checking = false;
                return;
            }
            Bridge.prefs(c).edit().putBoolean("deaf", true).commit();
            ComponentName me = new ComponentName(c, Listener.class);
            ServiceConnection hold = new ServiceConnection() {
                @Override public void onServiceConnected(ComponentName n, IBinder b) { }
                @Override public void onServiceDisconnected(ComponentName n) { }
            };
            c.bindService(new Intent("android.service.notification.NotificationListenerService").setComponent(me), hold, Context.BIND_AUTO_CREATE);
            h.postDelayed(() -> {
                if (!connected && allowed(c)) {
                    if (Build.VERSION.SDK_INT >= 34) requestUnbind(me);
                    requestRebind(me);
                }
                h.postDelayed(() -> {
                    c.unbindService(hold);
                    checking = false;
                    if (!connected) {
                        Widget.all(c);
                        Engine.run(c, null);
                    }
                }, 4_000);
            }, 3_000);
        }, 4_000);
    }

    /** When it last surely listened: what was missed since is unknown. Written down now and then, whatever app the notification was of. */
    private static void heard(Context c, boolean now) {
        SharedPreferences p = Bridge.prefs(c);
        long t = System.currentTimeMillis();
        if (now || Math.abs(t - p.getLong("heard", 0)) > 600_000) p.edit().putLong("heard", t).apply();
    }

    /** After a restart, or when access has just been given: what is still in the shade is picked up too. */
    @Override public void onListenerConnected() {
        connected = true;
        live = this;
        SharedPreferences p = Bridge.prefs(this);
        if (p.getBoolean("deaf", false)) {
            long since = p.getLong("heard", 0);
            SharedPreferences.Editor e = p.edit().remove("deaf");
            if (since > 0) e.putLong("gapFrom", since).putLong("gapTo", System.currentTimeMillis());
            e.commit();
        }
        heard(this, true);
        shade();
        Wake.plan(this);
        look();
    }

    @Override public void onListenerDisconnected() {
        connected = false;
        live = null;
        look();
    }

    @Override public void onDestroy() {
        if (live == this) {
            connected = false;
            live = null;
        }
        super.onDestroy();
    }

    private void shade() {
        StatusBarNotification[] shown = getActiveNotifications();
        if (shown != null) for (StatusBarNotification s : shown) keep(s);
    }

    /** Google Wallet was just switched on: what it has in the shade is picked up as well. */
    static void again() {
        Listener l = live;
        try {
            if (l != null) l.shade();
        } catch (SecurityException e) { // access was taken away a moment ago
            live = null;
        }
    }

    /** Now, and once more: Android writes down that access was given or taken a moment after it acts on it. */
    private void look() {
        Context c = getApplicationContext();
        Engine.run(c, null);
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            Widget.all(c);
            Engine.run(c, null);
        }, 2_000);
    }

    @Override public void onNotificationPosted(StatusBarNotification s) {
        heard(this, false);
        if (keep(s)) Engine.run(this, null);
    }

    private boolean keep(StatusBarNotification s) {
        if (s == null) return false;
        boolean wallet = getString(R.string.wallet_package).equals(s.getPackageName()) && Bridge.prefs(this).getBoolean("wallet", false);
        if (!wallet && !getString(R.string.bank_package).equals(s.getPackageName())) return false;
        Notification n = s.getNotification();
        if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return false;
        Bundle e = n.extras;
        String title = text(e, Notification.EXTRA_TITLE);
        String text = text(e, Notification.EXTRA_BIG_TEXT);
        if (text.isEmpty()) text = text(e, Notification.EXTRA_TEXT);
        if (title.isEmpty() && text.isEmpty()) return false;
        return Store.of(this).add(s.getKey(), n.when, s.getPostTime(), title, text, wallet ? "wallet" : "ing");
    }

    /** What Android 15 and later put in place of a text that looks like a security code to them: "cuenta terminada en 1234" does. Empty before that. */
    @android.annotation.SuppressLint("DiscouragedApi")
    static String hiding() {
        android.content.res.Resources r = android.content.res.Resources.getSystem();
        int id = r.getIdentifier("redacted_notification_message", "string", "android");
        return id == 0 ? "" : r.getString(id);
    }

    static boolean hidden(String text) {
        return !text.isEmpty() && (text.equals(hiding()) || text.equals("Sensitive notification content hidden"));
    }

    private static String text(Bundle e, String key) {
        CharSequence c = e.getCharSequence(key);
        return c == null ? "" : c.toString().trim();
    }
}

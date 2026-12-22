package io.github.dawidofski.finas.companion;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.List;

/**
 * Opened from its icon, once set up, it shows nothing of its own: it hands anything new to the finance app and opens it.
 * Its own screen is for setting up, and for "What it has read" (hold the icon).
 */
public final class MainActivity extends Activity {
    /** The installed finance app is told by the address it was made from, which Chrome writes into it. */
    private static final String SITE = "dawidofski.github.io/finas";

    private LinearLayout page;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        ScrollView scroll = new ScrollView(this);
        page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        int pad = px(20);
        page.setPadding(pad, pad, pad, pad);
        scroll.addView(page);
        setContentView(scroll);
        if (saved == null) forward(getIntent());
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        forward(intent);
    }

    @Override protected void onResume() {
        super.onResume();
        if (!isFinishing()) show();
    }

    private void forward(Intent intent) {
        if (!Intent.ACTION_MAIN.equals(intent.getAction()) || !allowed()) return;
        ComponentName finance = finance();
        if (finance == null) return;
        long newest = Store.of(this).newest();
        if (newest > prefs().getLong("sent", 0) ? send(finance, newest) : open(finance)) finish();
    }

    private boolean send(ComponentName finance, long newest) {
        Intent share = shareIntent().setComponent(finance);
        if (!start(share)) return false;
        prefs().edit().putLong("sent", newest).apply();
        return true;
    }

    private Intent shareIntent() {
        Intent share = new Intent(Intent.ACTION_SEND).setType("text/csv").putExtra(Intent.EXTRA_STREAM, NoticeFile.ADDRESS);
        share.setClipData(ClipData.newRawUri("", NoticeFile.ADDRESS));
        return share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    private boolean open(ComponentName finance) {
        Intent i = getPackageManager().getLaunchIntentForPackage(finance.getPackageName());
        return i != null && start(i);
    }

    private boolean start(Intent i) {
        try {
            startActivity(i);
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** The screen of the installed finance app that takes a shared file, or null when it is not installed (or too old to take one). */
    private ComponentName finance() {
        PackageManager pm = getPackageManager();
        for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_SEND).setType("text/csv"), 0)) {
            try {
                Bundle meta = pm.getApplicationInfo(r.activityInfo.packageName, PackageManager.GET_META_DATA).metaData;
                if (meta == null) continue;
                for (String key : meta.keySet()) {
                    String value = meta.getString(key);
                    if (value != null && value.contains(SITE)) return new ComponentName(r.activityInfo.packageName, r.activityInfo.name);
                }
            } catch (PackageManager.NameNotFoundException e) {
                // It was removed a moment ago.
            }
        }
        return null;
    }

    private boolean allowed() {
        ComponentName me = new ComponentName(this, NoticeListener.class);
        if (Build.VERSION.SDK_INT >= 27) return getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(me);
        String on = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        return on != null && on.contains(me.flattenToString());
    }

    private boolean bankInstalled() {
        try {
            getPackageManager().getPackageInfo(getString(R.string.bank_package), 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private void show() {
        page.removeAllViews();
        boolean allowed = allowed();
        ComponentName finance = finance();
        text(getString(R.string.app_name), 26);
        text("Reads only the notifications of the ING app, keeps them on this phone for 45 days, and hands them to Finance. It has no internet access.", 15);

        if (!allowed) {
            text("1. Let it read notifications", 19);
            text("Turn on \"" + getString(R.string.app_name) + "\" on the next screen.", 15);
            button("Allow access", v -> openAccess());
            text("If Android refuses: tap App info below, then the three dots at the top right, then \"Allow restricted settings\". Come back and tap Allow access again.", 15);
            button("App info", v -> start(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null))));
        } else {
            text("\u2713 It can read notifications", 17);
        }
        text(bankInstalled() ? "\u2713 The ING app is on this phone" : "The ING app was not found on this phone.", 17);
        if (finance != null) {
            text("\u2713 Finance is installed", 17);
        } else {
            text("Finance was not found", 19);
            text("Open the finance app's web page in Chrome, tap the three dots, then \"Add to Home screen\" and \"Install\". If it is already there, Chrome can take a day or two to update it.", 15);
        }
        if (allowed && finance != null) {
            text("All set. From now on, open Finance with this app's icon: new payments go in by themselves.", 15);
            button("Open Finance", v -> open(finance));
        }

        List<Store.Notice> all = Store.of(this).all();
        text("What it has read (" + all.size() + ")", 19);
        if (all.isEmpty()) {
            text("Nothing yet. The next ING notification will show up here.", 15);
            return;
        }
        if (finance != null) button("Send all to Finance again", v -> send(finance, Store.of(this).newest()));
        else button("Send to another app", v -> start(Intent.createChooser(shareIntent(), null)));
        for (int i = all.size() - 1; i >= 0 && i >= all.size() - 50; i--) {
            Store.Notice n = all.get(i);
            text(n.at + "\n" + (n.title.isEmpty() ? "" : n.title + "\n") + n.text, 15).setTextIsSelectable(true);
        }
        button("Delete all of these", v -> new AlertDialog.Builder(this)
                .setMessage("Delete all " + all.size() + " from this app? What Finance already has stays there.")
                .setPositiveButton("Delete", (d, w) -> { Store.of(this).clear(); show(); })
                .setNegativeButton("Keep", null).show());
    }

    private void openAccess() {
        if (Build.VERSION.SDK_INT >= 30) {
            Intent one = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                    .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(this, NoticeListener.class).flattenToString());
            if (start(one)) return;
        }
        start(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
    }

    private SharedPreferences prefs() { return getSharedPreferences("app", MODE_PRIVATE); }
    private int px(int dp) { return Math.round(dp * getResources().getDisplayMetrics().density); }

    private TextView text(String s, int size) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(size);
        t.setPadding(0, px(size > 16 ? 14 : 6), 0, px(2));
        page.addView(t);
        return t;
    }

    private void button(String label, View.OnClickListener tap) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setMinHeight(px(52));
        b.setOnClickListener(tap);
        page.addView(b, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
    }
}

package io.github.dawidofski.finas;

import android.Manifest;
import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.WebView;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** The window the page is shown in, and the things only a window can ask Android for. */
public final class Main extends Activity {
    /** The one on screen, or null. Main thread only. */
    static Main shown;
    private static final int SAVE = 1, OPEN = 2;
    private static String toSave;
    private WebView page;

    @Override protected void onCreate(Bundle was) {
        super.onCreate(was);
        page = Web.make(this, new Bridge(this, this, null), this::recreate);
        page.setBackgroundColor(getColor(R.color.wall));
        setContentView(page);
        String where = was == null ? place(getIntent()) : was.getString("where", "home");
        page.loadUrl(Web.HOME + "#" + where);
    }

    private static String place(Intent i) {
        return i.getData() == null ? "home" : i.getData().getSchemeSpecificPart();
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (i.getData() != null) page.evaluateJavascript("location.hash=" + JSONObject.quote(place(i)), null);
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        String url = page.getUrl();
        int at = url == null ? -1 : url.indexOf('#');
        out.putString("where", at < 0 ? "home" : url.substring(at + 1));
    }

    @Override protected void onStart() {
        super.onStart();
        shown = this;
        Listener.nudge(this);
        Wake.plan(this);
        Stocks.plan(this);
        say("status", "");
    }

    @Override protected void onStop() {
        if (shown == this) shown = null;
        super.onStop();
    }

    @Override protected void onDestroy() {
        page.destroy();
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (page.canGoBack()) page.goBack(); else super.onBackPressed();
    }

    void say(String what, String data) {
        page.evaluateJavascript("window.onPhone&&onPhone(" + JSONObject.quote(what) + "," + JSONObject.quote(data) + ")", null);
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] given) {
        say("status", "");
    }

    void ask(String what) {
        Uri me = Uri.fromParts("package", getPackageName(), null);
        Intent notify = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        if (what.equals("access")) {
            Intent list = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            if (Build.VERSION.SDK_INT < 30 || !go(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(this, Listener.class).flattenToString()))) go(list);
        } else if (what.equals("info")) {
            go(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me));
        } else if (what.equals("update")) {
            // The browser fetches it: this app connects to nothing but Trading 212. Android then installs it over this one and keeps the data.
            if (!go(new Intent(Intent.ACTION_VIEW, Uri.parse(getString(R.string.update_url))))) say("nobrowser", "");
        } else if (what.equals("assistant")) {
            if (Build.VERSION.SDK_INT < 30 || !go(new Intent(Settings.ACTION_NOTIFICATION_ASSISTANT_SETTINGS))) go(new Intent("android.settings.NOTIFICATION_SETTINGS"));
        } else if (what.equals("notify")) {
            if (Build.VERSION.SDK_INT < 33) return;
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED && getSystemService(android.app.NotificationManager.class).areNotificationsEnabled()) return;
            // Android asks a person twice at most; after that only the settings can change it.
            int asked = Bridge.prefs(this).getInt("asked", 0);
            Bridge.prefs(this).edit().putInt("asked", asked + 1).apply();
            if (asked < 2) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 0); else go(notify);
        } else if (what.equals("widget")) {
            AppWidgetManager m = getSystemService(AppWidgetManager.class);
            if (!m.isRequestPinAppWidgetSupported() || !m.requestPinAppWidget(new ComponentName(this, Widget.Wide.class), null, null)) say("nowidget", "");
        }
    }

    private boolean go(Intent i) {
        try {
            startActivity(i);
            return true;
        } catch (ActivityNotFoundException | SecurityException e) {
            return false;
        }
    }

    void saveFile(String name, String text) {
        toSave = text;
        pick(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, name), SAVE);
    }

    void openFile() {
        pick(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*"), OPEN);
    }

    private void pick(Intent i, int code) {
        try {
            startActivityForResult(i.addCategory(Intent.CATEGORY_OPENABLE), code);
        } catch (ActivityNotFoundException e) {
            say("failed", "This phone has no app to choose a file with.");
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        String text = toSave;
        if (code == SAVE) toSave = null;
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        Uri file = data.getData();
        if (code == SAVE) {
            if (text == null || !Bridge.write(this, file, text)) {
                say("failed", "The backup could not be written there. Try another place.");
                return;
            }
            try {
                getContentResolver().takePersistableUriPermission(file, Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                Bridge.prefs(this).edit().putString("backup", file.toString()).apply();
                say("saved", "");
            } catch (SecurityException e) { // some cloud folders allow it once only
                Bridge.prefs(this).edit().remove("backup").apply();
                say("once", "");
            }
            return;
        }
        try (InputStream in = getContentResolver().openInputStream(file)) {
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] part = new byte[65536];
            for (int n; in != null && (n = in.read(part)) > 0; ) {
                all.write(part, 0, n);
                if (all.size() > 60_000_000) throw new IOException();
            }
            say("file", new String(all.toByteArray(), StandardCharsets.UTF_8));
        } catch (IOException | RuntimeException e) {
            say("failed", "This file could not be opened.");
        }
    }
}

package io.github.dawidofski.finas;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import java.util.ArrayList;
import java.util.List;

/** Runs the page without showing it, so that a payment is read by the same code whether the app is open or not. Main thread only. */
final class Engine {
    private static final Handler UI = new Handler(Looper.getMainLooper());
    private static final List<Runnable> waiting = new ArrayList<>();
    private static WebView page;
    private static boolean again;

    static void run(Context any, Runnable then) {
        Context c = any.getApplicationContext();
        UI.post(() -> {
            if (then != null) waiting.add(then);
            if (Main.shown != null) {
                Main.shown.say("new", "");
                finish();
            } else if (page != null) {
                again = true;
            } else {
                start(c);
            }
        });
    }

    private static void start(Context c) {
        again = false;
        WebView[] mine = new WebView[1];
        // Whatever goes wrong, it ends: nothing is lost, because a notification stays marked as new until the page has saved it.
        Runnable end = () -> stop(c, mine[0]);
        mine[0] = page = Web.make(c, new Bridge(c, null, () -> UI.post(end)), end);
        page.loadUrl(Web.HOME + "?quiet");
        UI.postDelayed(end, 60_000);
    }

    private static void stop(Context c, WebView which) {
        if (which == null || which != page) return;
        page.destroy();
        page = null;
        if (again) start(c); else finish();
    }

    private static void finish() {
        for (Runnable r : waiting) r.run();
        waiting.clear();
    }
}

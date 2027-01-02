package io.github.dawidofski.finas;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import java.util.Calendar;

/** A tap on a notification's button, a new day, nine in the morning, late in the evening, and the phone starting up. */
public final class Wake extends BroadcastReceiver {
    static final String TAP = "tap", DAY = "day", MORNING = "morning", EVENING = "evening";

    @Override public void onReceive(Context c, Intent i) {
        String what = i.getAction();
        if (TAP.equals(what)) {
            Store.of(c).tap(i.getStringExtra("do"));
            c.getSystemService(NotificationManager.class).cancel(i.getStringExtra("id"), 1);
        }
        plan(c);
        Stocks.plan(c);
        if (EVENING.equals(what)) return; // for the last day of a month, whose end the total has to be close to
        Widget.all(c);
        if (DAY.equals(what) && !Share.any(c)) return; // our own widget looks the day up itself; another app's needs new totals
        Listener.nudge(c);
        PendingResult result = goAsync();
        boolean[] over = {false};
        Runnable end = () -> {
            if (!over[0]) {
                over[0] = true;
                result.finish();
            }
        };
        Engine.run(c, end);
        new Handler(Looper.getMainLooper()).postDelayed(end, 9_000); // Android allows a receiver ten seconds
    }

    /** None of them wakes the phone: a widget nobody looks at may wait. */
    static void plan(Context c) {
        Watch.plan(c);
        at(c, DAY, 0, 0, 5);
        at(c, MORNING, 9, 0, 0);
        at(c, EVENING, 22, 5, 0);
    }

    private static void at(Context c, String what, int h, int m, int s) {
        Calendar t = Calendar.getInstance();
        t.set(Calendar.HOUR_OF_DAY, h);
        t.set(Calendar.MINUTE, m);
        t.set(Calendar.SECOND, s);
        if (t.getTimeInMillis() <= System.currentTimeMillis()) t.add(Calendar.DAY_OF_MONTH, 1);
        PendingIntent p = PendingIntent.getBroadcast(c, 0, new Intent(c, Wake.class).setAction(what), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        c.getSystemService(AlarmManager.class).setWindow(AlarmManager.RTC, t.getTimeInMillis(), 10 * 60_000, p);
    }
}

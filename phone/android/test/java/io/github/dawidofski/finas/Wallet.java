package io.github.dawidofski.finas;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Stands in for Google Wallet in the emulator: posts the notification it is told to. */
public final class Wallet extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel("p", "Purchases", NotificationManager.IMPORTANCE_LOW));
        m.notify(i.getStringExtra("title"), 1, new Notification.Builder(c, "p").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(i.getStringExtra("title")).setContentText(i.getStringExtra("text")).build());
    }
}

package io.github.dawidofski.finas.companion;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/** Android hands this every app's notifications. All but the bank's are dropped on the first line, unread and unstored. */
public final class NoticeListener extends NotificationListenerService {
    /** After a restart, or when access has just been given: what is still in the shade is picked up too. */
    @Override public void onListenerConnected() {
        StatusBarNotification[] shown = getActiveNotifications();
        if (shown != null) for (StatusBarNotification s : shown) onNotificationPosted(s);
    }

    @Override public void onNotificationPosted(StatusBarNotification s) {
        if (s == null || !getString(R.string.bank_package).equals(s.getPackageName())) return;
        Notification n = s.getNotification();
        if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        Bundle e = n.extras;
        String title = text(e, Notification.EXTRA_TITLE);
        String text = text(e, Notification.EXTRA_BIG_TEXT);
        if (text.isEmpty()) text = text(e, Notification.EXTRA_TEXT);
        if (title.isEmpty() && text.isEmpty()) return;
        Store.of(this).add(s.getKey(), n.when, s.getPostTime(), title, text);
    }

    private static String text(Bundle e, String key) {
        CharSequence c = e.getCharSequence(key);
        return c == null ? "" : c.toString().trim();
    }
}

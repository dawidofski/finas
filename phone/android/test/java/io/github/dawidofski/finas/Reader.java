package io.github.dawidofski.finas;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.util.Log;

/** Stands in for another app that wants the totals. It answers with what it was given, and logs when it is told of a change. */
public final class Reader extends BroadcastReceiver {
    static final Uri FROM = Uri.parse("content://io.github.dawidofski.finas.share/summary");

    @Override public void onReceive(Context c, Intent i) {
        try (Cursor q = c.getContentResolver().query(FROM, null, null, null, null)) {
            setResultData(q == null || !q.moveToFirst() ? "nothing" : q.getString(0) + "~" + q.getString(1) + "~");
        }
        if (i.hasExtra("watch")) c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(1, new ComponentName(c, Told.class))
            .addTriggerContentUri(new JobInfo.TriggerContentUri(FROM, 0)).setTriggerContentMaxDelay(2_000).build());
    }

    public static final class Told extends JobService {
        @Override public boolean onStartJob(JobParameters p) {
            Log.i("reader", "told of a change");
            return false;
        }

        @Override public boolean onStopJob(JobParameters p) {
            return false;
        }
    }
}

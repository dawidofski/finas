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
        Uri from = i.hasExtra("path") ? Uri.parse("content://io.github.dawidofski.finas.share/" + i.getStringExtra("path")) : FROM;
        try (Cursor q = c.getContentResolver().query(from, null, null, null, null)) {
            StringBuilder all = new StringBuilder(q == null || q.getCount() == 0 ? "nothing" : "");
            while (q != null && q.moveToNext()) all.append(q.getString(0)).append('~').append(q.getString(1)).append('~').append(q.getLong(2)).append('~');
            setResultData(all.toString());
        }
        if (i.hasExtra("changes")) c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(2, new ComponentName(c, Told.class))
            .addTriggerContentUri(new JobInfo.TriggerContentUri(from.buildUpon().clearQuery().build(), 0)).setTriggerContentMaxDelay(2_000).build());
        if (i.hasExtra("watch")) c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(1, new ComponentName(c, Told.class))
            .addTriggerContentUri(new JobInfo.TriggerContentUri(FROM, 0)).setTriggerContentMaxDelay(2_000).build());
    }

    public static final class Told extends JobService {
        @Override public boolean onStartJob(JobParameters p) {
            Log.i("reader", p.getJobId() == 1 ? "told of a change" : "told of a payment");
            return false;
        }

        @Override public boolean onStopJob(JobParameters p) {
            return false;
        }
    }
}

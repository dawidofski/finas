package io.github.dawidofski.finas;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;

/** Every half hour: does the listener still run? A notification still in the shade is then picked up, so little is missed when it did not. */
public final class Watch extends JobService {
    private static final int JOB = 77;

    static void plan(Context c) {
        JobScheduler s = c.getSystemService(JobScheduler.class);
        if (s.getPendingJob(JOB) == null) s.schedule(new JobInfo.Builder(JOB, new ComponentName(c, Watch.class)).setPeriodic(30 * 60_000).setPersisted(true).build());
    }

    @Override public boolean onStartJob(JobParameters p) {
        Listener.nudge(this);
        new Handler(Looper.getMainLooper()).postDelayed(() -> jobFinished(p, false), 15_000);
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) {
        return false;
    }
}

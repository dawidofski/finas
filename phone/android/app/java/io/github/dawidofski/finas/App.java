package io.github.dawidofski.finas;

import android.app.Application;
import android.app.WallpaperManager;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

public final class App extends Application {
    @Override public void onCreate() {
        super.onCreate();
        // Another wallpaper may need the other colour of text.
        if (Build.VERSION.SDK_INT >= 27) getSystemService(WallpaperManager.class).addOnColorsChangedListener((colors, which) -> Widget.all(this), new Handler(Looper.getMainLooper()));
    }

    @Override public void onConfigurationChanged(Configuration now) {
        super.onConfigurationChanged(now);
        Widget.all(this); // light or dark, which can dim the wallpaper
    }
}

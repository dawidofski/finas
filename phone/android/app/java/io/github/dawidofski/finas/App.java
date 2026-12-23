package io.github.dawidofski.finas;

import android.app.Application;
import android.content.res.Configuration;

public final class App extends Application {
    @Override public void onConfigurationChanged(Configuration now) {
        super.onConfigurationChanged(now);
        Widget.all(this); // light or dark
    }
}

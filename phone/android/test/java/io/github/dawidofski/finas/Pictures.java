package io.github.dawidofski.finas;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.os.Bundle;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Draws every widget in every state into one picture, to look at. The amounts are invented. */
public final class Pictures extends Instrumentation {
    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        start();
    }

    @Override public void onStart() {
        Context c = getTargetContext();
        Widget.Today[] all = {day(2, 2500, 0), day(2, 2500, 1430), day(5, 4500, 1800), day(2, 2500, 2290), day(2, 2500, 125640), day(2, 2500, 1430), day(2, 2500, 0), day(2, 2500, 0)};
        all[5].hide = true;
        all[6].access = false;
        all[6].lastRead = System.currentTimeMillis() - 2 * 86400000L;
        all[7].set = false;
        float px = c.getResources().getDisplayMetrics().density;
        Bitmap sheet = Bitmap.createBitmap((int) (1080 * px), (int) (all.length * 172 * px), Bitmap.Config.ARGB_8888);
        Canvas g = new Canvas(sheet);
        int[] walls = {0xfff1ede4, 0xff14202c, 0xffa9c6d8, 0xff6f7f58, 0xffffffff, 0xff8a5a44, 0xffe8c9c0, 0xff3d5f9a};
        android.graphics.Paint p = new android.graphics.Paint();
        for (int i = 0; i < all.length; i++) {
            p.setColor(walls[i]);
            g.drawRect(0, i * 172 * px, sheet.getWidth(), (i + 1) * 172 * px, p);
            p.setColor(i % 2 == 0 ? 0x30000000 : 0x40ffffff); // a busy photo
            for (int x = 0; i > 1 && x < 1080; x += 46) g.drawCircle(x * px, (i * 172 + x * 7 % 172) * px, 15 * px, p);
            float y = (i * 172 + 10) * px, x = 10 * px;
            for (int kind = 0; kind < 3; kind++) {
                int w = kind == Widget.SMALL ? 152 : 330, h = kind == Widget.ROW ? 64 : 152;
                g.drawBitmap(Widget.draw(c, all[i], kind, w, h, i % 2 == 1), x, y, null);
                x += (w + 12) * px;
            }
            g.drawBitmap(Widget.draw(c, all[i], Widget.SMALL, 100, 100, i % 2 == 1), x, y, null);
        }
        try (FileOutputStream out = new FileOutputStream(new File(c.getFilesDir(), "widgets.png"))) {
            sheet.compress(Bitmap.CompressFormat.PNG, 100, out);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        reach(c);
        finish(Activity.RESULT_OK, new Bundle());
    }

    /** What Android does with a connection of this app: to another host, to one without encryption, and to the one it may talk to. No key goes with it. */
    private static void reach(Context c) {
        String[][] all = {{"other", "https://example.com/"}, {"plain", "http://example.com/"}, {"there", "https://live.trading212.com/"}};
        StringBuilder said = new StringBuilder();
        for (String[] one : all) {
            said.append(one[0]).append(' ');
            try {
                HttpURLConnection u = (HttpURLConnection) new URL(one[1]).openConnection();
                u.setConnectTimeout(10_000);
                u.setReadTimeout(10_000);
                u.setInstanceFollowRedirects(false);
                said.append(u.getResponseCode());
                u.disconnect();
            } catch (IOException e) {
                said.append(e.getClass().getSimpleName()).append(' ').append(e.getMessage());
            }
            said.append('\n');
        }
        try (FileOutputStream out = new FileOutputStream(new File(c.getFilesDir(), "net.txt"))) {
            out.write(said.toString().getBytes(StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Widget.Today day(int at, long goal, long spent) {
        Widget.Today t = new Widget.Today();
        t.set = t.access = true;
        t.at = at;
        t.weekend = at > 4;
        t.name = "Saturday";
        t.goal = goal;
        t.spent = spent;
        for (int i = 0; i < 7; i++) t.goals[i] = i > 4 ? 4500 : 2500;
        t.days[0] = 900;
        t.days[1] = 3100;
        t.days[at] = spent;
        for (int i = 0; i < 7; i++) t.week += t.goals[i] - t.days[i];
        return t;
    }
}

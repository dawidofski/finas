package io.github.dawidofski.finas;

import android.app.PendingIntent;
import android.app.WallpaperColors;
import android.app.WallpaperManager;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.text.DateFormat;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The home-screen widgets. They are drawn from the numbers the page left last; the day itself is looked up here, so a new day starts fresh. */
abstract class Widget extends AppWidgetProvider {
    public static final class Wide extends Widget { }
    public static final class Small extends Widget { }
    public static final class Row extends Widget { }
    static final int WIDE = 0, SMALL = 1, ROW = 2;

    /** Today, as the widget says it. */
    static final class Today {
        boolean set, access, hide, weekend;
        long goal, spent, lastRead, week;
        long[] goals = new long[7], days = new long[7];
        int at; // Monday is 0
        String name = "";

        long left() { return goal - spent; }
        float part() { return goal <= 0 ? 0 : Math.max(0, Math.min(1, left() / (float) goal)); }
        String amount() { return hide ? "•••" : euro(Math.abs(left())); }
        String under() { return left() >= 0 ? "left today" : "over today"; }
        String since() { return lastRead == 0 ? "Payments are not being read" : "No payments read since " + new SimpleDateFormat(System.currentTimeMillis() - lastRead < 6L * 86400000 ? "EEEE" : "d MMMM", Locale.ENGLISH).format(new Date(lastRead)); }
        String said() { return !set ? "Finance. Tap to set it up" : !access ? since() + ". Tap to switch reading back on" : (hide ? "Amounts hidden" : euro(Math.abs(left())) + " " + under()); }
    }

    static String euro(long cents) {
        DecimalFormatSymbols s = new DecimalFormatSymbols(Locale.ROOT);
        s.setDecimalSeparator(',');
        s.setGroupingSeparator('.');
        return new DecimalFormat("#,##0.00", s).format(cents / 100.0) + "\u00a0€";
    }

    static Today today(Context c) {
        Today t = new Today();
        t.access = Listener.reading(c);
        t.lastRead = Store.of(c).newest();
        Calendar now = Calendar.getInstance();
        t.at = (now.get(Calendar.DAY_OF_WEEK) + 5) % 7;
        t.weekend = t.at > 4;
        t.name = new SimpleDateFormat("EEEE", Locale.ENGLISH).format(now.getTime());
        try {
            JSONObject j = new JSONObject(Bridge.prefs(c).getString("widget", "{}"));
            t.set = j.optBoolean("set");
            t.hide = j.optBoolean("hide");
            JSONArray l = j.optJSONArray("days");
            DateFormat iso = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
            now.add(Calendar.DAY_OF_MONTH, -t.at);
            for (int i = 0; i < 7; i++) {
                t.goals[i] = j.optLong(i > 4 ? "we" : "wd");
                String d = iso.format(now.getTime());
                for (int k = 0; l != null && k < l.length(); k++) if (l.getJSONObject(k).getString("d").equals(d)) t.days[i] = l.getJSONObject(k).getLong("spent");
                t.week += t.goals[i] - t.days[i];
                now.add(Calendar.DAY_OF_MONTH, 1);
            }
            t.goal = t.goals[t.at];
            t.spent = t.days[t.at];
        } catch (JSONException e) {
            t.set = false;
        }
        return t;
    }

    static void all(Context c) {
        AppWidgetManager m = c.getSystemService(AppWidgetManager.class);
        if (m == null) return;
        Class<?>[] kinds = {Wide.class, Small.class, Row.class};
        for (int k = 0; k < 3; k++) for (int id : m.getAppWidgetIds(new ComponentName(c, kinds[k]))) show(c, m, id, k);
    }

    private int kind() { return this instanceof Wide ? WIDE : this instanceof Small ? SMALL : ROW; }

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) show(c, m, id, kind());
        Wake.plan(c);
    }

    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle size) {
        show(c, m, id, kind());
    }

    private static void show(Context c, AppWidgetManager m, int id, int kind) {
        Bundle o = m.getAppWidgetOptions(id);
        int w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        if (w < 40 || h < 30) {
            w = kind == SMALL ? 152 : 320;
            h = kind == ROW ? 64 : kind == WIDE ? 130 : 152;
        }
        Today t = today(c);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.setImageViewBitmap(R.id.picture, draw(c, t, kind, Math.min(w, 700), Math.min(h, 500), !darkText(c)));
        v.setContentDescription(R.id.picture, t.said());
        PendingIntent open = Bridge.open(c, t.set && !t.access ? "sources" : "home");
        v.setOnClickPendingIntent(R.id.picture, open);
        boolean cash = kind == ROW && t.set && t.access;
        v.setViewVisibility(R.id.cash, cash ? View.VISIBLE : View.GONE);
        v.setOnClickPendingIntent(R.id.cash, Bridge.open(c, "cash"));
        m.updateAppWidget(id, v);
    }

    static boolean dark(Context c) {
        return (c.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    /** The widgets have no background, so what is behind them decides: dark text on a light wallpaper, light text on any other. */
    private static boolean darkText(Context c) {
        if (Build.VERSION.SDK_INT < 31) return false;
        WallpaperColors w = c.getSystemService(WallpaperManager.class).getWallpaperColors(WallpaperManager.FLAG_SYSTEM);
        return w != null && (w.getColorHints() & WallpaperColors.HINT_SUPPORTS_DARK_TEXT) != 0;
    }

    /** The colours of phone/src/style.css. */
    private static final class Colors {
        final int glaze, ink, cobalt, yolk, leaf, clay, clay2;

        Colors(boolean dark) {
            glaze = dark ? 0xff1a2749 : 0xffffffff;
            ink = dark ? 0xffeef2fb : 0xff14213d;
            cobalt = dark ? 0xff8fabff : 0xff1d3e9e;
            yolk = dark ? 0xfff6bf45 : 0xfff2b021;
            leaf = dark ? 0xff6cc39c : 0xff2c7a5a;
            clay = dark ? 0xffc97e5e : 0xffb9694a;
            clay2 = dark ? 0xffe2a587 : 0xff9a5238;
        }
    }

    private static Typeface number, plain, bold;

    private static void fonts(Context c) {
        if (number != null) return;
        plain = Typeface.createFromAsset(c.getAssets(), "fonts/asap-400.ttf");
        bold = Typeface.createFromAsset(c.getAssets(), "fonts/asap-700.ttf");
        number = Typeface.createFromAsset(c.getAssets(), "fonts/sansita-700.ttf");
    }

    /** One picture of w by h dp, see-through but for what is written and drawn. The layout is that of a 320 by 126, 152 by 152 or 320 by 64 widget, made larger or smaller to fit. */
    static Bitmap draw(Context c, Today t, int kind, int w, int h, boolean light) {
        fonts(c);
        float px = c.getResources().getDisplayMetrics().density, ww = kind == SMALL ? 152 : 320, hh = kind == WIDE ? 126 : kind == SMALL ? 152 : 64;
        float k = Math.min(w / ww, h / hh);
        Bitmap out = Bitmap.createBitmap(Math.round(w * px), Math.round(h * px), Bitmap.Config.ARGB_8888);
        Canvas g = new Canvas(out);
        g.scale(px, px);
        Colors on = new Colors(light);
        int soft = light ? 0xffdfe6f5 : 0xff2b3958, track = light ? 0x73ffffff : 0x4d14213d; // stronger than on a card: a wallpaper can be any colour
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        g.scale(k, k);
        float W = w / k, H = h / k; // at least ww by hh; what is over goes between the parts
        if (!t.set || !t.access) {
            String a = t.set ? t.since() : "Finance", b = t.set ? "Tap to switch reading back on" : "Tap to set it up";
            if (kind == ROW) {
                text(g, a, 16, H / 2 - 3, W - 32, 15, bold, on.ink);
                text(g, b, 16, H / 2 + 15, W - 32, 14, plain, soft);
            } else {
                float y = lines(g, a, 16, 32, W - 32, 17, bold, on.ink);
                lines(g, b, 16, Math.max(y + 8, kind == WIDE ? y + 8 : H - 34), W - 32, 14, plain, on.ink);
            }
        } else if (kind == ROW) {
            tile(g, 16, H / 2 - 20, 40, t.weekend, t.part(), on);
            float x = 70, used = text(g, t.amount(), x, H / 2 + 8, W - 70 - 160, 24, number, on.ink);
            text(g, t.hide ? "tap to show" : t.under(), x + used + 6, H / 2 + 8, W - 108 - x - used, 16, plain, on.ink);
            text(g, "Add cash", W - 88, H / 2 + 7, 76, 16, bold, on.ink);
        } else if (kind == SMALL) {
            tile(g, 14, 14, 54, t.weekend, t.part(), on);
            String corner = t.hide ? "Hidden" : t.weekend ? t.name : "";
            Paint q = pen(plain, 14, soft);
            g.drawText(corner, W - 14 - q.measureText(corner), 27, q);
            text(g, t.amount(), 14, H - 38, W - 28, 32, number, on.ink);
            text(g, t.hide ? "tap to show" : t.under(), 14, H - 19, W - 28, 15, plain, on.ink);
        } else {
            float mid = H / 2;
            text(g, t.amount(), 16, mid - 13, W - 184, 36, number, on.ink);
            text(g, t.hide ? "tap to show" : t.under(), 16, mid + 9, W - 184, 16, plain, on.ink);
            if (!t.hide) text(g, euro(Math.abs(t.week)) + (t.week >= 0 ? " this week" : " over this week"), 16, mid + 41, W - 184, 14, plain, soft);
            float left = W - 156, foot = mid + 17, tall = 56, most = 1;
            for (int i = 0; i < 7; i++) most = Math.max(most, Math.max(t.goals[i], t.days[i]));
            for (int i = 0; i < 7; i++) {
                float x = left + i * 20;
                p.setColor(track);
                g.drawRect(x, foot - tall * t.goals[i] / most, x + 17, foot, p);
                p.setColor(i == t.at ? on.yolk : t.days[i] > t.goals[i] ? on.clay : i > 4 ? on.leaf : on.cobalt);
                if (!t.hide) g.drawRect(x, foot - tall * t.days[i] / most, x + 17, foot, p);
                Paint q = pen(i == t.at ? bold : plain, 13, i == t.at ? on.ink : soft);
                q.setTextAlign(Paint.Align.CENTER);
                g.drawText("MTWTFSS".substring(i, i + 1), x + 8.5f, foot + 17, q);
            }
        }
        return out;
    }

    private static Paint pen(Typeface f, float size, int color) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        p.setTypeface(f);
        p.setTextSize(size);
        p.setColor(color);
        p.setShadowLayer(size / 6, 0, 0, Color.luminance(color) > 0.5f ? 0xb3000000 : 0xb3ffffff); // keeps it readable on a busy photo
        return p;
    }

    /** Writes on one line, smaller if it would not fit. Returns how wide it came out. */
    private static float text(Canvas g, String s, float x, float y, float room, float size, Typeface f, int color) {
        Paint p = pen(f, size, color);
        float w = p.measureText(s);
        if (w > room && room > 0) {
            p.setTextSize(size * room / w);
            w = room;
        }
        g.drawText(s, x, y, p);
        return w;
    }

    /** Writes over as many lines as it takes. Returns the height of the line after the last. */
    private static float lines(Canvas g, String s, float x, float y, float room, float size, Typeface f, int color) {
        Paint p = pen(f, size, color);
        String line = "";
        for (String word : s.split(" ")) {
            if (!line.isEmpty() && p.measureText(line + " " + word) > room) {
                g.drawText(line, x, y, p);
                y += size * 1.25f;
                line = "";
            }
            line = line.isEmpty() ? word : line + " " + word;
        }
        g.drawText(line, x, y, p);
        return y + size * 1.25f;
    }

    /** Today's tile on its own, for a notification. */
    static Bitmap tile(Context c) {
        Bitmap b = Bitmap.createBitmap(180, 180, Bitmap.Config.ARGB_8888);
        Today t = today(c);
        tile(new Canvas(b), 0, 0, 180, t.weekend, t.part(), new Colors(dark(c)));
        return b;
    }

    /** The same tile as phone/src/tile.tsx: worn down from the top as the goal is used up. */
    private static void tile(Canvas g, float x, float y, float size, boolean weekend, float left, Colors on) {
        g.save();
        g.translate(x, y);
        g.scale(size / 60, size / 60);
        g.clipRect(0, 0, 60, 60);
        art(g, weekend, on.clay2, on.clay2, on.clay, 140);
        if (left > 0) {
            g.clipRect(0, 60 * (1 - left), 60, 60);
            art(g, weekend, weekend ? on.leaf : on.cobalt, on.yolk, on.glaze, 255);
        }
        g.restore();
    }

    private static void art(Canvas g, boolean weekend, int ink, int middle, int ground, int alpha) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG), under = new Paint();
        under.setColor(ground);
        g.drawRect(0, 0, 60, 60, under);
        under.setAntiAlias(true);
        for (int i = 0; i < 4; i++) {
            float x = i % 2 * 60, y = i / 2 * 60;
            p.setColor(ink);
            p.setAlpha(alpha);
            if (weekend) {
                Path corner = new Path();
                corner.moveTo(x, y);
                corner.lineTo(x, y == 0 ? 24 : 36);
                corner.lineTo(x == 0 ? 24 : 36, y);
                corner.close();
                g.drawPath(corner, p);
            } else {
                g.drawCircle(x, y, 20, p);
                g.drawCircle(x, y, 12.5f, under);
                p.setColor(middle);
                p.setAlpha(alpha);
                g.drawCircle(x, y, 6, p);
            }
        }
        if (weekend) {
            float[] star = {30, 9, 36, 24, 51, 30, 36, 36, 30, 51, 24, 36, 9, 30, 24, 24};
            Path s = new Path();
            s.moveTo(star[0], star[1]);
            for (int i = 2; i < star.length; i += 2) s.lineTo(star[i], star[i + 1]);
            s.close();
            p.setColor(middle);
            p.setAlpha(alpha);
            g.drawPath(s, p);
            p.setColor(ink);
            p.setAlpha(alpha);
            g.drawCircle(30, 30, 5, p);
        } else {
            p.setColor(ink);
            p.setAlpha(alpha);
            for (int i = 0; i < 4; i++) {
                g.save();
                g.rotate(i * 90, 30, 30);
                g.drawOval(25.4f, 10.5f, 34.6f, 28.5f, p);
                g.restore();
            }
            p.setColor(middle);
            p.setAlpha(alpha);
            g.drawCircle(30, 30, 4.6f, p);
        }
    }
}

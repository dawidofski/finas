package io.github.dawidofski.finas;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The only way out of this app: it asks Trading 212 what the account is worth and what was paid into it, and nothing else. It can read
 * two addresses and has no code to order, move or change anything. The key is kept encrypted by the phone's own keystore, is sent only
 * in the header to that one host, and is never logged, shown or given back to the page.
 */
public final class Stocks extends JobService {
    private static final String SUMMARY = "/api/v0/equity/account/summary", HISTORY = "/api/v0/equity/history/transactions";
    private static final String ALIAS = "trading212";
    static final int JOB = 212;
    /** The history may be asked twenty times a minute, the total once in five seconds. */
    private static final int BETWEEN_MS = 3_500, REST_MS = 6_000, MOST_PAGES = 150, MOST_BYTES = 2_000_000;
    private static final long AGAIN_MS = 60L * 60 * 1000;
    private static final int LATE_HOUR = 22;
    private volatile boolean stopped;

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("stocks", Context.MODE_PRIVATE);
    }

    /** Trading 212 said no, or something came back that is not an answer. */
    private static final class Refused extends Exception {
        final String why;
        Refused(String why) { this.why = why; }
    }

    // What the page may know and do.

    static synchronized String status(Context c) throws JSONException {
        SharedPreferences p = prefs(c);
        long ok = p.getLong("okAt", 0);
        return new JSONObject().put("state", p.getString("state", "none")).put("why", p.getString("why", "")).put("ok", ok == 0 ? JSONObject.NULL : time(ok)).toString();
    }

    static synchronized String got(Context c) { return prefs(c).getString("got", "[]"); }

    /** The page has saved everything up to this one. */
    static synchronized void taken(Context c, long n) throws JSONException {
        JSONArray was = new JSONArray(got(c)), left = new JSONArray();
        for (int i = 0; i < was.length(); i++) if (was.getJSONObject(i).getLong("n") > n) left.put(was.getJSONObject(i));
        prefs(c).edit().putString("got", left.toString()).commit();
    }

    /** Tries a key and keeps it only if it can read both things. The answer is one word for the page. */
    static String connect(Context c, String key, String secret) {
        String auth = "Basic " + Base64.encodeToString((key.trim() + ":" + secret.trim()).getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
        try {
            sound(new JSONObject(get(c, auth, SUMMARY, "")));
            new JSONObject(get(c, auth, HISTORY, "limit=1")).getJSONArray("items");
            keep(c, auth);
        } catch (Refused e) {
            return e.why;
        } catch (IOException e) {
            return "net";
        } catch (JSONException e) {
            return "odd";
        } catch (GeneralSecurityException e) {
            return "keystore";
        }
        schedule(c, REST_MS);
        return "ok";
    }

    /** The page went back to a backup, so what it has may be older than what this remembers having given it. */
    static synchronized void whole(Context c) {
        if (!prefs(c).getString("state", "none").equals("on")) return;
        prefs(c).edit().remove("newest").remove("got").putLong("okAt", 0).putLong("tryAt", 0).commit();
        schedule(c, REST_MS);
    }

    /** Forgets the key. What it brought in is the page's to keep or drop. */
    static synchronized void forget(Context c) {
        String acc = prefs(c).getString("acc", null); // so that a key of another account does not add to this one's figures later
        prefs(c).edit().clear().putString("acc", acc).commit();
        c.getSystemService(JobScheduler.class).cancel(JOB);
        try {
            KeyStore k = KeyStore.getInstance("AndroidKeyStore");
            k.load(null);
            k.deleteEntry(ALIAS);
        } catch (GeneralSecurityException | IOException e) { /* what it locked is gone already */ }
    }

    // The key.

    private static SecretKey lock(boolean fresh) throws GeneralSecurityException, IOException {
        KeyStore k = KeyStore.getInstance("AndroidKeyStore");
        k.load(null);
        if (!fresh) return (SecretKey) k.getKey(ALIAS, null);
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return g.generateKey();
    }

    private static synchronized void keep(Context c, String auth) throws GeneralSecurityException, IOException {
        Cipher x = Cipher.getInstance("AES/GCM/NoPadding");
        x.init(Cipher.ENCRYPT_MODE, lock(true));
        String box = Base64.encodeToString(x.doFinal(auth.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
        prefs(c).edit().putString("box", box).putString("iv", Base64.encodeToString(x.getIV(), Base64.NO_WRAP)).putString("state", "on").remove("why").remove("newest").putLong("okAt", 0).putLong("tryAt", 0).commit();
    }

    private static synchronized String auth(Context c) throws GeneralSecurityException, IOException {
        SecretKey k = lock(false);
        if (k == null) throw new GeneralSecurityException();
        Cipher x = Cipher.getInstance("AES/GCM/NoPadding");
        x.init(Cipher.DECRYPT_MODE, k, new GCMParameterSpec(128, Base64.decode(prefs(c).getString("iv", ""), Base64.NO_WRAP)));
        return new String(x.doFinal(Base64.decode(prefs(c).getString("box", ""), Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }

    // When.

    /** Once a day, and once more late on the last day of a month. After a failure not sooner than an hour later, and never once the key is refused. */
    static boolean due(Context c, long now) {
        SharedPreferences p = prefs(c);
        long ok = p.getLong("okAt", 0), tried = p.getLong("tryAt", 0);
        if (!p.getString("state", "none").equals("on") || (tried <= now && now - tried < AGAIN_MS)) return false;
        Calendar t = Calendar.getInstance();
        t.setTimeInMillis(now);
        boolean late = t.get(Calendar.DAY_OF_MONTH) == t.getActualMaximum(Calendar.DAY_OF_MONTH) && t.get(Calendar.HOUR_OF_DAY) >= LATE_HOUR;
        t.set(Calendar.HOUR_OF_DAY, late ? LATE_HOUR : 0);
        t.set(Calendar.MINUTE, 0);
        t.set(Calendar.SECOND, 0);
        t.set(Calendar.MILLISECOND, 0);
        return ok < t.getTimeInMillis() || ok > now;
    }

    static void plan(Context c) {
        if (due(c, System.currentTimeMillis())) schedule(c, 0);
    }

    /** Android runs it when there is a connection, whether the app is open or not. */
    private static void schedule(Context c, long wait) {
        JobScheduler s = c.getSystemService(JobScheduler.class);
        JobInfo set = s.getPendingJob(JOB);
        if (wait == 0 && set != null && set.getMinLatencyMillis() <= REST_MS) return; // about to run; one that waits for an hour is brought forward
        s.schedule(new JobInfo.Builder(JOB, new ComponentName(c, Stocks.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(wait).build());
    }

    @Override public boolean onStartJob(JobParameters p) {
        Context c = getApplicationContext();
        new Thread(() -> {
            if (due(c, System.currentTimeMillis())) fetch(c);
            jobFinished(p, false);
            // Nothing came of it, and not because the key was refused: an hour later again, also when nobody opens the app.
            if (!stopped && prefs(c).getString("state", "none").equals("on") && prefs(c).getLong("okAt", 0) < prefs(c).getLong("tryAt", 0)) schedule(c, AGAIN_MS);
            Engine.run(c, null);
        }).start();
        return true;
    }

    /** Cut off: nothing of it is kept, and it is tried again. */
    @Override public boolean onStopJob(JobParameters p) {
        stopped = true;
        prefs(this).edit().putLong("tryAt", 0).commit();
        return true;
    }

    // What is fetched.

    private void fetch(Context c) {
        SharedPreferences p = prefs(c);
        String box = p.getString("box", "");
        p.edit().putLong("tryAt", System.currentTimeMillis()).commit();
        try {
            String auth = auth(c);
            JSONObject value = new JSONObject(get(c, auth, SUMMARY, ""));
            sound(value);
            long at = System.currentTimeMillis();
            // The number of the account says whether it is another one than before. It stays here.
            String acc = String.valueOf(value.remove("id")), newest = p.getString("newest", "");
            boolean other = !acc.equals(p.getString("acc", acc)), fresh = newest.isEmpty() || other;
            JSONArray items = new JSONArray();
            boolean end = false;
            String query = "limit=50";
            for (int n = 0; !end; n++) {
                if (stopped || n >= MOST_PAGES) return;
                if (n > 0) Thread.sleep(BETWEEN_MS);
                JSONObject page = new JSONObject(get(c, auth, HISTORY, query));
                JSONArray l = page.getJSONArray("items");
                for (int i = 0; i < l.length(); i++) {
                    if (!fresh && name(l.getJSONObject(i)).equals(newest)) end = true;
                    items.put(l.getJSONObject(i));
                }
                String next = page.isNull("nextPagePath") ? "" : page.getString("nextPagePath");
                if (next.isEmpty() || l.length() == 0) end = true; else query = query(next);
            }
            save(c, box, acc, new JSONObject().put("n", at).put("at", time(at)).put("fresh", fresh).put("other", other).put("value", value).put("items", items), items);
        } catch (Refused e) {
            // Refused for good: it stops asking until there is a new key. Anything else passes by itself.
            if (e.why.equals("key") || e.why.equals("permission")) again(c, box, e.why);
        } catch (GeneralSecurityException e) {
            again(c, box, "keystore");
        } catch (IOException | JSONException e) {
            /* tried again later; what was there stays, with its time */
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    /** Only if the key was not changed or forgotten in the meantime. */
    private static synchronized void save(Context c, String box, String acc, JSONObject one, JSONArray items) throws JSONException {
        if (!prefs(c).getString("box", "").equals(box)) return;
        if (!one.getBoolean("fresh") && prefs(c).getString("newest", "").isEmpty()) return; // a backup came back while this was fetched
        SharedPreferences.Editor e = prefs(c).edit().putString("got", new JSONArray(got(c)).put(one).toString()).putString("acc", acc).putLong("okAt", one.getLong("n"));
        // Next time it can stop at the newest one it knows, as long as the newest come first. If they do not, it reads them all.
        boolean down = items.length() > 0;
        for (int i = 1; i < items.length(); i++) down &= items.getJSONObject(i - 1).optString("dateTime").compareTo(items.getJSONObject(i).optString("dateTime")) >= 0;
        if (down) e.putString("newest", name(items.getJSONObject(0))); else e.remove("newest");
        e.commit();
    }

    private static synchronized void again(Context c, String box, String why) {
        if (prefs(c).getString("box", "").equals(box)) prefs(c).edit().putString("state", "again").putString("why", why).remove("box").remove("iv").commit();
    }

    /** The page takes nothing less, and what it does not take would be lost. */
    private static void sound(JSONObject value) throws Refused {
        if (!(value.opt("totalValue") instanceof Number) || !value.optString("currency").matches("[A-Z]{3}")) throw new Refused("odd");
    }

    private static String name(JSONObject o) {
        return o.optString("reference") + "|" + o.optString("type") + "|" + o.optString("dateTime") + "|" + o.optString("amount");
    }

    /** Only what follows the question mark, and only plain characters: the address itself never comes from an answer. */
    private static String query(String next) throws Refused {
        String q = next.substring(next.indexOf('?') + 1);
        if (!q.contains("cursor=") || !q.matches("[A-Za-z0-9_=&%.:+-]{1,500}")) throw new Refused("odd");
        return q;
    }

    private static String time(long ms) {
        return new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.ROOT).format(new Date(ms));
    }

    private static String get(Context c, String auth, String path, String query) throws IOException, Refused {
        if (!path.equals(SUMMARY) && !path.equals(HISTORY)) throw new IllegalArgumentException();
        HttpURLConnection u = (HttpURLConnection) new URL(c.getString(R.string.stocks_url) + path + (query.isEmpty() ? "" : "?" + query)).openConnection();
        try {
            u.setRequestMethod("GET");
            u.setInstanceFollowRedirects(false);
            u.setUseCaches(false);
            u.setConnectTimeout(15_000);
            u.setReadTimeout(20_000);
            u.setRequestProperty("Authorization", auth);
            u.setRequestProperty("Accept", "application/json");
            u.setRequestProperty("User-Agent", "Finance");
            int code = u.getResponseCode();
            if (code != 200) throw new Refused(code == 401 ? "key" : code == 403 ? "permission" : code == 429 ? "busy" : "odd");
            try (InputStream in = u.getInputStream()) {
                ByteArrayOutputStream all = new ByteArrayOutputStream();
                byte[] part = new byte[16384];
                for (int n; (n = in.read(part)) > 0; ) {
                    all.write(part, 0, n);
                    if (all.size() > MOST_BYTES) throw new Refused("odd");
                }
                return new String(all.toByteArray(), StandardCharsets.UTF_8);
            }
        } finally {
            u.disconnect();
        }
    }
}

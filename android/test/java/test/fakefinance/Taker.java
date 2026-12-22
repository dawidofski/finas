package test.fakefinance;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public final class Taker extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Intent i = getIntent();
        if (!Intent.ACTION_SEND.equals(i.getAction())) { Log.i("Taker", "OPENED"); return; }
        try (InputStream in = getContentResolver().openInputStream(i.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class))) {
            for (String line : new String(in.readAllBytes(), StandardCharsets.UTF_8).split("\n")) Log.i("Taker", "GOT " + line);
        } catch (Exception e) { Log.e("Taker", "FAILED", e); }
    }
}

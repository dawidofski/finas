package io.github.dawidofski.finas;

import android.content.Context;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** Everything the page remembers, in one private file. A write that is cut off leaves the file as it was. */
final class Keep {
    private static int rev = 1;

    private static AtomicFile file(Context c) {
        return new AtomicFile(new File(c.getFilesDir(), "state.json"));
    }

    static synchronized int rev() {
        return rev;
    }

    /** Empty when there is nothing yet. A file that exists and cannot be read is an error: starting afresh would write over it. */
    static synchronized String load(Context c) {
        AtomicFile f = file(c);
        try {
            return new String(f.readFully(), StandardCharsets.UTF_8);
        } catch (java.io.FileNotFoundException e) {
            return "";
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    static synchronized int save(Context c, String json, int seen) {
        if (seen != rev) return -1;
        AtomicFile f = file(c);
        FileOutputStream out = null;
        try {
            out = f.startWrite();
            out.write(json.getBytes(StandardCharsets.UTF_8));
            f.finishWrite(out);
            return ++rev;
        } catch (IOException e) {
            if (out != null) f.failWrite(out);
            return -1;
        }
    }
}

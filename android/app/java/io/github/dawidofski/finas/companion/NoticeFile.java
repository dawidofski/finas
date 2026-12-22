package io.github.dawidofski.finas.companion;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;

/** The one file this app hands over. Not exported: only an app that was given the address in a share can open it, to read. */
public final class NoticeFile extends ContentProvider {
    static final Uri ADDRESS = Uri.parse("content://io.github.dawidofski.finas.companion.file/ing.csv");

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return "text/csv"; }

    @Override public Cursor query(Uri uri, String[] want, String where, String[] args, String order) {
        String[] columns = want != null ? want : new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        Object[] row = new Object[columns.length];
        for (int i = 0; i < columns.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(columns[i])) row[i] = "ing.csv";
            else if (OpenableColumns.SIZE.equals(columns[i])) row[i] = Store.of(getContext()).file().length;
        }
        MatrixCursor c = new MatrixCursor(columns, 1);
        c.addRow(row);
        return c;
    }

    @Override public synchronized ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("read only");
        // Written, opened and unlinked at once: the reader keeps its open handle and no copy stays behind.
        try {
            File f = File.createTempFile("ing", ".csv", getContext().getCacheDir());
            try (FileOutputStream out = new FileOutputStream(f)) { out.write(Store.of(getContext()).file()); }
            ParcelFileDescriptor open = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
            f.delete();
            return open;
        } catch (IOException e) {
            throw new FileNotFoundException(e.getMessage());
        }
    }

    @Override public Uri insert(Uri uri, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String w, String[] a) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues v, String w, String[] a) { throw new UnsupportedOperationException(); }
}

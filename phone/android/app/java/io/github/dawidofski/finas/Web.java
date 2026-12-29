package io.github.dawidofski.finas;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.view.View;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;

/** The page, from the files inside this app. Its address exists nowhere, every request is answered here, and it can go to no other page. */
final class Web extends WebViewClient {
    static final String HOME = "https://finance.invalid/";
    private final Context context;
    private final Runnable gone;

    private Web(Context context, Runnable gone) {
        this.context = context;
        this.gone = gone;
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    static WebView make(Context context, Bridge bridge, Runnable gone) {
        if ((context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        WebView v = new WebView(context);
        WebSettings s = v.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setBlockNetworkLoads(true); // the app may go online for one thing, and the page is not it
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        v.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS); // no other app is offered a key typed here
        v.setWebViewClient(new Web(context.getApplicationContext(), gone));
        v.addJavascriptInterface(bridge, "Phone");
        return v;
    }

    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        return !r.getUrl().toString().startsWith(HOME);
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        String path = r.getUrl().getPath();
        if (r.getUrl().toString().startsWith(HOME) && path != null && !path.contains("..")) {
            String name = path.equals("/") ? "index.html" : path.substring(1);
            try {
                return new WebResourceResponse(type(name), name.endsWith("woff2") ? null : "utf-8", context.getAssets().open("page/" + name));
            } catch (IOException e) { /* not one of ours */ }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
    }

    private static String type(String name) {
        return name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css" : name.endsWith(".woff2") ? "font/woff2" : "text/html";
    }

    @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
        gone.run();
        return true;
    }
}

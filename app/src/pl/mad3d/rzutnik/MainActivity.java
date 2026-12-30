package pl.mad3d.rzutnik;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private static final int REQ_FILE = 1001;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(0xFF000000);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(
                    WebView view, WebResourceRequest request) {
                return serveAsset(request.getUrl());
            }
            @Override public WebResourceResponse shouldInterceptRequest(
                    WebView view, String url) {
                return serveAsset(Uri.parse(url));
            }
            private WebResourceResponse serveAsset(Uri uri) {
                if (uri == null || !"appassets.androidplatform.net".equals(uri.getHost()))
                    return null;
                String path = uri.getPath();
                if (path == null || !path.startsWith("/assets/")) return null;
                String name = path.substring("/assets/".length());
                if (name.isEmpty() || name.contains("..")) return null;
                try {
                    InputStream is = getAssets().open(name);
                    String mime = "application/octet-stream";
                    if (name.endsWith(".html")) mime = "text/html";
                    else if (name.endsWith(".js")) mime = "text/javascript";
                    else if (name.endsWith(".css")) mime = "text/css";
                    else if (name.endsWith(".png")) mime = "image/png";
                    Map<String, String> headers = new HashMap<>();
                    headers.put("Access-Control-Allow-Origin", "*");
                    return new WebResourceResponse(mime, "utf-8", 200, "OK", headers, is);
                } catch (Exception e) {
                    return null;
                }
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb,
                    FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                Intent i = params.createIntent();
                try { startActivityForResult(i, REQ_FILE); }
                catch (Exception e) { fileCallback = null; return false; }
                return true;
            }
        });
        setFullscreen(true);
        web.loadUrl("https://appassets.androidplatform.net/assets/index.html");
    }

    private void setFullscreen(final boolean on) {
        runOnUiThread(() -> {
            View decor = getWindow().getDecorView();
            if (on) {
                decor.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
            } else {
                decor.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
            }
        });
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_FILE && fileCallback != null) {
            Uri[] uris = null;
            if (res == RESULT_OK && data != null && data.getData() != null) {
                uris = new Uri[]{data.getData()};
            }
            fileCallback.onReceiveValue(uris);
            fileCallback = null;
        }
    }

    @Override public void onBackPressed() {
        // Wyjscie z prezentacji robi gest w aplikacji; wstecz nie zamyka od razu pokazu.
        if (web != null) web.evaluateJavascript(
            "(function(){var f=document.querySelector('iframe');"
            + "var d=(f&&f.contentDocument)?f.contentDocument:document;"
            + "if(d.body.classList.contains('present'))"
            + "{d.body.classList.remove('present');return 'x';}return 'y';})()",
            value -> { if (value != null && value.contains("y")) finish(); });
        else super.onBackPressed();
    }

    public class Bridge {
        @JavascriptInterface public void setFullscreen(boolean on) {
            MainActivity.this.setFullscreen(on);
        }
        @JavascriptInterface public void setBrightness(float v) {
            runOnUiThread(() -> {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.screenBrightness = Math.max(0.05f, Math.min(1f, v));
                getWindow().setAttributes(lp);
            });
        }
        @JavascriptInterface public void setOrientation(String mode) {
            runOnUiThread(() -> setRequestedOrientation(
                "portrait".equals(mode)
                    ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                    : ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE));
        }
        @JavascriptInterface public String saveFile(String name, String base64, String mime) {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                String where;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Downloads.DISPLAY_NAME, name);
                    cv.put(MediaStore.Downloads.MIME_TYPE, mime);
                    cv.put(MediaStore.Downloads.RELATIVE_PATH,
                           Environment.DIRECTORY_DOWNLOADS + "/RzutnikMaD3D");
                    Uri uri = getContentResolver().insert(
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) return "BŁĄD: nie udało się utworzyć pliku";
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        os.write(bytes);
                    }
                    where = "Pobrane/RzutnikMaD3D/" + name;
                } else {
                    File dir = new File(getExternalFilesDir(
                        Environment.DIRECTORY_DOWNLOADS), "RzutnikMaD3D");
                    dir.mkdirs();
                    File f = new File(dir, name);
                    try (FileOutputStream os = new FileOutputStream(f)) { os.write(bytes); }
                    where = f.getAbsolutePath();
                }
                final String msg = "Zapisano: " + where;
                runOnUiThread(() -> Toast.makeText(MainActivity.this, msg,
                    Toast.LENGTH_LONG).show());
                return msg;
            } catch (Exception e) {
                return "BŁĄD zapisu: " + e.getMessage();
            }
        }
    }
}

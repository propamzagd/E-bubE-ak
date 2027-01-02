package com.propamzagd.bursaray3d;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.content.Intent;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;
import java.io.FileOutputStream;
import java.io.OutputStream;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.view.Gravity;
import android.app.Dialog;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    private WebView web;
    private AdView adView;
    private OutputStream recOut;
    private Uri recUri;
    private String recPath = "";


    private static boolean has(String v, String... keys) {
        if (v == null) return false;
        String l = v.toLowerCase();
        for (String k : keys) if (l.contains(k)) return true;
        return false;
    }

    /** Emülatör / sanal makine belirtileri. Boş dönerse gerçek cihaz. */
    private String detectEmulator() {
        StringBuilder r = new StringBuilder();
        try {
            if (has(Build.FINGERPRINT, "generic", "unknown", "vbox", "test-keys", "genymotion", "emulator", "bluestacks", "nox", "ldplayer", "memu", "andy")) r.append("fingerprint;");
            if (has(Build.MODEL, "emulator", "android sdk built for", "google_sdk", "genymotion", "bluestacks", "droid4x", "vmos", "sdk_gphone")) r.append("model;");
            if (has(Build.MANUFACTURER, "genymotion", "unknown", "bluestacks")) r.append("manuf;");
            if (has(Build.HARDWARE, "goldfish", "ranchu", "vbox", "nox", "intel", "ttvm", "android_x86")) r.append("hw;");
            if (has(Build.PRODUCT, "sdk", "emulator", "simulator", "genymotion", "vbox", "andy", "nox", "droid4x", "bluestacks")) r.append("product;");
            if (has(Build.BOARD, "unknown", "goldfish", "nox") || has(Build.BRAND, "generic") || Build.DEVICE.toLowerCase().startsWith("generic")) r.append("board;");
            String[] files = {"/dev/qemu_pipe", "/dev/socket/qemud", "/system/lib/libc_malloc_debug_qemu.so", "/sys/qemu_trace", "/system/bin/qemu-props",
                "/dev/socket/genyd", "/dev/socket/baseband_genyd", "/system/bin/nox", "/system/bin/microvirtd", "/system/bin/ttVM-prop",
                "/system/lib/vboxguest.ko", "/system/lib/vboxsf.ko", "/dev/vboxguest", "/mnt/windows/BstSharedFolder"};
            for (String f : files) if (new File(f).exists()) { r.append("file;"); break; }
            android.hardware.SensorManager sm = (android.hardware.SensorManager) getSystemService(SENSOR_SERVICE);
            if (sm != null && sm.getSensorList(android.hardware.Sensor.TYPE_ALL).size() < 4) r.append("sensor;");
            android.telephony.TelephonyManager tm = (android.telephony.TelephonyManager) getSystemService(TELEPHONY_SERVICE);
            if (tm != null && has(tm.getNetworkOperatorName(), "android")) r.append("operator;");
        } catch (Throwable t) { }
        return r.toString();
    }

    /** Uygulama klonlayıcı / sanal alan (Parallel Space, Dual Space, ikinci kullanıcı) belirtileri. */
    private String detectClone() {
        StringBuilder r = new StringBuilder();
        try {
            String pkg = getPackageName();
            if (!"com.propamzagd.bursaray3d".equals(pkg)) r.append("pkg;");
            String dir = getFilesDir().getAbsolutePath();
            if (!dir.startsWith("/data/user/0/" + pkg + "/") && !dir.startsWith("/data/data/" + pkg + "/")) r.append("dir;");
            if (android.os.Process.myUid() / 100000 != 0) r.append("user;");
            int dots = 0; for (char c : dir.toCharArray()) if (c == '/') dots++;
            if (dots > 5 || has(dir, "virtual", "parallel", "clone", "dualspace", "multi", "lbe", "vmos")) r.append("virt;");
            try {
                String inst = getPackageManager().getInstallerPackageName(pkg);
                if (has(inst, "parallel", "clone", "dualspace", "lbe", "vmos", "virtual")) r.append("inst;");
            } catch (Throwable t) { }
        } catch (Throwable t) { }
        return r.toString();
    }

    /** JS tarafı: AndroidBridge.beginSave / appendSave / endSave */
    public class Bridge {
        /** JS: AndroidBridge.deviceInfo() -> {"hwid":..,"emu":"..","clone":".."} (boşsa sorun yok) */
        @JavascriptInterface
        public String deviceInfo() {
            try {
                JSONObject o = new JSONObject();
                String aid = android.provider.Settings.Secure.getString(getContentResolver(), android.provider.Settings.Secure.ANDROID_ID);
                o.put("hwid", aid == null ? "" : aid);
                o.put("emu", detectEmulator());
                o.put("clone", detectClone());
                return o.toString();
            } catch (Throwable t) { return "{}"; }
        }
        /** JS: AndroidBridge.http(id, method, url, body, token) -> window.__nat(id, kod, govde) */
        @JavascriptInterface
        public void http(final int id, final String method, final String url, final String body, final String token) {
            new Thread(new Runnable() {
                public void run() {
                    int code = 0;
                    String resp = "";
                    try {
                        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                        c.setConnectTimeout(8000);
                        c.setReadTimeout(10000);
                        if ("PATCH".equals(method)) {
                            c.setRequestMethod("POST");
                            c.setRequestProperty("X-HTTP-Method-Override", "PATCH");
                        } else {
                            c.setRequestMethod(method);
                        }
                        c.setRequestProperty("Content-Type", "application/json");
                        if (token != null && token.length() > 0) c.setRequestProperty("Authorization", "Bearer " + token);
                        if (body != null && body.length() > 0) {
                            c.setDoOutput(true);
                            OutputStream o = c.getOutputStream();
                            o.write(body.getBytes("UTF-8"));
                            o.close();
                        }
                        code = c.getResponseCode();
                        InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
                        if (in != null) {
                            ByteArrayOutputStream bo = new ByteArrayOutputStream();
                            byte[] buf = new byte[4096];
                            int n;
                            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
                            resp = bo.toString("UTF-8");
                            in.close();
                        }
                    } catch (Exception e) {
                        code = 0;
                        resp = "";
                    }
                    final int fc = code;
                    final String fr = resp;
                    runOnUiThread(new Runnable() {
                        public void run() {
                            if (web != null) web.evaluateJavascript("window.__nat(" + id + "," + fc + "," + JSONObject.quote(fr) + ")", null);
                        }
                    });
                }
            }).start();
        }

        /** Linki oyunun icinde, tam ekran bir pencerede acar (odeme sayfasi vb.). Kapaninca JS: __inAppClosed() */
        @JavascriptInterface
        public void openInApp(final String url) {
            runOnUiThread(new Runnable() { public void run() { showInApp(url); } });
        }

        @JavascriptInterface
        public void openUrl(String url) {
            try {
                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
            } catch (Exception e) { }
        }

        @JavascriptInterface
        public boolean beginSave(String name, String mime) {
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Video.Media.DISPLAY_NAME, name);
                    v.put(MediaStore.Video.Media.MIME_TYPE, mime);
                    v.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/BursaRay");
                    v.put(MediaStore.Video.Media.IS_PENDING, 1);
                    ContentResolver r = getContentResolver();
                    recUri = r.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, v);
                    recOut = r.openOutputStream(recUri);
                    recPath = "Filmler/BursaRay/" + name;
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_MOVIES);
                    if (dir != null) dir.mkdirs();
                    File f = new File(dir, name);
                    recOut = new FileOutputStream(f);
                    recUri = null;
                    recPath = f.getAbsolutePath();
                }
                return recOut != null;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean appendSave(String b64) {
            try {
                recOut.write(Base64.decode(b64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public String endSave() {
            try {
                if (recOut != null) { recOut.flush(); recOut.close(); }
                if (Build.VERSION.SDK_INT >= 29 && recUri != null) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Video.Media.IS_PENDING, 0);
                    getContentResolver().update(recUri, v, null, null);
                }
            } catch (Exception e) {
                return "";
            }
            recOut = null;
            return recPath;
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void showInApp(String url) {
        final Dialog d = new Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        FrameLayout fl = new FrameLayout(this);
        final WebView w = new WebView(this);
        WebSettings ws = w.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, true);
        w.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, android.webkit.WebResourceRequest r) {
                String u = r.getUrl().toString();
                if (u.startsWith("http://") || u.startsWith("https://")) return false;
                try { Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(u)); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); } catch (Exception e) { }
                return true;
            }
        });
        fl.addView(w, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        Button close = new Button(this);
        close.setText("\u2715 Kapat");
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.END);
        lp.setMargins(0, 8, 8, 0);
        fl.addView(close, lp);
        close.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { d.dismiss(); } });
        d.setContentView(fl);
        d.setOnDismissListener(new android.content.DialogInterface.OnDismissListener() {
            public void onDismiss(android.content.DialogInterface x) {
                w.destroy();
                if (web != null) web.evaluateJavascript("window.__inAppClosed&&window.__inAppClosed()", null);
            }
        });
        d.show();
        w.loadUrl(url);
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            getWindow().getAttributes().layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }

        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.BLACK);
        root.addView(web, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
        try {
            MobileAds.initialize(this);
            adView = new AdView(this);
            adView.setAdSize(AdSize.BANNER);
            adView.setAdUnitId(BuildConfig.ADMOB_BANNER);
            adView.setVisibility(View.GONE); // yuklenene kadar yer kaplamasin
            adView.setAdListener(new AdListener() {
                @Override public void onAdLoaded() { adView.setVisibility(View.VISIBLE); }
                @Override public void onAdFailedToLoad(LoadAdError e) { adView.setVisibility(View.GONE); }
            });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            lp.gravity = Gravity.CENTER_HORIZONTAL;
            root.addView(adView, lp);
            adView.loadAd(new AdRequest.Builder().build());
        } catch (Throwable t) { adView = null; }

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient());
        web.loadUrl("file:///android_asset/index.html");
        hideSystemUi();
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
        if (adView != null) adView.pause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        if (adView != null) adView.resume();
        hideSystemUi();
    }

    @Override
    protected void onDestroy() {
        if (adView != null) { adView.destroy(); adView = null; }
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}

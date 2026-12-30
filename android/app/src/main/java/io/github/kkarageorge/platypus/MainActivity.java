package io.github.kkarageorge.platypus;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.OutputStream;
import org.json.JSONObject;

/** Platypus as an Android app: the same site, plus Meeting mode recording that keeps going with the
 *  screen locked or another app open (a microphone foreground service, see RecorderService). */
public class MainActivity extends Activity {
  static final String HOME = "https://kkarageorge.github.io/Platypus/";
  private WebView web;
  private String pendingTitle, pendingPage;
  private PermissionRequest pendingWebMic;
  private BooxPen pen; // BOOX tablets only

  @SuppressLint("SetJavaScriptEnabled")
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    requestWindowFeature(android.view.Window.FEATURE_NO_TITLE);
    if (getActionBar() != null) getActionBar().hide();
    web = new WebView(this);
    web.setVerticalScrollBarEnabled(false); web.setHorizontalScrollBarEnabled(false); // the native bar sat over text at the right edge
    web.setBackgroundColor(Color.WHITE);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setTextZoom(100); // the phone's large-text setting otherwise enlarges every word and squashes the layout
    s.setLoadWithOverviewMode(false);
    s.setUseWideViewPort(true);
    s.setSupportMultipleWindows(false);
    // BOOX e-ink tablets (made by Onyx) tell the page to start in e-ink mode
    boolean eink = (android.os.Build.MANUFACTURER + " " + android.os.Build.BRAND).toUpperCase(java.util.Locale.ROOT).matches(".*(ONYX|BOOX).*");
    s.setUserAgentString(s.getUserAgentString() + " PlatypusAndroid/1" + (eink ? " EInk/1" : ""));
    CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
    web.addJavascriptInterface(new Bridge(), "PlatypusAndroid");
    web.setWebViewClient(new WebViewClient() {
      @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap f) { track(url); }
      @Override public void doUpdateVisitedHistory(WebView v, String url, boolean reload) { track(url); }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (inApp(u)) return false; // Platypus and its Microsoft / Supabase sign-in stay in the app
        // any other link (a website in a note, a document) opens in the phone's browser, so the back button
        // still leads back to Platypus and the page never loses its place
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public void onPermissionRequest(PermissionRequest req) {
        runOnUiThread(() -> {
          if (!"kkarageorge.github.io".equals(req.getOrigin().getHost())) { req.deny(); return; }
          if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) req.grant(req.getResources());
          else { pendingWebMic = req; requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 2); }
        });
      }
    });
    RecorderService.onStopped = problem -> runOnUiThread(() -> {
      if (web == null) return;
      web.evaluateJavascript("window.onPlatypusRecordingStopped&&window.onPlatypusRecordingStopped(" + JSONObject.quote(problem == null ? "" : problem) + ")", null);
    });
    // keep the page clear of the status bar, camera cut-out and navigation bar (Android 15 draws apps under them).
    // The padding goes on a frame around the page: padding on the page itself is ignored.
    android.widget.FrameLayout frame = new android.widget.FrameLayout(this);
    frame.addView(web, new android.widget.FrameLayout.LayoutParams(-1, -1));
    frame.setOnApplyWindowInsetsListener((v, in) -> {
      android.graphics.Insets i = in.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
      v.setPadding(i.left, i.top, i.right, i.bottom);
      return android.view.WindowInsets.CONSUMED;
    });
    bars();
    RecorderService.onTranscript = () -> runOnUiThread(() -> {
      if (web != null) web.evaluateJavascript("window.onPlatypusTranscript&&window.onPlatypusTranscript()", null);
    });
    setContentView(frame);
    frame.requestApplyInsets();
    if (b != null) web.restoreState(b); else web.loadUrl(HOME);
    Updater.check(this);
    selfTest();
  }

  /** Pages that open inside the app. Everything else goes to the browser. */
  static boolean inApp(Uri u) {
    String h = u.getHost() == null ? "" : u.getHost().toLowerCase(java.util.Locale.ROOT);
    if (!"https".equals(u.getScheme())) return false;
    if (h.equals("kkarageorge.github.io")) return u.getPath() != null && u.getPath().startsWith("/Platypus");
    return h.endsWith(".supabase.co") || h.endsWith("microsoftonline.com") || h.endsWith(".microsoft.com")
        || h.endsWith(".live.com") || h.endsWith(".msauth.net") || h.endsWith(".msftauth.net") || h.endsWith(".office.com")
        || h.endsWith(".windows.net") || h.equals("login.live.com");
  }
  /** Bridge calls only count from Platypus itself, never from a page a link led to. */
  private volatile boolean onPlatypus = true;
  private void track(String url) { try { onPlatypus = url != null && inApp(Uri.parse(url)) && Uri.parse(url).getHost().equals("kkarageorge.github.io"); } catch (Exception e) { onPlatypus = false; } }

  /** Phone switched between light and dark (Samsung does it at sunset): recolour the bars to match. */
  @Override public void onConfigurationChanged(android.content.res.Configuration c) { super.onConfigurationChanged(c); bars(); }
  private void bars() {
    boolean night = (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES;
    int bar = night ? Color.rgb(31, 31, 31) : Color.WHITE;
    web.setBackgroundColor(bar);
    if (web.getParent() instanceof android.view.View) ((android.view.View) web.getParent()).setBackgroundColor(bar);
    getWindow().setStatusBarColor(bar);
    getWindow().setNavigationBarColor(bar);
    int light = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
    getWindow().getInsetsController().setSystemBarsAppearance(night ? 0 : light, light);
  }

  @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }

  @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }

  @Override protected void onResume() { super.onResume(); Updater.check(this); }
  @Override protected void onPause() { if (pen != null) pen.stop(); web.evaluateJavascript("window.onBooxPenOff&&window.onBooxPenOff()", null); super.onPause(); }
  @Override protected void onDestroy() { RecorderService.onStopped = null; RecorderService.onTranscript = null; super.onDestroy(); }

  private void startRec(String title) { startRec(title, null); }

  private void startRec(String title, String page) {
    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      pendingTitle = title; pendingPage = page;
      requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS}, 1);
      return;
    }
    RecorderService.send(this, RecorderService.START, title, page);
    PowerManager pm = getSystemService(PowerManager.class);
    if (!pm.isIgnoringBatteryOptimizations(getPackageName())) {
      // Samsung can stop background work to save battery; ask once per install to let Platypus keep recording
      if (!getPreferences(MODE_PRIVATE).getBoolean("askedBattery", false)) {
        getPreferences(MODE_PRIVATE).edit().putBoolean("askedBattery", true).apply();
        try { startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) { }
      }
    }
  }

  @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) {
    boolean mic = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    if (code == 1) {
      if (mic && pendingTitle != null) startRec(pendingTitle, pendingPage);
      else if (!mic) {
        Toast.makeText(this, "Platypus needs the microphone to record meetings", Toast.LENGTH_LONG).show();
      }
      pendingTitle = null;
    } else if (code == 2 && pendingWebMic != null) {
      if (mic) pendingWebMic.grant(pendingWebMic.getResources()); else pendingWebMic.deny();
      pendingWebMic = null;
    }
  }

  /** window.PlatypusAndroid in the page */
  class Bridge {
    @JavascriptInterface public boolean startRecording(String title) { if (!onPlatypus) return false; runOnUiThread(() -> startRec(title)); return true; }
    @JavascriptInterface public void stopRecording() { runOnUiThread(() -> RecorderService.send(MainActivity.this, RecorderService.STOP, null)); }
    @JavascriptInterface public boolean isRecording() { return RecorderService.running; }
    /** {title, page}: start recording for a notes page; the transcript comes back for that page. */
    @JavascriptInterface public boolean startMeeting(String json) { if (!onPlatypus) return false;
      try { JSONObject o = new JSONObject(json); runOnUiThread(() -> startRec(o.optString("title", "Meeting"), o.optString("page", ""))); return true; }
      catch (Exception e) { return false; }
    }
    /** BOOX pen over the page's Ink box. False on other devices, or if the BOOX pen layer can't start. */
    @JavascriptInterface public boolean penStart(String json) { if (!onPlatypus) return false;
      if (!BooxPen.isBoox()) return false;
      java.util.concurrent.FutureTask<Boolean> t = new java.util.concurrent.FutureTask<>(() -> { if (pen == null) pen = new BooxPen(web); return pen.start(json); });
      runOnUiThread(t);
      try { return t.get(3, java.util.concurrent.TimeUnit.SECONDS); } catch (Exception e) { return false; }
    }
    @JavascriptInterface public void penStop() { runOnUiThread(() -> { if (pen != null) pen.stop(); }); }
    @JavascriptInterface public void penRefresh() { runOnUiThread(() -> { if (pen != null) pen.refresh(); }); }
    @JavascriptInterface public void penTool(String t) { runOnUiThread(() -> { if (pen != null) pen.tool(t); }); }
    /** The recording in progress, so a reopened page can show Meeting mode on for its page. */
    @JavascriptInterface public String recordingInfo() {
      try { return new JSONObject().put("on", RecorderService.running).put("page", RecorderService.curPage)
          .put("title", RecorderService.curTitle).put("start", RecorderService.startedAt).toString(); } catch (Exception e) { return "{}"; }
    }
    @JavascriptInterface public String takeTranscripts() { if (!onPlatypus) return "[]"; return RecorderService.pending(MainActivity.this); }
    @JavascriptInterface public void doneTranscript(String id) { RecorderService.taken(MainActivity.this, id); }
    @JavascriptInterface public void checkUpdate() { runOnUiThread(() -> Updater.check(MainActivity.this, true,
        st -> { if (web != null) web.evaluateJavascript("window.onPlatypusUpdate&&window.onPlatypusUpdate(" + JSONObject.quote(st) + ")", null); })); }
    @JavascriptInterface public String version() {
      try { return String.valueOf(getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode()); } catch (Exception e) { return "?"; }
    }
    /** Save a file the page made (transcript, recovered audio) to Downloads. */
    @JavascriptInterface public boolean saveFile(String name, String mime, String base64) { if (!onPlatypus) return false;
      try {
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name.replaceAll("[\\\\/:*?\"<>|]+", " ").trim());
        v.put(MediaStore.MediaColumns.MIME_TYPE, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Platypus");
        Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(Base64.decode(base64, Base64.DEFAULT)); }
        runOnUiThread(() -> Toast.makeText(MainActivity.this, "Saved to Downloads > Platypus: " + name, Toast.LENGTH_SHORT).show());
        return true;
      } catch (Exception e) { return false; }
    }
  }

  /** Test copies only (never the signed release): the emulator check in GitHub starts the app with
   *  --es selfTest <file in the app's files folder> and reads the result from the log. */
  private void selfTest() {
    if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) == 0) return;
    String f = getIntent() == null ? null : getIntent().getStringExtra("selfTest");
    if (f == null || android.os.Build.VERSION.SDK_INT < 33) return;
    java.io.File file = new java.io.File(getFilesDir(), f);
    android.util.Log.i("PlatypusTest", "start " + file + " exists=" + file.exists() + " bytes=" + file.length()
        + " onDevice=" + android.speech.SpeechRecognizer.isOnDeviceRecognitionAvailable(this)
        + " any=" + android.speech.SpeechRecognizer.isRecognitionAvailable(this));
    new Transcriber(this, android.net.Uri.fromFile(file), (lines, why) ->
        android.util.Log.i("PlatypusTest", "RESULT lines=" + (lines == null ? -1 : lines.length()) + " problem=" + why
            + " text=" + (lines == null ? "" : lines.toString()))).start();
  }
}

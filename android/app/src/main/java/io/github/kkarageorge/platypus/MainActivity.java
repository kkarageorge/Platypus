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
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl(); String sc = u.getScheme();
        if ("http".equals(sc) || "https".equals(sc)) return false; // sign-in and the site stay in the app
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public void onPermissionRequest(PermissionRequest req) {
        runOnUiThread(() -> {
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
    boolean night = (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES;
    int bar = night ? Color.rgb(31, 31, 31) : Color.WHITE;
    web.setBackgroundColor(bar);
    frame.setBackgroundColor(bar);
    getWindow().setStatusBarColor(bar);
    getWindow().setNavigationBarColor(bar);
    int light = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
    getWindow().getInsetsController().setSystemBarsAppearance(night ? 0 : light, light);
    RecorderService.onTranscript = () -> runOnUiThread(() -> {
      if (web != null) web.evaluateJavascript("window.onPlatypusTranscript&&window.onPlatypusTranscript()", null);
    });
    setContentView(frame);
    frame.requestApplyInsets();
    if (b != null) web.restoreState(b); else web.loadUrl(HOME);
    Updater.check(this);
    selfTest();
  }

  @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }

  @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }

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
    @JavascriptInterface public boolean startRecording(String title) { runOnUiThread(() -> startRec(title)); return true; }
    @JavascriptInterface public void stopRecording() { runOnUiThread(() -> RecorderService.send(MainActivity.this, RecorderService.STOP, null)); }
    @JavascriptInterface public boolean isRecording() { return RecorderService.running; }
    /** {title, page}: start recording for a notes page; the transcript comes back for that page. */
    @JavascriptInterface public boolean startMeeting(String json) {
      try { JSONObject o = new JSONObject(json); runOnUiThread(() -> startRec(o.optString("title", "Meeting"), o.optString("page", ""))); return true; }
      catch (Exception e) { return false; }
    }
    /** BOOX pen over the page's Ink box. False on other devices, or if the BOOX pen layer can't start. */
    @JavascriptInterface public boolean penStart(String json) {
      if (!BooxPen.isBoox()) return false;
      java.util.concurrent.FutureTask<Boolean> t = new java.util.concurrent.FutureTask<>(() -> { if (pen == null) pen = new BooxPen(web); return pen.start(json); });
      runOnUiThread(t);
      try { return t.get(3, java.util.concurrent.TimeUnit.SECONDS); } catch (Exception e) { return false; }
    }
    @JavascriptInterface public void penStop() { runOnUiThread(() -> { if (pen != null) pen.stop(); }); }
    @JavascriptInterface public void penRefresh() { runOnUiThread(() -> { if (pen != null) pen.refresh(); }); }
    @JavascriptInterface public void penTool(String t) { runOnUiThread(() -> { if (pen != null) pen.tool(t); }); }
    @JavascriptInterface public String takeTranscripts() { return RecorderService.pending(MainActivity.this); }
    @JavascriptInterface public void doneTranscript(String id) { RecorderService.taken(MainActivity.this, id); }
    @JavascriptInterface public String version() {
      try { return String.valueOf(getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode()); } catch (Exception e) { return "?"; }
    }
    /** Save a file the page made (transcript, recovered audio) to Downloads. */
    @JavascriptInterface public boolean saveFile(String name, String mime, String base64) {
      try {
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name.replaceAll("[\\\\/:*?\"<>|]+", " ").trim());
        v.put(MediaStore.MediaColumns.MIME_TYPE, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(Base64.decode(base64, Base64.DEFAULT)); }
        runOnUiThread(() -> Toast.makeText(MainActivity.this, "Saved to Downloads: " + name, Toast.LENGTH_SHORT).show());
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

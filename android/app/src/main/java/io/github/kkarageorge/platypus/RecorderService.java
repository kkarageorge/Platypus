package io.github.kkarageorge.platypus;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Environment;
import android.os.IBinder;
import android.os.ParcelFileDescriptor;
import android.os.PowerManager;
import android.provider.MediaStore;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Records the microphone to Downloads as a foreground service, so it keeps going with the screen locked
 *  or another app open. AAC ADTS: a file cut short (phone off, app killed) still plays up to that point. */
public class RecorderService extends Service {
  public static final String START = "start", STOP = "stop";
  static final String CH = "rec", CH_DONE = "done";
  static final int NID = 1, NID_DONE = 2;
  public static volatile boolean running = false;
  public static volatile long startedAt = 0;
  public static volatile String fileName = "";
  /** The notes page and title of the recording in progress, so a reopened page can show Meeting mode as on. */
  public static volatile String curPage = "", curTitle = "";
  public static volatile boolean transcribing = false;
  /** Told when a recording ends, with a problem message or null. */
  public static volatile java.util.function.Consumer<String> onStopped;
  /** Told when a transcript has been saved and is waiting for the page to pick it up. */
  public static volatile Runnable onTranscript;
  private String page = "", title = "Meeting";
  private volatile boolean transcribingNow = false;

  private MediaRecorder rec;
  private ParcelFileDescriptor pfd;
  private Uri uri;
  private PowerManager.WakeLock wl;

  @Override public IBinder onBind(Intent i) { return null; }

  @Override public int onStartCommand(Intent intent, int flags, int startId) {
    String a = intent == null ? null : intent.getAction();
    if (STOP.equals(a)) { if (!transcribingNow) finish(null); return START_NOT_STICKY; }
    if (START.equals(a) && !running) {
      page = intent.getStringExtra("page"); if (page == null) page = "";
      begin(intent.getStringExtra("title"));
    }
    return START_NOT_STICKY;
  }

  private void channels() {
    NotificationManager nm = getSystemService(NotificationManager.class);
    NotificationChannel c = new NotificationChannel(CH, "Recording", NotificationManager.IMPORTANCE_LOW);
    c.setDescription("Shown while a meeting is being recorded");
    nm.createNotificationChannel(c);
    nm.createNotificationChannel(new NotificationChannel(CH_DONE, "Recording saved", NotificationManager.IMPORTANCE_DEFAULT));
  }

  private PendingIntent openApp() {
    return PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE);
  }

  private void begin(String title) {
    channels();
    if (title == null || title.trim().isEmpty()) title = "Meeting";
    this.title = title; curTitle = title; curPage = page;
    String clean = title.replaceAll("[\\\\/:*?\"<>|]+", " ").trim();
    if (clean.length() > 80) clean = clean.substring(0, 80).trim();
    String day = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    String hm = new SimpleDateFormat("HHmm", Locale.US).format(new Date());
    fileName = clean + " " + day + " " + hm + " notes.aac";

    PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, RecorderService.class).setAction(STOP),
        PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    startedAt = System.currentTimeMillis();
    Notification n = new Notification.Builder(this, CH)
        .setSmallIcon(R.drawable.ic_stat_platypus)
        .setContentTitle("Recording: " + clean)
        .setContentText("Keeps going with the screen locked. Tap Stop to save.")
        .setWhen(startedAt).setUsesChronometer(true).setShowWhen(true)
        .setOngoing(true).setContentIntent(openApp())
        .addAction(new Notification.Action.Builder(null, "Stop and save", stop).build())
        .build();
    try {
      startForeground(NID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
    } catch (Exception e) {
      done("Couldn't start recording: " + e.getMessage(), null); stopSelf(); return;
    }
    try {
      ContentValues v = new ContentValues();
      v.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
      v.put(MediaStore.MediaColumns.MIME_TYPE, "audio/aac");
      v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Platypus");
      ContentResolver cr = getContentResolver();
      uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
      pfd = cr.openFileDescriptor(uri, "w");
      rec = new MediaRecorder(this);
      rec.setAudioSource(MediaRecorder.AudioSource.MIC);
      rec.setOutputFormat(MediaRecorder.OutputFormat.AAC_ADTS);
      rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
      rec.setAudioChannels(1);
      rec.setAudioSamplingRate(44100);
      rec.setAudioEncodingBitRate(64000);
      rec.setOutputFile(pfd.getFileDescriptor());
      rec.setOnErrorListener((r, what, extra) -> finish("Recording stopped by the phone (error " + what + "). What was recorded is saved."));
      rec.prepare();
      rec.start();
      PowerManager pm = getSystemService(PowerManager.class);
      wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "platypus:rec");
      wl.acquire(4L * 60 * 60 * 1000);
      running = true;
    } catch (Exception e) {
      cleanup();
      done("Couldn't start recording: " + e.getMessage(), null);
      stopForeground(STOP_FOREGROUND_REMOVE); stopSelf();
    }
  }

  private void finish(String problem) {
    if (!running) { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); return; }
    running = false;
    long mins = (System.currentTimeMillis() - startedAt) / 60000;
    try { rec.stop(); } catch (Exception ignored) { }
    cleanup();
    curPage = ""; curTitle = "";
    java.util.function.Consumer<String> cb = onStopped; if (cb != null) cb.accept(problem);
    if (android.os.Build.VERSION.SDK_INT >= 33 && uri != null) {
      // keep going in the foreground while the phone writes the transcript
      transcribing(problem != null ? problem : "Recording saved (" + mins + " min). Writing the transcript…");
      final Uri u = uri; final long t0 = startedAt; final String name = fileName;
      transcribingNow = true; transcribing = true;
      // the phone may sleep once the screen is off; keep it awake until the transcript is written (a 2-hour meeting takes a while)
      try { wl = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "platypus:transcribe"); wl.acquire(3L * 60 * 60 * 1000); } catch (Exception ignored) { }
      new Transcriber(this, u, (lines, why) -> {
        transcribingNow = false; transcribing = false;
        try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception ignored) { }
        saveTranscript(lines, t0, name, why);
        if (running) return; // a new recording started meanwhile
        stopForeground(STOP_FOREGROUND_REMOVE); stopSelf();
      }).start();
      return;
    }
    stopForeground(STOP_FOREGROUND_REMOVE);
    // Android 12 and older (e.g. KK's BOOX) can't turn a recording into text on the device, so say so plainly
    done(problem != null ? problem : "Recording saved to Downloads > Platypus (" + Math.max(1, mins) + " min). No transcript: that needs Android 13 or later, and this device has Android " + android.os.Build.VERSION.RELEASE + ".", fileName);
    stopSelf();
  }

  private void transcribing(String text) {
    channels();
    Notification n = new Notification.Builder(this, CH)
        .setSmallIcon(R.drawable.ic_stat_platypus)
        .setContentTitle(fileName).setContentText(text).setProgress(0, 0, true)
        .setOngoing(true).setContentIntent(openApp()).build();
    getSystemService(NotificationManager.class).notify(NID, n);
  }

  /** Transcript to Downloads as .txt, and kept for the page to add to the meeting's notes page. */
  private void saveTranscript(org.json.JSONArray lines, long t0, String audioName, String why) {
    if (lines == null || lines.length() == 0) {
      done(why != null ? why + " The recording is in Downloads > Platypus." : "Saved to Downloads > Platypus. No speech was picked up for a transcript.", audioName);
      return;
    }
    try {
      String base = audioName.replaceAll(" notes\\.aac$", "");
      SimpleDateFormat hm = new SimpleDateFormat("h:mm a", Locale.US);
      StringBuilder txt = new StringBuilder(title + "\r\n" + new SimpleDateFormat("d MMM yyyy", Locale.US).format(new Date(t0)) + "\r\n\r\n");
      org.json.JSONArray out = new org.json.JSONArray();
      for (int i = 0; i < lines.length(); i++) {
        org.json.JSONObject l = lines.getJSONObject(i); long t = t0 + l.getLong("ms");
        txt.append("[").append(hm.format(new Date(t))).append("] ").append(l.getString("text")).append("\r\n");
        out.put(new org.json.JSONObject().put("t", t).put("text", l.getString("text")));
      }
      ContentValues v = new ContentValues();
      v.put(MediaStore.MediaColumns.DISPLAY_NAME, base + " transcript.txt");
      v.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
      v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Platypus");
      Uri tu = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
      try (java.io.OutputStream o = getContentResolver().openOutputStream(tu)) { o.write(txt.toString().getBytes("UTF-8")); }
      String id = "t" + t0;
      org.json.JSONObject rec = new org.json.JSONObject().put("id", id).put("page", page).put("title", title)
          .put("start", t0).put("end", System.currentTimeMillis()).put("lines", out);
      java.io.File dir = new java.io.File(getFilesDir(), "transcripts"); dir.mkdirs();
      try (java.io.FileOutputStream fo = new java.io.FileOutputStream(new java.io.File(dir, id + ".json"))) { fo.write(rec.toString().getBytes("UTF-8")); }
      done("Transcript ready (" + lines.length() + " lines). Open Platypus to add it to the notes page.", base + " transcript.txt");
      Runnable r = onTranscript; if (r != null) r.run();
    } catch (Exception e) {
      done("Recording saved, but the transcript couldn't be saved: " + e.getMessage(), audioName);
    }
  }

  /** Transcripts waiting for the page, as a JSON array. */
  static String pending(Context c) {
    org.json.JSONArray a = new org.json.JSONArray();
    java.io.File[] fs = new java.io.File(c.getFilesDir(), "transcripts").listFiles();
    if (fs != null) for (java.io.File f : fs) {
      try { a.put(new org.json.JSONObject(new String(java.nio.file.Files.readAllBytes(f.toPath()), "UTF-8"))); } catch (Exception ignored) { }
    }
    return a.toString();
  }

  static void taken(Context c, String id) {
    if (id == null || !id.matches("t\\d+")) return;
    new java.io.File(new java.io.File(c.getFilesDir(), "transcripts"), id + ".json").delete();
  }

  private void cleanup() {
    try { if (rec != null) rec.release(); } catch (Exception ignored) { }
    rec = null;
    try { if (pfd != null) pfd.close(); } catch (Exception ignored) { }
    pfd = null;
    try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception ignored) { }
    wl = null;
  }

  private void done(String text, String name) {
    channels();
    Notification n = new Notification.Builder(this, CH_DONE)
        .setSmallIcon(R.drawable.ic_stat_platypus)
        .setContentTitle(name == null ? "Platypus" : name)
        .setContentText(text).setAutoCancel(true).setContentIntent(openApp()).build();
    getSystemService(NotificationManager.class).notify(NID_DONE, n);
  }

  @Override public void onDestroy() {
    if (running) finish(null);
    super.onDestroy();
  }

  static void send(Context c, String action, String title) { send(c, action, title, null); }

  static void send(Context c, String action, String title, String page) {
    Intent i = new Intent(c, RecorderService.class).setAction(action);
    if (title != null) i.putExtra("title", title);
    if (page != null) i.putExtra("page", page);
    if (START.equals(action)) c.startForegroundService(i); else c.startService(i);
  }
}

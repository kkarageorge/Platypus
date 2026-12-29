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
  /** Told when a recording ends, with a problem message or null. */
  public static volatile java.util.function.Consumer<String> onStopped;

  private MediaRecorder rec;
  private ParcelFileDescriptor pfd;
  private Uri uri;
  private PowerManager.WakeLock wl;

  @Override public IBinder onBind(Intent i) { return null; }

  @Override public int onStartCommand(Intent intent, int flags, int startId) {
    String a = intent == null ? null : intent.getAction();
    if (STOP.equals(a)) { finish(null); return START_NOT_STICKY; }
    if (START.equals(a) && !running) begin(intent.getStringExtra("title"));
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
    String clean = title.replaceAll("[\\\\/:*?\"<>|]+", " ").trim();
    if (clean.length() > 80) clean = clean.substring(0, 80).trim();
    String day = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    String hm = new SimpleDateFormat("HHmm", Locale.US).format(new Date());
    fileName = clean + " " + day + " " + hm + " notes.aac";

    PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, RecorderService.class).setAction(STOP),
        PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    startedAt = System.currentTimeMillis();
    Notification n = new Notification.Builder(this, CH)
        .setSmallIcon(android.R.drawable.ic_btn_speak_now)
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
      v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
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
    stopForeground(STOP_FOREGROUND_REMOVE);
    done(problem != null ? problem : "Saved to Downloads (" + mins + " min)", fileName);
    java.util.function.Consumer<String> cb = onStopped; if (cb != null) cb.accept(problem);
    stopSelf();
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
        .setSmallIcon(android.R.drawable.ic_btn_speak_now)
        .setContentTitle(name == null ? "Platypus" : name)
        .setContentText(text).setAutoCancel(true).setContentIntent(openApp()).build();
    getSystemService(NotificationManager.class).notify(NID_DONE, n);
  }

  @Override public void onDestroy() {
    if (running) finish(null);
    super.onDestroy();
  }

  static void send(Context c, String action, String title) {
    Intent i = new Intent(c, RecorderService.class).setAction(action);
    if (title != null) i.putExtra("title", title);
    if (START.equals(action)) c.startForegroundService(i); else c.startService(i);
  }
}

package io.github.kkarageorge.platypus;

import android.annotation.TargetApi;
import android.content.Context;
import android.content.Intent;
import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.concurrent.atomic.AtomicLong;
import org.json.JSONArray;
import org.json.JSONObject;

/** After a meeting: plays the saved recording into the phone's own on-device speech recogniser (no internet,
 *  nothing leaves the phone) and collects the words with rough times. Needs Android 13 or later. */
@TargetApi(33)
class Transcriber {
  interface Done { void done(JSONArray lines, String problem); }
  static final int RATE = 16000;

  private final Context ctx; private final Uri audio; private final Done cb;
  private final Handler main = new Handler(Looper.getMainLooper());
  private final AtomicLong written = new AtomicLong();
  private final JSONArray lines = new JSONArray();
  private SpeechRecognizer sr; private Thread feeder; private volatile boolean over = false;
  private String lang = "en-AU"; private boolean retried = false;

  Transcriber(Context c, Uri a, Done d) { ctx = c; audio = a; cb = d; }

  void start() { main.post(this::begin); }

  private void begin() {
    try {
      if (SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx)) sr = SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx);
      else if (SpeechRecognizer.isRecognitionAvailable(ctx)) sr = SpeechRecognizer.createSpeechRecognizer(ctx);
      else { finish("This phone has no speech recogniser for transcripts."); return; }
      ParcelFileDescriptor[] pipe = ParcelFileDescriptor.createPipe();
      Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
      i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
      i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
      i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
      i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, pipe[0]);
      i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT);
      i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1);
      i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, RATE);
      i.putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE);
      sr.setRecognitionListener(new RecognitionListener() {
        public void onReadyForSpeech(Bundle b) { }
        public void onBeginningOfSpeech() { }
        public void onRmsChanged(float v) { }
        public void onBufferReceived(byte[] b) { }
        public void onEndOfSpeech() { }
        public void onPartialResults(Bundle b) { }
        public void onEvent(int t, Bundle b) { }
        public void onSegmentResults(Bundle b) { add(b); }
        public void onEndOfSegmentedSession() { finish(null); }
        public void onResults(Bundle b) { add(b); finish(null); }
        public void onError(int e) {
          if (over) return;
          if (!retried && (e == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED || e == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE) && lines.length() == 0) {
            retried = true; lang = "en-US"; stopFeeder(); destroy(); main.post(Transcriber.this::begin); return;
          }
          if ((e == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED || e == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE) && lines.length() == 0) {
            // the phone has no offline English speech pack yet: ask it to fetch one for next time
            try {
              Intent dl = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
              dl.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
              dl.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US");
              sr.triggerModelDownload(dl);
            } catch (Exception ignored) { }
            finish("The phone is downloading its offline English speech pack, so there is no transcript this time. The next recording will get one.");
            return;
          }
          if (e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) { finish(null); return; }
          finish(lines.length() > 0 ? null : "The phone's speech recogniser stopped (error " + e + ").");
        }
      });
      written.set(0);
      ParcelFileDescriptor out = pipe[1];
      feeder = new Thread(() -> feed(out), "platypus-feed");
      feeder.start();
      sr.startListening(i);
    } catch (Exception ex) { finish("Transcript couldn't start: " + ex.getMessage()); }
  }

  private void add(Bundle b) {
    ArrayList<String> r = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
    if (r == null || r.isEmpty() || r.get(0).trim().isEmpty()) return;
    long ms = Math.max(0, (written.get() - 65536) * 1000 / (RATE * 2)); // what's been fed, less what's waiting in the pipe
    try { lines.put(new JSONObject().put("ms", ms).put("text", r.get(0).trim())); } catch (Exception ignored) { }
  }

  /** Decode the AAC file to 16 kHz mono PCM and push it into the recogniser's pipe. The pipe blocks when full,
   *  so this runs at the recogniser's own pace. */
  private void feed(ParcelFileDescriptor outFd) {
    MediaExtractor ex = new MediaExtractor(); MediaCodec dec = null;
    try (OutputStream out = new ParcelFileDescriptor.AutoCloseOutputStream(outFd)) {
      ex.setDataSource(ctx, audio, null);
      int track = -1; MediaFormat f = null;
      for (int t = 0; t < ex.getTrackCount(); t++) { MediaFormat tf = ex.getTrackFormat(t); if (tf.getString(MediaFormat.KEY_MIME).startsWith("audio/")) { track = t; f = tf; break; } }
      if (track < 0) return;
      ex.selectTrack(track);
      dec = MediaCodec.createDecoderByType(f.getString(MediaFormat.KEY_MIME));
      dec.configure(f, null, null, 0); dec.start();
      int inRate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE), ch = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
      MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
      boolean inDone = false; double pos = 0;
      while (!over) {
        if (!inDone) {
          int ii = dec.dequeueInputBuffer(10000);
          if (ii >= 0) {
            ByteBuffer ib = dec.getInputBuffer(ii); int n = ex.readSampleData(ib, 0);
            if (n < 0) { dec.queueInputBuffer(ii, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inDone = true; }
            else { dec.queueInputBuffer(ii, 0, n, ex.getSampleTime(), 0); ex.advance(); }
          }
        }
        int oi = dec.dequeueOutputBuffer(info, 10000);
        if (oi == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          MediaFormat of = dec.getOutputFormat(); inRate = of.getInteger(MediaFormat.KEY_SAMPLE_RATE); ch = of.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
        } else if (oi >= 0) {
          ByteBuffer ob = dec.getOutputBuffer(oi); ob.position(info.offset); ob.limit(info.offset + info.size);
          short[] s = new short[info.size / 2]; ob.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(s);
          int frames = s.length / ch; double step = (double) inRate / RATE;
          ByteArrayOutputStreamLite buf = new ByteArrayOutputStreamLite(frames * 2 / Math.max(1, (int) step) + 8);
          while (pos < frames) {
            int k = (int) pos; int v = 0; for (int c = 0; c < ch; c++) v += s[k * ch + c]; v /= ch;
            buf.put((short) v); pos += step;
          }
          pos -= frames;
          dec.releaseOutputBuffer(oi, false);
          if (buf.len > 0) { out.write(buf.b, 0, buf.len); written.addAndGet(buf.len); }
          if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
        }
      }
    } catch (Exception ignored) {
    } finally {
      try { if (dec != null) { dec.stop(); dec.release(); } } catch (Exception ignored) { }
      ex.release();
    }
  }

  static class ByteArrayOutputStreamLite {
    byte[] b; int len = 0;
    ByteArrayOutputStreamLite(int n) { b = new byte[Math.max(16, n)]; }
    void put(short v) { if (len + 2 > b.length) b = java.util.Arrays.copyOf(b, b.length * 2); b[len++] = (byte) v; b[len++] = (byte) (v >> 8); }
  }

  private void stopFeeder() { over = true; if (feeder != null) feeder.interrupt(); }
  private void destroy() { try { if (sr != null) sr.destroy(); } catch (Exception ignored) { } sr = null; over = false; }

  private void finish(String problem) {
    if (over && sr == null) return;
    over = true;
    main.post(() -> { try { if (sr != null) sr.destroy(); } catch (Exception ignored) { } sr = null; cb.done(lines, problem); });
  }
}

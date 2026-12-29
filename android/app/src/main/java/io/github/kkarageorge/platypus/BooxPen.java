package io.github.kkarageorge.platypus;

import android.graphics.Rect;
import android.os.Build;
import android.util.Log;
import android.webkit.WebView;
import com.onyx.android.sdk.data.note.TouchPoint;
import com.onyx.android.sdk.pen.RawInputCallback;
import com.onyx.android.sdk.pen.TouchHelper;
import com.onyx.android.sdk.pen.data.TouchPointList;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** BOOX only: the tablet's own pen layer (Onyx Pen SDK) draws ink straight onto the e-ink screen with no lag,
 *  over the page's Ink box. Each finished stroke goes back to the page as CSS pixels with pressure 0-100,
 *  and the pen's eraser button sends the points it rubbed over. Nothing here runs on other phones. */
final class BooxPen {
  static boolean isBoox() {
    return (Build.MANUFACTURER + " " + Build.BRAND).toUpperCase(java.util.Locale.ROOT).matches(".*(ONYX|BOOX).*");
  }
  private static boolean bypassDone;
  private final WebView web;
  private TouchHelper helper;
  private float maxPressure = 4096f;

  BooxPen(WebView web) { this.web = web; }

  /** json: {l,t,r,b} in CSS pixels, w stroke width. Runs on the UI thread. */
  boolean start(String json) {
    try {
      if (!bypassDone && Build.VERSION.SDK_INT >= 28) { org.lsposed.hiddenapibypass.HiddenApiBypass.addHiddenApiExemptions(""); bypassDone = true; }
      JSONObject o = new JSONObject(json);
      float d = web.getResources().getDisplayMetrics().density;
      Rect r = new Rect(Math.round((float) o.optDouble("l") * d), Math.round((float) o.optDouble("t") * d),
          Math.round((float) o.optDouble("r") * d), Math.round((float) o.optDouble("b") * d));
      stop();
      try { float m = com.onyx.android.sdk.api.device.epd.EpdController.getMaxTouchPressure(); if (m > 0) maxPressure = m; } catch (Throwable ignored) { }
      helper = TouchHelper.create(web, callback);
      helper.setStrokeWidth((float) o.optDouble("w", 3) * d);
      helper.setStrokeStyle(TouchHelper.STROKE_STYLE_PENCIL);
      helper.setLimitRect(r, new ArrayList<>());
      helper.openRawDrawing();
      helper.setRawDrawingEnabled(true);
      return true;
    } catch (Throwable e) {
      Log.w("PlatypusPen", "BOOX pen did not start", e);
      stop();
      return false;
    }
  }
  void stop() {
    if (helper == null) return;
    try { helper.setRawDrawingEnabled(false); helper.closeRawDrawing(); } catch (Throwable ignored) { }
    helper = null;
  }
  /** Lets the screen redraw (the pen layer holds it while drawing), e.g. after undo or erase. */
  void refresh() {
    if (helper == null) return;
    try { helper.setRawDrawingEnabled(false); helper.setRawDrawingEnabled(true); } catch (Throwable ignored) { }
  }
  /** "eraser": the pen goes to the page, which rubs out whole strokes; "pen": the BOOX layer draws again. */
  void tool(String t) {
    if (helper == null) return;
    try { helper.setRawDrawingEnabled(!"eraser".equals(t)); } catch (Throwable ignored) { }
  }

  private String pts(List<TouchPoint> list) {
    float d = web.getResources().getDisplayMetrics().density;
    JSONArray a = new JSONArray();
    try {
      for (TouchPoint p : list) {
        JSONArray q = new JSONArray();
        q.put(Math.round(p.x / d * 10) / 10.0); q.put(Math.round(p.y / d * 10) / 10.0);
        q.put(Math.round(Math.min(100, p.pressure / maxPressure * 100)));
        a.put(q);
      }
    } catch (Exception ignored) { }
    return a.toString();
  }
  private void send(String fn, List<TouchPoint> list) {
    if (list == null || list.isEmpty()) return;
    String js = "window." + fn + "&&window." + fn + "(" + JSONObject.quote(pts(list)) + ")";
    web.post(() -> web.evaluateJavascript(js, null));
  }

  private final RawInputCallback callback = new RawInputCallback() {
    @Override public void onBeginRawDrawing(boolean b, TouchPoint p) { }
    @Override public void onEndRawDrawing(boolean b, TouchPoint p) { }
    @Override public void onRawDrawingTouchPointMoveReceived(TouchPoint p) { }
    @Override public void onRawDrawingTouchPointListReceived(TouchPointList l) { send("onBooxStroke", l == null ? null : l.getPoints()); }
    @Override public void onBeginRawErasing(boolean b, TouchPoint p) { }
    @Override public void onEndRawErasing(boolean b, TouchPoint p) { }
    @Override public void onRawErasingTouchPointMoveReceived(TouchPoint p) { }
    @Override public void onRawErasingTouchPointListReceived(TouchPointList l) { send("onBooxErase", l == null ? null : l.getPoints()); }
  };
}

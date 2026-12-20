package com.angels.nimue;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.util.Base64;
import android.util.Log;

import androidx.activity.result.ActivityResult;
import androidx.annotation.OptIn;
import androidx.media3.common.Effect;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.effect.BitmapOverlay;
import androidx.media3.effect.OverlayEffect;
import androidx.media3.effect.OverlaySettings;
import androidx.media3.effect.Presentation;
import androidx.media3.effect.TextureOverlay;
import androidx.media3.transformer.Composition;
import androidx.media3.transformer.EditedMediaItem;
import androidx.media3.transformer.EditedMediaItemSequence;
import androidx.media3.transformer.Effects;
import androidx.media3.transformer.ExportException;
import androidx.media3.transformer.ExportResult;
import androidx.media3.transformer.ProgressHolder;
import androidx.media3.transformer.Transformer;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.collect.ImmutableList;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * VideoComposerPlugin — Hardware-accelerated multi-clip video stitcher for Nimue.
 *
 * Powered by AndroidX Media3 Transformer (Snapdragon hardware MediaCodec + Adreno GLSL):
 * - Stitches 1..N video clips into a uniform 16:9 MP4 (1080p H.264 or 4K UHD HEVC).
 * - Automatically detects portrait clips and renders a zoomed, blurred 16:9 background
 *   behind the sharp centered portrait frame (PortraitBlurEffect).
 * - Renders crisp title/subtitle cards & per-clip caption overlays in the same GPU pass.
 * - Mixes an optional soundtrack audio file with independent original/music volume levels.
 * - Uses Android System Document Picker (zero broad storage/video permissions required)
 *   and saves directly to Movies/Nimue via MediaStore.
 */
@OptIn(markerClass = UnstableApi.class)
@CapacitorPlugin(name = "VideoComposer")
public class VideoComposerPlugin extends Plugin {

    private static final String TAG = "VideoComposer";
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private Transformer activeTransformer;
    private Runnable progressPoller;
    private PluginCall activeComposeCall;
    private File activeTempFile;
    private final List<Bitmap> activeOverlayBitmaps = new ArrayList<>();

    // ── Pick Videos (System Picker, multi-select, zero broad permissions) ────

    @PluginMethod
    public void pickVideos(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("video/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "onVideosPicked");
    }

    @ActivityCallback
    private void onVideosPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject out = new JSObject();
            out.put("clips", new JSArray());
            out.put("cancelled", true);
            call.resolve(out);
            return;
        }

        Intent data = result.getData();
        List<Uri> uris = new ArrayList<>();
        ClipData clipData = data.getClipData();
        if (clipData != null) {
            for (int i = 0; i < clipData.getItemCount(); i++) {
                Uri u = clipData.getItemAt(i).getUri();
                if (u != null) uris.add(u);
            }
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }

        Context ctx = getContext();
        ioExecutor.execute(() -> {
            JSArray arr = new JSArray();
            for (Uri uri : uris) {
                takePersistableRead(ctx, uri);
                JSObject info = inspectVideo(ctx, uri);
                if (info != null) arr.put(info);
            }
            JSObject out = new JSObject();
            out.put("clips", arr);
            out.put("cancelled", false);
            mainHandler.post(() -> call.resolve(out));
        });
    }

    // ── Pick Audio Soundtrack ────────────────────────────────────────────────

    @PluginMethod
    public void pickAudio(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("audio/*");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "onAudioPicked");
    }

    @ActivityCallback
    private void onAudioPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject out = new JSObject();
            out.put("cancelled", true);
            call.resolve(out);
            return;
        }

        Uri uri = result.getData().getData();
        Context ctx = getContext();
        ioExecutor.execute(() -> {
            takePersistableRead(ctx, uri);
            JSObject out = inspectAudio(ctx, uri);
            out.put("cancelled", false);
            mainHandler.post(() -> call.resolve(out));
        });
    }

    // ── Compose & Stitch ─────────────────────────────────────────────────────

    @PluginMethod
    public void compose(PluginCall call) {
        if (activeTransformer != null) {
            call.reject("A video export is already in progress.");
            return;
        }

        JSArray clipsJson = call.getArray("clips");
        if (clipsJson == null || clipsJson.length() == 0) {
            call.reject("Add at least one video clip to compose.");
            return;
        }

        String title = safeTrim(call.getString("title", ""));
        String subtitle = safeTrim(call.getString("subtitle", ""));
        String titlePosition = call.getString("titlePosition", "bottom");
        String titleMode = call.getString("titleMode", "first"); // "first" | "all"
        float titleDurationSec = Math.max(0f, call.getFloat("titleDurationSec", 5f));
        String captionPosition = call.getString("captionPosition", "bottom");
        float defaultCaptionDurationSec = Math.max(0f, call.getFloat("captionDurationSec", 5f));
        String resolution = call.getString("resolution", "1080p"); // "1080p" | "4k"
        String blurStrength = call.getString("blurStrength", "medium"); // "soft" | "medium" | "heavy"
        float originalVolume = clamp01(call.getFloat("originalVolume", 1.0f));
        String soundtrackUriStr = safeTrim(call.getString("soundtrackUri", ""));
        float soundtrackVolume = clamp01(call.getFloat("soundtrackVolume", 0.35f));
        String outputNameBase = safeTrim(call.getString("outputName", ""));

        final boolean is4k = "4k".equalsIgnoreCase(resolution);
        final int targetW = is4k ? 3840 : 1920;
        final int targetH = is4k ? 2160 : 1080;
        final float blurRadius = "heavy".equalsIgnoreCase(blurStrength)
                ? 0.018f
                : ("soft".equalsIgnoreCase(blurStrength) ? 0.007f : 0.012f);

        Context ctx = getContext();

        // Parse clips + build Media3 Composition on main thread (Transformer requires Looper thread)
        mainHandler.post(() -> {
            try {
                cleanupOverlayBitmaps();

                List<EditedMediaItem> videoItems = new ArrayList<>();
                long totalDurationMs = 0L;

                for (int i = 0; i < clipsJson.length(); i++) {
                    JSONObject c = clipsJson.getJSONObject(i);
                    String uriStr = c.optString("uri", "");
                    if (uriStr.isEmpty()) continue;

                    boolean isPortrait = c.optBoolean("isPortrait", false);
                    boolean clipMute = c.optBoolean("mute", false);
                    String clipCaption = safeTrim(c.optString("caption", ""));
                    long clipDurationMs = c.optLong("durationMs", 0L);
                    if (clipDurationMs <= 0L) {
                        clipDurationMs = probeDurationMs(ctx, Uri.parse(uriStr));
                    }
                    totalDurationMs += Math.max(0L, clipDurationMs);

                    // Video effects for this clip
                    List<Effect> videoEffects = new ArrayList<>();
                    if (isPortrait) {
                        videoEffects.add(new PortraitBlurEffect(targetW, targetH, blurRadius));
                    } else {
                        videoEffects.add(Presentation.createForWidthAndHeight(
                                targetW, targetH, Presentation.LAYOUT_SCALE_TO_FIT));
                    }

                    // Render optional title + per-clip caption as independent timed overlays
                    boolean showTitleHere = !title.isEmpty() && ("all".equalsIgnoreCase(titleMode) || i == 0);
                    String activeTitle = showTitleHere ? title : "";
                    String activeSubtitle = showTitleHere ? subtitle : "";
                    double clipCapDurSec = c.has("captionDurationSec")
                            ? c.optDouble("captionDurationSec", defaultCaptionDurationSec)
                            : defaultCaptionDurationSec;
                    long titleDurationUs = titleDurationSec > 0f ? Math.round(titleDurationSec * 1_000_000.0) : 0L;
                    long captionDurationUs = clipCapDurSec > 0.0 ? Math.round(clipCapDurSec * 1_000_000.0) : 0L;

                    List<TextureOverlay> clipOverlays = new ArrayList<>();
                    if (!activeTitle.isEmpty()) {
                        Bitmap titleBmp = renderTextOverlayBitmap(
                                1920, 1080,
                                activeTitle, activeSubtitle, titlePosition,
                                "", captionPosition
                        );
                        activeOverlayBitmaps.add(titleBmp);
                        clipOverlays.add(new TimedBitmapOverlay(titleBmp, titleDurationUs));
                    }
                    if (!clipCaption.isEmpty()) {
                        String effectiveCaptionPos = captionPosition;
                        if (!activeTitle.isEmpty() && captionPosition.equalsIgnoreCase(titlePosition)) {
                            effectiveCaptionPos = "top".equalsIgnoreCase(titlePosition) ? "bottom" : "top";
                        }
                        Bitmap captionBmp = renderTextOverlayBitmap(
                                1920, 1080,
                                "", "", titlePosition,
                                clipCaption, effectiveCaptionPos
                        );
                        activeOverlayBitmaps.add(captionBmp);
                        clipOverlays.add(new TimedBitmapOverlay(captionBmp, captionDurationUs));
                    }
                    if (!clipOverlays.isEmpty()) {
                        videoEffects.add(new OverlayEffect(ImmutableList.copyOf(clipOverlays)));
                    }

                    // Audio effects for this clip
                    boolean removeClipAudio = clipMute || originalVolume <= 0.01f;
                    List<AudioProcessor> audioProcessors = new ArrayList<>();
                    if (!removeClipAudio && Math.abs(originalVolume - 1.0f) > 0.02f) {
                        audioProcessors.add(new VolumeAudioProcessor(originalVolume));
                    }

                    MediaItem mediaItem = MediaItem.fromUri(Uri.parse(uriStr));
                    EditedMediaItem.Builder itemBuilder = new EditedMediaItem.Builder(mediaItem)
                            .setEffects(new Effects(audioProcessors, videoEffects));
                    if (removeClipAudio) {
                        itemBuilder.setRemoveAudio(true);
                    }
                    videoItems.add(itemBuilder.build());
                }

                if (videoItems.isEmpty()) {
                    call.reject("No valid video clips found.");
                    return;
                }

                List<EditedMediaItemSequence> sequences = new ArrayList<>();
                sequences.add(new EditedMediaItemSequence.Builder(videoItems).build());

                // Optional soundtrack audio sequence (trimmed/looped to match total video duration)
                if (!soundtrackUriStr.isEmpty() && soundtrackVolume > 0.01f && totalDurationMs > 0L) {
                    Uri audioUri = Uri.parse(soundtrackUriStr);
                    long audioDurMs = probeDurationMs(ctx, audioUri);
                    if (audioDurMs <= 0L) audioDurMs = totalDurationMs;

                    List<EditedMediaItem> audioItems = new ArrayList<>();
                    long remainingMs = totalDurationMs;
                    int safetyLoops = 0;
                    while (remainingMs > 250L && safetyLoops < 20) {
                        long segMs = Math.min(remainingMs, audioDurMs);
                        MediaItem.Builder audioItemBuilder = new MediaItem.Builder().setUri(audioUri);
                        if (segMs < audioDurMs) {
                            audioItemBuilder.setClippingConfiguration(
                                    new MediaItem.ClippingConfiguration.Builder()
                                            .setStartPositionMs(0L)
                                            .setEndPositionMs(segMs)
                                            .build());
                        }
                        List<AudioProcessor> musicProcs = new ArrayList<>();
                        if (Math.abs(soundtrackVolume - 1.0f) > 0.02f) {
                            musicProcs.add(new VolumeAudioProcessor(soundtrackVolume));
                        }
                        EditedMediaItem musicEdited = new EditedMediaItem.Builder(audioItemBuilder.build())
                                .setRemoveVideo(true)
                                .setEffects(new Effects(musicProcs, ImmutableList.of()))
                                .build();
                        audioItems.add(musicEdited);
                        remainingMs -= segMs;
                        safetyLoops++;
                    }

                    if (!audioItems.isEmpty()) {
                        sequences.add(new EditedMediaItemSequence.Builder(audioItems).build());
                    }
                }

                Composition composition = new Composition.Builder(sequences)
                        .setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL)
                        .build();

                String stamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
                String cleanBase = sanitizeFilename(outputNameBase.isEmpty() ? "Nimue_Stitch_" + stamp : outputNameBase + "_" + stamp);
                String finalDisplayName = cleanBase + ".mp4";

                File tempOut = new File(ctx.getCacheDir(), finalDisplayName);
                if (tempOut.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tempOut.delete();
                }
                activeTempFile = tempOut;
                activeComposeCall = call;

                final long finalTotalDurationMs = totalDurationMs;
                Transformer transformer = new Transformer.Builder(ctx)
                        .setVideoMimeType(is4k ? MimeTypes.VIDEO_H265 : MimeTypes.VIDEO_H264)
                        .setAudioMimeType(MimeTypes.AUDIO_AAC)
                        .addListener(new Transformer.Listener() {
                            @Override
                            public void onCompleted(Composition comp, ExportResult exportResult) {
                                stopProgressPolling();
                                activeTransformer = null;
                                cleanupOverlayBitmaps();

                                emitProgress(100, "saving");
                                ioExecutor.execute(() -> {
                                    try {
                                        Uri savedUri = saveToGallery(ctx, tempOut, finalDisplayName);
                                        long sizeBytes = tempOut.length();
                                        //noinspection ResultOfMethodCallIgnored
                                        tempOut.delete();

                                        JSObject res = new JSObject();
                                        res.put("contentUri", savedUri.toString());
                                        res.put("displayName", finalDisplayName);
                                        res.put("folder", "Movies/Nimue");
                                        res.put("sizeBytes", sizeBytes);
                                        res.put("durationMs", exportResult.durationMs > 0 ? exportResult.durationMs : finalTotalDurationMs);
                                        res.put("width", exportResult.width > 0 ? exportResult.width : targetW);
                                        res.put("height", exportResult.height > 0 ? exportResult.height : targetH);

                                        PluginCall pending = activeComposeCall;
                                        activeComposeCall = null;
                                        activeTempFile = null;
                                        if (pending != null) {
                                            mainHandler.post(() -> pending.resolve(res));
                                        }
                                    } catch (Exception e) {
                                        Log.e(TAG, "Failed saving stitched video to gallery", e);
                                        PluginCall pending = activeComposeCall;
                                        activeComposeCall = null;
                                        activeTempFile = null;
                                        if (pending != null) {
                                            mainHandler.post(() -> pending.reject("Export finished but failed to save to Gallery: " + e.getMessage()));
                                        }
                                    }
                                });
                            }

                            @Override
                            public void onError(Composition comp, ExportResult exportResult, ExportException exportException) {
                                Log.e(TAG, "Media3 export failed", exportException);
                                stopProgressPolling();
                                activeTransformer = null;
                                cleanupOverlayBitmaps();
                                if (activeTempFile != null && activeTempFile.exists()) {
                                    //noinspection ResultOfMethodCallIgnored
                                    activeTempFile.delete();
                                }
                                activeTempFile = null;

                                PluginCall pending = activeComposeCall;
                                activeComposeCall = null;
                                if (pending != null) {
                                    String msg = exportException.getMessage() != null
                                            ? exportException.getMessage()
                                            : "Video export failed (error code " + exportException.errorCode + ")";
                                    pending.reject(msg);
                                }
                            }
                        })
                        .build();

                activeTransformer = transformer;
                emitProgress(0, "composing");
                transformer.start(composition, tempOut.getAbsolutePath());
                startProgressPolling();
            } catch (Exception e) {
                Log.e(TAG, "Failed to start composition", e);
                cleanupOverlayBitmaps();
                activeTransformer = null;
                activeComposeCall = null;
                call.reject("Could not start video stitch: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void cancelCompose(PluginCall call) {
        mainHandler.post(() -> {
            stopProgressPolling();
            if (activeTransformer != null) {
                try {
                    activeTransformer.cancel();
                } catch (Exception ignored) {
                }
                activeTransformer = null;
            }
            cleanupOverlayBitmaps();
            if (activeTempFile != null && activeTempFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                activeTempFile.delete();
            }
            activeTempFile = null;
            if (activeComposeCall != null) {
                activeComposeCall.reject("Cancelled by user");
                activeComposeCall = null;
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void shareVideo(PluginCall call) {
        String uriStr = safeTrim(call.getString("contentUri", ""));
        if (uriStr.isEmpty()) {
            call.reject("Missing contentUri");
            return;
        }
        try {
            Uri uri = Uri.parse(uriStr);
            Intent share = new Intent(Intent.ACTION_SEND);
            share.setType("video/mp4");
            share.putExtra(Intent.EXTRA_STREAM, uri);
            share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(share, "Share stitched video");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to open share sheet: " + e.getMessage());
        }
    }

    // ── Progress Polling ─────────────────────────────────────────────────────

    private void startProgressPolling() {
        stopProgressPolling();
        final ProgressHolder holder = new ProgressHolder();
        progressPoller = new Runnable() {
            @Override
            public void run() {
                if (activeTransformer == null) return;
                int state = activeTransformer.getProgress(holder);
                if (state == Transformer.PROGRESS_STATE_AVAILABLE) {
                    emitProgress(Math.max(0, Math.min(99, holder.progress)), "composing");
                }
                mainHandler.postDelayed(this, 250);
            }
        };
        mainHandler.postDelayed(progressPoller, 250);
    }

    private void stopProgressPolling() {
        if (progressPoller != null) {
            mainHandler.removeCallbacks(progressPoller);
            progressPoller = null;
        }
    }

    private void emitProgress(int progress, String state) {
        JSObject data = new JSObject();
        data.put("progress", progress);
        data.put("state", state);
        notifyListeners("composeProgress", data);
    }

    private void cleanupOverlayBitmaps() {
        for (Bitmap b : activeOverlayBitmaps) {
            if (b != null && !b.isRecycled()) {
                b.recycle();
            }
        }
        activeOverlayBitmaps.clear();
    }

    // ── Media Inspection Helpers ─────────────────────────────────────────────

    private void takePersistableRead(Context ctx, Uri uri) {
        try {
            ctx.getContentResolver().takePersistableUriPermission(
                    uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception ignored) {
            // Some document providers grant temporary read access only; still valid for this session.
        }
    }


    private androidx.activity.result.ActivityResultLauncher<androidx.activity.result.IntentSenderRequest> trashLauncher;
    private PluginCall trashCall;

    @Override
    public void load() {
        super.load();
        trashLauncher = getBridge().registerForActivityResult(
            new androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult(),
            result -> {
                PluginCall pending = trashCall;
                trashCall = null;
                if (pending == null) return;
                JSObject response = new JSObject();
                response.put("confirmed", result.getResultCode() == Activity.RESULT_OK);
                pending.resolve(response);
            });
    }

    // Only Android's local Media Documents provider can identify a trashable video.
    // Never infer a deletion target by searching for a matching display name.
    private Uri localVideo(Uri input) {
        if (Build.VERSION.SDK_INT < 30 || !"content".equals(input.getScheme()) ||
            !"com.android.providers.media.documents".equals(input.getAuthority())) throw new IllegalArgumentException();
        String doc = android.provider.DocumentsContract.getDocumentId(input);
        if (!doc.matches("video:[1-9][0-9]*")) throw new IllegalArgumentException();
        return android.content.ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
            Long.parseLong(doc.substring(6)));
    }

    private String localStamp(Uri input) throws Exception {
        Uri local = localVideo(input);
        String[] cols = { android.provider.DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            android.provider.DocumentsContract.Document.COLUMN_SIZE, android.provider.DocumentsContract.Document.COLUMN_LAST_MODIFIED };
        try (Cursor row = getContext().getContentResolver().query(input, cols, null, null, null)) {
            if (row == null || !row.moveToFirst() || row.isNull(0) || row.getLong(1)<=0 || row.getLong(2)<=0)
                throw new IllegalStateException();
            return local + "|" + row.getLong(1) + "|" + row.getLong(2) + "|" + row.getString(0);
        }
    }

    @PluginMethod
    public void checkArchive(PluginCall call) {
        String id = call.getString("id", "");
        if (!id.matches("[A-Za-z0-9_-]{11}")) { call.reject("Invalid YouTube ID"); return; }
        ioExecutor.execute(() -> {
            java.net.HttpURLConnection conn = null;
            try {
                String base = "https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3D";
                conn = (java.net.HttpURLConnection)new java.net.URL(base + id).openConnection();
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(10000);
                conn.setUseCaches(false);
                conn.setInstanceFollowRedirects(false);
                if (conn.getResponseCode()!=200) throw new java.io.IOException();
                try (java.io.BufferedReader reader = new java.io.BufferedReader(new java.io.InputStreamReader(conn.getInputStream(), "UTF-8"))) {
                    StringBuilder text = new StringBuilder();
                    String line;
                    while ((line=reader.readLine())!=null && text.length()<64000) text.append(line);
                    org.json.JSONObject data = new org.json.JSONObject(text.toString());
                    if (!"video".equals(data.getString("type")) || !"YouTube".equals(data.getString("provider_name")))
                        throw new java.io.IOException();
                    JSObject out = new JSObject();
                    out.put("title",data.getString("title"));
                    out.put("author",data.getString("author_name"));
                    call.resolve(out);
                }
            } catch (Exception e) { call.reject("YouTube could not confirm this link. Keep the originals and retry after processing."); }
            finally { if (conn!=null) conn.disconnect(); }
        });
    }

    @PluginMethod
    public void trashSources(PluginCall call) {
        if (Build.VERSION.SDK_INT < 30) { call.reject("Local trash requires Android 11 or later."); return; }
        ioExecutor.execute(() -> {
            try {
                Uri output = Uri.parse(call.getString("output",""));
                if (!MediaStore.AUTHORITY.equals(output.getAuthority()) || !"content".equals(output.getScheme()))
                    throw new IllegalStateException();
                try (android.os.ParcelFileDescriptor fd = getContext().getContentResolver().openFileDescriptor(output, "r")) {
                    if (fd==null || fd.getStatSize()<=0) throw new IllegalStateException();
                }
                JSArray inputs = call.getArray("clips");
                if (inputs==null || inputs.length()==0 || inputs.length()>2000) throw new IllegalArgumentException();
                java.util.LinkedHashSet<Uri> sources = new java.util.LinkedHashSet<>();
                for (int i=0;i<inputs.length();i++) {
                    org.json.JSONObject item = inputs.getJSONObject(i);
                    Uri input = Uri.parse(item.getString("uri"));
                    Uri local = localVideo(input);
                    if (local.getLastPathSegment().equals(output.getLastPathSegment()) ||
                        !localStamp(input).equals(item.getString("localStamp"))) throw new IllegalArgumentException();
                    sources.add(local);
                }
                android.app.PendingIntent request = MediaStore.createTrashRequest(getContext().getContentResolver(),sources,true);
                mainHandler.post(() -> {
                    if (trashCall!=null) {call.reject("Another cleanup is pending.");return;}
                    trashCall=call;
                    try { trashLauncher.launch(new androidx.activity.result.IntentSenderRequest.Builder(request).build()); }
                    catch (Exception e) { trashCall=null; call.reject("Could not open Android trash confirmation."); }
                });
            } catch(Exception e) {call.reject("The export or an original is missing, changed or unavailable. Cleanup stopped.");}
        });
    }

    private JSObject inspectVideo(Context ctx, Uri uri) {
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            mmr.setDataSource(ctx, uri);
            int rawW = parseIntSafe(mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH), 1920);
            int rawH = parseIntSafe(mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT), 1080);
            int rot = parseIntSafe(mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION), 0);
            long durMs = parseLongSafe(mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION), 0L);

            boolean swapped = (rot == 90 || rot == 270);
            int displayW = swapped ? rawH : rawW;
            int displayH = swapped ? rawW : rawH;
            boolean isPortrait = displayH > displayW;

            String thumbDataUrl = "";
            try {
                Bitmap frame = mmr.getFrameAtTime(Math.min(500_000L, durMs * 500L), MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                if (frame != null) {
                    int maxDim = 180;
                    float scale = Math.min(1f, (float) maxDim / Math.max(frame.getWidth(), frame.getHeight()));
                    Bitmap small = Bitmap.createScaledBitmap(
                            frame,
                            Math.max(1, Math.round(frame.getWidth() * scale)),
                            Math.max(1, Math.round(frame.getHeight() * scale)),
                            true);
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    small.compress(Bitmap.CompressFormat.JPEG, 72, baos);
                    thumbDataUrl = "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                    if (small != frame) small.recycle();
                    frame.recycle();
                }
            } catch (Exception ignored) {
            }

            JSObject obj = new JSObject();
            obj.put("uri", uri.toString());
            try { obj.put("localStamp", localStamp(uri)); }
            catch (Exception ignored) { /* Remote or unidentified clips stay read-only. */ }
            obj.put("name", queryDisplayName(ctx, uri, "clip.mp4"));
            obj.put("durationMs", durMs);
            obj.put("width", displayW);
            obj.put("height", displayH);
            obj.put("rotation", rot);
            obj.put("isPortrait", isPortrait);
            obj.put("thumbnailDataUrl", thumbDataUrl);
            return obj;
        } catch (Exception e) {
            Log.w(TAG, "Failed to inspect video " + uri, e);
            return null;
        } finally {
            try {
                mmr.release();
            } catch (Exception ignored) {
            }
        }
    }

    private JSObject inspectAudio(Context ctx, Uri uri) {
        JSObject obj = new JSObject();
        obj.put("uri", uri.toString());
        obj.put("name", queryDisplayName(ctx, uri, "soundtrack.mp3"));
        obj.put("durationMs", probeDurationMs(ctx, uri));
        return obj;
    }

    private long probeDurationMs(Context ctx, Uri uri) {
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            mmr.setDataSource(ctx, uri);
            return parseLongSafe(mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION), 0L);
        } catch (Exception e) {
            return 0L;
        } finally {
            try {
                mmr.release();
            } catch (Exception ignored) {
            }
        }
    }

    private String queryDisplayName(Context ctx, Uri uri, String fallback) {
        try (Cursor c = ctx.getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String n = c.getString(idx);
                    if (n != null && !n.trim().isEmpty()) return n.trim();
                }
            }
        } catch (Exception ignored) {
        }
        return fallback;
    }

    // ── Timed Overlay (auto-fade after configurable duration) ───────────────

    private static final class TimedBitmapOverlay extends BitmapOverlay {
        private static final long FADE_US = 400_000L;
        private final Bitmap bitmap;
        private final long durationUs;
        private long firstTimestampUs = -1L;

        TimedBitmapOverlay(Bitmap bitmap, long durationUs) {
            this.bitmap = bitmap;
            this.durationUs = durationUs;
        }

        @Override
        public Bitmap getBitmap(long presentationTimeUs) {
            return bitmap;
        }

        @Override
        public OverlaySettings getOverlaySettings(long presentationTimeUs) {
            if (durationUs <= 0L) {
                return new OverlaySettings.Builder().build();
            }
            if (firstTimestampUs < 0L) {
                firstTimestampUs = presentationTimeUs;
            }
            long elapsedUs = presentationTimeUs - firstTimestampUs;
            float alpha;
            if (elapsedUs >= durationUs) {
                alpha = 0f;
            } else if (durationUs > FADE_US && elapsedUs > durationUs - FADE_US) {
                alpha = Math.max(0f, (float) (durationUs - elapsedUs) / (float) FADE_US);
            } else {
                alpha = 1f;
            }
            return new OverlaySettings.Builder()
                    .setAlphaScale(alpha)
                    .build();
        }
    }

    // ── Canvas Title & Caption Renderer ──────────────────────────────────────

    private Bitmap renderTextOverlayBitmap(
            int w,
            int h,
            String title,
            String subtitle,
            String titlePos,
            String caption,
            String captionPos
    ) {
        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        canvas.drawColor(Color.TRANSPARENT);

        // 1. Optional Title / Subtitle card
        if (!title.isEmpty()) {
            drawTextBanner(
                    canvas, w, h,
                    title, subtitle,
                    titlePos,
                    /* isTitle= */ true
            );
        }

        // 2. Optional per-clip Caption pill (avoid colliding with title if same edge)
        if (!caption.isEmpty()) {
            String effectiveCaptionPos = captionPos;
            if (!title.isEmpty() && captionPos.equalsIgnoreCase(titlePos)) {
                effectiveCaptionPos = "top".equalsIgnoreCase(titlePos) ? "bottom" : "top";
            }
            drawTextBanner(
                    canvas, w, h,
                    caption, "",
                    effectiveCaptionPos,
                    /* isTitle= */ false
            );
        }

        return bmp;
    }

    private void drawTextBanner(
            Canvas canvas,
            int w,
            int h,
            String primaryText,
            String secondaryText,
            String position,
            boolean isTitle
    ) {
        int maxTextWidth = Math.round(w * 0.78f);

        TextPaint titlePaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        titlePaint.setColor(Color.WHITE);
        titlePaint.setTextSize(isTitle ? 64f : 44f);
        titlePaint.setTypeface(Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD));
        titlePaint.setShadowLayer(8f, 0f, 3f, Color.argb(180, 0, 0, 0));

        StaticLayout primaryLayout = StaticLayout.Builder
                .obtain(primaryText, 0, primaryText.length(), titlePaint, maxTextWidth)
                .setAlignment(Layout.Alignment.ALIGN_CENTER)
                .setIncludePad(false)
                .build();

        StaticLayout secondaryLayout = null;
        if (secondaryText != null && !secondaryText.isEmpty()) {
            TextPaint subPaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
            subPaint.setColor(Color.argb(235, 255, 204, 128)); // warm LCARS amber tint
            subPaint.setTextSize(34f);
            subPaint.setTypeface(Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL));
            subPaint.setShadowLayer(6f, 0f, 2f, Color.argb(180, 0, 0, 0));

            secondaryLayout = StaticLayout.Builder
                    .obtain(secondaryText, 0, secondaryText.length(), subPaint, maxTextWidth)
                    .setAlignment(Layout.Alignment.ALIGN_CENTER)
                    .setIncludePad(false)
                    .build();
        }

        float contentW = 0f;
        for (int i = 0; i < primaryLayout.getLineCount(); i++) {
            contentW = Math.max(contentW, primaryLayout.getLineWidth(i));
        }
        if (secondaryLayout != null) {
            for (int i = 0; i < secondaryLayout.getLineCount(); i++) {
                contentW = Math.max(contentW, secondaryLayout.getLineWidth(i));
            }
        }

        float padX = isTitle ? 48f : 36f;
        float padY = isTitle ? 28f : 20f;
        float gap = secondaryLayout != null ? 12f : 0f;
        float boxW = Math.min(w - 120f, contentW + padX * 2f);
        float boxH = primaryLayout.getHeight() + (secondaryLayout != null ? secondaryLayout.getHeight() + gap : 0f) + padY * 2f;

        float left = (w - boxW) * 0.5f;
        float top;
        if ("top".equalsIgnoreCase(position)) {
            top = 64f;
        } else if ("center".equalsIgnoreCase(position)) {
            top = (h - boxH) * 0.5f;
        } else {
            top = h - boxH - 72f;
        }

        // Translucent dark pill with subtle amber accent border
        Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        bgPaint.setColor(Color.argb(175, 10, 12, 18));
        RectF rect = new RectF(left, top, left + boxW, top + boxH);
        canvas.drawRoundRect(rect, 24f, 24f, bgPaint);

        Paint borderPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        borderPaint.setStyle(Paint.Style.STROKE);
        borderPaint.setStrokeWidth(3f);
        borderPaint.setColor(isTitle ? Color.argb(200, 255, 179, 71) : Color.argb(140, 255, 255, 255));
        canvas.drawRoundRect(rect, 24f, 24f, borderPaint);

        float textX = (w - maxTextWidth) * 0.5f;
        canvas.save();
        canvas.translate(textX, top + padY);
        primaryLayout.draw(canvas);
        if (secondaryLayout != null) {
            canvas.translate(0f, primaryLayout.getHeight() + gap);
            secondaryLayout.draw(canvas);
        }
        canvas.restore();
    }

    // ── Save MP4 to Movies/Nimue via MediaStore ──────────────────────────────

    private Uri saveToGallery(Context ctx, File sourceFile, String displayName) throws Exception {
        ContentResolver resolver = ctx.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Video.Media.DISPLAY_NAME, displayName);
        values.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            values.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/Nimue");
            values.put(MediaStore.Video.Media.IS_PENDING, 1);
        }

        Uri itemUri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values);
        if (itemUri == null) {
            throw new IllegalStateException("MediaStore insert returned null");
        }

        try (InputStream in = new FileInputStream(sourceFile);
             OutputStream out = resolver.openOutputStream(itemUri)) {
            if (out == null) throw new IllegalStateException("Could not open MediaStore output stream");
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
            }
            out.flush();
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues done = new ContentValues();
            done.put(MediaStore.Video.Media.IS_PENDING, 0);
            resolver.update(itemUri, done, null, null);
        }
        return itemUri;
    }

    // ── Misc Utils ───────────────────────────────────────────────────────────

    private static String safeTrim(String s) {
        return s == null ? "" : s.trim();
    }

    private static float clamp01(float v) {
        return Math.max(0f, Math.min(1f, v));
    }

    private static int parseIntSafe(String s, int def) {
        try {
            return s == null ? def : Integer.parseInt(s.trim());
        } catch (Exception e) {
            return def;
        }
    }

    private static long parseLongSafe(String s, long def) {
        try {
            return s == null ? def : Long.parseLong(s.trim());
        } catch (Exception e) {
            return def;
        }
    }

    private static String sanitizeFilename(String s) {
        String clean = s.replaceAll("[^a-zA-Z0-9._-]+", "_").replaceAll("^_+|_+$", "");
        return clean.isEmpty() ? "Nimue_Stitch" : clean;
    }
}

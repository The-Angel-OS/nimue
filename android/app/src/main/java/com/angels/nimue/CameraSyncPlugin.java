package com.angels.nimue;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * CameraSyncPlugin — native Android MediaStore photo scanner (photos only, never videos)
 * with on-device downscaling (<=1600px JPEG) for lightweight R2 auto-sync on older devices.
 */
@CapacitorPlugin(
    name = "CameraSync",
    permissions = {
        @Permission(
            alias = "photos",
            strings = {
                Manifest.permission.READ_EXTERNAL_STORAGE
            }
        ),
        @Permission(
            alias = "photos33",
            strings = {
                Manifest.permission.READ_MEDIA_IMAGES
            }
        )
    }
)
public class CameraSyncPlugin extends Plugin {

    private String activePermissionAlias() {
        return Build.VERSION.SDK_INT >= 33 ? "photos33" : "photos";
    }

    private boolean hasPhotoPermission() {
        return getPermissionState(activePermissionAlias()) == PermissionState.GRANTED;
    }

    @PluginMethod
    public void getPhotoPermissionStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasPhotoPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPhotoPermission(PluginCall call) {
        if (hasPhotoPermission()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias(activePermissionAlias(), call, "photoPermissionCallback");
    }

    @PermissionCallback
    private void photoPermissionCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasPhotoPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void isOnWifi(PluginCall call) {
        boolean wifi = false;
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                Network net = cm.getActiveNetwork();
                NetworkCapabilities caps = net != null ? cm.getNetworkCapabilities(net) : null;
                wifi = caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
            }
        } catch (Exception ignored) {
            wifi = false;
        }
        JSObject ret = new JSObject();
        ret.put("wifi", wifi);
        call.resolve(ret);
    }

    @PluginMethod
    public void listFolders(PluginCall call) {
        if (!hasPhotoPermission()) {
            call.reject("Photo permission not granted");
            return;
        }
        Map<String, Integer> counts = new LinkedHashMap<>();
        ContentResolver resolver = getContext().getContentResolver();
        String[] projection = new String[] {
            MediaStore.Images.Media.RELATIVE_PATH
        };
        try (Cursor c = resolver.query(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            projection,
            null,
            null,
            MediaStore.Images.Media.DATE_ADDED + " DESC"
        )) {
            if (c != null) {
                int pathCol = c.getColumnIndex(MediaStore.Images.Media.RELATIVE_PATH);
                while (c.moveToNext()) {
                    String rel = pathCol >= 0 ? c.getString(pathCol) : null;
                    if (rel == null || rel.trim().isEmpty()) continue;
                    String clean = rel.replaceAll("/+$", "");
                    counts.put(clean, counts.getOrDefault(clean, 0) + 1);
                }
            }
        } catch (Exception e) {
            call.reject("Failed to list folders: " + e.getMessage());
            return;
        }

        JSArray arr = new JSArray();
        for (Map.Entry<String, Integer> entry : counts.entrySet()) {
            JSObject o = new JSObject();
            o.put("path", entry.getKey());
            o.put("count", entry.getValue());
            arr.put(o);
        }
        JSObject ret = new JSObject();
        ret.put("folders", arr);
        call.resolve(ret);
    }

    @PluginMethod
    public void scanNewPhotos(PluginCall call) {
        if (!hasPhotoPermission()) {
            call.reject("Photo permission not granted");
            return;
        }
        String folder = call.getString("folder", "DCIM/Camera");
        if (folder == null) folder = "DCIM/Camera";
        folder = folder.replaceAll("/+$", "");
        long sinceMs = call.getLong("sinceMs", 0L);
        long sinceSec = sinceMs > 0 ? (sinceMs + 999L) / 1000L : 0L;
        java.util.Set<String> skipped = new java.util.HashSet<>();
        JSArray prior = call.getArray("uploadedIds");
        if (prior != null) for (int i=0; i<prior.length(); i++) skipped.add(prior.optString(i));
        boolean omitScreenshots = Boolean.TRUE.equals(call.getBoolean("omitScreenshots", false));
        int limit = Math.min(Math.max(call.getInt("limit", 25), 1), 60);

        ContentResolver resolver = getContext().getContentResolver();
        String[] projection = new String[] {
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.DATE_ADDED,
            MediaStore.Images.Media.DATE_TAKEN,
            MediaStore.Images.Media.SIZE,
            MediaStore.Images.Media.MIME_TYPE,
            MediaStore.Images.Media.RELATIVE_PATH
        };

        String selection = MediaStore.Images.Media.RELATIVE_PATH + " = ? AND " + MediaStore.Images.Media.DATE_ADDED + " >= ?";
        String[] selectionArgs = new String[] { folder + "/", String.valueOf(sinceSec) };

        JSArray photos = new JSArray();
        try (Cursor c = resolver.query(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            projection,
            selection,
            selectionArgs,
            MediaStore.Images.Media.DATE_ADDED + " ASC, " + MediaStore.Images.Media._ID + " ASC"
        )) {
            if (c != null) {
                int idCol = c.getColumnIndexOrThrow(MediaStore.Images.Media._ID);
                int nameCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME);
                int takenCol = c.getColumnIndex(MediaStore.Images.Media.DATE_TAKEN);
                int dateCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED);
                int sizeCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.SIZE);
                int mimeCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.MIME_TYPE);
                int relCol = c.getColumnIndex(MediaStore.Images.Media.RELATIVE_PATH);

                int count = 0;
                while (c.moveToNext() && count < limit) {
                    String mime = c.getString(mimeCol);
                    if (mime == null || !mime.startsWith("image/")) continue;
                    if (skipped.contains(String.valueOf(c.getLong(idCol)))) continue;
                    String file = String.valueOf(c.getString(nameCol));
                    String dir = relCol >= 0 ? String.valueOf(c.getString(relCol)) : folder;
                    if (omitScreenshots && (file.matches("(?i)^screenshot[_-].*") ||
                        dir.toLowerCase(java.util.Locale.ROOT).contains("screenshots"))) continue;
                    JSObject item = new JSObject();
                    if (takenCol >= 0 && c.getLong(takenCol) > 0) item.put("takenMs", c.getLong(takenCol));
                    item.put("id", String.valueOf(c.getLong(idCol)));
                    item.put("displayName", c.getString(nameCol));
                    item.put("dateAddedMs", c.getLong(dateCol) * 1000L);
                    item.put("sizeBytes", c.getLong(sizeCol));
                    item.put("mimeType", mime);
                    item.put("folder", relCol >= 0 ? c.getString(relCol) : folder);
                    photos.put(item);
                    count++;
                }
            }
        } catch (Exception e) {
            call.reject("Failed to scan photos: " + e.getMessage());
            return;
        }

        JSObject ret = new JSObject();
        ret.put("photos", photos);
        call.resolve(ret);
    }

    @PluginMethod
    public void readPhotoBase64(PluginCall call) {
        if (!hasPhotoPermission()) {
            call.reject("Photo permission not granted");
            return;
        }
        String idStr = call.getString("id");
        if (idStr == null || idStr.isEmpty()) {
            call.reject("id is required");
            return;
        }
        int maxEdge = Math.min(Math.max(call.getInt("maxEdge", 1600), 640), 2400);
        int quality = Math.min(Math.max(call.getInt("quality", 82), 50), 95);

        try {
            long id = Long.parseLong(idStr);
            Uri uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id);
            ContentResolver resolver = getContext().getContentResolver();

            // Pass 1: read dimensions only (zero OOM on old phones)
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            try (InputStream is = resolver.openInputStream(uri)) {
                BitmapFactory.decodeStream(is, null, bounds);
            }
            int origW = bounds.outWidth;
            int origH = bounds.outHeight;
            if (origW <= 0 || origH <= 0) {
                call.reject("Invalid image dimensions");
                return;
            }

            int inSample = 1;
            int longest = Math.max(origW, origH);
            while ((longest / inSample) > maxEdge * 2) {
                inSample *= 2;
            }

            // Pass 2: decode subsampled bitmap
            BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
            decodeOpts.inSampleSize = inSample;
            Bitmap bmp;
            try (InputStream is2 = resolver.openInputStream(uri)) {
                bmp = BitmapFactory.decodeStream(is2, null, decodeOpts);
            }
            if (bmp == null) {
                call.reject("Could not decode image");
                return;
            }

            // Bake EXIF orientation into pixels before downscaling/compressing so
            // portrait Samsung/Android photos never upload sideways to R2.
            int exifDeg = 0;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                try (InputStream exifIs = resolver.openInputStream(uri)) {
                    if (exifIs != null) {
                        ExifInterface exif = new ExifInterface(exifIs);
                        int orientation = exif.getAttributeInt(
                            ExifInterface.TAG_ORIENTATION,
                            ExifInterface.ORIENTATION_NORMAL
                        );
                        if (orientation == ExifInterface.ORIENTATION_ROTATE_90) exifDeg = 90;
                        else if (orientation == ExifInterface.ORIENTATION_ROTATE_180) exifDeg = 180;
                        else if (orientation == ExifInterface.ORIENTATION_ROTATE_270) exifDeg = 270;
                    }
                } catch (Exception ignored) {
                    // Best-effort EXIF read; fall back to raw bitmap orientation
                }
            }
            if (exifDeg != 0) {
                Matrix m = new Matrix();
                m.postRotate(exifDeg);
                Bitmap rotated = Bitmap.createBitmap(bmp, 0, 0, bmp.getWidth(), bmp.getHeight(), m, true);
                if (rotated != bmp) bmp.recycle();
                bmp = rotated;
            }

            // Resize proportionally to <= maxEdge
            int w = bmp.getWidth();
            int h = bmp.getHeight();
            if (Math.max(w, h) > maxEdge) {
                float scale = (float) maxEdge / (float) Math.max(w, h);
                int nw = Math.max(1, Math.round(w * scale));
                int nh = Math.max(1, Math.round(h * scale));
                Bitmap scaled = Bitmap.createScaledBitmap(bmp, nw, nh, true);
                if (scaled != bmp) bmp.recycle();
                bmp = scaled;
            }

            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.JPEG, quality, baos);
            int finalW = bmp.getWidth();
            int finalH = bmp.getHeight();
            bmp.recycle();

            byte[] bytes = baos.toByteArray();
            String b64 = Base64.encodeToString(bytes, Base64.NO_WRAP);

            JSObject ret = new JSObject();
            ret.put("base64", b64);
            ret.put("mimeType", "image/jpeg");
            ret.put("width", finalW);
            ret.put("height", finalH);
            ret.put("sizeBytes", bytes.length);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to read photo: " + e.getMessage());
        }
    }
}

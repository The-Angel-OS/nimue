package com.angels.nimue;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.webkit.PermissionRequest;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

import java.util.ArrayList;
import java.util.List;

/**
 * MainActivity — Capacitor shell, plus WebRTC media-permission bridging.
 *
 * LiveKit voice/video runs in the WebView via getUserMedia. An Android WebView
 * does NOT auto-grant those requests, so without this the mic/camera silently
 * fail (shows up as a generic "could not connect"). We override the WebChromeClient
 * to (1) request the matching OS-level runtime permission if missing, then
 * (2) grant the WebView's media request. OS permissions stay enforced separately.
 */
public class MainActivity extends BridgeActivity {
    private static final int REQ_MEDIA = 9001;
    private static final int REQ_MIC_EAGER = 9002;
    private PermissionRequest pendingRequest;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Register local plugins BEFORE super.onCreate() so the bridge picks them up.
        registerPlugin(MileageFilePlugin.class);
        registerPlugin(AudioModePlugin.class);
        registerPlugin(CameraSyncPlugin.class);
        registerPlugin(VideoComposerPlugin.class);
        super.onCreate(savedInstanceState);

        // Allow the WebView to start audio/video capture without a prior user
        // gesture — LiveKit's setMicrophoneEnabled() calls getUserMedia
        // programmatically, which a gesture gate would silently block.
        this.bridge.getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);

        this.bridge.getWebView().setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, android.webkit.GeolocationPermissions.Callback callback) {
                if ("https://localhost".equals(origin) || "https://localhost/".equals(origin)) {
                    super.onGeolocationPermissionsShowPrompt(origin, callback);
                } else {
                    callback.invoke(origin, false, false);
                }
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> handleWebPermission(request));
            }
        });

        // Request RECORD_AUDIO eagerly at startup so the OS runtime permission is
        // already granted by the time the user taps "Join voice". This avoids the
        // fragile path where the WebView's getUserMedia PermissionRequest is
        // abandoned while the OS permission dialog is up (the mic-never-starts bug).
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(
                this, new String[]{ Manifest.permission.RECORD_AUDIO }, REQ_MIC_EAGER);
        }
    }

    private void handleWebPermission(PermissionRequest request) {
        List<String> need = new ArrayList<>();
        for (String r : request.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)
                    && ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                            != PackageManager.PERMISSION_GRANTED) {
                need.add(Manifest.permission.RECORD_AUDIO);
            }
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)
                    && ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                            != PackageManager.PERMISSION_GRANTED) {
                need.add(Manifest.permission.CAMERA);
            }
        }
        if (!need.isEmpty()) {
            pendingRequest = request;
            ActivityCompat.requestPermissions(this, need.toArray(new String[0]), REQ_MEDIA);
        } else {
            request.grant(request.getResources());
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        // Eager mic grant at startup — nothing to resolve, the result just primes
        // the OS permission so the later WebView request grants synchronously.
        if (requestCode == REQ_MIC_EAGER) return;
        if (requestCode != REQ_MEDIA || pendingRequest == null) return;
        boolean allGranted = grantResults.length > 0;
        for (int g : grantResults) {
            if (g != PackageManager.PERMISSION_GRANTED) allGranted = false;
        }
        if (allGranted) {
            pendingRequest.grant(pendingRequest.getResources());
        } else {
            pendingRequest.deny();
        }
        pendingRequest = null;
    }
}

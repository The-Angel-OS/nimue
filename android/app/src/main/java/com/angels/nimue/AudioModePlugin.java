package com.angels.nimue;

import android.content.Context;
import android.media.AudioManager;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * AudioMode — put the device into voice-communication mode for a LiveKit call.
 *
 * In the WebView, WebRTC audio defaults to the MEDIA stream, so calls route
 * through the music path: no hardware echo cancellation / AGC, higher latency,
 * and the choppy, tinny quality you hear. Switching AudioManager to
 * MODE_IN_COMMUNICATION for the duration of a call moves audio onto the VoIP
 * path (HW AEC/AGC, low-latency, proper routing) — the difference between
 * "partially works" and therapist-grade voice. We restore the prior mode on
 * leave so nothing else on the phone is affected.
 */
@CapacitorPlugin(name = "AudioMode")
public class AudioModePlugin extends Plugin {

    private int previousMode = AudioManager.MODE_NORMAL;
    private boolean previousSpeaker = false;
    private boolean active = false;

    @PluginMethod
    public void setCommunicationMode(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", Boolean.TRUE);
        boolean speaker = call.getBoolean("speakerphone", Boolean.TRUE);

        AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        if (am == null) {
            call.reject("AudioManager unavailable");
            return;
        }

        if (enabled) {
            if (!active) {
                previousMode = am.getMode();
                previousSpeaker = am.isSpeakerphoneOn();
                active = true;
            }
            am.setMode(AudioManager.MODE_IN_COMMUNICATION);
            // Hands-free by default (speaker); earpiece routing is a later toggle.
            am.setSpeakerphoneOn(speaker);
        } else if (active) {
            am.setMode(previousMode);
            am.setSpeakerphoneOn(previousSpeaker);
            active = false;
        }
        call.resolve();
    }
}

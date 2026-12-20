package com.angels.nimue;

import androidx.annotation.OptIn;
import androidx.media3.common.C;
import androidx.media3.common.audio.BaseAudioProcessor;
import androidx.media3.common.util.UnstableApi;

import java.nio.ByteBuffer;

/**
 * VolumeAudioProcessor — Lightweight 16-bit PCM gain processor for Media3 Transformer.
 *
 * Used to balance original clip audio volume against an optional soundtrack track
 * during multi-sequence composition.
 */
@OptIn(markerClass = UnstableApi.class)
public final class VolumeAudioProcessor extends BaseAudioProcessor {

    private final float gain;

    public VolumeAudioProcessor(float gain) {
        this.gain = Math.max(0f, Math.min(2f, gain));
    }

    @Override
    protected AudioFormat onConfigure(AudioFormat inputAudioFormat)
            throws UnhandledAudioFormatException {
        if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT) {
            throw new UnhandledAudioFormatException(inputAudioFormat);
        }
        return inputAudioFormat;
    }

    @Override
    public void queueInput(ByteBuffer inputBuffer) {
        int remaining = inputBuffer.remaining();
        if (remaining == 0) {
            return;
        }
        ByteBuffer outputBuffer = replaceOutputBuffer(remaining);
        while (inputBuffer.remaining() >= 2) {
            short sample = inputBuffer.getShort();
            int scaled = Math.round(sample * gain);
            if (scaled > Short.MAX_VALUE) scaled = Short.MAX_VALUE;
            else if (scaled < Short.MIN_VALUE) scaled = Short.MIN_VALUE;
            outputBuffer.putShort((short) scaled);
        }
        outputBuffer.flip();
    }
}

package com.angels.nimue;
import static org.junit.Assert.*;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import org.junit.Test;

public class VolumeAudioProcessorTest {
    private void check(float gain, int... expected) {
        VolumeAudioProcessor processor = new VolumeAudioProcessor(gain);
        ByteBuffer bytes = ByteBuffer.allocateDirect(10).order(ByteOrder.nativeOrder());
        for (int sample : new int[]{-25000,-42,0,42,25000}) bytes.putShort((short)sample);
        bytes.flip();
        processor.queueInput(bytes);
        assertFalse(bytes.hasRemaining());
        ByteBuffer result = processor.getOutput().order(ByteOrder.nativeOrder());
        for (int value : expected) assertEquals(value, result.getShort());
        assertFalse(result.hasRemaining());
    }
    @Test public void gainAndClamp() {
        check(1f,-25000,-42,0,42,25000);
        check(.5f,-12500,-21,0,21,12500);
        check(-1f,0,0,0,0,0);
        check(3f,-32768,-84,0,84,32767);
    }
}

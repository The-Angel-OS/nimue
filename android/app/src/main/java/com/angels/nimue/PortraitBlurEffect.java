package com.angels.nimue;

import android.content.Context;
import android.opengl.GLES20;

import androidx.annotation.OptIn;
import androidx.media3.common.VideoFrameProcessingException;
import androidx.media3.common.util.GlProgram;
import androidx.media3.common.util.GlUtil;
import androidx.media3.common.util.Size;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.effect.BaseGlShaderProgram;
import androidx.media3.effect.GlEffect;
import androidx.media3.effect.GlShaderProgram;

/**
 * PortraitBlurEffect — GPU-accelerated 16:9 pillarbox-blur compositor for portrait clips.
 *
 * When a portrait video (aspect < target 16:9) is stitched alongside landscape clips,
 * this OpenGL ES fragment shader renders a zoomed-in, Gaussian-blurred, slightly darkened
 * copy of the video to fill the 16:9 frame, then composites the crisp portrait video
 * centered on top with a subtle soft edge shadow. Runs zero-copy on the Adreno GPU.
 */
@OptIn(markerClass = UnstableApi.class)
public final class PortraitBlurEffect implements GlEffect {

    private final int targetWidth;
    private final int targetHeight;
    private final float blurRadius;

    public PortraitBlurEffect(int targetWidth, int targetHeight, float blurRadius) {
        this.targetWidth = targetWidth;
        this.targetHeight = targetHeight;
        this.blurRadius = blurRadius;
    }

    @Override
    public GlShaderProgram toGlShaderProgram(Context context, boolean useHdr)
            throws VideoFrameProcessingException {
        return new PortraitBlurShaderProgram(useHdr, targetWidth, targetHeight, blurRadius);
    }

    private static final class PortraitBlurShaderProgram extends BaseGlShaderProgram {

        private static final String VERTEX_SHADER =
                "attribute vec4 aFramePosition;\n" +
                "varying vec2 vTexCoord;\n" +
                "void main() {\n" +
                "  gl_Position = aFramePosition;\n" +
                "  vTexCoord = aFramePosition.xy * 0.5 + 0.5;\n" +
                "}\n";

        private static final String FRAGMENT_SHADER =
                "precision mediump float;\n" +
                "uniform sampler2D uTexSampler;\n" +
                "uniform float uInputAspect;\n" +
                "uniform float uOutputAspect;\n" +
                "uniform float uBlurRadius;\n" +
                "varying vec2 vTexCoord;\n" +
                "\n" +
                "vec4 sampleBlur(vec2 uv, float r) {\n" +
                "  vec4 sum = vec4(0.0);\n" +
                "  float total = 0.0;\n" +
                "  for (int x = -2; x <= 2; x++) {\n" +
                "    for (int y = -2; y <= 2; y++) {\n" +
                "      float fx = float(x);\n" +
                "      float fy = float(y);\n" +
                "      float w = exp(-(fx * fx + fy * fy) / 4.5);\n" +
                "      vec2 off = vec2(fx * r, fy * r * (uInputAspect));\n" +
                "      vec2 c = clamp(uv + off, vec2(0.002), vec2(0.998));\n" +
                "      sum += texture2D(uTexSampler, c) * w;\n" +
                "      total += w;\n" +
                "    }\n" +
                "  }\n" +
                "  return sum / total;\n" +
                "}\n" +
                "\n" +
                "void main() {\n" +
                "  float boxW = clamp(uInputAspect / uOutputAspect, 0.1, 1.0);\n" +
                "  float left = 0.5 - boxW * 0.5;\n" +
                "  float right = 0.5 + boxW * 0.5;\n" +
                "\n" +
                "  if (vTexCoord.x >= left && vTexCoord.x <= right) {\n" +
                "    float fgX = (vTexCoord.x - left) / boxW;\n" +
                "    gl_FragColor = texture2D(uTexSampler, vec2(fgX, vTexCoord.y));\n" +
                "  } else {\n" +
                "    // Zoom-crop vertically so background fills 16:9 without stretching\n" +
                "    float bgY = 0.5 + (vTexCoord.y - 0.5) * boxW;\n" +
                "    vec2 bgUv = vec2(vTexCoord.x, clamp(bgY, 0.002, 0.998));\n" +
                "    vec4 blurred = sampleBlur(bgUv, uBlurRadius);\n" +
                "    // Slight vignette/darken + subtle edge shadow next to portrait frame\n" +
                "    float distToEdge = min(abs(vTexCoord.x - left), abs(vTexCoord.x - right));\n" +
                "    float edgeShadow = mix(0.45, 0.72, smoothstep(0.0, 0.025, distToEdge));\n" +
                "    gl_FragColor = vec4(blurred.rgb * edgeShadow, 1.0);\n" +
                "  }\n" +
                "}\n";

        private final int targetWidth;
        private final int targetHeight;
        private final float blurRadius;
        private final GlProgram glProgram;
        private float inputAspect = 9f / 16f;

        PortraitBlurShaderProgram(boolean useHdr, int targetWidth, int targetHeight, float blurRadius)
                throws VideoFrameProcessingException {
            super(useHdr, /* texturePoolCapacity= */ 1);
            this.targetWidth = targetWidth;
            this.targetHeight = targetHeight;
            this.blurRadius = blurRadius;
            try {
                this.glProgram = new GlProgram(VERTEX_SHADER, FRAGMENT_SHADER);
            } catch (GlUtil.GlException e) {
                throw new VideoFrameProcessingException(e);
            }
            this.glProgram.setBufferAttribute(
                    "aFramePosition",
                    GlUtil.getNormalizedCoordinateBounds(),
                    GlUtil.HOMOGENEOUS_COORDINATE_VECTOR_SIZE);
        }

        @Override
        public Size configure(int inputWidth, int inputHeight) {
            if (inputHeight > 0) {
                this.inputAspect = (float) inputWidth / (float) inputHeight;
            }
            return new Size(targetWidth, targetHeight);
        }

        @Override
        public void drawFrame(int inputTexId, long presentationTimeUs)
                throws VideoFrameProcessingException {
            try {
                glProgram.use();
                glProgram.setSamplerTexIdUniform("uTexSampler", inputTexId, /* texUnitIndex= */ 0);
                glProgram.setFloatUniform("uInputAspect", inputAspect);
                glProgram.setFloatUniform("uOutputAspect", (float) targetWidth / (float) targetHeight);
                glProgram.setFloatUniform("uBlurRadius", blurRadius);
                glProgram.bindAttributesAndUniforms();
                GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
                GlUtil.checkGlError();
            } catch (GlUtil.GlException e) {
                throw new VideoFrameProcessingException(e, presentationTimeUs);
            }
        }

        @Override
        public void release() throws VideoFrameProcessingException {
            super.release();
            try {
                glProgram.delete();
            } catch (GlUtil.GlException e) {
                throw new VideoFrameProcessingException(e);
            }
        }
    }
}

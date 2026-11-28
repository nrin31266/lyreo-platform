package com.lyreo.learner.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

class LearnerAvatarImageTest {

    @Test
    void normalizesAsymmetricJpegsAcrossExifOrientations1_3_6_8ToUpright256Png() throws Exception {
        for (boolean littleEndian : new boolean[]{true, false}) {
            for (int orientation : new int[]{1, 3, 6, 8}) {
                byte[] jpeg = createOrientedTestJpeg(orientation, littleEndian);
                assertThat(LearnerAvatarImage.readJpegExifOrientation(jpeg)).isEqualTo(orientation);

                MockMultipartFile file = new MockMultipartFile(
                    "file",
                    "avatar.jpg",
                    "image/jpeg",
                    jpeg
                );
                byte[] pngBytes = LearnerAvatarImage.normalize(file);

                assertThat(new String(pngBytes, StandardCharsets.ISO_8859_1)).doesNotContain("Exif");
                BufferedImage output = ImageIO.read(new ByteArrayInputStream(pngBytes));
                assertThat(output).isNotNull();
                assertThat(output.getWidth()).isEqualTo(256);
                assertThat(output.getHeight()).isEqualTo(256);

                // Upright expectation: TL=RED, TR=GREEN, BL=BLUE, BR=YELLOW
                assertDominantColor(output.getRGB(32, 32), true, false, false, "TL RED (ori=" + orientation + ")");
                assertDominantColor(output.getRGB(224, 32), false, true, false, "TR GREEN (ori=" + orientation + ")");
                assertDominantColor(output.getRGB(32, 224), false, false, true, "BL BLUE (ori=" + orientation + ")");
                assertDominantColor(output.getRGB(224, 224), true, true, false, "BR YELLOW (ori=" + orientation + ")");
            }
        }
    }

    @Test
    void defaultsToOrientation1ForPngOrMalformedExif() throws Exception {
        BufferedImage img = new BufferedImage(64, 64, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.RED);
        g.fillRect(0, 0, 32, 32);
        g.setColor(Color.GREEN);
        g.fillRect(32, 0, 32, 32);
        g.setColor(Color.BLUE);
        g.fillRect(0, 32, 32, 32);
        g.setColor(Color.YELLOW);
        g.fillRect(32, 32, 32, 32);
        g.dispose();

        ByteArrayOutputStream pngOut = new ByteArrayOutputStream();
        ImageIO.write(img, "png", pngOut);
        byte[] normalizedPng = LearnerAvatarImage.normalize(
            new MockMultipartFile("file", "avatar.png", "image/png", pngOut.toByteArray())
        );
        BufferedImage output = ImageIO.read(new ByteArrayInputStream(normalizedPng));
        assertThat(output.getWidth()).isEqualTo(256);
        assertThat(output.getHeight()).isEqualTo(256);
        assertDominantColor(output.getRGB(32, 32), true, false, false, "PNG TL RED");

        assertThat(LearnerAvatarImage.readJpegExifOrientation(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE1, 0x00, 0x04, 0x00, 0x00}))
            .isEqualTo(1);
    }

    private static byte[] createOrientedTestJpeg(int orientation, boolean littleEndian) throws Exception {
        // Build stored image so that applying `orientation` yields:
        // TL=RED, TR=GREEN, BL=BLUE, BR=YELLOW
        Color tl;
        Color tr;
        Color bl;
        Color br;
        switch (orientation) {
            case 1 -> { tl = Color.RED; tr = Color.GREEN; bl = Color.BLUE; br = Color.YELLOW; }
            case 3 -> { tl = Color.YELLOW; tr = Color.BLUE; bl = Color.GREEN; br = Color.RED; }
            case 6 -> { tl = Color.GREEN; tr = Color.YELLOW; bl = Color.RED; br = Color.BLUE; }
            case 8 -> { tl = Color.BLUE; tr = Color.RED; bl = Color.YELLOW; br = Color.GREEN; }
            default -> throw new IllegalArgumentException("Unsupported test orientation: " + orientation);
        }

        int size = 128;
        BufferedImage img = new BufferedImage(size, size, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(tl);
        g.fillRect(0, 0, size / 2, size / 2);
        g.setColor(tr);
        g.fillRect(size / 2, 0, size / 2, size / 2);
        g.setColor(bl);
        g.fillRect(0, size / 2, size / 2, size / 2);
        g.setColor(br);
        g.fillRect(size / 2, size / 2, size / 2, size / 2);
        g.dispose();

        ByteArrayOutputStream jpegOut = new ByteArrayOutputStream();
        ImageIO.write(img, "jpeg", jpegOut);
        byte[] rawJpeg = jpegOut.toByteArray();

        byte[] app1 = buildExifOrientationApp1(orientation, littleEndian);
        ByteArrayOutputStream combined = new ByteArrayOutputStream(rawJpeg.length + app1.length);
        // SOI (FF D8)
        combined.write(rawJpeg, 0, 2);
        combined.write(app1);
        combined.write(rawJpeg, 2, rawJpeg.length - 2);
        return combined.toByteArray();
    }

    private static byte[] buildExifOrientationApp1(int orientation, boolean littleEndian) {
        // APP1 marker (2) + len (2) + "Exif\0\0" (6) + TIFF header (8) + IFD count (2) + entry (12) + next IFD (4)
        int tiffLen = 8 + 2 + 12 + 4;
        int segmentLen = 2 + 6 + tiffLen;
        byte[] out = new byte[2 + segmentLen];
        int p = 0;
        out[p++] = (byte) 0xFF;
        out[p++] = (byte) 0xE1;
        out[p++] = (byte) ((segmentLen >> 8) & 0xFF);
        out[p++] = (byte) (segmentLen & 0xFF);
        out[p++] = 'E';
        out[p++] = 'x';
        out[p++] = 'i';
        out[p++] = 'f';
        out[p++] = 0;
        out[p++] = 0;

        // TIFF header
        out[p++] = (byte) (littleEndian ? 'I' : 'M');
        out[p++] = (byte) (littleEndian ? 'I' : 'M');
        writeU16(out, p, 0x002A, littleEndian);
        p += 2;
        writeU32(out, p, 8, littleEndian);
        p += 4;

        // IFD0: 1 entry
        writeU16(out, p, 1, littleEndian);
        p += 2;
        writeU16(out, p, 0x0112, littleEndian); // Orientation tag
        p += 2;
        writeU16(out, p, 3, littleEndian); // SHORT
        p += 2;
        writeU32(out, p, 1, littleEndian); // count
        p += 4;
        writeU16(out, p, orientation, littleEndian);
        p += 2;
        writeU16(out, p, 0, littleEndian); // padding
        p += 2;
        writeU32(out, p, 0, littleEndian); // next IFD offset
        return out;
    }

    private static void writeU16(byte[] buf, int pos, int val, boolean littleEndian) {
        if (littleEndian) {
            buf[pos] = (byte) (val & 0xFF);
            buf[pos + 1] = (byte) ((val >> 8) & 0xFF);
        } else {
            buf[pos] = (byte) ((val >> 8) & 0xFF);
            buf[pos + 1] = (byte) (val & 0xFF);
        }
    }

    private static void writeU32(byte[] buf, int pos, long val, boolean littleEndian) {
        if (littleEndian) {
            buf[pos] = (byte) (val & 0xFF);
            buf[pos + 1] = (byte) ((val >> 8) & 0xFF);
            buf[pos + 2] = (byte) ((val >> 16) & 0xFF);
            buf[pos + 3] = (byte) ((val >> 24) & 0xFF);
        } else {
            buf[pos] = (byte) ((val >> 24) & 0xFF);
            buf[pos + 1] = (byte) ((val >> 16) & 0xFF);
            buf[pos + 2] = (byte) ((val >> 8) & 0xFF);
            buf[pos + 3] = (byte) (val & 0xFF);
        }
    }

    private static void assertDominantColor(int rgb, boolean wantRed, boolean wantGreen, boolean wantBlue, String label) {
        int r = (rgb >> 16) & 0xFF;
        int g = (rgb >> 8) & 0xFF;
        int b = rgb & 0xFF;
        if (wantRed) assertThat(r).as(label + " red").isGreaterThan(180);
        else assertThat(r).as(label + " red").isLessThan(80);
        if (wantGreen) assertThat(g).as(label + " green").isGreaterThan(180);
        else assertThat(g).as(label + " green").isLessThan(80);
        if (wantBlue) assertThat(b).as(label + " blue").isGreaterThan(180);
        else assertThat(b).as(label + " blue").isLessThan(80);
    }
}

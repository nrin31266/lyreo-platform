package com.lyreo.learner.api;

import com.lyreo.contracts.errors.RequestValidationException;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Locale;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.multipart.MultipartFile;

final class LearnerAvatarImage {
    private static final int MAX_BYTES = 2 * 1024 * 1024;
    private static final int OUTPUT_SIZE = 256;
    private static final int TAG_ORIENTATION = 0x0112;

    private LearnerAvatarImage() {}

    static byte[] normalize(MultipartFile file) {
        if (file.isEmpty() || file.getSize() > MAX_BYTES) {
            throw new RequestValidationException("Choose a JPEG or PNG image up to 2 MiB");
        }
        final byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException invalidImage) {
            throw unsupported();
        }
        if (bytes.length == 0 || bytes.length > MAX_BYTES) {
            throw new RequestValidationException("Choose a JPEG or PNG image up to 2 MiB");
        }
        try (var contents = new ByteArrayInputStream(bytes); var input = new MemoryCacheImageInputStream(contents)) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw unsupported();
            var reader = readers.next();
            try {
                String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                if (!format.equals("jpeg") && !format.equals("png")) throw unsupported();
                reader.setInput(input, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width < 1 || height < 1 || width > 4096 || height > 4096) {
                    throw new RequestValidationException("Avatar dimensions must be at most 4096 by 4096 pixels");
                }

                int orientation = "jpeg".equals(format) ? readJpegExifOrientation(bytes) : 1;
                int side = Math.min(width, height);
                int stride = Math.max(1, side / (OUTPUT_SIZE * 2));
                var readParams = reader.getDefaultReadParam();
                readParams.setSourceSubsampling(stride, stride, 0, 0);
                var decoded = reader.read(0, readParams);
                var oriented = applyOrientation(decoded, orientation);

                int orientedW = oriented.getWidth();
                int orientedH = oriented.getHeight();
                int cropSide = Math.min(orientedW, orientedH);
                int cropX = (orientedW - cropSide) / 2;
                int cropY = (orientedH - cropSide) / 2;

                var square = new BufferedImage(OUTPUT_SIZE, OUTPUT_SIZE, BufferedImage.TYPE_INT_ARGB);
                var graphics = square.createGraphics();
                try {
                    graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                    graphics.drawImage(
                        oriented,
                        0,
                        0,
                        OUTPUT_SIZE,
                        OUTPUT_SIZE,
                        cropX,
                        cropY,
                        cropX + cropSide,
                        cropY + cropSide,
                        null
                    );
                } finally {
                    graphics.dispose();
                }
                // Re-encode from pixels to discard metadata such as EXIF.
                var png = new ByteArrayOutputStream();
                ImageIO.write(square, "png", png);
                return png.toByteArray();
            } finally {
                reader.dispose();
            }
        } catch (IOException invalidImage) {
            throw unsupported();
        }
    }

    static int readJpegExifOrientation(byte[] bytes) {
        if (bytes == null || bytes.length < 4 || (bytes[0] & 0xFF) != 0xFF || (bytes[1] & 0xFF) != 0xD8) {
            return 1;
        }
        int pos = 2;
        int len = bytes.length;
        while (pos + 1 < len) {
            if ((bytes[pos] & 0xFF) != 0xFF) {
                return 1;
            }
            while (pos < len && (bytes[pos] & 0xFF) == 0xFF) {
                pos++;
            }
            if (pos >= len) {
                return 1;
            }
            int marker = bytes[pos++] & 0xFF;
            if (marker == 0xD9 || marker == 0xDA || marker == 0x00) {
                return 1;
            }
            if (marker == 0xD8 || marker == 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
                continue;
            }
            if (pos + 2 > len) {
                return 1;
            }
            int segmentLen = ((bytes[pos] & 0xFF) << 8) | (bytes[pos + 1] & 0xFF);
            if (segmentLen < 2 || pos + segmentLen > len) {
                return 1;
            }
            if (marker == 0xE1 && segmentLen >= 16) {
                int dataStart = pos + 2;
                if (bytes[dataStart] == 'E'
                    && bytes[dataStart + 1] == 'x'
                    && bytes[dataStart + 2] == 'i'
                    && bytes[dataStart + 3] == 'f'
                    && bytes[dataStart + 4] == 0
                    && bytes[dataStart + 5] == 0) {
                    int orientation = parseTiffOrientation(bytes, dataStart + 6, pos + segmentLen);
                    if (orientation >= 1 && orientation <= 8) {
                        return orientation;
                    }
                }
            }
            pos += segmentLen;
        }
        return 1;
    }

    private static int parseTiffOrientation(byte[] bytes, int tiffStart, int limit) {
        if (tiffStart + 8 > limit) {
            return 1;
        }
        boolean littleEndian;
        if (bytes[tiffStart] == 'I' && bytes[tiffStart + 1] == 'I') {
            littleEndian = true;
        } else if (bytes[tiffStart] == 'M' && bytes[tiffStart + 1] == 'M') {
            littleEndian = false;
        } else {
            return 1;
        }
        if (readU16(bytes, tiffStart + 2, littleEndian) != 0x002A) {
            return 1;
        }
        long ifdOffset = readU32(bytes, tiffStart + 4, littleEndian);
        if (ifdOffset < 8 || ifdOffset > limit - tiffStart - 2) {
            return 1;
        }
        int ifdPos = tiffStart + (int) ifdOffset;
        int entryCount = readU16(bytes, ifdPos, littleEndian);
        for (int i = 0; i < entryCount; i++) {
            int entryPos = ifdPos + 2 + i * 12;
            if (entryPos + 12 > limit) {
                break;
            }
            int tag = readU16(bytes, entryPos, littleEndian);
            if (tag == TAG_ORIENTATION) {
                int type = readU16(bytes, entryPos + 2, littleEndian);
                long count = readU32(bytes, entryPos + 4, littleEndian);
                if (count < 1) {
                    return 1;
                }
                int value = type == 3
                    ? readU16(bytes, entryPos + 8, littleEndian)
                    : (type == 4 ? (int) readU32(bytes, entryPos + 8, littleEndian) : 1);
                return (value >= 1 && value <= 8) ? value : 1;
            }
        }
        return 1;
    }

    private static int readU16(byte[] b, int offset, boolean littleEndian) {
        int b0 = b[offset] & 0xFF;
        int b1 = b[offset + 1] & 0xFF;
        return littleEndian ? (b0 | (b1 << 8)) : ((b0 << 8) | b1);
    }

    private static long readU32(byte[] b, int offset, boolean littleEndian) {
        long b0 = b[offset] & 0xFFL;
        long b1 = b[offset + 1] & 0xFFL;
        long b2 = b[offset + 2] & 0xFFL;
        long b3 = b[offset + 3] & 0xFFL;
        return littleEndian
            ? (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24))
            : ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3);
    }

    static BufferedImage applyOrientation(BufferedImage source, int orientation) {
        if (orientation <= 1 || orientation > 8) {
            return source;
        }
        int w = source.getWidth();
        int h = source.getHeight();
        boolean swapDimensions = orientation >= 5;
        int targetW = swapDimensions ? h : w;
        int targetH = swapDimensions ? w : h;

        AffineTransform tx = switch (orientation) {
            case 2 -> new AffineTransform(-1, 0, 0, 1, w, 0);
            case 3 -> new AffineTransform(-1, 0, 0, -1, w, h);
            case 4 -> new AffineTransform(1, 0, 0, -1, 0, h);
            case 5 -> new AffineTransform(0, 1, 1, 0, 0, 0);
            case 6 -> new AffineTransform(0, 1, -1, 0, h, 0);
            case 7 -> new AffineTransform(0, -1, -1, 0, h, w);
            case 8 -> new AffineTransform(0, -1, 1, 0, 0, w);
            default -> new AffineTransform();
        };

        BufferedImage oriented = new BufferedImage(targetW, targetH, BufferedImage.TYPE_INT_ARGB);
        var g = oriented.createGraphics();
        try {
            g.drawImage(source, tx, null);
        } finally {
            g.dispose();
        }
        return oriented;
    }

    static ResponseEntity<byte[]> response(byte[] png) {
        return ResponseEntity.ok().contentType(MediaType.IMAGE_PNG).cacheControl(CacheControl.noStore())
            .header("X-Content-Type-Options", "nosniff").body(png);
    }

    static ResponseEntity<byte[]> cachedResponse(byte[] png, String etag) {
        return ResponseEntity.ok()
            .contentType(MediaType.IMAGE_PNG)
            .cacheControl(CacheControl.noCache().cachePrivate().mustRevalidate())
            .eTag(etag)
            .header("X-Content-Type-Options", "nosniff")
            .body(png);
    }

    static ResponseEntity<byte[]> notModified(String etag) {
        return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
            .cacheControl(CacheControl.noCache().cachePrivate().mustRevalidate())
            .eTag(etag)
            .build();
    }

    private static RequestValidationException unsupported() {
        return new RequestValidationException("Avatar must be a readable JPEG or PNG image");
    }
}

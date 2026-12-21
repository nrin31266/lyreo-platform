package com.lyreo.learner.api;

import com.lyreo.contracts.errors.RequestValidationException;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.springframework.web.multipart.MultipartFile;

final class FeedbackImage {
    private static final int LIMIT = 2 * 1024 * 1024;

    private FeedbackImage() {}

    static byte[] normalize(MultipartFile file) {
        if (file.isEmpty() || file.getSize() > LIMIT || !"image/png".equals(file.getContentType())) throw invalid();
        try (var stream = file.getInputStream(); var input = new MemoryCacheImageInputStream(stream)) {
            var reader = ImageIO.getImageReadersByFormatName("png").next();
            try {
                reader.setInput(input, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width < 1 || height < 1 || width > 2048 || height > 2048) throw invalid();
                var decoded = reader.read(0);
                var pixels = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
                var graphics = pixels.createGraphics();
                try {
                    graphics.drawImage(decoded, 0, 0, null);
                } finally {
                    graphics.dispose();
                }
                var output = new ByteArrayOutputStream();
                if (!ImageIO.write(pixels, "png", output) || output.size() > LIMIT) throw invalid();
                return output.toByteArray();
            } finally {
                reader.dispose();
            }
        } catch (IOException | IllegalArgumentException malformed) {
            throw invalid();
        }
    }

    private static RequestValidationException invalid() {
        return new RequestValidationException("Choose a PNG up to 2048 by 2048 pixels and 2 MiB");
    }
}

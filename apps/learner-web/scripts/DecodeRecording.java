import com.lyreo.speechassessment.infrastructure.AssessmentAudio;
import java.nio.file.Files;
import java.nio.file.Path;
import javax.sound.sampled.AudioSystem;

class DecodeRecording {
    public static void main(String[] args) throws Exception {
        byte[] recording = Files.readAllBytes(Path.of(args[0]));
        byte[] wav = new AssessmentAudio().prepare(recording, 30);
        try (var audio = AudioSystem.getAudioInputStream(new java.io.ByteArrayInputStream(wav))) {
            var format = audio.getFormat();
            if (format.getChannels() != 1 || format.getSampleRate() != 16_000 ||
                    format.getSampleSizeInBits() != 16 || audio.getFrameLength() <= 0) {
                throw new IllegalStateException("Expected non-empty 16 kHz mono PCM16 from AssessmentAudio");
            }
            System.out.println("AssessmentAudio decoded " + audio.getFrameLength() + " mono frames at 16 kHz");
        }
    }
}

package com.lyreo.lexicon.api;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import com.lyreo.lexicon.application.*;
import com.lyreo.platform.content.AssetStore;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class LexiconAudioControllerTest {
    @Test void servesEditorialAudioWithExistingRangeContract() throws Exception {
        UUID entry=UUID.randomUUID(),recording=UUID.randomUUID(),asset=UUID.randomUUID();
        var service=mock(PronunciationAudioService.class);var assets=mock(AssetStore.class);
        when(service.prepare(entry,recording)).thenReturn(new PronunciationAudioService.Playback(asset,"version",null));
        when(assets.get(asset)).thenReturn(new AssetStore.Asset(asset,"audio/mpeg",10,"recording.mp3",false));
        when(assets.bytes(asset)).thenReturn("0123456789".getBytes());
        var mvc=MockMvcBuilders.standaloneSetup(new LexiconAudioController(service,assets)).build();
        String endpoint="/api/v1/lexicon/"+entry+"/pronunciations/"+recording+"/audio";
        mvc.perform(get(endpoint)).andExpect(status().isOk()).andExpect(content().bytes("0123456789".getBytes()));
        mvc.perform(get(endpoint).header("Range","bytes=2-5")).andExpect(status().isPartialContent()).andExpect(header().string("Content-Range","bytes 2-5/10")).andExpect(content().bytes("2345".getBytes()));
        mvc.perform(get(endpoint).header("Range","bytes=-2")).andExpect(status().isPartialContent()).andExpect(content().bytes("89".getBytes()));
        mvc.perform(get(endpoint).header("Range","bytes=20-30")).andExpect(status().isRequestedRangeNotSatisfiable());
        mvc.perform(get(endpoint).header("Range","bytes=0-1,4-5")).andExpect(status().isRequestedRangeNotSatisfiable());
    }
    @Test void coldPreparationFailureReturnsSafeProblemAndRetryAfter() throws Exception {
        UUID entry=UUID.randomUUID(),recording=UUID.randomUUID();var service=mock(PronunciationAudioService.class);
        when(service.prepare(entry,recording)).thenThrow(new PronunciationAudioException("AUDIO_SOURCE_BUSY",503,120));
        var mvc=MockMvcBuilders.standaloneSetup(new LexiconAudioController(service,mock(AssetStore.class))).build();
        mvc.perform(get("/api/v1/lexicon/"+entry+"/pronunciations/"+recording+"/playback").header("X-Correlation-Id","audio-test"))
            .andExpect(status().isServiceUnavailable()).andExpect(header().string("Retry-After","120"))
            .andExpect(jsonPath("$.code").value("AUDIO_SOURCE_BUSY")).andExpect(jsonPath("$.correlationId").value("audio-test"));
    }
    @Test void missingSourceKeepsNegativeCachingInternalWithoutClientCooldown() throws Exception {
        UUID entry=UUID.randomUUID(),recording=UUID.randomUUID();var service=mock(PronunciationAudioService.class);
        when(service.prepare(entry,recording)).thenThrow(new PronunciationAudioException("AUDIO_SOURCE_NOT_FOUND",404,3600));
        var mvc=MockMvcBuilders.standaloneSetup(new LexiconAudioController(service,mock(AssetStore.class))).build();
        mvc.perform(get("/api/v1/lexicon/"+entry+"/pronunciations/"+recording+"/playback"))
            .andExpect(status().isNotFound()).andExpect(header().doesNotExist("Retry-After"));
    }

}

package com.lyreo.assessment;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.lyreo.platform.content.AssetStore;
import com.lyreo.platform.content.ByteRangeResponses;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class ByteRangeResponsesStreamingTest {

    @Test
    void streamsFullAndSingleRangeWithoutReadingWholeAsset() throws Exception {
        UUID id = UUID.randomUUID();
        byte[] full = "0123456789ABCDEF".getBytes(StandardCharsets.US_ASCII);
        var asset = new AssetStore.Asset(id, "audio/mpeg", full.length, "full.mp3", false);
        var store = mock(AssetStore.class);
        when(store.openStream(id)).thenReturn(new ByteArrayInputStream(full));
        when(store.openRange(id, 4L, 9L)).thenReturn(new ByteArrayInputStream("456789".getBytes(StandardCharsets.US_ASCII)));

        var ok = ByteRangeResponses.stream(asset, store, null);
        assertThat(ok.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(ok.getHeaders().getContentLength()).isEqualTo(16);
        verify(store, never()).openStream(id);
        assertThat(ok.getBody().getInputStream().readAllBytes()).isEqualTo(full);
        verify(store).openStream(id);
        verify(store, never()).bytes(any());

        var partial = ByteRangeResponses.stream(asset, store, "bytes=4-9");
        assertThat(partial.getStatusCode()).isEqualTo(HttpStatus.PARTIAL_CONTENT);
        assertThat(partial.getHeaders().getFirst("Content-Range")).isEqualTo("bytes 4-9/16");
        assertThat(partial.getHeaders().getContentLength()).isEqualTo(6);
        verify(store, never()).openRange(id, 4L, 9L);
        assertThat(partial.getBody().getInputStream().readAllBytes())
            .isEqualTo("456789".getBytes(StandardCharsets.US_ASCII));
        verify(store).openRange(id, 4L, 9L);
        verify(store, never()).bytes(any());
    }

    @Test
    void rejectsInvalidRangeWith416AndNoStoreRead() {
        UUID id = UUID.randomUUID();
        var asset = new AssetStore.Asset(id, "audio/mpeg", 10, "full.mp3", false);
        var store = mock(AssetStore.class);

        var invalid = ByteRangeResponses.stream(asset, store, "bytes=99-120");
        assertThat(invalid.getStatusCode()).isEqualTo(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
        assertThat(invalid.getHeaders().getFirst("Content-Range")).isEqualTo("bytes */10");
        verifyNoInteractions(store);
    }
}

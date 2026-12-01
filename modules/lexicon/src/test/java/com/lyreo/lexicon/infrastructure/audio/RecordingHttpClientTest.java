package com.lyreo.lexicon.infrastructure.audio;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import com.lyreo.lexicon.application.PronunciationAudioException;
import java.net.URI;
import java.time.Duration;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.apache.hc.core5.http.ClassicHttpRequest;
import org.apache.hc.core5.http.ContentType;
import org.apache.hc.core5.http.io.entity.ByteArrayEntity;
import org.apache.hc.core5.http.message.BasicClassicHttpResponse;
import org.junit.jupiter.api.Test;

class RecordingHttpClientTest {
    private final URI url=URI.create("https://upload.wikimedia.org/wikipedia/commons/4/48/audio.mp3");
    @Test void onlySendsAnonymousHeadersAndReadsBoundedAudio() throws Exception {
        var transport=mock(CloseableHttpClient.class);
        when(transport.executeOpen(any(),any(),any())).thenAnswer(call->{
            ClassicHttpRequest req=call.getArgument(1);
            assertThat(req.getFirstHeader("Authorization")).isNull();assertThat(req.getFirstHeader("Cookie")).isNull();
            assertThat(req.getFirstHeader("User-Agent").getValue()).contains("Lyreo");
            var response=new BasicClassicHttpResponse(200);response.setEntity(new ByteArrayEntity(new byte[]{1,2,3},ContentType.create("audio/mpeg")));return response;
        });
        try(var http=new RecordingHttpClient(transport)) {assertThat(http.get(url,10,false,deadline()).bytes()).containsExactly(1,2,3);}
    }
    @Test void aFullyConsumedResponseIsNotCancelledAndCanReuseTheConnection() throws Exception {
        var transport=mock(CloseableHttpClient.class);
        var requests=new java.util.ArrayList<org.apache.hc.client5.http.classic.methods.HttpGet>();
        when(transport.executeOpen(any(),any(),any())).thenAnswer(call->{
            requests.add(call.getArgument(1));
            var response=new BasicClassicHttpResponse(200);
            response.setEntity(new ByteArrayEntity(new byte[]{1,2,3},ContentType.create("audio/mpeg")));
            return response;
        });
        try(var http=new RecordingHttpClient(transport)) {
            http.get(url,10,false,deadline());http.get(url,10,false,deadline());
            assertThat(requests).allSatisfy(request->assertThat(request.isCancelled()).isFalse());
        }
    }
    @Test void refusesRedirectsMissingSourcesWrongMimeAndOversizedBodies() throws Exception {
        for(int status:new int[]{302,404,410,429,200}) {
            var transport=mock(CloseableHttpClient.class);
            var response=new BasicClassicHttpResponse(status);
            response.setHeader("Location","http://169.254.169.254/");response.setHeader("Retry-After","120");
            response.setEntity(new ByteArrayEntity(new byte[20],ContentType.TEXT_HTML));
            when(transport.executeOpen(any(),any(),any())).thenReturn(response);
            try(var http=new RecordingHttpClient(transport)) {
                assertThatThrownBy(()->http.get(url,10,false,deadline())).isInstanceOf(PronunciationAudioException.class);
                if(status==429) {
                    assertThatThrownBy(()->http.get(url,10,false,deadline())).isInstanceOfSatisfying(PronunciationAudioException.class,e->assertThat(e.retryAfterSeconds()).isGreaterThan(0));
                    verify(transport,times(1)).executeOpen(any(),any(),any());
                }
            }
        }
    }
    @Test void blockedUriAndExpiredBudgetNeverReachTheTransport() throws Exception {
        var transport=mock(CloseableHttpClient.class);
        try(var http=new RecordingHttpClient(transport)) {
            assertThatThrownBy(()->http.get(URI.create("https://127.0.0.1/audio.mp3"),10,false,deadline())).isInstanceOf(PronunciationAudioException.class);
            assertThatThrownBy(()->http.get(url,10,false,0)).isInstanceOf(PronunciationAudioException.class);
            verifyNoInteractions(transport);
        }
    }
    @Test void socketTimeoutIsSafeAndDoesNotExposeTheExceptionBody() throws Exception {
        var transport=mock(CloseableHttpClient.class);
        when(transport.executeOpen(any(),any(),any())).thenThrow(new java.net.SocketTimeoutException("secret upstream body"));
        try(var http=new RecordingHttpClient(transport)) {
            assertThatThrownBy(()->http.get(url,10,false,deadline())).isInstanceOf(PronunciationAudioException.class).hasMessageNotContaining("secret");
        }
    }
    @Test void enforcesTheAbsoluteDeadlineWhileWaitingForTheSource() throws Exception {
        var transport=mock(CloseableHttpClient.class);
        when(transport.executeOpen(any(),any(),any())).thenAnswer(call -> {
            var request=(org.apache.hc.client5.http.classic.methods.HttpGet)call.getArgument(1);
            long safetyDeadline=System.nanoTime()+Duration.ofSeconds(2).toNanos();
            while(!request.isCancelled() && System.nanoTime()<safetyDeadline) Thread.sleep(5);
            assertThat(request.isCancelled()).isTrue();
            throw new java.io.IOException("Source cancelled");
        });
        try(var http=new RecordingHttpClient(transport)) {
            assertThatThrownBy(()->http.get(url,10,false,System.nanoTime()+Duration.ofMillis(50).toNanos()))
                .isInstanceOfSatisfying(PronunciationAudioException.class,e->assertThat(e.code()).isEqualTo("AUDIO_SOURCE_TIMEOUT"));
        }
    }
    private static long deadline() {return System.nanoTime()+Duration.ofSeconds(10).toNanos();}
}

package com.lyreo.lexicon.application;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import com.lyreo.contracts.errors.ResourceNotFoundException;
import com.lyreo.lexicon.application.port.*;
import com.lyreo.lexicon.domain.LexiconEntry;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

class PronunciationAudioServiceTest {
    private final UUID entryId=UUID.randomUUID(), recordingId=UUID.randomUUID(), asset=UUID.randomUUID();
    private final LexiconSearchService search=mock(LexiconSearchService.class);
    private final PronunciationAssets assets=mock(PronunciationAssets.class);
    private final RecordingProvider provider=mock(RecordingProvider.class);
    private final Clock clock=Clock.fixed(Instant.parse("2026-12-01T00:00:00Z"),ZoneOffset.UTC);
    private final AudioAttribution attribution=new AudioAttribution("En-uk-hello.ogg","Author","Own work","CC BY 3.0","https://creativecommons.org/licenses/by/3.0/","https://commons.wikimedia.org/wiki/File:En-uk-hello.ogg","revision",false);

    private PronunciationAudioService service(PronunciationAudioCache cache,String namespace) {
        return new PronunciationAudioService(search,cache,provider,assets,namespace,clock);
    }
    private void published(UUID editorialAsset) {
        var sound=new LexiconEntry.Pronunciation(recordingId,UUID.randomUUID(),"UK",null,"En-uk-hello.ogg",
            "https://upload.wikimedia.org/wikipedia/commons/transcoded/4/48/En-uk-hello.ogg/En-uk-hello.ogg.mp3",null,null,"[]",editorialAsset);
        when(search.findById(entryId)).thenReturn(Optional.of(new LexiconEntry(entryId,UUID.randomUUID(),"hello","hello",LexiconEntry.EntryType.WORD,"en","{}","Text license",List.of(),List.of(),List.of(),List.of(sound),List.of())));
    }
    @Test void coldWarmAndRestartReuseOneAssetAndPreserveTheRecordingIdentity() {
        published(null);var cache=new MemoryCache();
        when(provider.fetch(any(),anyLong())).thenReturn(new RecordingProvider.Recording(new byte[]{1,2,3},attribution));
        when(assets.store(anyString(),any(),any())).thenReturn(asset);when(assets.available(asset)).thenReturn(true);
        var first=service(cache,"lexicon-audio/test").prepare(entryId,recordingId);
        var warm=service(cache,"lexicon-audio/test").prepare(entryId,recordingId);
        var restarted=service(cache,"lexicon-audio/test").prepare(entryId,recordingId);
        assertThat(first).isEqualTo(warm).isEqualTo(restarted);
        assertThat(first.attribution()).isEqualTo(attribution);
        verify(provider,times(1)).fetch(any(),anyLong());verify(assets,times(1)).store(anyString(),any(),any());
    }
    @Test void concurrentRequestGetsBoundedRetryInsteadOfDownloadingAgain() throws Exception {
        published(null);var cache=new MemoryCache();var entered=new CountDownLatch(1);var release=new CountDownLatch(1);
        when(provider.fetch(any(),anyLong())).thenAnswer(call->{entered.countDown();assertThat(release.await(5,TimeUnit.SECONDS)).isTrue();return new RecordingProvider.Recording(new byte[]{1},attribution);});
        when(assets.store(anyString(),any(),any())).thenReturn(asset);
        try(var executor=Executors.newVirtualThreadPerTaskExecutor()) {
            var service=service(cache,"lexicon-audio/test");var first=executor.submit(()->service.prepare(entryId,recordingId));
            assertThat(entered.await(5,TimeUnit.SECONDS)).isTrue();
            try {
                assertThatThrownBy(()->service.prepare(entryId,recordingId)).isInstanceOfSatisfying(PronunciationAudioException.class,e->{assertThat(e.status()).isEqualTo(503);assertThat(e.retryAfterSeconds()).isEqualTo(2);});
            } finally {release.countDown();}
            assertThat(first.get(5,TimeUnit.SECONDS).assetId()).isEqualTo(asset);
        }
        verify(provider,times(1)).fetch(any(),anyLong());
    }
    @Test void missingSourceAndRateLimitAreNegativeCachedWithoutUploading() {
        for(var failure:List.of(new PronunciationAudioException("AUDIO_SOURCE_NOT_FOUND",404,3600),new PronunciationAudioException("AUDIO_SOURCE_BUSY",503,60),new PronunciationAudioException("AUDIO_SOURCE_TIMEOUT",503,30))) {
            reset(provider);published(null);var cache=new MemoryCache();
            when(provider.fetch(any(),anyLong())).thenThrow(failure);
            var service=service(cache,"lexicon-audio/test");
            assertThatThrownBy(()->service.prepare(entryId,recordingId)).isSameAs(failure);
            assertThatThrownBy(()->service.prepare(entryId,recordingId)).isInstanceOfSatisfying(PronunciationAudioException.class,e->assertThat(e.code()).isEqualTo(failure.code()));
            verify(provider,times(1)).fetch(any(),anyLong());
        }
        verifyNoInteractions(assets);
    }
    @Test void hiddenEntriesAndWrongRecordingNeverReadTheCacheOrSource() {
        var cache=mock(PronunciationAudioCache.class);
        when(search.findById(entryId)).thenReturn(Optional.empty());
        assertThatThrownBy(()->service(cache,"lexicon-audio/test").prepare(entryId,recordingId)).isInstanceOf(ResourceNotFoundException.class);
        published(null);
        assertThatThrownBy(()->service(cache,"lexicon-audio/test").prepare(entryId,UUID.randomUUID())).isInstanceOf(ResourceNotFoundException.class);
        verifyNoInteractions(cache,provider,assets);
    }
    @Test void publishedEditorialAssetStillWorksWithoutExternalRecordingConfiguration() {
        published(asset);var cache=mock(PronunciationAudioCache.class);
        assertThat(service(cache,"").prepare(entryId,recordingId).assetId()).isEqualTo(asset);
        verifyNoInteractions(cache,provider,assets);
    }
    @Test void noApprovedNamespaceMeansNoDownloadOrStorageWrite() {
        published(null);var cache=mock(PronunciationAudioCache.class);
        assertThatThrownBy(()->service(cache,"").prepare(entryId,recordingId)).isInstanceOfSatisfying(PronunciationAudioException.class,e->assertThat(e.code()).isEqualTo("AUDIO_CACHE_NOT_CONFIGURED"));
        verifyNoInteractions(cache,provider,assets);
    }

    @Test void aMissingObjectIsRepairedThroughTheConfiguredStorageBeforeReadyIsReturned() {
        published(null);var cache=new MemoryCache();
        when(provider.fetch(any(),anyLong())).thenReturn(new RecordingProvider.Recording(new byte[]{1},attribution));
        when(assets.store(anyString(),any(),any())).thenReturn(asset);
        var service=service(cache,"lexicon-audio/runtime-v1");
        service.prepare(entryId,recordingId);
        when(assets.available(asset)).thenReturn(false);
        assertThat(service.prepare(entryId,recordingId).assetId()).isEqualTo(asset);
        verify(provider,times(2)).fetch(any(),anyLong());
        verify(assets,times(2)).store(eq("lexicon-audio/runtime-v1"),any(),any());
    }

    private static final class MemoryCache implements PronunciationAudioCache {
        final AtomicReference<Entry> value=new AtomicReference<>();
        @Override public Optional<Entry> find(String key) {return Optional.ofNullable(value.get());}
        @Override public boolean claim(String key,UUID owner,Instant now,Duration lease) {
            var old=value.get();return (old==null || old.state()==State.FAILED && !old.retryAt().isAfter(now))
                && value.compareAndSet(old,new Entry(State.FETCHING,null,null,null,null,null));
        }
        @Override public boolean ready(String key,UUID owner,UUID asset,String version,AudioAttribution attribution,Instant now) {value.set(new Entry(State.READY,asset,version,attribution,null,null));return true;}
        @Override public void failed(String key,UUID owner,String code,Instant now,Instant retry) {value.set(new Entry(State.FAILED,null,null,null,code,retry));}
        @Override public void expireMissingAsset(String key,UUID asset,Instant now) {value.set(new Entry(State.FAILED,null,null,null,"AUDIO_ASSET_MISSING",now));}
    }
}

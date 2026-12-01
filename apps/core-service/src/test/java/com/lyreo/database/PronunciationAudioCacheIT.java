package com.lyreo.database;

import static org.assertj.core.api.Assertions.*;
import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.lexicon.application.AudioAttribution;
import com.lyreo.lexicon.infrastructure.persistence.JdbcPronunciationAudioCache;
import com.lyreo.lexicon.application.port.PronunciationAudioCache;
import com.lyreo.platform.content.AssetStore;
import com.lyreo.platform.storage.LocalFileObjectStorageAdapter;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;

class PronunciationAudioCacheIT {
    static final PostgreSQLContainer POSTGRES=new PostgreSQLContainer("postgres:18.6-alpine");
    static NamedParameterJdbcTemplate jdbc;
    static byte[] mp3;
    @TempDir Path directory;
    @BeforeAll static void start() throws Exception {
        POSTGRES.start();
        var ds=new DriverManagerDataSource(POSTGRES.getJdbcUrl(),POSTGRES.getUsername(),POSTGRES.getPassword());
        Flyway.configure().dataSource(ds).locations("filesystem:"+Path.of("src/main/resources/db/migration").toAbsolutePath()).load().migrate();
        jdbc=new NamedParameterJdbcTemplate(ds);
        Path fixture=Files.createTempFile("lyreo-recording-fixture-",".mp3");
        try {
            var process=new ProcessBuilder("ffmpeg","-nostdin","-v","error","-f","lavfi","-i","sine=frequency=440:duration=0.15","-codec:a","libmp3lame","-y",fixture.toString()).redirectError(ProcessBuilder.Redirect.DISCARD).start();
            assertThat(process.waitFor(10,TimeUnit.SECONDS)).isTrue();assertThat(process.exitValue()).isZero();mp3=Files.readAllBytes(fixture);
        } finally {Files.deleteIfExists(fixture);}
    }
    @AfterAll static void stop() {POSTGRES.stop();}
    AssetStore assets() {return new AssetStore(jdbc,new LocalFileObjectStorageAdapter(directory),new ObjectMapper());}
    @Test void recordingCacheIsIdempotentAfterRestartAndLegacyUploadStillCreatesIndependentAssets() throws Exception {
        var first=assets().cacheRecording("lexicon-audio/test",mp3,Duration.ofSeconds(10));
        var restarted=assets().cacheRecording("lexicon-audio/test",mp3,Duration.ofSeconds(10));
        assertThat(restarted.id()).isEqualTo(first.id());
        assertThat(assets().recordingBytes(first.id())).isEqualTo(mp3);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM content_asset WHERE id=:id",Map.of("id",first.id()),Long.class)).isEqualTo(1);
        try(var files=Files.walk(directory)) {assertThat(files.filter(Files::isRegularFile).count()).isEqualTo(1);}
        var a=assets().upload("original.mp3",mp3,false,"test");var b=assets().upload("original.mp3",mp3,false,"test");
        assertThat(a.id()).isNotEqualTo(b.id());assertThat(a.synthetic()).isFalse();assertThat(a.filename()).isEqualTo("original.mp3");
    }
    @Test void expiredOwnerCannotPublishOrPoisonANewerClaim() {
        var cache=new JdbcPronunciationAudioCache(jdbc,new ObjectMapper());
        String key="a".repeat(64);UUID owner=UUID.randomUUID(),replacement=UUID.randomUUID();
        Instant past=Instant.now().minusSeconds(120);
        assertThat(cache.claim(key,owner,past,Duration.ofSeconds(60))).isTrue();
        assertThat(cache.claim(key,replacement,Instant.now(),Duration.ofSeconds(60))).isTrue();
        var asset=assets().cacheRecording("lexicon-audio/lease",mp3,Duration.ofSeconds(10));
        var attribution=new AudioAttribution("file","author","credit","CC BY","https://creativecommons.org/licenses/by/3.0/","https://commons.wikimedia.org/wiki/File:Audio.ogg","revision",false);
        assertThat(cache.ready(key,owner,asset.id(),"b".repeat(64),attribution)).isFalse();
        cache.failed(key,owner,"AUDIO_SOURCE_NOT_FOUND",Instant.now().plusSeconds(60));
        assertThat(cache.find(key).orElseThrow().state()).isEqualTo(PronunciationAudioCache.State.FETCHING);
        assertThat(cache.ready(key,replacement,asset.id(),"b".repeat(64),attribution)).isTrue();
        assertThat(new JdbcPronunciationAudioCache(jdbc,new ObjectMapper()).find(key).orElseThrow().assetId()).isEqualTo(asset.id());
    }
    @Test void atomicClaimsHaveExactlyOneWinnerAcrossRepositoryInstances() throws Exception {
        String key="c".repeat(64);
        try(var executor=Executors.newVirtualThreadPerTaskExecutor()) {
            var tasks=new ArrayList<Callable<Boolean>>();
            for(int i=0;i<12;i++) tasks.add(()->new JdbcPronunciationAudioCache(jdbc,new ObjectMapper()).claim(key,UUID.randomUUID(),Instant.now(),Duration.ofSeconds(90)));
            int winners=0;for(var result:executor.invokeAll(tasks)) if(result.get()) winners++;
            assertThat(winners).isEqualTo(1);
        }
    }
    @Test void invalidAndOversizedRecordingsNeverCreateAssets() {
        var store=assets();
        for(byte[] invalid:List.of("<html>not audio</html>".getBytes(),new byte[5*1024*1024+1],"ID3 corrupt recording bytes".getBytes()))
            assertThatThrownBy(()->store.cacheRecording("lexicon-audio/invalid",invalid,Duration.ofSeconds(10))).isInstanceOf(RequestValidationException.class);
    }
    @Test void objectCreationNeverOverwritesAnExistingKey() throws Exception {
        var storage=new LocalFileObjectStorageAdapter(directory);byte[] original="original".getBytes();
        storage.putIfAbsent("lexicon-audio/collision/key","audio/mpeg",original,Duration.ofSeconds(1));
        storage.putIfAbsent("lexicon-audio/collision/key","audio/mpeg","replacement".getBytes(),Duration.ofSeconds(1));
        try(var input=storage.get("lexicon-audio/collision/key")) {assertThat(input.readAllBytes()).isEqualTo(original);}
    }
    @Test void durationLimitAndExpiredBudgetFailBeforePublishing() throws Exception {
        Path longAudio=directory.resolve("long.mp3");
        var process=new ProcessBuilder("ffmpeg","-nostdin","-v","error","-f","lavfi","-i","sine=frequency=440:duration=61","-codec:a","libmp3lame","-y",longAudio.toString()).redirectError(ProcessBuilder.Redirect.DISCARD).start();
        assertThat(process.waitFor(10,TimeUnit.SECONDS)).isTrue();assertThat(process.exitValue()).isZero();
        assertThatThrownBy(()->assets().cacheRecording("lexicon-audio/long",Files.readAllBytes(longAudio),Duration.ofSeconds(10))).isInstanceOf(RequestValidationException.class);
        assertThatThrownBy(()->assets().cacheRecording("lexicon-audio/expired",mp3,Duration.ZERO)).isInstanceOf(RuntimeException.class);
    }
}

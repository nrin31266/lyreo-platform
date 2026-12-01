package com.lyreo.lexicon.application;

import static org.assertj.core.api.Assertions.*;
import com.lyreo.lexicon.domain.LexiconEntry.Pronunciation;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class RecordingSourceTest {
    @Test void keepsSourceIdentityAndDoesNoNetworkWork() {
        var source=RecordingSource.from(sound("https://upload.wikimedia.org/wikipedia/commons/transcoded/4/48/En-uk-hello.ogg/En-uk-hello.ogg.mp3")).orElseThrow();
        assertThat(source.fileTitle()).isEqualTo("En-uk-hello.ogg");
        assertThat(source.cacheKey("lexicon-audio/test")).hasSize(64);
        assertThat(source.cacheKey("lexicon-audio/other")).isNotEqualTo(source.cacheKey("lexicon-audio/test"));
    }
    @Test void acceptsOnlyMediaWikiFirstCharacterCapitalizationAndNfcSpaceNormalization() {
        String url="https://upload.wikimedia.org/wikipedia/commons/transcoded/8/87/En-us-incomplete.ogg/En-us-incomplete.ogg.mp3";
        var original=sound(url);
        var lower=new Pronunciation(original.id(),null,"US",null,"en-us-incomplete.ogg",url,null,null,"[]");
        assertThat(RecordingSource.from(lower)).isPresent();
        assertThat(RecordingSource.from(new Pronunciation(original.id(),null,null,null,"en-US-incomplete.ogg",url,null,null,"[]"))).isEmpty();
        assertThat(RecordingSource.from(new Pronunciation(original.id(),null,null,null,"En-us-incomplete.ogg",url,null,null,"[]"))).isPresent();
        String unicode="https://upload.wikimedia.org/wikipedia/commons/a/ab/É_test.mp3";
        assertThat(RecordingSource.from(new Pronunciation(original.id(),null,null,null,"e\u0301 test.mp3",unicode,null,null,"[]"))).isPresent();
        assertThat(RecordingSource.from(new Pronunciation(original.id(),null,null,null,"en-us-other.ogg",url,null,null,"[]"))).isEmpty();
    }
    @ParameterizedTest @ValueSource(strings={
        "http://upload.wikimedia.org/wikipedia/commons/transcoded/4/48/En-uk-hello.ogg/En-uk-hello.ogg.mp3",
        "https://upload.wikimedia.org.evil.test/file.mp3", "https://upload.wikimedia.org@127.0.0.1/file.mp3",
        "https://upload.wikimedia.org:8443/file.mp3", "https://[::1]/file.mp3",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/4/48/Other.ogg/Other.ogg.mp3",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/4/48/En-uk-hello.ogg/En-uk-hello.ogg.mp3?redirect=http://127.0.0.1",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/4/48/En-uk-hello.ogg/En-uk-hello.ogg.mp3#fragment",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/4/48/En-uk-hello.ogg/Another.mp3",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/4/48/En-uk-hello.ogg%2Fsecret/En-uk-hello.ogg.mp3"
    }) void rejectsUnsafeAndMismatchedSources(String url) {assertThat(RecordingSource.from(sound(url))).isEmpty();}
    private static Pronunciation sound(String url) {
        return new Pronunciation(UUID.randomUUID(),UUID.randomUUID(),"UK",null,"En-uk-hello.ogg",url,null,null,"[]");
    }
}

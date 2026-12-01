package com.lyreo.lexicon.infrastructure;

import com.lyreo.lexicon.application.LexiconSearchService;
import com.lyreo.lexicon.application.port.LexiconRepository;
import com.lyreo.lexicon.infrastructure.persistence.JdbcLexiconRepository;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

@Configuration
public class LexiconConfiguration {
    @Bean(destroyMethod="close")
    com.lyreo.lexicon.infrastructure.audio.RecordingHttpClient recordingHttpClient(
        @org.springframework.beans.factory.annotation.Value("${lyreo.lexicon.audio.user-agent:Lyreo/0.1 (dictionary pronunciation)}") String userAgent) {
        return new com.lyreo.lexicon.infrastructure.audio.RecordingHttpClient(userAgent);
    }

    @Bean
    com.lyreo.lexicon.application.PronunciationAudioService pronunciationAudioService(
        LexiconSearchService search, NamedParameterJdbcTemplate jdbc, tools.jackson.databind.ObjectMapper json,
        com.lyreo.platform.content.AssetStore assets, com.lyreo.lexicon.infrastructure.audio.RecordingHttpClient http,
        @org.springframework.beans.factory.annotation.Value("${lyreo.lexicon.audio.cache-namespace:lexicon-audio/runtime-v1}") String namespace) {
        return new com.lyreo.lexicon.application.PronunciationAudioService(search,
            new com.lyreo.lexicon.infrastructure.persistence.JdbcPronunciationAudioCache(jdbc,json),
            new com.lyreo.lexicon.infrastructure.audio.WikimediaRecordingProvider(http,json),
            new com.lyreo.lexicon.infrastructure.audio.AssetStorePronunciationAssets(assets),namespace,java.time.Clock.systemUTC());
    }
    @Bean
    com.lyreo.lexicon.api.LexiconLinkService lexiconLinkService(LexiconRepository repository) {
        return new com.lyreo.lexicon.api.LexiconLinkService(repository);
    }
    @Bean
    LexiconRepository lexiconRepository(NamedParameterJdbcTemplate jdbc,com.lyreo.platform.content.DocumentStore documents,tools.jackson.databind.ObjectMapper json) {
        return new JdbcLexiconRepository(jdbc,documents,json);
    }

    @Bean
    LexiconSearchService lexiconSearchService(LexiconRepository repository) {
        return new LexiconSearchService(repository);
    }
}

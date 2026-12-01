package com.lyreo.lexicon.infrastructure.audio;

import static org.assertj.core.api.Assertions.*;
import com.lyreo.lexicon.application.PronunciationAudioException;
import com.lyreo.lexicon.application.RecordingSource;
import java.net.URI;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class WikimediaRecordingProviderTest {
    private final RecordingSource source=new RecordingSource(URI.create("https://upload.wikimedia.org/wikipedia/commons/transcoded/4/48/En-uk-hello.ogg/En-uk-hello.ogg.mp3"),"En-uk-hello.ogg");
    private String metadata="""
        {"query":{"pages":[{"title":"File:En-uk-hello.ogg","imageinfo":[{"sha1":"revision",
        "descriptionurl":"https://commons.wikimedia.org/wiki/File:En-uk-hello.ogg","extmetadata":{
        "Artist":{"value":"<a href='javascript:evil()'>Original author</a><script>bad()</script>"},
        "Credit":{"value":"Own work"},"LicenseShortName":{"value":"CC BY 3.0 US"},
        "LicenseUrl":{"value":"https://creativecommons.org/licenses/by/3.0/us/"},"AttributionRequired":{"value":"true"}}}]}]}}
        """;
    @Test void preservesRecordingRightsAsPlainTextAndDoesNotUseTextLicense() {
        var value=WikimediaRecordingProvider.attribution(new ObjectMapper().readTree(metadata),source);
        assertThat(value.author()).isEqualTo("Original author");
        assertThat(value.licenseName()).isEqualTo("CC BY 3.0 US");
        assertThat(value.modified()).isFalse();
        assertThat(WikimediaRecordingProvider.metadataUri(source).getHost()).isEqualTo("commons.wikimedia.org");
    }
    @Test void refusesMissingRightsAndUnsafeLicenseLinks() {
        for(String invalid:new String[]{metadata.replace("CC BY 3.0 US",""),metadata.replace("https://creativecommons.org/licenses/by/3.0/us/","http://127.0.0.1/license"),metadata.replace("Original author",""),metadata.replace("File:En-uk-hello.ogg","File:Other.ogg")}) {
            assertThatThrownBy(()->WikimediaRecordingProvider.attribution(new ObjectMapper().readTree(invalid),source)).isInstanceOf(PronunciationAudioException.class);
        }
    }
    @Test void preservesALegacyOfficialLicenseHyperlinkWithoutFetchingIt() {
        String legacy=metadata.replace("https://creativecommons.org/licenses/by/3.0/us/","http://creativecommons.org/licenses/by/3.0/us/");
        var value=WikimediaRecordingProvider.attribution(new ObjectMapper().readTree(legacy),source);
        assertThat(value.licenseUrl()).isEqualTo("http://creativecommons.org/licenses/by/3.0/us/");
        assertThat(value.licenseName()).isEqualTo("CC BY 3.0 US");
    }
    @Test void parsesBoundedSourceCooldown() {
        assertThat(RecordingHttpClient.retryAfter("120")).isEqualTo(120);
        assertThat(RecordingHttpClient.retryAfter("999999")).isEqualTo(3600);
        assertThat(RecordingHttpClient.retryAfter(null)).isEqualTo(60);
    }
}

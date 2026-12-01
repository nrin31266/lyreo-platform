package com.lyreo.lexicon.infrastructure.audio;

import com.lyreo.lexicon.application.AudioAttribution;
import com.lyreo.lexicon.application.PronunciationAudioException;
import com.lyreo.lexicon.application.RecordingSource;
import com.lyreo.lexicon.application.port.RecordingProvider;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import org.jsoup.Jsoup;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

public final class WikimediaRecordingProvider implements RecordingProvider {
    private final RecordingHttpClient http;
    private final ObjectMapper json;
    public WikimediaRecordingProvider(RecordingHttpClient http,ObjectMapper json) {this.http=http;this.json=json;}

    @Override public Recording fetch(RecordingSource source,long deadlineNanos) {
        var metadata=http.get(metadataUri(source),256*1024,true,deadlineNanos);
        AudioAttribution attribution;
        try { attribution=attribution(json.readTree(metadata.bytes()),source); }
        catch(tools.jackson.core.JacksonException malformed) { throw unavailable(); }
        var audio=http.get(source.audioUri(),5*1024*1024,false,deadlineNanos);
        return new Recording(audio.bytes(),attribution);
    }

    static URI metadataUri(RecordingSource source) {
        return URI.create("https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&prop=imageinfo"
            +"&iiprop=url%7Csha1%7Cextmetadata&iiextmetadatalanguage=en&iiextmetadatafilter=Artist%7CCredit%7CLicenseShortName%7CLicenseUrl%7CAttributionRequired%7CRestrictions%7CAttribution"
            +"&titles="+URLEncoder.encode("File:"+source.fileTitle(),StandardCharsets.UTF_8));
    }

    static AudioAttribution attribution(JsonNode data,RecordingSource source) {
        var pages=data.path("query").path("pages");
        if (!pages.isArray() || pages.size()!=1) throw unavailable();
        var page=pages.get(0);
        String expected="File:"+source.fileTitle().replace(' ','_');
        if (!expected.equals(page.path("title").asString("").replace(' ','_')) || page.has("missing")) throw unavailable();
        var infos=page.path("imageinfo");
        if (!infos.isArray() || infos.size()!=1) throw unavailable();
        var info=infos.get(0);var meta=info.path("extmetadata");
        String author=text(meta,"Artist"), credit=text(meta,"Credit"), license=text(meta,"LicenseShortName");
        String required=text(meta,"AttributionRequired"), restrictions=text(meta,"Restrictions");
        String licenseUrl=text(meta,"LicenseUrl"), sourcePage=info.path("descriptionurl").asString("");
        // Preserve explicit attribution instructions as well as credit/artist, never arbitrary HTML.
        String instructions=text(meta,"Attribution");
        if (!instructions.isBlank()) credit=credit.isBlank()?instructions:credit+" · "+instructions;
        if (license.isBlank() || author.isBlank() && !"false".equals(required) || !restrictions.isBlank()) throw unavailable();
        try {
            URI link=URI.create(licenseUrl);
            // This is a provenance hyperlink, never a backend fetch target. Commons has legacy HTTP license links.
            if (!("https".equals(link.getScheme()) || "http".equals(link.getScheme())) || link.getUserInfo()!=null || link.getPort()!=-1 || link.getFragment()!=null
                || !("creativecommons.org".equals(link.getHost()) || "www.gnu.org".equals(link.getHost()))) throw unavailable();
            URI pageUri=URI.create(sourcePage);
            if (!"https".equals(pageUri.getScheme()) || !"commons.wikimedia.org".equals(pageUri.getRawAuthority())
                || !pageUri.getPath().startsWith("/wiki/File:") || pageUri.getRawQuery()!=null || pageUri.getRawFragment()!=null) throw unavailable();
        } catch (IllegalArgumentException invalid) {throw unavailable();}
        return new AudioAttribution(source.fileTitle(),author,credit,license,licenseUrl,sourcePage,info.path("sha1").asString(""),false);
    }

    private static String text(JsonNode metadata,String key) {
        String value=metadata.path(key).path("value").asString("");
        if (value.length()>8192) throw unavailable();
        return Jsoup.parseBodyFragment(value).text().strip();
    }
    private static PronunciationAudioException unavailable() {return new PronunciationAudioException("AUDIO_ATTRIBUTION_UNAVAILABLE",503,300);}
}

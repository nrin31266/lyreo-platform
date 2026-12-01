package com.lyreo.lexicon.api;

import com.lyreo.lexicon.application.AudioAttribution;
import com.lyreo.lexicon.application.PronunciationAudioException;
import com.lyreo.lexicon.application.PronunciationAudioService;
import com.lyreo.platform.content.AssetStore;
import com.lyreo.platform.content.ByteRangeResponses;
import com.lyreo.platform.observability.CorrelationIdAccessor;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.util.UUID;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/lexicon")
public class LexiconAudioController {
    private final PronunciationAudioService audio;
    private final AssetStore assets;
    public LexiconAudioController(PronunciationAudioService audio,AssetStore assets) {this.audio=audio;this.assets=assets;}

    public record PlaybackResponse(String audioEndpoint,String audioVersion,AudioAttribution attribution) {}

    @GetMapping("/{id}/pronunciations/{pronunciationId}/playback")
    public ResponseEntity<PlaybackResponse> playback(@PathVariable UUID id,@PathVariable UUID pronunciationId) {
        var prepared=audio.prepare(id,pronunciationId);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new PlaybackResponse(
            "/api/v1/lexicon/"+id+"/pronunciations/"+pronunciationId+"/audio",prepared.audioVersion(),prepared.attribution()));
    }

    @GetMapping("/{id}/pronunciations/{pronunciationId}/audio")
    public ResponseEntity<Resource> audio(@PathVariable UUID id,@PathVariable UUID pronunciationId,
        @RequestHeader(value="Range",required=false) String rangeHeader) {
        var prepared=audio.prepare(id,pronunciationId);
        var asset=assets.get(prepared.assetId());
        byte[] bytes=prepared.attribution()==null ? assets.bytes(asset.id()) : audio.bytes(asset.id());
        return ByteRangeResponses.stream(asset,bytes,rangeHeader);
    }

    @ExceptionHandler(PronunciationAudioException.class)
    public ResponseEntity<ProblemDetail> unavailable(PronunciationAudioException failure,HttpServletRequest request) {
        var problem=ProblemDetail.forStatusAndDetail(HttpStatusCode.valueOf(failure.status()),failure.getMessage());
        problem.setType(URI.create("urn:lyreo:problem:pronunciation-audio"));
        problem.setTitle("Pronunciation recording unavailable");
        problem.setInstance(URI.create(request.getRequestURI()));
        problem.setProperty("code",failure.code());
        problem.setProperty("correlationId",CorrelationIdAccessor.get(request));
        var response=ResponseEntity.status(failure.status()).cacheControl(CacheControl.noStore()).contentType(MediaType.APPLICATION_PROBLEM_JSON);
        if(failure.status()!=404 && failure.retryAfterSeconds()>0) response.header(HttpHeaders.RETRY_AFTER,Integer.toString(failure.retryAfterSeconds()));
        return response.body(problem);
    }
}

package com.lyreo.lesson;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.lyreo.ai.application.execution.AiExecutionResult;
import com.lyreo.ai.application.execution.AiInvocationService;
import com.lyreo.ai.domain.AiCapability;
import com.lyreo.lesson.application.authoring.*;
import com.lyreo.lesson.application.port.AuthoringMediaPort;
import com.lyreo.lesson.application.port.AuthoringRepository;
import com.lyreo.lesson.application.port.AuthoringSourcePort;
import com.lyreo.lesson.domain.authoring.AuthoringLesson;
import com.lyreo.lesson.domain.authoring.AuthoringSentence;
import com.lyreo.lexicon.api.LexiconLinkService;
import com.lyreo.platform.jobs.application.*;
import com.lyreo.platform.jobs.domain.BackgroundJob;
import com.lyreo.platform.storage.ObjectStoragePort;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.ObjectMapper;

class LessonAuthoringJobHandlerTest {
    private final AuthoringRepository repository=mock(AuthoringRepository.class);
    private final AiInvocationService ai=mock(AiInvocationService.class);
    private final AuthoringJobCommitter committer=mock(AuthoringJobCommitter.class);
    private final BackgroundJob job=mock(BackgroundJob.class);
    private final JobExecutionContext context=mock(JobExecutionContext.class,CALLS_REAL_METHODS);
    private final ObjectStoragePort storage=mock(ObjectStoragePort.class);
    private final AuthoringSourcePort source=mock(AuthoringSourcePort.class);
    private final LessonAuthoringJobHandler handler=new LessonAuthoringJobHandler(repository,source,
        storage,ai,committer);
    private AuthoringLesson lesson;
    private AuthoringSentence sentence;

    @BeforeEach void setup() {
        lesson=new AuthoringLesson();lesson.id=UUID.randomUUID();lesson.transcriptRevision=1;
        lesson.approvedRevision=1L;lesson.karaokeReviewedRevision=1L;lesson.timingStatus="VALID";
        lesson.activeJobId=UUID.randomUUID();when(job.id()).thenReturn(lesson.activeJobId);
        sentence=new AuthoringSentence(UUID.randomUUID(),"We learn English.","LEARN");
        var watch=new AuthoringSentence(UUID.randomUUID(),"Context only.","WATCH_ONLY");
        lesson.sentences=List.of(sentence,watch);
        when(repository.find(lesson.id,false)).thenReturn(Optional.of(lesson));
        when(repository.jobInput(job.id())).thenReturn(new AuthoringRepository.JobInput(lesson.id,"SEMANTIC",1,false));
    }
    private void personalPrepare() {
        lesson.videoId="abcdefghijk";
        lesson.sourceReference="https://youtu.be/abcdefghijk";
        lesson.startMs=37000;
        lesson.endMs=67000;
        when(source.prepare(lesson.sourceReference,lesson.videoId,37000,67000)).thenReturn("clip.wav");
        when(storage.createDownloadUrl(eq("clip.wav"),any())).thenReturn(java.net.URI.create("http://storage/clip.wav"));
        when(repository.personal(lesson.id)).thenReturn(true);
        when(repository.reserve(lesson.id,30000,false)).thenReturn(new AuthoringRepository.Processing(true,true,false));
        when(repository.jobInput(job.id())).thenReturn(new AuthoringRepository.JobInput(lesson.id,"PREPARE",1,false));
    }

    @Test void nonEnglishDoesNotTriggerAForcedEnglishRetry() {
        personalPrepare();
        when(ai.executeForProvider(eq(AiCapability.STT),eq("GROQ"),anyString(),anyMap(),anyMap()))
            .thenReturn(new AiExecutionResult(UUID.randomUUID(),"GROQ","test",Map.of("language","Vietnamese"),1,1,1));
        assertThatThrownBy(()->handler.execute(job,context)).isInstanceOfSatisfying(PermanentJobException.class,
            e->assertThat(e.errorCode()).isEqualTo("NOT_ENGLISH"));
        verify(ai,never()).executeForProvider(any(),eq("LOCAL_WHISPERX"),anyString(),anyMap(),anyMap());
        verifyNoInteractions(committer);
    }

    @Test void invalidGroqTimingRestartsFromAudioBeforeLocalAlignment() throws Exception {
        personalPrepare();
        String text="We practice listening to English every single day. We read books and learn some new words. We ask our teacher for help every week. My best friends can speak three different languages.";
        when(ai.executeForProvider(eq(AiCapability.STT),eq("GROQ"),anyString(),anyMap(),anyMap()))
            .thenReturn(new AiExecutionResult(UUID.randomUUID(),"GROQ","test",Map.of("language","English","text","Discard this transcript."),1,1,1));
        when(ai.executeForProvider(eq(AiCapability.STT),eq("LOCAL_WHISPERX"),anyString(),
            argThat(input->input.equals(Map.of("audio_url","http://storage/clip.wav"))),anyMap()))
            .thenReturn(new AiExecutionResult(UUID.randomUUID(),"LOCAL_WHISPERX","test",Map.of("language","en","text",text,
                "segments",List.of(Map.of("text",text,"start_ms",0,"end_ms",29000))),1,1,1));
        var words=new ArrayList<Map<String,Object>>();
        for(String token:text.split(" ")) {
            int start=words.size()*800;
            words.add(Map.of("word",token,"start_ms",start,"end_ms",start+600));
        }
        when(ai.executeForProvider(eq(AiCapability.ALIGNMENT),eq("LOCAL_WHISPERX"),anyString(),argThat(input->text.equals(input.get("text"))),anyMap()))
            .thenReturn(new AiExecutionResult(UUID.randomUUID(),"LOCAL_WHISPERX","test",Map.of("words",words),1,1,1));
        handler.execute(job,context);
        assertThat(lesson.timingStatus).isEqualTo("VALID");
        assertThat(lesson.timingEvidence.get("transcriptSource")).isEqualTo("LOCAL_WHISPERX");
        verify(committer).commit(eq(job),any(),eq(lesson));
    }

    @Test void personalPublisherCaptionsOnlyDetectLanguageThenAlignFromLocalCues() throws Exception {
        personalPrepare();
        var track=new AuthoringSourcePort.CaptionTrack("en",false);
        lesson.timingEvidence=track.evidence();
        when(repository.reserve(lesson.id,30000,true)).thenReturn(new AuthoringRepository.Processing(false,true,true));
        var lines=List.of(
            new AuthoringSourcePort.CaptionLine("We practice listening to English every single day.",0,7000),
            new AuthoringSourcePort.CaptionLine("We read books and learn some new words.",7000,14000),
            new AuthoringSourcePort.CaptionLine("We ask our teacher for help every week.",14000,21000),
            new AuthoringSourcePort.CaptionLine("My best friends can speak three different languages.",21000,28000));
        when(source.englishCaptions(lesson.videoId,track,37000,67000)).thenReturn(lines);
        when(ai.executeForProvider(eq(AiCapability.STT),eq("LOCAL_WHISPERX"),anyString(),anyMap(),
            eq(Map.of("language","auto","detect_only",true))))
            .thenReturn(new AiExecutionResult(UUID.randomUUID(),"LOCAL_WHISPERX","tiny",Map.of("language","en"),1,1,1));
        var words=new ArrayList<Map<String,Object>>();
        for(var line:lines) {
            long at=line.startMs();
            for(String token:line.text().split(" ")) {
                words.add(Map.of("word",token,"start_ms",at,"end_ms",at+600));
                at+=800;
            }
        }
        when(ai.executeForProvider(eq(AiCapability.ALIGNMENT),eq("LOCAL_WHISPERX"),anyString(),anyMap(),anyMap()))
            .thenReturn(new AiExecutionResult(UUID.randomUUID(),"LOCAL_WHISPERX","test",Map.of("words",words),1,1,1));
        handler.execute(job,context);
        verify(ai,never()).executeForProvider(any(),eq("GROQ"),anyString(),anyMap(),anyMap());
        verify(ai,times(1)).executeForProvider(eq(AiCapability.STT),anyString(),anyString(),anyMap(),anyMap());
        assertThat(lesson.timingEvidence.get("transcriptSource")).isEqualTo("YOUTUBE_EN_MANUAL");
        assertThat(lesson.sentences.getLast().words.getFirst().startMs()).isEqualTo(21000);
        verify(committer).commit(eq(job),any(),eq(lesson));
    }

    @Test void removedOperationsFailPermanentlyWithoutInferenceOrCommit() {
        for(String operation:List.of("SEMANTIC","IPA")) {
            when(repository.jobInput(job.id())).thenReturn(new AuthoringRepository.JobInput(lesson.id,operation,1,false));
            assertThatThrownBy(()->handler.execute(job,context)).isInstanceOfSatisfying(PermanentJobException.class,
                failure->assertThat(failure.errorCode()).isEqualTo("AUTHORING_OPERATION_REMOVED"));
        }
        verifyNoInteractions(ai,committer);
    }
    @Test void captionPreparationKeepsLineAnchorsAndSkipsSpeechRecognition() throws Exception {
        var track = new AuthoringSourcePort.CaptionTrack("en", false);
        lesson.timingEvidence = track.evidence();
        lesson.sourceReference = "https://www.youtube.com/watch?v=abcdefghijk";
        lesson.videoId = "abcdefghijk";
        lesson.endMs = 4000;
        when(repository.jobInput(job.id())).thenReturn(new AuthoringRepository.JobInput(lesson.id,"PREPARE",1,false));
        when(source.prepare(lesson.sourceReference,lesson.videoId,0,4000)).thenReturn("audio.wav");
        when(source.englishCaptions(lesson.videoId,track,0,4000)).thenReturn(List.of(
            new AuthoringSourcePort.CaptionLine("First line",300,1400),
            new AuthoringSourcePort.CaptionLine("Second line",1800,3500)));

        handler.execute(job,context);

        assertThat(lesson.sentences).extracting(row -> row.text).containsExactly("First line","Second line");
        assertThat(lesson.sentences).extracting(row -> row.coarseStartMs).containsExactly(300L,1800L);
        assertThat(lesson.sentences).allSatisfy(row -> assertThat(row.words).isEmpty());
        assertThat(LessonAuthoringService.alignmentSegments(lesson)).hasSize(2);
        verify(ai,never()).execute(eq(AiCapability.STT),anyString(),anyMap(),anyMap());
    }
    @Test void unsupportedAlignmentProviderEndsWithConfigurationError() {
        alignment(List.of());
        when(ai.execute(eq(AiCapability.ALIGNMENT),anyString(),anyMap(),anyMap()))
            .thenThrow(new com.lyreo.ai.application.execution.AiExecutionException("private runtime detail",true,"AI_HTTP_501"));
        assertThatThrownBy(()->handler.execute(job,context)).isInstanceOfSatisfying(PermanentJobException.class,
            failure->assertThat(failure.errorCode()).isEqualTo("AI_CONFIGURATION_REQUIRED"));
        verifyNoInteractions(committer);
    }
    @Test void expiredTtsAttemptCannotDeleteTheRecoveredAttemptsAudio() throws Exception {
        var media=mock(AuthoringMediaPort.class);
        handler.setMedia(media);
        lesson.sourceType="TEXT";lesson.ttsVoice="af_heart";lesson.sentences=List.of(sentence);
        var recovered=new AuthoringLesson();
        recovered.id=lesson.id;recovered.transcriptRevision=lesson.transcriptRevision;recovered.activeJobId=job.id();
        recovered.sourceType=lesson.sourceType;recovered.ttsVoice=lesson.ttsVoice;recovered.sentences=List.of(sentence);
        when(repository.find(lesson.id,false)).thenReturn(Optional.of(lesson),Optional.of(recovered));
        when(repository.jobInput(job.id())).thenReturn(new AuthoringRepository.JobInput(lesson.id,"TTS",1,false));
        when(ai.executeForProvider(eq(AiCapability.TTS),eq("LOCAL_KOKORO"),anyString(),anyMap(),anyMap()))
            .thenReturn(new AiExecutionResult(UUID.randomUUID(),"LOCAL_KOKORO","test",Map.of(
                "audio_base64","AQ==","segments",List.of(Map.of("start_ms",0,"end_ms",1000))),null,null,1));
        when(media.storeTts(eq(lesson.id),any(UUID.class),any(byte[].class))).thenAnswer(call ->
            new AuthoringMediaPort.Audio("lessons/"+lesson.id+"/tts/"+call.getArgument(1)+".wav",1000));
        doAnswer(call -> {
            handler.execute(job,context);
            throw new JobLeaseLostException("expired");
        }).when(committer).commit(eq(job),any(),same(lesson));

        assertThatThrownBy(()->handler.execute(job,context)).isInstanceOf(JobLeaseLostException.class);

        var removed=ArgumentCaptor.forClass(String.class);
        verify(storage).delete(removed.capture());
        assertThat(removed.getValue()).isEqualTo(lesson.audioObjectKey).isNotEqualTo(recovered.audioObjectKey);
        verify(committer).commit(eq(job),any(),same(recovered));
    }
    @Test void alignmentCommitsObservedPhraseGroupsWithoutChangingApprovedText() throws Exception {
        alignment(List.of(Map.of("text","We","start_ms",100,"end_ms",200),
            Map.of("text","learn","start_ms",250,"end_ms",250),
            Map.of("text","English","start_ms",300,"end_ms",500)));
        handler.execute(job,context);
        assertThat(sentence.text).isEqualTo("We learn English.");
        assertThat(sentence.words).hasSize(2);
        assertThat(sentence.words.getLast().text()).isEqualTo("learn English");
        assertThat(sentence.words.getLast().startMs()).isEqualTo(250);
        assertThat(sentence.words.getLast().endMs()).isEqualTo(500);
        assertThat(sentence.issues).contains("GROUPED_TIMING").doesNotContain("TIMING_ZERO_DURATION");
        verify(committer).commit(eq(job),any(),eq(lesson));
    }
    @Test void alignmentWithNoPositiveObservationStillFailsWithoutCommitting() {
        alignment(List.of(Map.of("text","We","start_ms",100,"end_ms",100),
            Map.of("text","learn","start_ms",200,"end_ms",200),
            Map.of("text","English","start_ms",300,"end_ms",300)));
        assertThatThrownBy(()->handler.execute(job,context)).isInstanceOfSatisfying(PermanentJobException.class,
            failure->assertThat(failure.errorCode()).isEqualTo("TIMING_ZERO_DURATION"));
        verifyNoInteractions(committer);
    }
    @Test void retriesOnlyWhollyUnresolvedSentencesOnceAtTheirObservedAnchors() throws Exception {
        List<Map<String,Object>> initial=List.of(Map.of("text","We","start_ms",0,"end_ms",100),
            Map.of("text","learn","start_ms",100,"end_ms",200),
            Map.of("text","English","start_ms",300,"end_ms",300),
            Map.of("text","daily","start_ms",300,"end_ms",300));
        alignment(initial);
        sentence.text="We learn.";sentence.coarseEndMs=200L;
        var next=new AuthoringSentence(UUID.randomUUID(),"English daily.","LEARN");
        next.coarseStartMs=250L;next.coarseEndMs=500L;lesson.sentences=List.of(sentence,next);
        when(ai.execute(eq(AiCapability.ALIGNMENT),anyString(),anyMap(),anyMap()))
            .thenReturn(new AiExecutionResult(UUID.randomUUID(),"LOCAL_WHISPERX","test",Map.of("words",initial),1,1,10))
            .thenReturn(new AiExecutionResult(UUID.randomUUID(),"LOCAL_WHISPERX","test",Map.of("words",List.of(
                Map.of("text","English","start_ms",300,"end_ms",350),
                Map.of("text","daily","start_ms",350,"end_ms",450))),1,1,10));
        handler.execute(job,context);
        verify(ai).execute(eq(AiCapability.ALIGNMENT),eq(""),argThat(input->"English daily.".equals(input.get("text"))
            && List.of(Map.of("text","English daily.","start_ms",250L,"end_ms",500L)).equals(input.get("segments"))),anyMap());
        assertThat(sentence.words).extracting(AuthoringSentence.Word::text).containsExactly("We","learn");
        assertThat(next.words).hasSize(2);
        verify(committer).commit(eq(job),any(),eq(lesson));
    }
    @Test void alignmentKeepsTouchingZeroDurationWordsInsideTheirApprovedSentences() throws Exception {
        alignment(List.of(Map.of("text","We","start_ms",0,"end_ms",100),
            Map.of("text","learn","start_ms",100,"end_ms",200),
            Map.of("text","English","start_ms",200,"end_ms",200),
            Map.of("text","daily","start_ms",200,"end_ms",400)));
        sentence.text="We learn.";sentence.coarseEndMs=200L;
        var next=new AuthoringSentence(UUID.randomUUID(),"English daily.","LEARN");
        next.coarseStartMs=200L;next.coarseEndMs=400L;
        lesson.sentences=List.of(sentence,next);
        handler.execute(job,context);
        assertThat(sentence.text).isEqualTo("We learn.");
        assertThat(next.text).isEqualTo("English daily.");
        assertThat(sentence.words).extracting(AuthoringSentence.Word::text).containsExactly("We","learn");
        assertThat(next.words).extracting(AuthoringSentence.Word::text).containsExactly("English daily");
        verify(committer).commit(eq(job),any(),eq(lesson));
    }
    private void alignment(List<Map<String,Object>> words) {
        lesson.sentences=List.of(sentence);lesson.endMs=1000;lesson.audioObjectKey="test.wav";
        sentence.coarseStartMs=0L;sentence.coarseEndMs=1000L;
        when(storage.createDownloadUrl(anyString(),any())).thenReturn(java.net.URI.create("http://storage/test.wav"));
        when(repository.jobInput(job.id())).thenReturn(new AuthoringRepository.JobInput(lesson.id,"ALIGN",1,false));
        when(ai.execute(eq(AiCapability.ALIGNMENT),anyString(),anyMap(),anyMap()))
            .thenReturn(new AiExecutionResult(UUID.randomUUID(),"LOCAL_WHISPERX","test",Map.of("words",words),1,1,10));
    }
    @Test void alignsEverySentenceIncludingLegacyHiddenText() throws Exception {
        alignment(List.of(Map.of("text","We","start_ms",0,"end_ms",100),
            Map.of("text","learn","start_ms",100,"end_ms",200),
            Map.of("text","English","start_ms",200,"end_ms",500),
            Map.of("text","Continue","start_ms",600,"end_ms",900)));
        sentence.text="We learn.";
        var hidden=new AuthoringSentence(UUID.randomUUID(),"English.","LEARN");
        hidden.coarseStartMs=0L;hidden.coarseEndMs=1000L;
        hidden.hidden=true;
        var following=new AuthoringSentence(UUID.randomUUID(),"Continue.","LEARN");
        following.coarseStartMs=0L;following.coarseEndMs=1000L;
        lesson.sentences=List.of(sentence,hidden,following);
        handler.execute(job,context);
        verify(ai).execute(eq(AiCapability.ALIGNMENT),eq(""),argThat(input->"We learn. English. Continue.".equals(input.get("text"))),anyMap());
        assertThat(lesson.sentences).hasSize(3);
        assertThat(following.words.getFirst().startMs()).isEqualTo(600);
        assertThat(hidden.text).isEqualTo("English.");assertThat(hidden.words).hasSize(1);
        verify(committer).commit(eq(job),any(),eq(lesson));
    }
}

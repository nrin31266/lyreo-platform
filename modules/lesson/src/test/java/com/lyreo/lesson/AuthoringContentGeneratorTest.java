package com.lyreo.lesson;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import com.lyreo.ai.application.execution.*;
import com.lyreo.ai.domain.AiCapability;
import com.lyreo.lesson.application.authoring.*;
import com.lyreo.lesson.application.port.AuthoringRepository;
import com.lyreo.lesson.domain.authoring.*;
import com.lyreo.platform.jobs.application.JobExecutionContext;
import com.lyreo.platform.jobs.domain.BackgroundJob;
import java.util.*;
import org.junit.jupiter.api.Test;

class AuthoringContentGeneratorTest {
    final AiInvocationService ai=mock(AiInvocationService.class);
    final AuthoringRepository repository=mock(AuthoringRepository.class);
    final AuthoringJobCommitter committer=mock(AuthoringJobCommitter.class);
    final BackgroundJob job=mock(BackgroundJob.class);
    final JobExecutionContext context=mock(JobExecutionContext.class);
    final AuthoringContentGenerator generator=new AuthoringContentGenerator(ai,repository,committer);
    final AuthoringLesson lesson=new AuthoringLesson();
    final AuthoringRepository.JobInput input=new AuthoringRepository.JobInput(UUID.randomUUID(),"CONTENT",1,false);
    AuthoringContentGeneratorTest() {
        when(ai.requestTokenBudget(any())).thenReturn(7500);
        lesson.options=new AuthoringOptions(Set.of(),Set.of("TRANSLATION","LEXICAL","GRAMMAR"),"vi-VN","AUTO",20,8,"DISABLED","US","LOCAL");
        lesson.sentences=List.of(new AuthoringSentence(UUID.randomUUID(),"She gave up smoking.","LEARN"),
            new AuthoringSentence(UUID.randomUUID(),"She feels better now.","LEARN"));
    }
    AiExecutionResult result(Map<String,Object> output) {return new AiExecutionResult(UUID.randomUUID(),"GEMINI","test",output,100,100,10);}
    @Test void singletonObjectArrayIsNormalizedWithoutAnotherModelRequest() {
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("content",
            "[{\"tr\":[[1,\"Một\"],[2,\"Hai\"]],\"v\":[],\"g\":[]}]")));
        generator.generate(job,input,lesson,context);
        assertThat(AuthoringContent.complete(lesson)).isTrue();
        assertThat(lesson.sentences).extracting(s->s.translation).containsExactly("Một","Hai");
        verify(ai,times(1)).execute(any(),anyString(),anyMap(),anyMap());
    }
    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings={"[{},{ }]", "[{", "null", "[42]"})
    void malformedOrAmbiguousJsonNeverCreatesAContentCheckpoint(String raw) {
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("content",raw)));
        assertThatThrownBy(()->generator.generate(job,input,lesson,context)).isInstanceOf(com.lyreo.platform.jobs.application.PermanentJobException.class);
        verifyNoInteractions(committer);
    }
    @Test void hundredSentencesUseBatchesAndDoNotRepeatTranscriptInInput() {
        lesson.options=AuthoringOptions.defaults();
        lesson.sentences=java.util.stream.IntStream.range(0,100).mapToObj(i->new AuthoringSentence(UUID.randomUUID(),"We learn English together every day because practice helps us understand people around the world.","LEARN")).toList();
        var calls=Collections.synchronizedList(new ArrayList<String>());
        when(ai.execute(eq(AiCapability.GENERAL_LLM),anyString(),anyMap(),anyMap())).thenAnswer(call->{
            String prompt=call.getArgument(1);calls.add(prompt);
            assertThat((Map<?,?>)call.getArgument(2)).isEmpty();
            var rows=new ArrayList<List<Object>>();
            for(String line:prompt.split("\n")) if(line.matches("\\d+\\|.*")) rows.add(List.of(Integer.parseInt(line.substring(0,line.indexOf('|'))),"Chúng tôi học cùng nhau."));
            return result(Map.of("structured",Map.of("tr",rows,"v",List.of(),"g",List.of(),"d",List.of(),"s",List.of(),"m",List.of("A2","MONOLOGUE"))));
        });
        when(ai.executeForProvider(eq(AiCapability.NLP),anyString(),anyString(),anyMap(),anyMap()))
            .thenAnswer(call->{
                var sentences=(List<?>)((Map<?,?>)call.getArgument(3)).get("sentences");
                var items=new ArrayList<Map<String,Object>>(sentences.size());
                for(int i=0;i<sentences.size();i++) items.add(Map.of("i",i+1,"ipa","reference","needs_review",false));
                return result(Map.of("items",items,"version","test"));
            });
        generator.generate(job,input,lesson,context);
        assertThat(calls).hasSizeBetween(2,20);
        verify(ai,times(1)).executeForProvider(eq(AiCapability.NLP),eq("LOCAL_NLP"),anyString(),anyMap(),anyMap());
        assertThat(lesson.sentences).allSatisfy(s->{assertThat(s.translation).isNotBlank();assertThat(s.ipa).isNotBlank();});
        assertThat(AuthoringContent.complete(lesson)).isTrue();
        int initial=calls.size();generator.generate(job,input,lesson,context);
        assertThat(calls).hasSize(initial);
    }
    @Test void missingTranslationKeepsValidCheckpointAndDoesNotCallRepair() {
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",Map.of("tr",List.of(List.of(1,"Dịch")),"v",List.of(),"g",List.of()))));
        assertThatThrownBy(()->generator.generate(job,input,lesson,context)).hasMessageContaining("missing");
        assertThat(lesson.sentences.getFirst().translation).isEqualTo("Dịch");verify(committer).contentCheckpoint(eq(job),eq(input),eq(lesson),anyList(),anySet());
        verify(ai,times(1)).execute(any(),anyString(),anyMap(),anyMap());
    }
    @Test void validExtraNotesAreBoundedLocallyWithoutDiscardingTranslations() {
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",Map.of(
            "tr",List.of(List.of(1,"Một"),List.of(2,"Hai")),
            "v",List.of(List.of(1,"gave up","từ bỏ"),List.of(2,"feels better","khỏe hơn")),"g",List.of()))));
        generator.generate(job,input,lesson,context);
        assertThat(lesson.sentences.getFirst().vocabulary).hasSize(1);
        assertThat(lesson.sentences.getLast().vocabulary).isEmpty();
        assertThat(lesson.sentences.getLast().translation).isEqualTo("Hai");
        verify(ai,times(1)).execute(any(),anyString(),anyMap(),anyMap());
    }
    @Test void autoDensityUsesTheNewWholeLessonCaps() {
        lesson.sentences=List.of(new AuthoringSentence(UUID.randomUUID(),"word ".repeat(663),"LEARN"));
        assertThat(AuthoringContent.vocabularyLimit(lesson)).isEqualTo(9);
        assertThat(AuthoringContent.grammarLimit(lesson)).isEqualTo(4);
    }
    @Test void resumedBatchCanUseUnusedEarlierCapacityAndKeepsManualNotes() {
        lesson.options=new AuthoringOptions(Set.of(),Set.of("LEXICAL"),"vi-VN","CUSTOM",2,0,"DISABLED","US");
        var first=lesson.sentences.getFirst();
        first.contentKeys.put("LEXICAL",AuthoringContent.key(lesson,0,"LEXICAL"));
        var last=lesson.sentences.getLast();
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",Map.of("v",
            List.of(List.of(2,"feels better","khỏe hơn"),List.of(2,"now","bây giờ"),List.of(2,"She","cô ấy"))))));
        generator.generate(job,input,lesson,context);
        assertThat(first.vocabulary).isEmpty();
        assertThat(last.vocabulary).extracting(AuthoringSentence.Annotation::surface).containsExactly("feels better","now");
        verify(ai).execute(any(),argThat(prompt->prompt.contains("at most 2 notes") && prompt.contains("2|She feels better now.")),anyMap(),anyMap());

        first.vocabulary=List.of(AuthoringContent.annotation(first,"gave up","từ bỏ",1,"LEXICAL"));
        first.manualFields.add("LEXICAL");
        generator.generate(job,input,lesson,context);
        assertThat(first.vocabulary).extracting(AuthoringSentence.Annotation::surface).containsExactly("gave up");
        verify(committer,times(1)).contentCheckpoint(eq(job),eq(input),eq(lesson),eq(List.of(1)),eq(Set.of("LEXICAL")));
    }
    @Test void truncationSplitsOnlyFailedBatch() {
        when(ai.execute(any(),anyString(),anyMap(),anyMap()))
            .thenThrow(new AiExecutionException("truncated",false,"AI_OUTPUT_INCOMPLETE").diagnostics(Map.of("finish_reason","length")))
            .thenReturn(result(Map.of("structured",Map.of("tr",List.of(List.of(1,"Một")),"v",List.of(),"g",List.of()))))
            .thenReturn(result(Map.of("structured",Map.of("tr",List.of(List.of(2,"Hai")),"v",List.of(),"g",List.of()))));
        generator.generate(job,input,lesson,context);
        verify(committer,times(2)).contentCheckpoint(eq(job),eq(input),eq(lesson),anyList(),anySet());
        assertThat(AuthoringContent.complete(lesson)).isTrue();
    }
    @Test void doesNotSplitContentRejectedByTheModel() {
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenThrow(
            new AiExecutionException("filtered",false,"AI_OUTPUT_INCOMPLETE").diagnostics(Map.of("finish_reason","content_filter")));
        assertThatThrownBy(()->generator.generate(job,input,lesson,context)).isInstanceOf(AiExecutionException.class);
        verify(ai).execute(any(),anyString(),anyMap(),anyMap());
        verifyNoInteractions(committer);
    }
    @Test void ipaFailureKeepsLlmCheckpointAndRetryDoesNotCallLlmAgain() {
        lesson.options=AuthoringOptions.defaults();
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",Map.of("tr",List.of(List.of(1,"Một"),List.of(2,"Hai")),"v",List.of(),"g",List.of(),"d",List.of(),"s",List.of(),"m",List.of("A2","MONOLOGUE")))));
        when(ai.executeForProvider(any(),anyString(),anyString(),anyMap(),anyMap())).thenThrow(new AiExecutionException("unavailable",true,"AI_HTTP_503"));
        assertThatThrownBy(()->generator.generate(job,input,lesson,context)).isInstanceOf(com.lyreo.platform.jobs.application.PermanentJobException.class);
        verify(committer).contentCheckpoint(eq(job),eq(input),eq(lesson),eq(List.of(0,1)),anySet());
        assertThat(lesson.sentences.getFirst().translation).isEqualTo("Một");
        assertThatThrownBy(()->generator.generate(job,input,lesson,context)).isInstanceOf(com.lyreo.platform.jobs.application.PermanentJobException.class);
        verify(ai,times(1)).execute(any(),anyString(),anyMap(),anyMap());
    }
    @Test void badAnnotationAndProfileDoNotDiscardTranslationsAndRetryOnlyMissingProfile() {
        lesson.options=new AuthoringOptions(Set.of("SHADOWING"),Set.of("TRANSLATION","LEXICAL","PROFILE"),"vi-VN","AUTO",20,8,"DISABLED","US");
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",Map.of("tr",List.of(List.of(1,"Một"),List.of(2,"Hai")),"v",List.of(List.of(1,"gave ... smoking","bad")),"s",List.of(),"m",List.of("bad","bad")))))
            .thenReturn(result(Map.of("structured",Map.of("m",List.of("A2","MONOLOGUE")))));
        assertThatThrownBy(()->generator.generate(job,input,lesson,context)).hasMessageContaining("incomplete");
        assertThat(lesson.sentences.getFirst().translation).isEqualTo("Một");
        assertThat(lesson.sentences.getFirst().vocabulary).isEmpty();
        assertThat(lesson.sentences.getFirst().contentWarnings).isNotEmpty();
        generator.generate(job,input,lesson,context);
        verify(ai).execute(any(),argThat(prompt->prompt.contains("m:[") && !prompt.contains("tr:[[")),anyMap(),anyMap());
    }
    @Test void filtersByContextAndModeWithoutBlanketLengthOrNameRules() {
        lesson.options=new AuthoringOptions(Set.of("DICTATION","SHADOWING"),Set.of(),"vi-VN","AUTO",20,8,"DISABLED","US");
        lesson.sentences=List.of(timed("John Smith."),timed("John, wait for me!"),timed("Fair enough."),
            timed("Um... uh..."),timed("Apple, banana, orange."),timed("the of to in"),timed("Oh!"));
        var exclusions=List.of(List.of(1,"NAME_ONLY"),List.of(4,"FILLER"),List.of(6,"MEANINGLESS"));
        var d=new ArrayList<>(exclusions);
        d.add(List.of(7,"UNSUITABLE_FOR_PRACTICE"));
        var s=new ArrayList<>(exclusions);
        s.add(List.of(5,"LOW_LEARNING_VALUE"));
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",Map.of("d",d,"s",s))));
        generator.generate(job,input,lesson,context);
        assertThat(lesson.sentences).extracting(row->row.dictationSelected).containsExactly(false,true,true,false,true,false,false);
        assertThat(lesson.sentences).extracting(row->row.shadowingSelected).containsExactly(false,true,true,false,false,false,true);
        assertThat(lesson.sentences.getFirst().dictationEligible).isTrue();
        verify(ai).execute(eq(AiCapability.GENERAL_LLM),argThat(prompt->prompt.contains("NAME_ONLY")
            && prompt.contains("Fair enough.") && prompt.contains("3=2/100") && prompt.contains("lyrics")
            && !prompt.contains("Keep most sentences") && !prompt.contains("Keep uncertain cases")),anyMap(),anyMap());
    }
    @Test void limitRepetitionsCapsAtTwoPerActivityPreservesPunctuationAndRespectsManualOverrides() {
        var s1=timed("Fair enough.");
        var s2=timed("  fair   enough. ");
        var s3=timed("FAIR ENOUGH.");
        var s4=timed("Really?");
        var s5=timed("Really!");
        var s6=timed("Really?");
        var s7=timed("Fair enough.");
        s7.exclusions.put("DICTATION","LOW_LEARNING_VALUE");
        s7.dictationSelected=false;
        s7.shadowingSelected=true;
        var untimed=new AuthoringSentence(UUID.randomUUID(),"Fair enough.","LEARN");
        untimed.dictationSelected=true;
        untimed.shadowingSelected=true;
        for(var row:List.of(s1,s2,s3,s4,s5,s6)) {
            row.dictationSelected=true;
            row.shadowingSelected=true;
        }
        s3.manualFields.add("SHADOWING");
        var rows=List.of(s1,s2,s3,s4,s5,s6,s7,untimed);

        AuthoringContent.limitRepetitions(rows,"DICTATION");
        AuthoringContent.limitRepetitions(rows,"SHADOWING");

        // Case/whitespace normalized -> s1, s2 kept; s3 excluded as REPEATED for DICTATION; manual SHADOWING preserved on s3
        assertThat(s1.dictationSelected).isTrue();
        assertThat(s2.dictationSelected).isTrue();
        assertThat(s3.dictationSelected).isFalse();
        assertThat(s3.exclusions).containsEntry("DICTATION","REPEATED");
        assertThat(s3.shadowingSelected).isTrue();
        assertThat(s3.exclusions).doesNotContainKey("SHADOWING");

        // Punctuation kept distinct ("Really?" vs "Really!")
        assertThat(s4.dictationSelected).isTrue();
        assertThat(s5.dictationSelected).isTrue();
        assertThat(s6.dictationSelected).isTrue();

        // AI-excluded DICTATION (LOW_LEARNING_VALUE) stays untouched, while SHADOWING counts s7 as 3rd non-manual occurrence (after s1, s2, and manual s3)
        assertThat(s7.dictationSelected).isFalse();
        assertThat(s7.exclusions).containsEntry("DICTATION","LOW_LEARNING_VALUE");
        assertThat(s7.shadowingSelected).isFalse();
        assertThat(s7.exclusions).containsEntry("SHADOWING","REPEATED");

        // Untimed sentence is skipped
        assertThat(untimed.exclusions).isEmpty();

        // If s1 is manually deselected for DICTATION and limitRepetitions recomputes, s3 clears REPEATED and becomes selected
        s1.dictationSelected=false;
        s1.manualFields.add("DICTATION");
        AuthoringContent.limitRepetitions(rows,"DICTATION");
        assertThat(s3.dictationSelected).isTrue();
        assertThat(s3.exclusions).doesNotContainKey("DICTATION");
    }
    @Test void defaultSelectionKeepsSimpleSentencesAndOnlyExcludesGroundedReasons() {
        lesson.options=new AuthoringOptions(Set.of("DICTATION","SHADOWING"),Set.of(),"vi-VN","AUTO",20,8,"DISABLED","US");
        var texts=List.of("I don't agree.","It's too cold.","Lightning can be scary.","My wife likes the rain, but only when she.","Subscribe now!");
        lesson.sentences=texts.stream().map(text->{var s=new AuthoringSentence(UUID.randomUUID(),text,"LEARN");s.words=List.of(new AuthoringSentence.Word(text,0,100,0,text.length(),0,AuthoringText.tokens(text).size()));return s;}).toList();
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",Map.of("d",List.of(List.of(5,"PROMOTION")),"s",List.of(List.of(4,"BROKEN_FRAGMENT"),List.of(5,"PROMOTION"))))));
        generator.generate(job,input,lesson,context);
        assertThat(lesson.sentences.subList(0,3)).allSatisfy(s->{assertThat(s.dictationSelected).isTrue();assertThat(s.shadowingSelected).isTrue();});
        assertThat(lesson.sentences.get(3).exclusions).containsEntry("SHADOWING","BROKEN_FRAGMENT");
    }
    @Test void activityExclusionsSkipSoundCuesButKeepShortSpokenLinesAndManualChoices() {
        lesson.options=new AuthoringOptions(Set.of("DICTATION","SHADOWING"),Set.of(),"vi-VN","AUTO",20,8,"DISABLED","US");
        lesson.sentences=List.of(timed("(plane roaring)"),timed("(I know.)"),timed("Oh, yes."));
        var cue=lesson.sentences.getFirst();
        cue.dictationSelected=true;cue.shadowingSelected=true;
        cue.manualFields.add("DICTATION");
        var manual=lesson.sentences.getLast();
        manual.manualFields.add("DICTATION");
        manual.contentKeys.put("DICTATION",AuthoringContent.key(lesson,2,"DICTATION"));
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",Map.of("d",List.of(),"s",List.of()))));

        generator.generate(job,input,lesson,context);

        assertThat(cue.dictationSelected).isFalse();
        assertThat(cue.shadowingSelected).isFalse();
        assertThat(cue.exclusions).containsExactlyInAnyOrderEntriesOf(Map.of("DICTATION","NON_SPEECH","SHADOWING","NON_SPEECH"));
        assertThat(lesson.sentences.get(1).dictationSelected).isTrue();
        assertThat(lesson.sentences.get(1).shadowingSelected).isTrue();
        assertThat(manual.dictationSelected).isFalse();
        assertThat(manual.shadowingSelected).isTrue();
        verify(ai,never()).execute(any(),argThat(prompt->prompt.contains("1|(plane roaring)")),anyMap(),anyMap());
    }
    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings={"missing", "localized", "duplicate"})
    void malformedActivityOutputKeepsItsCheckpointPendingAndRetriesOnlyThatActivity(String problem) {
        lesson.options=new AuthoringOptions(Set.of("DICTATION","SHADOWING"),Set.of("TRANSLATION"),"vi-VN","AUTO",20,8,"DISABLED","US");
        lesson.sentences=List.of(timed("It was good."),timed("It's too cold."));
        var malformed=new HashMap<String,Object>(Map.of("tr",List.of(List.of(1,"Tốt"),List.of(2,"Quá lạnh")),"s",List.of()));
        if(problem.equals("localized")) malformed.put("d",List.of(List.of(1,"Không phải lời nói")));
        if(problem.equals("duplicate")) malformed.put("d",List.of(List.of(1,"NON_SPEECH"),List.of(1,"PROMOTION")));
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",malformed)))
            .thenReturn(result(Map.of("structured",Map.of("d",List.of()))));

        assertThatThrownBy(()->generator.generate(job,input,lesson,context)).hasMessageContaining("incomplete");
        verify(committer).contentCheckpoint(eq(job),eq(input),eq(lesson),eq(List.of(0,1)),eq(Set.of("TRANSLATION","SHADOWING")));
        assertThat(lesson.sentences).allSatisfy(row->{assertThat(row.shadowingSelected).isTrue();assertThat(row.dictationSelected).isFalse();});

        generator.generate(job,input,lesson,context);
        verify(ai).execute(any(),argThat(prompt->prompt.contains("d:[[") && !prompt.contains("tr:[[") && !prompt.contains("s:[[")),anyMap(),anyMap());
        assertThat(AuthoringContent.complete(lesson)).isTrue();
    }
    private static AuthoringSentence timed(String text) {
        var row=new AuthoringSentence(UUID.randomUUID(),text,"LEARN");
        row.words=List.of(new AuthoringSentence.Word(text,0,100,0,text.length(),0,AuthoringText.tokens(text).size()));
        return row;
    }
    @Test void disabledFeaturesDoNotRunAndManualTranslationIsPreserved() {
        lesson.options=new AuthoringOptions(Set.of(),Set.of("TRANSLATION"),"vi-VN","AUTO",20,8,"DISABLED","US","LOCAL");
        var first=lesson.sentences.getFirst();first.translation="Bản sửa tay";first.manualFields.add("TRANSLATION");first.contentKeys.put("TRANSLATION",AuthoringContent.key(lesson,0,"TRANSLATION"));
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",Map.of("tr",List.of(List.of(2,"Hai"))))));
        generator.generate(job,input,lesson,context);
        assertThat(first.translation).isEqualTo("Bản sửa tay");
        verify(ai,never()).executeForProvider(any(),anyString(),anyString(),anyMap(),anyMap());
        verify(ai).execute(any(),argThat(prompt->!prompt.contains("1|")),anyMap(),anyMap());
    }
    @Test void retryRequiresOriginalSentenceIdsAndRejectsRenumberedRows() {
        lesson.options=new AuthoringOptions(Set.of(),Set.of("TRANSLATION"),"vi-VN","AUTO",20,8,"DISABLED","US","LOCAL");
        var first=lesson.sentences.getFirst();
        first.translation="Một";first.contentKeys.put("TRANSLATION",AuthoringContent.key(lesson,0,"TRANSLATION"));
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of(
            "structured",Map.of("tr",List.of(List.of(1,"Sai"))))));

        assertThatThrownBy(()->generator.generate(job,input,lesson,context)).hasMessageContaining("sentence=2: missing translation");

        verify(ai).execute(any(),argThat(prompt->prompt.contains("Copy IDs before | unchanged")
            && !prompt.contains("1|She gave up smoking.") && prompt.contains("2|She feels better now.")),anyMap(),anyMap());
        assertThat(first.translation).isEqualTo("Một");
        assertThat(lesson.sentences.getLast().translation).isNull();
    }
    @Test void cancellationAfterInferencePreventsCheckpoint() {
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenAnswer(call->{
            doThrow(new java.util.concurrent.CancellationException()).when(context).throwIfCancellationRequested();
            return result(Map.of("structured",Map.of()));
        });
        assertThatThrownBy(()->generator.generate(job,input,lesson,context)).isInstanceOf(java.util.concurrent.CancellationException.class);
        verifyNoInteractions(committer);
    }
    @Test void lexicalAndGrammarAcceptStringOccurrencesAndSentenceIds() {
        lesson.options=new AuthoringOptions(Set.of(),Set.of("TRANSLATION","LEXICAL","GRAMMAR"),"vi-VN","CUSTOM",2,1,"DISABLED","US","LOCAL");
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",Map.of(
            "tr",List.of(List.of(1,"Cô ấy đã bỏ thuốc."),List.of(2,"Cô ấy thấy khỏe hơn rồi.")),
            "v",List.of(List.of(1,"gave up","stopped doing","1"),List.of("2","feels better","improves","1")),
            "g",List.of(List.of("1","gave up","phrasal verb","1"))))));
        generator.generate(job,input,lesson,context);
        assertThat(lesson.sentences.getFirst().vocabulary).hasSize(1);
        assertThat(lesson.sentences.getLast().vocabulary).hasSize(1);
        assertThat(lesson.sentences.getFirst().grammar).hasSize(1);
        assertThat(lesson.sentences).allSatisfy(s->assertThat(s.contentWarnings).isEmpty());
    }
    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings={"1.5", "abc"})
    void lexicalRejectsNonIntegerStringOccurrences(String badOccurrence) {
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",Map.of(
            "tr",List.of(List.of(1,"Một"),List.of(2,"Hai")),
            "v",List.of(List.of(1,"gave up","stopped",badOccurrence)),
            "g",List.of()))));
        generator.generate(job,input,lesson,context);
        assertThat(lesson.sentences.getFirst().vocabulary).isEmpty();
        assertThat(lesson.sentences.getFirst().contentWarnings).anyMatch(w->w.contains("LEXICAL: Invalid sentence number or occurrence"));
    }
    @Test void mergesDisjointNdjsonObjectsAndStripsCodeFences() {
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("content",
            """
            ```json
            {"tr":[[1,"Cô ấy bỏ thuốc."],[2,"Cô ấy thấy khỏe hơn."]]}
            {"v":[[1,"gave up","từ bỏ","1"]]}
            {"g":[[2,"feels better","hiện tại đơn diễn tả trạng thái","1"]]}
            ```
            """)));
        generator.generate(job,input,lesson,context);
        assertThat(AuthoringContent.complete(lesson)).isTrue();
        assertThat(lesson.sentences).extracting(s->s.translation).containsExactly("Cô ấy bỏ thuốc.","Cô ấy thấy khỏe hơn.");
        assertThat(lesson.sentences.getFirst().vocabulary).hasSize(1);
        assertThat(lesson.sentences.getLast().grammar).hasSize(1);
        verify(ai,times(1)).execute(any(),anyString(),anyMap(),anyMap());
    }
    @Test void invalidJsonSplitsBatchAndRetriesHalves() {
        when(ai.execute(any(),anyString(),anyMap(),anyMap()))
            .thenReturn(result(Map.of("content","{\"tr\":[[1,\"Mot\"]]}\n{\"tr\":[[2,\"Hai\"]]}")))
            .thenReturn(result(Map.of("structured",Map.of("tr",List.of(List.of(1,"Một")),"v",List.of(),"g",List.of()))))
            .thenReturn(result(Map.of("structured",Map.of("tr",List.of(List.of(2,"Hai")),"v",List.of(),"g",List.of()))));
        generator.generate(job,input,lesson,context);
        assertThat(AuthoringContent.complete(lesson)).isTrue();
        verify(committer,times(2)).contentCheckpoint(eq(job),eq(input),eq(lesson),anyList(),anySet());
        verify(repository).diagnostic(eq(job.id()),isNull(),argThat(payload->"CONTENT_BATCH_SPLIT".equals(payload.get("event")) && "invalid_json".equals(payload.get("finish_reason"))));
    }
    @Test void capsBatchSizeAtTwentyFiveSentences() {
        lesson.options=new AuthoringOptions(Set.of(),Set.of("TRANSLATION"),"vi-VN","AUTO",20,8,"DISABLED","US","LOCAL");
        lesson.sentences=java.util.stream.IntStream.range(0,30)
            .mapToObj(i->new AuthoringSentence(UUID.randomUUID(),"Short sentence.","LEARN")).toList();
        var calls=Collections.synchronizedList(new ArrayList<String>());
        when(ai.execute(any(),anyString(),anyMap(),anyMap())).thenAnswer(call->{
            String prompt=call.getArgument(1);
            calls.add(prompt);
            var rows=new ArrayList<List<Object>>();
            for(String line:prompt.split("\n")) if(line.matches("\\d+\\|.*")) rows.add(List.of(Integer.parseInt(line.substring(0,line.indexOf('|'))),"Câu ngắn."));
            return result(Map.of("structured",Map.of("tr",rows)));
        });
        generator.generate(job,input,lesson,context);
        assertThat(calls).hasSize(2);
        assertThat(AuthoringContent.complete(lesson)).isTrue();
    }
    @Test void disablesThinkingAndOmitsReasoningHeadroomForContentGeneration() {
        when(ai.execute(eq(AiCapability.GENERAL_LLM),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",Map.of(
            "tr",List.of(List.of(1,"Một"),List.of(2,"Hai")),"v",List.of(),"g",List.of()))));
        generator.generate(job,input,lesson,context);
        verify(ai).execute(eq(AiCapability.GENERAL_LLM),anyString(),anyMap(),argThat(options->
            "disabled".equals(options.get("thinking"))
                && "minimal".equals(options.get("thinking_level"))
                && !options.containsKey("reasoning_token_headroom")));
    }
    @Test void parallelMultiBatchRunsConcurrentlyAndCheckpointsInSentenceOrder() {
        lesson.options=new AuthoringOptions(Set.of(),Set.of("TRANSLATION"),"vi-VN","AUTO",20,8,"DISABLED","US","LOCAL");
        lesson.sentences=java.util.stream.IntStream.range(0,50)
            .mapToObj(i->new AuthoringSentence(UUID.randomUUID(),"Sentence "+i+".","LEARN")).toList();
        var enteredBoth=new java.util.concurrent.CountDownLatch(2);
        when(ai.execute(eq(AiCapability.GENERAL_LLM),anyString(),anyMap(),anyMap())).thenAnswer(call->{
            enteredBoth.countDown();
            assertThat(enteredBoth.await(5,java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            String prompt=call.getArgument(1);
            var rows=new ArrayList<List<Object>>();
            for(String line:prompt.split("\n")) if(line.matches("\\d+\\|.*")) rows.add(List.of(Integer.parseInt(line.substring(0,line.indexOf('|'))),"Dịch"));
            return result(Map.of("structured",Map.of("tr",rows)));
        });
        var committedOrder=new ArrayList<List<Integer>>();
        doAnswer(inv->{
            committedOrder.add(List.copyOf(inv.getArgument(3)));
            return null;
        }).when(committer).contentCheckpoint(eq(job),eq(input),eq(lesson),anyList(),anySet());

        generator.generate(job,input,lesson,context);

        assertThat(committedOrder).hasSize(2);
        assertThat(committedOrder.get(0).getFirst()).isEqualTo(0);
        assertThat(committedOrder.get(0).getLast()).isEqualTo(24);
        assertThat(committedOrder.get(1).getFirst()).isEqualTo(25);
        assertThat(committedOrder.get(1).getLast()).isEqualTo(49);
        assertThat(AuthoringContent.complete(lesson)).isTrue();
    }
    @Test void batchedIpaFallsBackPerSentenceWhenChunkFails() {
        lesson.options=new AuthoringOptions(Set.of(),Set.of(),"vi-VN","AUTO",20,8,"PREGENERATE","US","LOCAL");
        lesson.sentences=List.of(
            new AuthoringSentence(UUID.randomUUID(),"First sentence.","LEARN"),
            new AuthoringSentence(UUID.randomUUID(),"Second sentence.","LEARN"),
            new AuthoringSentence(UUID.randomUUID(),"Third sentence.","LEARN"));
        when(ai.executeForProvider(eq(AiCapability.NLP),eq("LOCAL_NLP"),anyString(),anyMap(),anyMap())).thenAnswer(call->{
            var sentences=(List<?>)((Map<?,?>)call.getArgument(3)).get("sentences");
            if(sentences.size()>1) throw new AiExecutionException("batch failed",true,"AI_HTTP_500");
            if("Second sentence.".equals(sentences.getFirst())) throw new AiExecutionException("bad sentence",true,"AI_HTTP_500");
            return result(Map.of("items",List.of(Map.of("i",1,"ipa","reference","needs_review",false)),"version","test"));
        });

        assertThatThrownBy(()->generator.generate(job,input,lesson,context))
            .isInstanceOf(com.lyreo.platform.jobs.application.PermanentJobException.class)
            .hasMessageContaining("sentence=2");
        assertThat(lesson.sentences.get(0).ipa).isEqualTo("reference");
        assertThat(lesson.sentences.get(1).ipa).isNull();
        assertThat(lesson.sentences.get(2).ipa).isEqualTo("reference");
        verify(committer,times(2)).contentCheckpoint(eq(job),eq(input),eq(lesson),anyList(),eq(Set.of("IPA")));
    }
    @Test void extractsExplicitProperNounsForDictationAndToleratesMalformedRows() {
        lesson.options=new AuthoringOptions(Set.of("DICTATION"),Set.of("TRANSLATION"),"vi-VN","AUTO",20,8,"DISABLED","US","LOCAL");
        lesson.sentences=List.of(
            timed("SHAKESPEARE MET CHARLIE PUTH IN LONDON."),
            timed("IT'S BEEN A LONG DAY WITHOUT YOU, MY FRIEND."));
        when(ai.execute(eq(AiCapability.GENERAL_LLM),anyString(),anyMap(),anyMap())).thenReturn(result(Map.of("structured",Map.of(
            "tr",List.of(List.of(1,"Shakespeare gặp Charlie Puth ở London."),List.of(2,"Đã một ngày dài thiếu vắng bạn.")),
            "d",List.of(),
            "p",List.of(
                List.of(1,"Shakespeare"),
                List.of(1,"Charlie Puth"),
                List.of(1,"London"),
                List.of(1,"NotInSentence"),
                List.of(99,"OutOfBatch"))))));

        generator.generate(job,input,lesson,context);

        verify(ai).execute(eq(AiCapability.GENERAL_LLM),argThat(prompt->prompt.contains("p:[[number,exact phrase]]")),anyMap(),anyMap());
        assertThat(lesson.sentences.get(0).properNounsResolved).isTrue();
        assertThat(lesson.sentences.get(0).hints)
            .extracting(AuthoringSentence.Hint::text,AuthoringSentence.Hint::kind)
            .containsExactly(
                tuple("SHAKESPEARE","PROPER_NOUN"),
                tuple("CHARLIE PUTH","PROPER_NOUN"),
                tuple("LONDON","PROPER_NOUN"));
        assertThat(lesson.sentences.get(1).properNounsResolved).isTrue();
        assertThat(lesson.sentences.get(1).hints).isEmpty();
        assertThat(AuthoringContent.complete(lesson)).isTrue();
    }
}

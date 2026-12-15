package com.lyreo.lesson.domain.authoring;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Rebase complete sentences only. Call with a detached snapshot, never a live editable draft. */
public final class PersonalClip {
    private PersonalClip() {}

    public static List<AuthoringSentence> extract(AuthoringLesson parent,long start,long end) {
        if(parent.publishedAt==null || parent.audioObjectKey==null || start<parent.startMs || end>parent.endMs)
            return List.of();
        long offset=start-parent.startMs;
        var clip=new ArrayList<AuthoringSentence>();
        for(var row:parent.sentences) {
            if(row.words.isEmpty()) return List.of();
            long first=row.words.getFirst().startMs()-offset;
            long last=row.words.getLast().endMs()-offset;
            if(last<=0 || first>=end-start) continue;
            if(first<0 || last>end-start || row.translation==null || row.translation.isBlank()
                || row.cefrSuggestion==null || row.contentTypeSuggestion==null) return List.of();
            row.id=UUID.randomUUID();
            row.words=row.words.stream().map(w->new AuthoringSentence.Word(w.text(),w.startMs()-offset,
                w.endMs()-offset,w.charStart(),w.charEnd(),w.tokenStart(),w.tokenEnd())).toList();
            row.sourceWords=List.of();
            row.coarseStartMs=first;
            row.coarseEndMs=last;
            clip.add(row);
        }
        for(String activity:parent.options.activities()) AuthoringContent.limitRepetitions(clip,activity);
        if(clip.size()<4 || clip.stream().noneMatch(row->row.dictationSelected)
            || clip.stream().noneMatch(row->row.shadowingSelected)) return List.of();
        return clip;
    }
}

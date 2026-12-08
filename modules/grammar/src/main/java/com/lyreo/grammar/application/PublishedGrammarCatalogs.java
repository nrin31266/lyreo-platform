package com.lyreo.grammar.application;

import com.lyreo.assessment.api.*;
import com.lyreo.contracts.errors.*;
import com.lyreo.entitlement.api.*;
import com.lyreo.grammar.application.port.GrammarCatalogSource;
import com.lyreo.grammar.domain.GrammarCatalog;
import com.lyreo.platform.content.CatalogPage;
import com.lyreo.platform.content.DocumentStore;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class PublishedGrammarCatalogs {
    private final DocumentStore documents;private final GrammarCatalogSource source;private final GrammarCatalogEditor editor;
    private final EntitlementService entitlements;private final AssessmentLibrary questions;private final AssessmentSessions sessions;
    public PublishedGrammarCatalogs(DocumentStore documents,GrammarCatalogSource source,GrammarCatalogEditor editor,EntitlementService entitlements,AssessmentLibrary questions,AssessmentSessions sessions) {this.documents=documents;this.source=source;this.editor=editor;this.entitlements=entitlements;this.questions=questions;this.sessions=sessions;}

    public record Catalog(
        UUID id,
        String kind,
        String title,
        String titleEn,
        String description,
        String descriptionEn,
        UUID parentId,
        int questionCount,
        String accessMode,
        boolean locked,
        String requiredFeatureKey,
        String lockReason,
        String icon,
        Integer orderIndex,
        Integer difficultyLevel,
        Integer year
    ) {
        public Catalog(UUID id,String kind,String title,String titleEn,String description,String descriptionEn,UUID parentId,int questionCount) {
            this(id,kind,title,titleEn,description,descriptionEn,parentId,questionCount,"PUBLIC",false,null,null,null,null,null,null);
        }

        public Catalog(
            UUID id,
            String kind,
            String title,
            String titleEn,
            String description,
            String descriptionEn,
            UUID parentId,
            int questionCount,
            String accessMode,
            boolean locked,
            String requiredFeatureKey,
            String lockReason
        ) {
            this(
                id, kind, title, titleEn, description, descriptionEn, parentId, questionCount,
                accessMode, locked, requiredFeatureKey, lockReason,
                null, null, null, null
            );
        }
    }

    public record DifficultyLevel(
        int level,
        UUID catalogId,
        String nameVi,
        String nameEn,
        String descriptionVi,
        int questionCount
    ) {}

    public List<DifficultyLevel> listDifficultyLevels() {
        return source.listDifficultyLevels().stream()
            .map(d -> new DifficultyLevel(d.level(), d.catalogId(), d.nameVi(), d.nameEn(), d.descriptionVi(), d.questionCount()))
            .toList();
    }

    public DifficultyLevel difficultyLevelDetail(int level) {
        if (level < 1 || level > 5) {
            throw new RequestValidationException("Difficulty level must be between 1 and 5");
        }
        var d = source.findDifficultyLevel(level)
            .orElseThrow(() -> new ResourceNotFoundException("Grammar difficulty level unavailable"));
        return new DifficultyLevel(d.level(), d.catalogId(), d.nameVi(), d.nameEn(), d.descriptionVi(), d.questionCount());
    }

    @Transactional(isolation=Isolation.REPEATABLE_READ)
    public AssessmentSessions.View startDifficulty(UUID learnerId, int level, int limit, List<UUID> selected) {
        return startDifficulty(learnerId, level, limit, selected, null, null);
    }

    public AssessmentSessions.View startDifficulty(UUID learnerId, int level, int limit, List<UUID> selected, String idempotencyKey) {
        return startDifficulty(learnerId, level, limit, selected, idempotencyKey, null);
    }

    public AssessmentSessions.View startDifficulty(UUID learnerId, int level, int limit, List<UUID> selected, String idempotencyKey, String mode) {
        String normalizedMode = normalizeMode(mode);
        if (limit < 1 || limit > 50) {
            throw new RequestValidationException("Choose between 1 and 50 questions");
        }
        var levelInfo = difficultyLevelDetail(level);
        List<GrammarCatalog.QuestionRef> candidateRefs = source.difficultyQuestions(level);
        Set<UUID> candidateItemIds = candidateRefs.stream()
            .map(GrammarCatalog.QuestionRef::itemId)
            .collect(Collectors.toSet());
        if (selected != null && (selected.size() > 50 || selected.stream().anyMatch(Objects::isNull)
            || new HashSet<>(selected).size() != selected.size() || !candidateItemIds.containsAll(selected))) {
            throw new RequestValidationException("Choose questions belonging to this catalog");
        }
        List<GrammarCatalog.QuestionRef> refs;
        if (selected == null) {
            List<GrammarCatalog.QuestionRef> pool = new ArrayList<>(candidateRefs);
            Collections.shuffle(pool);
            refs = pool.stream().limit(limit).toList();
        } else {
            Set<UUID> selectedSet = Set.copyOf(selected);
            refs = candidateRefs.stream()
                .filter(ref -> selectedSet.contains(ref.itemId()))
                .limit(limit)
                .toList();
        }
        if (refs.isEmpty()) {
            throw new RequestValidationException("No questions available for this difficulty level");
        }
        var items = new ArrayList<AssessmentSessions.Item>(refs.size());
        int number = 0;
        for (var ref : refs) {
            items.add(new AssessmentSessions.Item(
                ref.itemId(), ref.itemId(), ref.publicationId(), 0, ++number,
                null, null, null, questions.published(ref.itemId(), ref.publicationId()), null
            ));
        }
        String selectedPart = selected == null ? "" : selected.stream().map(UUID::toString).collect(Collectors.joining(","));
        String fingerprint = "grammar:difficulty:" + level + ":" + limit + ":" + selectedPart
            + ("STUDY".equals(normalizedMode) ? ":STUDY" : "");
        var snapshot = new AssessmentSessions.Snapshot("Part 5 · " + levelInfo.nameVi(), null, items, List.of());
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            return sessions.start(learnerId, "grammar", levelInfo.catalogId(), normalizedMode, snapshot);
        }
        return sessions.startWithIdempotency(
            learnerId, "grammar", levelInfo.catalogId(), normalizedMode, snapshot, idempotencyKey, fingerprint
        );
    }

    public Catalog detail(UUID learnerId,String kind,UUID id) {
        var metadata = visibleMetadata(kind, id);
        var data = metadata.content();
        GrammarCatalog parentData = null;
        if ("subtopic".equals(kind)) {
            parentData = visibleMetadata("topic", data.parentId()).content();
        }
        var lock = evaluateLock(
            learnerId,
            data.accessMode(),
            data.requiredFeatureKey(),
            parentData == null ? null : parentData.accessMode(),
            parentData == null ? null : parentData.requiredFeatureKey()
        );
        return new Catalog(
            id, kind, data.title(), data.titleEn(), data.description(), data.descriptionEn(),
            data.parentId(), metadata.questionCount(),
            lock.accessMode(), lock.locked(), lock.requiredFeatureKey(), lock.lockReason(),
            metadata.icon(), metadata.orderIndex(), metadata.difficultyLevel(), metadata.year()
        );
    }

    private GrammarCatalogSource.Metadata visibleMetadata(String kind, UUID id) {
        String ns=editor.namespace(kind);var row=documents.find(ns,id,GrammarCatalog.class);
        if(row.isPresent() && !documents.sourceSelected(ns,id) && Set.of("HIDDEN","ARCHIVED").contains(row.get().status())) throw new ResourceNotFoundException("Grammar catalog unavailable");
        var publication=documents.published(ns,id,GrammarCatalog.class);
        var metadata=publication.map(p->new GrammarCatalogSource.Metadata(p.content(),p.content().questions().size())).orElseGet(()->{
            var metadataSource=source.metadata(kind,id).orElseThrow(()->new ResourceNotFoundException("Grammar catalog unavailable"));
            if(!"PUBLISHED".equals(source.status(kind,id))) throw new ResourceNotFoundException("Grammar catalog unavailable");
            return metadataSource;
        });
        return metadata;
    }

    public List<Catalog> list(UUID learnerId,String kind,int page,int size) {
        return list(learnerId,kind,null,page,size);
    }

    public List<Catalog> list(UUID learnerId,String kind,UUID parentId,int page,int size) {
        editor.namespace(kind);
        if(page<0 || page>100000 || size<1 || size>100) throw new RequestValidationException("Invalid page");
        return source.listPublished(kind, parentId, page, size).stream()
            .map(summary -> {
                var lock = evaluateLock(
                    learnerId,
                    summary.accessMode(),
                    summary.requiredFeatureKey(),
                    summary.parentAccessMode(),
                    summary.parentRequiredFeatureKey()
                );
                return new Catalog(
                    summary.id(),
                    summary.kind(),
                    summary.title(),
                    summary.titleEn(),
                    summary.description(),
                    summary.descriptionEn(),
                    summary.parentId(),
                    summary.questionCount(),
                    lock.accessMode(),
                    lock.locked(),
                    lock.requiredFeatureKey(),
                    lock.lockReason(),
                    summary.icon(),
                    summary.orderIndex(),
                    summary.difficultyLevel(),
                    summary.year()
                );
            })
            .toList();
    }

    public CatalogPage<Catalog> page(UUID learnerId,String kind,UUID parentId,int page,int size) {
        var items = list(learnerId, kind, parentId, page, size);
        long total = source.countPublished(kind, parentId);
        return new CatalogPage<>(items, total, page, size);
    }

    @Transactional(isolation=Isolation.REPEATABLE_READ)
    public AssessmentSessions.View start(UUID learnerId,String kind,UUID id,int limit,List<UUID> selected) {
        return start(learnerId, kind, id, limit, selected, (List<UUID>) null);
    }

    @Transactional(isolation=Isolation.REPEATABLE_READ)
    public AssessmentSessions.View start(UUID learnerId,String kind,UUID id,int limit,List<UUID> selected,List<UUID> subtopicIds) {
        var prepared = prepareStart(learnerId, kind, id, limit, selected, subtopicIds);
        return sessions.start(learnerId,"grammar",id,"PRACTICE",prepared.snapshot());
    }

    public AssessmentSessions.View start(UUID learnerId,String kind,UUID id,int limit,List<UUID> selected,String idempotencyKey) {
        return start(learnerId, kind, id, limit, selected, (List<UUID>) null, idempotencyKey);
    }

    public AssessmentSessions.View start(UUID learnerId,String kind,UUID id,int limit,List<UUID> selected,List<UUID> subtopicIds,String idempotencyKey) {
        return start(learnerId, kind, id, limit, selected, subtopicIds, idempotencyKey, null);
    }

    public AssessmentSessions.View start(UUID learnerId,String kind,UUID id,int limit,List<UUID> selected,List<UUID> subtopicIds,String idempotencyKey,String mode) {
        String normalizedMode = normalizeMode(mode);
        var prepared = prepareStart(learnerId, kind, id, limit, selected, subtopicIds);
        String fingerprint = prepared.fingerprint() + ("STUDY".equals(normalizedMode) ? ":STUDY" : "");
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            return sessions.start(learnerId,"grammar",id,normalizedMode,prepared.snapshot());
        }
        return sessions.startWithIdempotency(
            learnerId,
            "grammar",
            id,
            normalizedMode,
            prepared.snapshot(),
            idempotencyKey,
            fingerprint
        );
    }

    private static String normalizeMode(String mode) {
        if (mode == null || mode.isBlank()) {
            return "PRACTICE";
        }
        String normalized = mode.trim().toUpperCase(Locale.ROOT);
        if (!"STUDY".equals(normalized) && !"PRACTICE".equals(normalized)) {
            throw new RequestValidationException("Mode must be STUDY or PRACTICE");
        }
        return normalized;
    }

    private record PreparedStart(AssessmentSessions.Snapshot snapshot, String fingerprint) {}

    private PreparedStart prepareStart(UUID learnerId,String kind,UUID id,int limit,List<UUID> selected,List<UUID> subtopicIds) {
        if(limit<1 || limit>50) throw new RequestValidationException("Choose between 1 and 50 questions");
        var data=content(learnerId,kind,id);
        boolean hasSubtopics = subtopicIds != null && !subtopicIds.isEmpty();
        Map<UUID, UUID> itemSubtopics = "topic".equals(kind)
            ? new LinkedHashMap<>(source.itemSubtopicIdsForTopic(id))
            : Map.of();
        if (hasSubtopics) {
            if (subtopicIds.size() > 50 || subtopicIds.stream().anyMatch(Objects::isNull)
                || new HashSet<>(subtopicIds).size() != subtopicIds.size()) {
                throw new RequestValidationException("Invalid subtopicIds");
            }
            if ("bank".equals(kind)) {
                throw new RequestValidationException("Bank catalogs do not support subtopicIds");
            }
            if ("subtopic".equals(kind)) {
                if (subtopicIds.size() != 1 || !subtopicIds.getFirst().equals(id)) {
                    throw new RequestValidationException("Choose subtopics belonging to this catalog");
                }
            } else if ("topic".equals(kind)) {
                for (UUID subId : subtopicIds) {
                    GrammarCatalog subData;
                    try {
                        subData = visibleMetadata("subtopic", subId).content();
                    } catch (ResourceNotFoundException missingOrUnpublished) {
                        throw new RequestValidationException("Choose subtopics belonging to this topic");
                    }
                    if (!id.equals(subData.parentId())) {
                        throw new RequestValidationException("Choose subtopics belonging to this topic");
                    }
                    if ("FEATURE".equals(subData.accessMode()) && subData.requiredFeatureKey() != null) {
                        entitlements.requireFeature(learnerId, FeatureKey.of(subData.requiredFeatureKey()));
                    }
                    for (var qRef : subData.questions()) {
                        itemSubtopics.putIfAbsent(qRef.itemId(), subId);
                    }
                }
            }
        }
        Set<UUID> subtopicFilter = ("topic".equals(kind) && hasSubtopics) ? Set.copyOf(subtopicIds) : null;
        List<GrammarCatalog.QuestionRef> candidateRefs = data.questions().stream()
            .filter(ref -> subtopicFilter == null || subtopicFilter.contains(itemSubtopics.get(ref.itemId())))
            .toList();
        Set<UUID> candidateItemIds = candidateRefs.stream()
            .map(GrammarCatalog.QuestionRef::itemId)
            .collect(Collectors.toSet());
        if(selected!=null && (selected.size()>50 || selected.stream().anyMatch(Objects::isNull) || new HashSet<>(selected).size()!=selected.size() || !candidateItemIds.containsAll(selected))) {
            throw new RequestValidationException("Choose questions belonging to this catalog");
        }
        var refs=candidateRefs.stream().filter(ref->selected==null || selected.contains(ref.itemId())).limit(limit).toList();
        var items=new ArrayList<AssessmentSessions.Item>();int number=0;
        for(var ref:refs) {
            UUID resolvedSubtopicId = "subtopic".equals(kind)
                ? id
                : ("topic".equals(kind) ? itemSubtopics.get(ref.itemId()) : null);
            items.add(new AssessmentSessions.Item(ref.itemId(),ref.itemId(),ref.publicationId(),0,++number,kind.equals("topic")?id:data.parentId(),resolvedSubtopicId,null,questions.published(ref.itemId(),ref.publicationId()),null));
        }
        UUID publication=documents.published(editor.namespace(kind),id,GrammarCatalog.class).map(DocumentStore.Publication::id).orElse(null);
        String selectedPart = selected == null ? "" : selected.stream().map(UUID::toString).collect(Collectors.joining(","));
        String subtopicsPart = subtopicIds == null ? "" : subtopicIds.stream().map(UUID::toString).collect(Collectors.joining(","));
        String fingerprint = "grammar:" + kind + ":" + id + ":" + limit + ":" + selectedPart + ":" + subtopicsPart;
        return new PreparedStart(new AssessmentSessions.Snapshot(data.title(),publication,items,List.of()), fingerprint);
    }

    private GrammarCatalog content(UUID learnerId,String kind,UUID id) {
        String ns=editor.namespace(kind);var document=documents.find(ns,id,GrammarCatalog.class);
        if(document.isPresent() && !documents.sourceSelected(ns,id) && Set.of("HIDDEN","ARCHIVED").contains(document.get().status())) throw new ResourceNotFoundException("Grammar catalog unavailable");
        var published=documents.published(ns,id,GrammarCatalog.class);
        GrammarCatalog data;
        if(published.isPresent()) data=published.get().content();
        else {data=source.find(kind,id).orElseThrow(()->new ResourceNotFoundException("Grammar catalog unavailable"));if(!"PUBLISHED".equals(source.status(kind,id))) throw new ResourceNotFoundException("Grammar catalog unavailable");}
        if("FEATURE".equals(data.accessMode())) entitlements.requireFeature(learnerId,FeatureKey.of(data.requiredFeatureKey()));
        if(kind.equals("subtopic")) content(learnerId,"topic",data.parentId());
        return data;
    }

    private record LockInfo(String accessMode, boolean locked, String requiredFeatureKey, String lockReason) {}

    private LockInfo evaluateLock(
        UUID learnerId,
        String accessMode,
        String requiredFeatureKey,
        String parentAccessMode,
        String parentRequiredFeatureKey
    ) {
        String effectiveFeatureKey = null;
        if ("FEATURE".equals(accessMode) && requiredFeatureKey != null) {
            effectiveFeatureKey = requiredFeatureKey;
        } else if ("FEATURE".equals(parentAccessMode) && parentRequiredFeatureKey != null) {
            effectiveFeatureKey = parentRequiredFeatureKey;
        }
        if (effectiveFeatureKey == null) {
            return new LockInfo("PUBLIC", false, null, null);
        }
        if (entitlements == null) {
            return new LockInfo("FEATURE", true, effectiveFeatureKey, "FEATURE_GRANT_REQUIRED");
        }
        FeatureAccess access = entitlements.evaluateFeature(learnerId, FeatureKey.of(effectiveFeatureKey));
        boolean locked = !access.granted();
        return new LockInfo("FEATURE", locked, effectiveFeatureKey, locked ? access.lockReason() : null);
    }
}

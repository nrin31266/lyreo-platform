package com.lyreo.assessment.api;

import com.lyreo.assessment.application.port.SessionRepository;
import com.lyreo.assessment.domain.QuestionContent;
import com.lyreo.assessment.domain.ToeicScoreConverter;
import com.lyreo.contracts.errors.*;
import com.lyreo.contracts.grammar.GrammarQuestionAnsweredEvent;
import com.lyreo.contracts.grammar.GrammarSessionCompletedEvent;
import com.lyreo.contracts.toeic.ToeicAttemptCompletedEvent;
import com.lyreo.platform.config.application.OperationIdempotencyService;
import com.lyreo.platform.content.AssetStore;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.modulith.NamedInterface;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Service
@NamedInterface(value="api",propagate=false)
public class AssessmentSessions {
    private static final String START_OPERATION = "assessment.session.start";

    private final SessionRepository repository;
    private final ObjectMapper json;
    private final ApplicationEventPublisher events;
    private final AssetStore assets;
    private final OperationIdempotencyService idempotency;

    public AssessmentSessions(SessionRepository repository,ObjectMapper json,ApplicationEventPublisher events,AssetStore assets) {
        this(repository,json,events,assets,(OperationIdempotencyService) null);
    }

    public AssessmentSessions(SessionRepository repository,ObjectMapper json,ApplicationEventPublisher events,AssetStore assets,OperationIdempotencyService idempotency) {
        this.repository=repository;
        this.json=json;
        this.events=events;
        this.assets=assets;
        this.idempotency=idempotency;
    }

    @Autowired
    public AssessmentSessions(SessionRepository repository,ObjectMapper json,ApplicationEventPublisher events,AssetStore assets,ObjectProvider<OperationIdempotencyService> idempotencyProvider) {
        this(repository,json,events,assets,idempotencyProvider.getIfAvailable());
    }

    @NamedInterface(value="api",propagate=false)
    public record Item(UUID id,UUID itemId,UUID publicationId,int part,int number,UUID topicId,UUID subtopicId,UUID groupId,QuestionContent content,Integer gapNumber) {}
    @NamedInterface(value="api",propagate=false)
    public record Group(UUID id,int part,List<String> documents,List<QuestionContent.Media> media,String transcriptEn,String translationVi,String vocabularyNoteVi) {
        public Group(UUID id,int part,List<String> documents,List<QuestionContent.Media> media,String transcriptEn,String translationVi) {
            this(id,part,documents,media,transcriptEn,translationVi,null);
        }
        public Group(UUID id,int part,List<String> documents,List<QuestionContent.Media> media) {this(id,part,documents,media,null,null,null);}
    }
    @NamedInterface(value="api",propagate=false)
    public record GroupView(UUID id,int part,List<String> documents,List<QuestionContent.Media> media) {}
    @NamedInterface(value="api",propagate=false)
    public record FullAudioCue(int part,int firstQuestion,int lastQuestion,long startMs,long endMs) {}
    @NamedInterface(value="api",propagate=false)
    public record DirectionView(
        String code,
        int sortOrder,
        String titleEn,
        String titleVi,
        String bodyEn,
        String bodyVi,
        UUID audioAssetId,
        int durationSeconds,
        UUID sampleImageAssetId,
        String sampleCaptionEn,
        String sampleCaptionVi
    ) {}
    @NamedInterface(value="api",propagate=false)
    public record Snapshot(String title,UUID publicationId,List<Item> items,List<Group> groups,
                           Integer listeningDurationSeconds,Integer readingDurationSeconds,
                           UUID fullListeningAudioAssetId,Integer fullListeningAudioDurationSeconds,
                           List<FullAudioCue> fullListeningAudioCues,
                           List<DirectionView> directions) {
        public Snapshot(String title,UUID publicationId,List<Item> items,List<Group> groups,
                        Integer listeningDurationSeconds,Integer readingDurationSeconds,
                        UUID fullListeningAudioAssetId,Integer fullListeningAudioDurationSeconds,
                        List<FullAudioCue> fullListeningAudioCues) {
            this(title,publicationId,items,groups,listeningDurationSeconds,readingDurationSeconds,
                fullListeningAudioAssetId,fullListeningAudioDurationSeconds,fullListeningAudioCues,List.of());
        }
        public Snapshot(String title,UUID publicationId,List<Item> items,List<Group> groups) {
            this(title,publicationId,items,groups,null,null,null,null,null,List.of());
        }
        public Snapshot(String title,UUID publicationId,List<Item> items,List<Group> groups,
                        Integer listeningDurationSeconds,Integer readingDurationSeconds) {
            this(title,publicationId,items,groups,listeningDurationSeconds,readingDurationSeconds,null,null,null,List.of());
        }
    }
    @NamedInterface(value="api",propagate=false)
    public record QuestionView(
        UUID id,
        UUID itemId,
        int part,
        int number,
        UUID groupId,
        String text,
        List<QuestionContent.Option> options,
        List<QuestionContent.Media> media,
        Integer gapNumber,
        Integer difficultyLevel
    ) {
        public QuestionView(
            UUID id,
            UUID itemId,
            int part,
            int number,
            UUID groupId,
            String text,
            List<QuestionContent.Option> options,
            List<QuestionContent.Media> media,
            Integer gapNumber
        ) {
            this(id, itemId, part, number, groupId, text, options, media, gapNumber, null);
        }
    }
    @NamedInterface(value="api",propagate=false)
    public record Feedback(UUID id,UUID itemId,int part,int number,String answer,String correctAnswer,boolean correct,String explanationVi,String translationVi,UUID groupId,QuestionContent content,Integer gapNumber) {}
    @NamedInterface(value="api",propagate=false)
    public record Result(int listeningCorrect,int listeningTotal,int readingCorrect,int readingTotal,int correct,int total,Integer listeningScaledScore,Integer readingScaledScore,List<Feedback> questions,List<Group> groups) {
        @com.fasterxml.jackson.annotation.JsonProperty("accuracyPercent")
        public int accuracyPercent() {
            return total <= 0 ? 0 : (int) Math.round((correct * 100.0) / total);
        }

        @com.fasterxml.jackson.annotation.JsonProperty("totalScaledScore")
        public Integer totalScaledScore() {
            return (listeningScaledScore != null && readingScaledScore != null)
                ? listeningScaledScore + readingScaledScore
                : null;
        }
    }
    @NamedInterface(value="api",propagate=false)
    public record ScoreSummary(int listeningCorrect,int listeningTotal,int readingCorrect,int readingTotal,int correct,int total,int accuracyPercent,Integer listeningScaledScore,Integer readingScaledScore,Integer totalScaledScore) {
        public static ScoreSummary from(Result r) {
            if (r == null) return null;
            return new ScoreSummary(r.listeningCorrect(),r.listeningTotal(),r.readingCorrect(),r.readingTotal(),r.correct(),r.total(),r.accuracyPercent(),r.listeningScaledScore(),r.readingScaledScore(),r.totalScaledScore());
        }
    }
    @NamedInterface(value="api",propagate=false)
    public record CheckResponse(long revision, Feedback feedback) {}
    @NamedInterface(value="api",propagate=false)
    public record CatalogStats(UUID catalogId, int attemptCount, Integer bestTotalScaledScore, Integer bestAccuracyPercent, UUID openSessionId) {}
    @NamedInterface(value="api",propagate=false)
    public record View(UUID id,String domain,UUID catalogId,String mode,long revision,String status,Instant createdAt,Instant expiresAt,String title,List<QuestionView> questions,List<GroupView> groups,Map<UUID,String> answers,Result result,List<Feedback> checkedFeedback,
                       Integer listeningDurationSeconds,Integer readingDurationSeconds,
                       UUID fullListeningAudioAssetId,Integer fullListeningAudioDurationSeconds,
                       List<FullAudioCue> fullListeningAudioCues,
                       List<DirectionView> directions) {
        public View(UUID id,String domain,UUID catalogId,String mode,long revision,String status,Instant createdAt,Instant expiresAt,String title,List<QuestionView> questions,List<GroupView> groups,Map<UUID,String> answers,Result result,List<Feedback> checkedFeedback,
                    Integer listeningDurationSeconds,Integer readingDurationSeconds,
                    UUID fullListeningAudioAssetId,Integer fullListeningAudioDurationSeconds,
                    List<FullAudioCue> fullListeningAudioCues) {
            this(id,domain,catalogId,mode,revision,status,createdAt,expiresAt,title,questions,groups,answers,result,checkedFeedback,listeningDurationSeconds,readingDurationSeconds,fullListeningAudioAssetId,fullListeningAudioDurationSeconds,fullListeningAudioCues,List.of());
        }
        public View(UUID id,String domain,UUID catalogId,String mode,long revision,String status,Instant createdAt,Instant expiresAt,String title,List<QuestionView> questions,List<GroupView> groups,Map<UUID,String> answers,Result result,List<Feedback> checkedFeedback,
                    Integer listeningDurationSeconds,Integer readingDurationSeconds) {
            this(id,domain,catalogId,mode,revision,status,createdAt,expiresAt,title,questions,groups,answers,result,checkedFeedback,listeningDurationSeconds,readingDurationSeconds,null,null,null,List.of());
        }
        public View(UUID id,String domain,UUID catalogId,String mode,long revision,String status,Instant createdAt,Instant expiresAt,String title,List<QuestionView> questions,List<GroupView> groups,Map<UUID,String> answers,Result result,List<Feedback> checkedFeedback) {
            this(id,domain,catalogId,mode,revision,status,createdAt,expiresAt,title,questions,groups,answers,result,checkedFeedback,null,null,null,null,null,List.of());
        }
        public View(UUID id,String domain,UUID catalogId,String mode,long revision,String status,Instant createdAt,Instant expiresAt,String title,List<QuestionView> questions,List<GroupView> groups,Map<UUID,String> answers,Result result) {
            this(id,domain,catalogId,mode,revision,status,createdAt,expiresAt,title,questions,groups,answers,result,List.of());
        }
    }
    @NamedInterface(value="api",propagate=false)
    public record History(UUID id,UUID catalogId,String title,String mode,String status,Instant createdAt,Instant submittedAt,ScoreSummary result,Instant expiresAt) {
        public History(UUID id,UUID catalogId,String title,String mode,String status,Instant createdAt,Instant submittedAt,ScoreSummary result) {
            this(id,catalogId,title,mode,status,createdAt,submittedAt,result,null);
        }
    }
    @NamedInterface(value="api",propagate=false)
    public record HistoryPage(List<History> items,long total,int page,int size,boolean hasMore) {}

    public View startWithIdempotency(UUID learnerId,String domain,UUID catalogId,String mode,Snapshot snapshot,String idempotencyKey) {
        String fingerprint = domain + ":" + catalogId + ":" + mode + ":" + json.writeValueAsString(snapshot);
        return startWithIdempotency(learnerId,domain,catalogId,mode,snapshot,idempotencyKey,fingerprint);
    }

    public View startWithIdempotency(UUID learnerId,String domain,UUID catalogId,String mode,Snapshot snapshot,String idempotencyKey,String requestFingerprint) {
        if(idempotencyKey == null || idempotencyKey.isBlank()) {
            return start(learnerId,domain,catalogId,mode,snapshot);
        }
        String normalizedKey = idempotencyKey.trim();
        if(normalizedKey.length() > 128) {
            throw new RequestValidationException("Idempotency-Key must be at most 128 characters");
        }
        if(idempotency == null) {
            throw new IllegalStateException("OperationIdempotencyService is not configured");
        }
        validateStart(domain, snapshot);
        return idempotency.execute(
            learnerId,
            START_OPERATION,
            normalizedKey,
            requestFingerprint,
            View.class,
            () -> start(learnerId,domain,catalogId,mode,snapshot)
        );
    }

    @Transactional
    public View start(UUID learnerId,String domain,UUID catalogId,String mode,Snapshot snapshot) {
        validateStart(domain, snapshot);
        UUID id=UUID.randomUUID();
        repository.insert(id,learnerId,domain,catalogId,mode,json.writeValueAsString(snapshot));
        return get(learnerId,id);
    }

    private void validateStart(String domain, Snapshot snapshot) {
        if(domain==null || !Set.of("grammar","toeic").contains(domain) || snapshot==null || snapshot.title()==null || snapshot.groups()==null || snapshot.items()==null || snapshot.items().isEmpty() || snapshot.items().size()>200) throw new RequestValidationException("Choose between 1 and 200 questions");
        var ids=new HashSet<UUID>();var groups=new HashSet<UUID>();
        for(var group:snapshot.groups()) {
            if(group==null || group.id()==null || !groups.add(group.id()) || group.documents()==null || group.media()==null || group.documents().stream().anyMatch(Objects::isNull)
                || group.media().stream().anyMatch(media -> media==null || media.assetId()==null || media.role()==null || !Set.of("audio","image").contains(media.role())))
                throw new RequestValidationException("Invalid session group");
        }
        for(var item:snapshot.items()) {
            if(item==null || item.id()==null || item.itemId()==null || !ids.add(item.id()) || item.groupId()!=null && !groups.contains(item.groupId())) throw new RequestValidationException("Invalid session questions");
            AssessmentLibrary.validate(item.content(),true);
        }
    }

    public View get(UUID learnerId,UUID id) {return view(owned(learnerId,id,false));}

    @Transactional
    public void discard(UUID learnerId, UUID id) {
        var row = owned(learnerId, id, true);
        if (row.submittedAt() != null) {
            throw new StateConflictException("Submitted session cannot be discarded");
        }
        repository.deleteOpen(id, learnerId);
    }

    @Transactional
    public View save(UUID learnerId,UUID id,long revision,Map<UUID,String> answers) {
        var row=owned(learnerId,id,true);open(row,revision);
        var snapshot=snapshot(row);validateAnswers(snapshot,answers);
        if ("STUDY".equalsIgnoreCase(row.mode())) {
            var existing = answers(row);
            if (!answers.entrySet().containsAll(existing.entrySet())) {
                throw new StateConflictException("Checked answers cannot be changed");
            }
        }
        repository.answers(id,revision,json.writeValueAsString(answers));
        return get(learnerId,id);
    }

    @Transactional
    public CheckResponse checkQuestion(UUID learnerId, UUID id, UUID questionId, long revision, String answer) {
        var row = owned(learnerId, id, true);
        open(row, revision);
        if (!"STUDY".equalsIgnoreCase(row.mode())) {
            throw new RequestValidationException("Instant check is only available in STUDY mode");
        }
        var snapshot = snapshot(row);
        var item = snapshot.items().stream()
            .filter(candidate -> candidate.id().equals(questionId))
            .findFirst()
            .orElseThrow(() -> new RequestValidationException("Question does not belong to this session"));
        if (answer == null || item.content().options().stream().noneMatch(option -> option.key().equals(answer))) {
            throw new RequestValidationException("Answers must belong to this session and match a question option");
        }
        var currentAnswers = new LinkedHashMap<>(answers(row));
        if (currentAnswers.containsKey(questionId)) {
            if (Objects.equals(currentAnswers.get(questionId), answer)) {
                return new CheckResponse(row.revision(), feedbackFor(item, answer));
            }
            throw new StateConflictException("Question has already been checked");
        }
        currentAnswers.put(questionId, answer);
        repository.answers(id, revision, json.writeValueAsString(currentAnswers));
        return new CheckResponse(revision + 1, feedbackFor(item, answer));
    }

    @Transactional
    public View submit(UUID learnerId,UUID id,long revision) {
        return submit(learnerId,id,revision,null);
    }

    @Transactional
    public View submit(UUID learnerId,UUID id,long revision,Map<UUID,String> finalAnswers) {
        var row=owned(learnerId,id,true);
        if(row.submittedAt()!=null) return view(row);
        open(row,revision);
        var snapshot=snapshot(row);Map<UUID,String> answers=answers(row);
        if (finalAnswers != null) {
            validateAnswers(snapshot, finalAnswers);
            if (!answers.equals(finalAnswers)) {
                if ("STUDY".equalsIgnoreCase(row.mode()) && !finalAnswers.entrySet().containsAll(answers.entrySet())) {
                    throw new StateConflictException("Checked answers cannot be changed");
                }
                repository.answers(id, revision, json.writeValueAsString(finalAnswers));
                answers = finalAnswers;
            }
        }
        var feedback=new ArrayList<Feedback>();int listening=0,listeningTotal=0,reading=0,readingTotal=0,correctTotal=0;
        for(var item:snapshot.items()) {
            String answer=answers.get(item.id());
            var itemFeedback=feedbackFor(item,answer);
            if(itemFeedback.correct()) correctTotal++;
            if(item.part()>0 && item.part()<=4) {listeningTotal++;if(itemFeedback.correct()) listening++;}
            if(item.part()>=5) {readingTotal++;if(itemFeedback.correct()) reading++;}
            feedback.add(itemFeedback);
        }
        Integer listeningScaled = null;
        Integer readingScaled = null;
        if("toeic".equals(row.domain()) && !"STUDY".equalsIgnoreCase(row.mode())) {
            if (listeningTotal == 100) {
                listeningScaled = ToeicScoreConverter.listeningScaled(listening);
            }
            if (readingTotal == 100) {
                readingScaled = ToeicScoreConverter.readingScaled(reading);
            }
        }
        var result=new Result(listening,listeningTotal,reading,readingTotal,correctTotal,feedback.size(),listeningScaled,readingScaled,feedback,snapshot.groups());
        repository.submit(id,json.writeValueAsString(result));
        Instant now=Instant.now();
        if("toeic".equals(row.domain())) {
            var partCounts = new TreeMap<Integer, int[]>();
            for (Feedback answer : feedback) {
                if (answer.part() < 1 || answer.part() > 7) continue;
                int[] counts = partCounts.computeIfAbsent(answer.part(), ignored -> new int[2]);
                if (answer.correct()) counts[0]++;
                counts[1]++;
            }
            var parts = partCounts.entrySet().stream()
                .map(entry -> new ToeicAttemptCompletedEvent.PartResult(
                    entry.getKey(), entry.getValue()[0], entry.getValue()[1]))
                .toList();
            events.publishEvent(new ToeicAttemptCompletedEvent(
                learnerId, id, row.catalogId(), row.mode(), listening, listeningTotal,
                reading, readingTotal, listeningScaled, readingScaled, now, parts
            ));
        } else if("grammar".equals(row.domain())) {
            for(int index=0;index<snapshot.items().size();index++) {
                var item=snapshot.items().get(index);var score=feedback.get(index);
                UUID answerId=UUID.nameUUIDFromBytes((id+":"+item.id()).getBytes(StandardCharsets.UTF_8));
                events.publishEvent(new GrammarQuestionAnsweredEvent(learnerId,answerId,item.itemId(),item.topicId(),item.subtopicId(),item.content().difficultyLevel()==null?1:item.content().difficultyLevel(),score.correct(),now));
            }
            UUID resolvedTopicId = snapshot.items().stream()
                .map(Item::topicId)
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(null);
            List<UUID> resolvedSubtopicIds = snapshot.items().stream()
                .map(Item::subtopicId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
            events.publishEvent(new GrammarSessionCompletedEvent(
                row.id(),
                learnerId,
                row.catalogId(),
                row.mode(),
                result.correct(),
                result.total(),
                now,
                resolvedTopicId,
                resolvedSubtopicIds
            ));
        }
        return get(learnerId,id);
    }

    public List<History> history(UUID learnerId,String domain,int page,int size) {
        return history(learnerId,domain,null,null,page,size);
    }

    public List<History> history(UUID learnerId,String domain,String status,UUID catalogId,int page,int size) {
        String normalizedStatus = validateHistoryQuery(domain, status, page, size);
        return repository.history(learnerId,domain,normalizedStatus,catalogId,page,size).stream()
            .map(row->new History(row.id(),row.catalogId(),snapshot(row).title(),row.mode(),status(row),row.createdAt(),row.submittedAt(),ScoreSummary.from(result(row)),row.expiresAt()))
            .toList();
    }

    public HistoryPage historyPage(UUID learnerId,String domain,String status,UUID catalogId,int page,int size) {
        String normalizedStatus = validateHistoryQuery(domain, status, page, size);
        long total = repository.countHistory(learnerId,domain,normalizedStatus,catalogId);
        List<History> items = total == 0
            ? List.of()
            : repository.history(learnerId,domain,normalizedStatus,catalogId,page,size).stream()
                .map(row->new History(row.id(),row.catalogId(),snapshot(row).title(),row.mode(),status(row),row.createdAt(),row.submittedAt(),ScoreSummary.from(result(row)),row.expiresAt()))
                .toList();
        return new HistoryPage(items, total, page, size, (long)(page + 1) * size < total);
    }

    private String validateHistoryQuery(String domain, String status, int page, int size) {
        if(domain==null || !Set.of("grammar","toeic").contains(domain) || page<0 || page>100000 || size<1 || size>100) throw new RequestValidationException("Invalid history page");
        String normalizedStatus = (status == null || status.isBlank()) ? null : status.trim().toUpperCase(Locale.ROOT);
        if(normalizedStatus != null && !Set.of("OPEN","SUBMITTED","EXPIRED").contains(normalizedStatus)) {
            throw new RequestValidationException("Invalid session status filter");
        }
        return normalizedStatus;
    }

    public Map<UUID, CatalogStats> catalogStats(UUID learnerId, String domain) {
        if (domain == null || !Set.of("grammar", "toeic").contains(domain)) {
            throw new RequestValidationException("Invalid assessment domain");
        }
        var raw = repository.catalogStats(learnerId, domain);
        if (raw == null || raw.isEmpty()) {
            return Map.of();
        }
        var mapped = new LinkedHashMap<UUID, CatalogStats>(raw.size());
        for (var entry : raw.entrySet()) {
            var r = entry.getValue();
            mapped.put(entry.getKey(), new CatalogStats(r.catalogId(), r.attemptCount(), r.bestTotalScaledScore(), r.bestAccuracyPercent(), r.openSessionId()));
        }
        return mapped;
    }

    public AssetStore.Asset media(UUID learnerId,UUID sessionId,UUID assetId) {
        var snapshot=snapshot(owned(learnerId,sessionId,false));
        boolean present=(snapshot.fullListeningAudioAssetId()!=null && snapshot.fullListeningAudioAssetId().equals(assetId))
            || (snapshot.directions()!=null && snapshot.directions().stream()
                .anyMatch(d -> d != null && (assetId.equals(d.audioAssetId()) || assetId.equals(d.sampleImageAssetId()))))
            || snapshot.items().stream().flatMap(item->item.content().media().stream())
            .anyMatch(media->media!=null && media.assetId()!=null && media.assetId().equals(assetId))
            || snapshot.groups().stream().flatMap(group->group.media().stream())
            .anyMatch(media->media!=null && media.assetId()!=null && media.assetId().equals(assetId));
        if(!present) throw new ResourceNotFoundException("Session media not found");
        return assets.get(assetId);
    }
    private void validateAnswers(Snapshot snapshot,Map<UUID,String> answers) {
        if(answers==null || answers.size()>snapshot.items().size()) throw new RequestValidationException("Invalid answers");
        var items=new HashMap<UUID,Item>();snapshot.items().forEach(item->items.put(item.id(),item));
        for(var answer:answers.entrySet()) if(!items.containsKey(answer.getKey()) || answer.getValue()==null || items.get(answer.getKey()).content().options().stream().noneMatch(option->option.key().equals(answer.getValue()))) throw new RequestValidationException("Answers must belong to this session and match a question option");
    }
    private void open(SessionRepository.Row row,long revision) {
        if(row.submittedAt()!=null) throw new StateConflictException("Session is already submitted");
        if(!row.expiresAt().isAfter(Instant.now())) throw new SessionExpiredException("Session expired after 24 hours",row.expiresAt());
        if(row.revision()!=revision) throw new StaleRevisionException("Session changed; reload before continuing",row.revision());
    }
    private SessionRepository.Row owned(UUID learnerId,UUID id,boolean lock) {return repository.find(id,learnerId,lock).orElseThrow(()->new ResourceNotFoundException("Session not found"));}
    private Snapshot snapshot(SessionRepository.Row row) {return json.readValue(row.snapshot(),Snapshot.class);}
    private Map<UUID,String> answers(SessionRepository.Row row) {return json.readValue(row.answers(),new TypeReference<>(){});}
    private Result result(SessionRepository.Row row) {return row.result()==null?null:json.readValue(row.result(),Result.class);}
    private String status(SessionRepository.Row row) {return row.submittedAt()!=null?"SUBMITTED":row.expiresAt().isAfter(Instant.now())?"OPEN":"EXPIRED";}
    private Feedback feedbackFor(Item item, String answer) {
        boolean correct = Objects.equals(item.content().correctOption(), answer);
        return new Feedback(
            item.id(),
            item.itemId(),
            item.part(),
            item.number(),
            answer,
            item.content().correctOption(),
            correct,
            item.content().explanationVi(),
            item.content().translationVi(),
            item.groupId(),
            item.content(),
            item.gapNumber()
        );
    }

    private View view(SessionRepository.Row row) {
        var snapshot=snapshot(row);
        var currentAnswers=answers(row);
        var questions = snapshot.items().stream().map(item -> {
            var content = item.content();
            boolean audioOnly = item.part() == 1 || item.part() == 2;
            var options = audioOnly
                ? content.options().stream().map(option -> new QuestionContent.Option(option.key(), "")).toList()
                : content.options();
            return new QuestionView(item.id(), item.itemId(), item.part(), item.number(), item.groupId(),
                audioOnly ? null : content.title(), options, content.media(), item.gapNumber(), content.difficultyLevel());
        }).toList();
        List<Feedback> checkedFeedback = (row.submittedAt() == null && "STUDY".equalsIgnoreCase(row.mode()))
            ? snapshot.items().stream()
                .filter(item -> currentAnswers.containsKey(item.id()))
                .map(item -> feedbackFor(item, currentAnswers.get(item.id())))
                .toList()
            : List.of();
        return new View(row.id(),row.domain(),row.catalogId(),row.mode(),row.revision(),status(row),row.createdAt(),row.expiresAt(),snapshot.title(),questions,snapshot.groups().stream().map(group->new GroupView(group.id(),group.part(),group.documents(),group.media())).toList(),currentAnswers,result(row),checkedFeedback,
            snapshot.listeningDurationSeconds(),snapshot.readingDurationSeconds(),
            snapshot.fullListeningAudioAssetId(),snapshot.fullListeningAudioDurationSeconds(),snapshot.fullListeningAudioCues(),
            snapshot.directions() == null ? List.of() : snapshot.directions());
    }
}

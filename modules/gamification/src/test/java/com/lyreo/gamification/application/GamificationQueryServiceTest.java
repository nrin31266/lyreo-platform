package com.lyreo.gamification.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.lyreo.gamification.application.port.AchievementRepository;
import com.lyreo.gamification.application.port.DiamondLedger;
import com.lyreo.gamification.application.port.MissionProgressRepository;
import com.lyreo.gamification.application.port.RewardPolicyConfigRepository;
import com.lyreo.gamification.application.port.StreakRepository;
import com.lyreo.gamification.application.port.XpLedger;
import com.lyreo.gamification.domain.GamificationSummary;
import com.lyreo.gamification.domain.LearnerLevel;
import com.lyreo.gamification.domain.LearnerStreak;
import com.lyreo.gamification.domain.RewardPolicyConfig;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class GamificationQueryServiceTest {
    private static final UUID LEARNER_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final Instant FIXED_NOW = Instant.parse("2026-11-28T00:05:00Z");
    private static final LocalDate TODAY_UTC = LocalDate.of(2026, 11, 28);

    private final DiamondLedger diamondLedger = mock(DiamondLedger.class);
    private final XpLedger xpLedger = mock(XpLedger.class);
    private final StreakRepository streakRepository = mock(StreakRepository.class);
    private final MissionProgressRepository missionRepository = mock(MissionProgressRepository.class);
    private final AchievementRepository achievementRepository = mock(AchievementRepository.class);
    private final RewardPolicyConfigRepository policyConfig = mock(RewardPolicyConfigRepository.class);

    private final GamificationQueryService service = new GamificationQueryService(
        diamondLedger,
        xpLedger,
        streakRepository,
        missionRepository,
        achievementRepository,
        policyConfig,
        Clock.fixed(FIXED_NOW, ZoneOffset.UTC)
    );

    private void stubCommon(LearnerStreak streak) {
        when(policyConfig.current()).thenReturn(RewardPolicyConfig.defaults());
        when(xpLedger.findLevel(LEARNER_ID)).thenReturn(new LearnerLevel(LEARNER_ID, 50L, 1, FIXED_NOW));
        when(diamondLedger.balance(LEARNER_ID)).thenReturn(10);
        when(streakRepository.findStreak(LEARNER_ID)).thenReturn(streak);
    }

    @Test
    void preservesStreakAndSetsStudiedTodayFalseWhenLastStudyWasYesterdayUtc() {
        LocalDate yesterday = TODAY_UTC.minusDays(1);
        stubCommon(new LearnerStreak(LEARNER_ID, 5, 7, yesterday, FIXED_NOW));

        GamificationSummary summary = service.summary(LEARNER_ID);

        assertThat(summary.currentStreak()).isEqualTo(5);
        assertThat(summary.longestStreak()).isEqualTo(7);
        assertThat(summary.lastStudyDate()).isEqualTo(yesterday);
        assertThat(summary.studiedToday()).isFalse();
    }

    @Test
    void preservesStreakAndSetsStudiedTodayTrueWhenLastStudyWasTodayUtc() {
        stubCommon(new LearnerStreak(LEARNER_ID, 6, 7, TODAY_UTC, FIXED_NOW));

        GamificationSummary summary = service.summary(LEARNER_ID);

        assertThat(summary.currentStreak()).isEqualTo(6);
        assertThat(summary.longestStreak()).isEqualTo(7);
        assertThat(summary.lastStudyDate()).isEqualTo(TODAY_UTC);
        assertThat(summary.studiedToday()).isTrue();
    }

    @Test
    void resetsCurrentStreakWhenLastStudyWasTwoDaysAgoUtc() {
        LocalDate twoDaysAgo = TODAY_UTC.minusDays(2);
        stubCommon(new LearnerStreak(LEARNER_ID, 5, 7, twoDaysAgo, FIXED_NOW));

        GamificationSummary summary = service.summary(LEARNER_ID);

        assertThat(summary.currentStreak()).isZero();
        assertThat(summary.longestStreak()).isEqualTo(7);
        assertThat(summary.lastStudyDate()).isEqualTo(twoDaysAgo);
        assertThat(summary.studiedToday()).isFalse();
    }

    @Test
    void returnsZeroStreakAndStudiedTodayFalseWhenLastStudyDateIsNull() {
        stubCommon(new LearnerStreak(LEARNER_ID, 3, 4, null, null));

        GamificationSummary summary = service.summary(LEARNER_ID);

        assertThat(summary.currentStreak()).isZero();
        assertThat(summary.longestStreak()).isEqualTo(4);
        assertThat(summary.lastStudyDate()).isNull();
        assertThat(summary.studiedToday()).isFalse();
    }

    @Test
    void missionsUsesInjectedUtcClockForPeriodBoundaries() {
        when(missionRepository.listActiveMissionsForLearner(any(), any(), any(), any(), any()))
            .thenReturn(List.of());

        service.missions(LEARNER_ID);

        verify(missionRepository).listActiveMissionsForLearner(
            eq(LEARNER_ID),
            eq("2026-11-28"),
            eq("2026-W48"),
            eq(Instant.parse("2026-11-29T00:00:00Z")),
            eq(Instant.parse("2026-11-30T00:00:00Z"))
        );
    }
}

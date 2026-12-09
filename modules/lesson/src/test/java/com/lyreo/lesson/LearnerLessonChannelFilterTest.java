package com.lyreo.lesson;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.lesson.application.port.LearnerLessonQuery;
import com.lyreo.lesson.application.practice.LearnerLessonService;
import com.lyreo.lesson.domain.practice.DictationMaskingPolicy;
import com.lyreo.platform.storage.ObjectStoragePort;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class LearnerLessonChannelFilterTest {

    @Test
    void preservesCaseSensitiveChannelIdWhileNormalizingOtherCatalogFilters() {
        var query = mock(LearnerLessonQuery.class);
        var service = new LearnerLessonService(query, new DictationMaskingPolicy(), mock(ObjectStoragePort.class));
        UUID learnerId = UUID.randomUUID();
        when(query.listPublishedCatalog(eq(learnerId), isNull(), anyString(), anyString(), anyString(), anyString(), anyString(), anyInt(), anyInt()))
            .thenReturn(new LearnerLessonQuery.CatalogPage(List.of(), 0, 0, 12));

        service.listCatalog(learnerId, null, "  UC_MixedCaseChannel123  ", " b2 ", " youtube ", null, " hello ", 0, 12);

        verify(query).listPublishedCatalog(
            learnerId,
            null,
            "UC_MixedCaseChannel123",
            "B2",
            "YOUTUBE",
            "",
            "hello",
            0,
            12
        );
    }

    @Test
    void rejectsOverlongChannelIdAndReturnsVisibleChannels() {
        var query = mock(LearnerLessonQuery.class);
        var service = new LearnerLessonService(query, new DictationMaskingPolicy(), mock(ObjectStoragePort.class));
        UUID learnerId = UUID.randomUUID();

        assertThatThrownBy(() -> service.listCatalog(learnerId, null, "x".repeat(129), null, null, null, "", 0, 12))
            .isInstanceOf(RequestValidationException.class);

        var expected = List.of(new LearnerLessonQuery.ChannelFilterItem("UC123", "TED-Ed", "https://cdn.test/a.jpg", 4));
        when(query.listVisibleChannels()).thenReturn(expected);
        assertThat(service.listChannels()).isEqualTo(expected);
    }
}

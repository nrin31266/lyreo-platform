package com.lyreo.contracts.identity;

import java.util.UUID;

public record FeedbackClosed(UUID ticketId, UUID learnerId) {}

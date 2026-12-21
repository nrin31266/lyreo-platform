package com.lyreo.learner.domain;

import java.time.Instant;

public record StudyRoom(int revision, Position plantPosition, Position lampPosition, boolean companionVisible,
                        int focusMinutes, int breakMinutes, Phase phase, int remainingSeconds, Instant endsAt) {
    public enum Position { LEFT, RIGHT, HIDDEN }
    public enum Phase { FOCUS, BREAK }
    public enum Action { LAYOUT, CONFIGURE, START, PAUSE, RESET, NEXT_PHASE }
}

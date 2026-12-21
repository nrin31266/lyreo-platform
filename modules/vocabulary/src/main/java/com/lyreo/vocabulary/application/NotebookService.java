package com.lyreo.vocabulary.application;

import com.lyreo.contracts.errors.StateConflictException;
import com.lyreo.vocabulary.application.port.NotebookRepository;
import com.lyreo.vocabulary.application.port.NotebookRepository.Draft;
import java.util.UUID;
import org.springframework.stereotype.Service;

@Service
public class NotebookService {
    private final NotebookRepository repository;

    public NotebookService(NotebookRepository repository) {
        this.repository = repository;
    }

    public void save(UUID learner, UUID entry, int expected, Draft draft) {
        if (!repository.append(learner, entry, expected, draft)) {
            throw new StateConflictException("Notebook revision changed. Reload or save a copy.");
        }
    }
}

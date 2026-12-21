package com.lyreo.learner.infrastructure.persistence;

import com.lyreo.learner.application.port.DonationRepository;
import com.lyreo.learner.domain.DonationSettings;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

@Repository
public class JdbcDonationRepository implements DonationRepository {
    private static final RowMapper<DonationSettings> ROW = (rs, index) -> new DonationSettings(
        rs.getLong("revision"), rs.getBoolean("enabled"), rs.getString("purpose"), rs.getString("url"));
    private final JdbcTemplate jdbc;

    public JdbcDonationRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public DonationSettings current() {
        return jdbc.queryForObject("SELECT * FROM donation_settings WHERE singleton", ROW);
    }

    @Override
    public Optional<DonationSettings> update(UUID editor, DonationSettings settings) {
        return jdbc.query("""
            UPDATE donation_settings SET revision = revision + 1, updated_at = now(), updated_by = ?,
                enabled = ?, purpose = ?, url = ?
            WHERE singleton AND revision = ? RETURNING *
            """, ROW, editor, settings.enabled(), settings.purpose(), settings.url(), settings.revision())
            .stream().findFirst();
    }
}

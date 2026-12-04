package com.shopverse.recommendation;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "homepage_exposures", indexes = @Index(name = "idx_homepage_exposure_time", columnList = "shown_at"))
class HomepageExposure {
    @Id
    private UUID id;
    @Column(nullable = false)
    private Long productId;
    @Column(nullable = false, length = 16)
    private String placement;
    @Column(nullable = false)
    private int slot;
    @Column(nullable = false)
    private Instant shownAt;
    private Instant clickedAt;
    private Instant savedAt;
    private Instant cartedAt;

    protected HomepageExposure() {}
}

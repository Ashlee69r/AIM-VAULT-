-- AIM VAULT Production PostgreSQL Schema DDL (v1.4.0)
-- Enforces non-negotiable invariants: Nothing is deleted. Evidence, not claims.

CREATE TABLE songs (
    song_id VARCHAR(32) PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    artist VARCHAR(255) NOT NULL,
    label VARCHAR(255),
    isrc VARCHAR(32),
    genre VARCHAR(64),
    creation_year INT NOT NULL,
    active_version_id VARCHAR(32) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE files (
    file_id VARCHAR(32) PRIMARY KEY,
    sha256 CHAR(64) NOT NULL UNIQUE,
    filename VARCHAR(255) NOT NULL,
    mime_type VARCHAR(64) NOT NULL,
    size_bytes BIGINT NOT NULL,
    duration_seconds NUMERIC(8,2),
    sample_rate_hz INT,
    bit_depth SMALLINT,
    integrated_lufs NUMERIC(6,2),
    true_peak_db NUMERIC(6,2),
    imported_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE song_versions (
    version_id VARCHAR(32) PRIMARY KEY,
    song_id VARCHAR(32) NOT NULL REFERENCES songs(song_id) ON DELETE RESTRICT,
    file_id VARCHAR(32) NOT NULL REFERENCES files(file_id) ON DELETE RESTRICT,
    version_name VARCHAR(128) NOT NULL,
    relationship VARCHAR(64) NOT NULL,
    parent_version_id VARCHAR(32),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE file_locations (
    location_id VARCHAR(32) PRIMARY KEY,
    file_id VARCHAR(32) NOT NULL REFERENCES files(file_id) ON DELETE RESTRICT,
    storage_type VARCHAR(32) NOT NULL,
    path_or_uri TEXT NOT NULL,
    storage_status VARCHAR(32) NOT NULL CHECK (storage_status IN ('ONLINE', 'MISSING_FROM_STORAGE', 'VERIFIED', 'ARCHIVED')),
    verified_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE stems (
    stem_id VARCHAR(32) PRIMARY KEY,
    song_id VARCHAR(32) NOT NULL REFERENCES songs(song_id) ON DELETE RESTRICT,
    file_id VARCHAR(32) NOT NULL REFERENCES files(file_id) ON DELETE RESTRICT,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(32) NOT NULL,
    origin_classification VARCHAR(32) NOT NULL,
    sha256 CHAR(64) NOT NULL,
    verification_status VARCHAR(32) NOT NULL DEFAULT 'VERIFIED_MATCH',
    human_contribution_pct SMALLINT CHECK (human_contribution_pct BETWEEN 0 AND 100),
    energy_contribution_pct SMALLINT CHECK (energy_contribution_pct BETWEEN 0 AND 100),
    spectral_centroid_hz NUMERIC(8,1),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE stem_isolation_sessions (
    session_id VARCHAR(32) PRIMARY KEY,
    song_id VARCHAR(32) NOT NULL REFERENCES songs(song_id) ON DELETE RESTRICT,
    source_sha256 CHAR(64) NOT NULL,
    mean_cross_bleed_db NUMERIC(6,2) NOT NULL,
    null_reconstruction_db NUMERIC(6,2) NOT NULL,
    bleed_matrix_json JSONB NOT NULL,
    pinned_markers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    dossier_signature_sha256 CHAR(64) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE money_events (
    event_id VARCHAR(32) PRIMARY KEY,
    song_id VARCHAR(32) NOT NULL REFERENCES songs(song_id) ON DELETE RESTRICT,
    revenue_type VARCHAR(32) NOT NULL,
    distributor_or_payer VARCHAR(255) NOT NULL,
    amount_gross NUMERIC(14,2) NOT NULL CHECK (amount_gross >= 0),
    amount_net NUMERIC(14,2) NOT NULL CHECK (amount_net >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'EUR',
    period VARCHAR(32) NOT NULL,
    recorded_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE valuations (
    valuation_id VARCHAR(32) PRIMARY KEY,
    song_id VARCHAR(32) REFERENCES songs(song_id) ON DELETE RESTRICT,
    target_currency CHAR(3) NOT NULL DEFAULT 'AUD',
    annual_master_run_rate NUMERIC(14,2) NOT NULL,
    annual_publishing_run_rate NUMERIC(14,2) NOT NULL,
    gross_ip_value NUMERIC(14,2) NOT NULL,
    provenance_risk_discount_pct NUMERIC(5,2) NOT NULL,
    risk_adjusted_total_value NUMERIC(14,2) NOT NULL,
    signature_hash CHAR(64) NOT NULL,
    audited_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE certificates (
    certificate_id VARCHAR(32) PRIMARY KEY,
    song_id VARCHAR(32) NOT NULL REFERENCES songs(song_id) ON DELETE RESTRICT,
    tier VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL,
    payload_json JSONB NOT NULL,
    signature_sha256 CHAR(64) NOT NULL,
    issued_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE audit_ledger (
    audit_id VARCHAR(32) PRIMARY KEY,
    timestamp TIMESTAMPTZ NOT NULL,
    actor JSONB NOT NULL,
    entity_type VARCHAR(32) NOT NULL,
    entity_id VARCHAR(32) NOT NULL,
    action VARCHAR(64) NOT NULL,
    new_state TEXT NOT NULL,
    event_hash CHAR(64) NOT NULL,
    previous_event_hash CHAR(64) NOT NULL
);

CREATE TABLE c2pa_manifests (
    manifest_id VARCHAR(128) PRIMARY KEY,
    song_id VARCHAR(32) NOT NULL REFERENCES songs(song_id) ON DELETE RESTRICT,
    spec_version VARCHAR(16) NOT NULL DEFAULT '2.2',
    digital_source_type TEXT NOT NULL,
    hard_binding_sha256 CHAR(64) NOT NULL,
    soft_binding_alg VARCHAR(64) NOT NULL,
    soft_binding_value VARCHAR(128) NOT NULL,
    ddex_contains_ai VARCHAR(16) NOT NULL CHECK (ddex_contains_ai IN ('None', 'Partly', 'All')),
    ed25519_key_id VARCHAR(64),
    ed25519_signature_b64 TEXT,
    assertions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    ingredients_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    issued_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE daw_project_forensics (
    forensics_id VARCHAR(32) PRIMARY KEY,
    file_id VARCHAR(32) NOT NULL REFERENCES files(file_id) ON DELETE RESTRICT,
    detected_daw VARCHAR(64) NOT NULL,
    is_open_dawproject BOOLEAN NOT NULL DEFAULT FALSE,
    merkle_manifest_sha256 CHAR(64) NOT NULL,
    entry_count INT NOT NULL,
    track_count INT,
    plugin_inventory_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    analyzed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_audit_ledger_entity ON audit_ledger (entity_type, entity_id);
CREATE INDEX idx_stems_song_id ON stems (song_id);
CREATE INDEX idx_money_events_song_id ON money_events (song_id);
CREATE INDEX idx_c2pa_manifests_song_id ON c2pa_manifests (song_id);
CREATE INDEX idx_daw_forensics_file_id ON daw_project_forensics (file_id);

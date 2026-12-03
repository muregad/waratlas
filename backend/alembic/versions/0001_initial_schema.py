"""Initial canonical spatial-temporal schema and PostGIS MVT tile functions.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-03
"""
from typing import Sequence, Union
from alembic import op

revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
    CREATE EXTENSION IF NOT EXISTS postgis;
    CREATE EXTENSION IF NOT EXISTS pg_trgm;
    CREATE EXTENSION IF NOT EXISTS btree_gist;
    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

    -- 1. Provenance sources
    CREATE TABLE sources (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        url TEXT,
        citation_bibtex TEXT,
        license TEXT,
        description TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- 2. Historical Polities (empires, kingdoms, states, dynasties, coalitions, rebels)
    CREATE TABLE polities (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        alt_names TEXT[] NOT NULL DEFAULT '{}',
        polity_type TEXT NOT NULL DEFAULT 'state',
        start_year INT,
        end_year INT,
        parent_polity_id UUID REFERENCES polities(id) ON DELETE SET NULL,
        cow_code INT,
        wikidata_qid TEXT UNIQUE,
        modern_iso_regions TEXT[] NOT NULL DEFAULT '{}',
        color_hex TEXT,
        flag_url TEXT,
        summary TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX idx_polities_name_trgm ON polities USING GIN (name gin_trgm_ops);
    CREATE INDEX idx_polities_cow_code ON polities (cow_code) WHERE cow_code IS NOT NULL;

    -- 3. Historical Persons / Commanders
    CREATE TABLE persons (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        name TEXT NOT NULL,
        alt_names TEXT[] NOT NULL DEFAULT '{}',
        birth_year INT,
        death_year INT,
        wikidata_qid TEXT UNIQUE,
        summary TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX idx_persons_name_trgm ON persons USING GIN (name gin_trgm_ops);

    -- 4. Canonical Conflicts (Wars -> Campaigns/Theaters -> Battles/Sieges/Uprisings)
    CREATE TABLE conflicts (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        alt_names TEXT[] NOT NULL DEFAULT '{}',
        granularity TEXT NOT NULL DEFAULT 'war'
            CHECK (granularity IN ('war', 'campaign', 'theater', 'battle', 'siege', 'uprising')),
        parent_conflict_id UUID REFERENCES conflicts(id) ON DELETE SET NULL,

        -- Signed astronomical years (e.g. -490 = 490 BCE)
        start_year INT NOT NULL,
        start_month SMALLINT CHECK (start_month IS NULL OR (start_month BETWEEN 1 AND 12)),
        start_day SMALLINT CHECK (start_day IS NULL OR (start_day BETWEEN 1 AND 31)),
        start_precision TEXT NOT NULL DEFAULT 'year'
            CHECK (start_precision IN ('exact', 'month', 'year', 'decade', 'century', 'circa')),

        end_year INT NOT NULL,
        end_month SMALLINT CHECK (end_month IS NULL OR (end_month BETWEEN 1 AND 12)),
        end_day SMALLINT CHECK (end_day IS NULL OR (end_day BETWEEN 1 AND 31)),
        end_precision TEXT NOT NULL DEFAULT 'year'
            CHECK (end_precision IN ('exact', 'month', 'year', 'decade', 'century', 'circa')),

        year_span INT4RANGE GENERATED ALWAYS AS (
            int4range(LEAST(start_year, end_year), GREATEST(start_year, end_year) + 1)
        ) STORED,
        duration_days INT,

        era TEXT NOT NULL DEFAULT 'Unknown',
        region TEXT NOT NULL DEFAULT 'Global',
        modern_countries TEXT[] NOT NULL DEFAULT '{}',
        conflict_types TEXT[] NOT NULL DEFAULT '{}',
        drivers TEXT[] NOT NULL DEFAULT '{}',
        geographic_scope TEXT NOT NULL DEFAULT 'local'
            CHECK (geographic_scope IN ('local', 'regional', 'continental', 'global')),
        outcome_type TEXT NOT NULL DEFAULT 'unknown',
        outcome_summary TEXT,

        certainty_score REAL NOT NULL DEFAULT 0.8 CHECK (certainty_score >= 0.0 AND certainty_score <= 1.0),

        -- Canonical reconciled fatality summary for fast filtering/rendering
        casualties_low BIGINT,
        casualties_best BIGINT,
        casualties_high BIGINT,
        military_deaths_best BIGINT,
        civilian_deaths_best BIGINT,

        -- Cross-source identifiers
        wikidata_qid TEXT UNIQUE,
        cow_war_num TEXT,
        ucdp_conflict_id TEXT,
        brecke_id TEXT,
        wikipedia_url TEXT,
        source_codes TEXT[] NOT NULL DEFAULT '{}',

        -- Narrative & geography
        location_name TEXT,
        summary_md TEXT,
        casus_belli_md TEXT,
        aftermath_md TEXT,
        geom_point GEOMETRY(Point, 4326),
        geom_theater GEOMETRY(MultiPolygon, 4326),

        search_vector TSVECTOR,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- Spatial, temporal, faceted, and text indexes
    CREATE INDEX idx_conflicts_year_span ON conflicts USING GIST (year_span);
    CREATE INDEX idx_conflicts_start_end ON conflicts (start_year, end_year);
    CREATE INDEX idx_conflicts_geom_point ON conflicts USING GIST (geom_point);
    CREATE INDEX idx_conflicts_geom_theater ON conflicts USING GIST (geom_theater);
    CREATE INDEX idx_conflicts_granularity ON conflicts (granularity);
    CREATE INDEX idx_conflicts_parent ON conflicts (parent_conflict_id) WHERE parent_conflict_id IS NOT NULL;
    CREATE INDEX idx_conflicts_region ON conflicts (region);
    CREATE INDEX idx_conflicts_era ON conflicts (era);
    CREATE INDEX idx_conflicts_types ON conflicts USING GIN (conflict_types);
    CREATE INDEX idx_conflicts_drivers ON conflicts USING GIN (drivers);
    CREATE INDEX idx_conflicts_sources ON conflicts USING GIN (source_codes);
    CREATE INDEX idx_conflicts_countries ON conflicts USING GIN (modern_countries);
    CREATE INDEX idx_conflicts_casualties ON conflicts (casualties_best DESC NULLS LAST);
    CREATE INDEX idx_conflicts_certainty ON conflicts (certainty_score);
    CREATE INDEX idx_conflicts_search ON conflicts USING GIN (search_vector);
    CREATE INDEX idx_conflicts_name_trgm ON conflicts USING GIN (name gin_trgm_ops);

    -- Trigger for full-text search vector & updated_at
    CREATE OR REPLACE FUNCTION conflicts_update_search_vector() RETURNS trigger AS $$
    BEGIN
        NEW.search_vector :=
            setweight(to_tsvector('english', coalesce(NEW.name, '')), 'A') ||
            setweight(to_tsvector('english', coalesce(array_to_string(NEW.alt_names, ' '), '')), 'A') ||
            setweight(to_tsvector('english', coalesce(NEW.location_name, '') || ' ' || coalesce(NEW.region, '')), 'B') ||
            setweight(to_tsvector('english', coalesce(NEW.summary_md, '')), 'C');
        NEW.updated_at := NOW();
        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_conflicts_search_vector
        BEFORE INSERT OR UPDATE ON conflicts
        FOR EACH ROW EXECUTE FUNCTION conflicts_update_search_vector();

    -- 5. Conflict Belligerents (Many-to-Many Polities with temporal membership)
    CREATE TABLE conflict_belligerents (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        conflict_id UUID NOT NULL REFERENCES conflicts(id) ON DELETE CASCADE,
        polity_id UUID NOT NULL REFERENCES polities(id) ON DELETE CASCADE,
        side TEXT NOT NULL DEFAULT 'side_a'
            CHECK (side IN ('side_a', 'side_b', 'side_c', 'mediator')),
        role TEXT NOT NULL DEFAULT 'belligerent',
        joined_year INT,
        left_year INT,
        side_outcome TEXT NOT NULL DEFAULT 'unknown',
        notes TEXT,
        UNIQUE (conflict_id, polity_id, side)
    );
    CREATE INDEX idx_belligerents_conflict ON conflict_belligerents (conflict_id);
    CREATE INDEX idx_belligerents_polity ON conflict_belligerents (polity_id);

    -- 6. Conflict Commanders
    CREATE TABLE conflict_commanders (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        conflict_id UUID NOT NULL REFERENCES conflicts(id) ON DELETE CASCADE,
        person_id UUID NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
        polity_id UUID REFERENCES polities(id) ON DELETE SET NULL,
        side TEXT NOT NULL DEFAULT 'side_a',
        role TEXT NOT NULL DEFAULT 'commander',
        UNIQUE (conflict_id, person_id)
    );
    CREATE INDEX idx_commanders_conflict ON conflict_commanders (conflict_id);
    CREATE INDEX idx_commanders_person ON conflict_commanders (person_id);

    -- 7. Causal & Structural Conflict Graph
    CREATE TABLE conflict_relations (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        source_conflict_id UUID NOT NULL REFERENCES conflicts(id) ON DELETE CASCADE,
        target_conflict_id UUID NOT NULL REFERENCES conflicts(id) ON DELETE CASCADE,
        relation_type TEXT NOT NULL
            CHECK (relation_type IN ('triggered', 'preceded_by', 'part_of', 'concurrent_theater', 'proxy_of', 'truce_broken_by')),
        notes TEXT,
        source_id UUID REFERENCES sources(id) ON DELETE SET NULL,
        CHECK (source_conflict_id <> target_conflict_id),
        UNIQUE (source_conflict_id, target_conflict_id, relation_type)
    );
    CREATE INDEX idx_relations_source ON conflict_relations (source_conflict_id);
    CREATE INDEX idx_relations_target ON conflict_relations (target_conflict_id);

    -- 8. Multi-Source Provenance Estimates & Claims
    CREATE TABLE estimates_and_claims (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        conflict_id UUID NOT NULL REFERENCES conflicts(id) ON DELETE CASCADE,
        source_id UUID NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
        metric TEXT NOT NULL
            CHECK (metric IN ('total_deaths', 'military_deaths', 'civilian_deaths', 'displaced', 'force_size_a', 'force_size_b')),
        value_low BIGINT,
        value_best BIGINT,
        value_high BIGINT,
        citation_note TEXT,
        source_url TEXT,
        UNIQUE (conflict_id, source_id, metric)
    );
    CREATE INDEX idx_estimates_conflict ON estimates_and_claims (conflict_id);

    -- 9. Time-Sliced Historical Political Borders
    CREATE TABLE historical_borders (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        snapshot_year INT NOT NULL,
        valid_from INT NOT NULL,
        valid_to INT NOT NULL,
        valid_span INT4RANGE GENERATED ALWAYS AS (
            int4range(LEAST(valid_from, valid_to), GREATEST(valid_from, valid_to) + 1)
        ) STORED,
        polity_name TEXT NOT NULL,
        polity_id UUID REFERENCES polities(id) ON DELETE SET NULL,
        border_precision SMALLINT DEFAULT 2,
        color_hex TEXT,
        source_id UUID REFERENCES sources(id) ON DELETE SET NULL,
        geom GEOMETRY(MultiPolygon, 4326) NOT NULL
    );
    CREATE INDEX idx_borders_snapshot ON historical_borders (snapshot_year);
    CREATE INDEX idx_borders_valid_span ON historical_borders USING GIST (valid_span);
    CREATE INDEX idx_borders_geom ON historical_borders USING GIST (geom);

    -- 10. Entity Resolution Audit Log
    CREATE TABLE entity_resolution_log (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        source_code TEXT NOT NULL,
        source_record_id TEXT NOT NULL,
        conflict_id UUID NOT NULL REFERENCES conflicts(id) ON DELETE CASCADE,
        match_method TEXT NOT NULL,
        match_score REAL NOT NULL DEFAULT 1.0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (source_code, source_record_id)
    );
    CREATE INDEX idx_resolution_conflict ON entity_resolution_log (conflict_id);

    -- =========================================================================
    -- Martin PostGIS MVT Tile Functions
    -- =========================================================================

    -- A. Time-synced historical borders vector tiles
    CREATE OR REPLACE FUNCTION public.mvt_historical_borders(
        z integer,
        x integer,
        y integer,
        query_params json
    ) RETURNS bytea AS $$
    DECLARE
        target_year integer := COALESCE((query_params->>'year')::integer, 1914);
        chosen_snapshot integer;
        bounds geometry := ST_TileEnvelope(z, x, y);
        simplify_tol double precision := CASE
            WHEN z <= 2 THEN 0.35
            WHEN z <= 4 THEN 0.12
            WHEN z <= 6 THEN 0.04
            WHEN z <= 8 THEN 0.01
            ELSE 0.002
        END;
        mvt bytea;
    BEGIN
        -- Pick the nearest snapshot_year <= target_year, else earliest available
        SELECT snapshot_year INTO chosen_snapshot
        FROM historical_borders
        WHERE snapshot_year <= target_year
        ORDER BY snapshot_year DESC
        LIMIT 1;

        IF chosen_snapshot IS NULL THEN
            SELECT snapshot_year INTO chosen_snapshot
            FROM historical_borders
            ORDER BY snapshot_year ASC
            LIMIT 1;
        END IF;

        IF chosen_snapshot IS NULL THEN
            RETURN ''::bytea;
        END IF;

        WITH mvtgeom AS (
            SELECT
                hb.id::text AS id,
                hb.polity_name AS name,
                hb.snapshot_year,
                hb.border_precision,
                hb.color_hex,
                ST_AsMVTGeom(
                    ST_Transform(ST_SimplifyPreserveTopology(hb.geom, simplify_tol), 3857),
                    bounds,
                    4096,
                    64,
                    true
                ) AS geom
            FROM historical_borders hb
            WHERE hb.snapshot_year = chosen_snapshot
              AND hb.geom && ST_Transform(bounds, 4326)
        )
        SELECT ST_AsMVT(mvtgeom.*, 'historical_borders', 4096, 'geom') INTO mvt
        FROM mvtgeom
        WHERE geom IS NOT NULL;

        RETURN COALESCE(mvt, ''::bytea);
    END;
    $$ LANGUAGE plpgsql STABLE PARALLEL SAFE;

    -- B. Dynamic filtered conflict points vector tiles
    CREATE OR REPLACE FUNCTION public.mvt_conflicts_points(
        z integer,
        x integer,
        y integer,
        query_params json
    ) RETURNS bytea AS $$
    DECLARE
        p_start integer := COALESCE((query_params->>'start_year')::integer, -3500);
        p_end integer := COALESCE((query_params->>'end_year')::integer, 2030);
        p_granularity text := NULLIF(query_params->>'granularity', '');
        p_type text := NULLIF(query_params->>'conflict_type', '');
        p_min_certainty real := COALESCE((query_params->>'min_certainty')::real, 0.0);
        p_min_casualties bigint := COALESCE((query_params->>'min_casualties')::bigint, 0);
        p_source text := NULLIF(query_params->>'source', '');
        bounds geometry := ST_TileEnvelope(z, x, y);
        mvt bytea;
    BEGIN
        WITH mvtgeom AS (
            SELECT
                c.id::text AS id,
                c.slug,
                c.name,
                c.granularity,
                c.start_year,
                c.end_year,
                c.era,
                c.region,
                c.geographic_scope,
                c.outcome_type,
                c.certainty_score,
                COALESCE(c.casualties_best, 0) AS casualties_best,
                COALESCE(c.conflict_types[1], 'other') AS primary_type,
                ST_AsMVTGeom(
                    ST_Transform(c.geom_point, 3857),
                    bounds,
                    4096,
                    64,
                    true
                ) AS geom
            FROM conflicts c
            WHERE c.geom_point IS NOT NULL
              AND c.year_span && int4range(LEAST(p_start, p_end), GREATEST(p_start, p_end) + 1)
              AND c.certainty_score >= p_min_certainty
              AND (p_min_casualties = 0 OR COALESCE(c.casualties_best, 0) >= p_min_casualties)
              AND (p_granularity IS NULL OR c.granularity = ANY(string_to_array(p_granularity, ',')))
              AND (p_type IS NULL OR c.conflict_types && string_to_array(p_type, ','))
              AND (p_source IS NULL OR c.source_codes && string_to_array(p_source, ','))
              AND c.geom_point && ST_Transform(bounds, 4326)
        )
        SELECT ST_AsMVT(mvtgeom.*, 'conflicts_points', 4096, 'geom') INTO mvt
        FROM mvtgeom
        WHERE geom IS NOT NULL;

        RETURN COALESCE(mvt, ''::bytea);
    END;
    $$ LANGUAGE plpgsql STABLE PARALLEL SAFE;

    -- C. Conflict theater polygons vector tiles
    CREATE OR REPLACE FUNCTION public.mvt_conflicts_theaters(
        z integer,
        x integer,
        y integer,
        query_params json
    ) RETURNS bytea AS $$
    DECLARE
        p_start integer := COALESCE((query_params->>'start_year')::integer, -3500);
        p_end integer := COALESCE((query_params->>'end_year')::integer, 2030);
        p_type text := NULLIF(query_params->>'conflict_type', '');
        bounds geometry := ST_TileEnvelope(z, x, y);
        mvt bytea;
    BEGIN
        WITH mvtgeom AS (
            SELECT
                c.id::text AS id,
                c.slug,
                c.name,
                c.start_year,
                c.end_year,
                COALESCE(c.casualties_best, 0) AS casualties_best,
                COALESCE(c.conflict_types[1], 'other') AS primary_type,
                ST_AsMVTGeom(
                    ST_Transform(c.geom_theater, 3857),
                    bounds,
                    4096,
                    64,
                    true
                ) AS geom
            FROM conflicts c
            WHERE c.geom_theater IS NOT NULL
              AND c.year_span && int4range(LEAST(p_start, p_end), GREATEST(p_start, p_end) + 1)
              AND (p_type IS NULL OR c.conflict_types && string_to_array(p_type, ','))
              AND c.geom_theater && ST_Transform(bounds, 4326)
        )
        SELECT ST_AsMVT(mvtgeom.*, 'conflicts_theaters', 4096, 'geom') INTO mvt
        FROM mvtgeom
        WHERE geom IS NOT NULL;

        RETURN COALESCE(mvt, ''::bytea);
    END;
    $$ LANGUAGE plpgsql STABLE PARALLEL SAFE;
    """)


def downgrade() -> None:
    op.execute("""
    DROP FUNCTION IF EXISTS public.mvt_conflicts_theaters(integer, integer, integer, json);
    DROP FUNCTION IF EXISTS public.mvt_conflicts_points(integer, integer, integer, json);
    DROP FUNCTION IF EXISTS public.mvt_historical_borders(integer, integer, integer, json);
    DROP TABLE IF EXISTS entity_resolution_log;
    DROP TABLE IF EXISTS historical_borders;
    DROP TABLE IF EXISTS estimates_and_claims;
    DROP TABLE IF EXISTS conflict_relations;
    DROP TABLE IF EXISTS conflict_commanders;
    DROP TABLE IF EXISTS conflict_belligerents;
    DROP TRIGGER IF EXISTS trg_conflicts_search_vector ON conflicts;
    DROP FUNCTION IF EXISTS conflicts_update_search_vector();
    DROP TABLE IF EXISTS conflicts;
    DROP TABLE IF EXISTS persons;
    DROP TABLE IF EXISTS polities;
    DROP TABLE IF EXISTS sources;
    """)

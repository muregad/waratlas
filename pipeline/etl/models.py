from __future__ import annotations

from datetime import date
import re
from typing import Any
from pydantic import BaseModel, Field


def slugify(text: str) -> str:
    s = text.lower().strip()
    s = re.sub(r"['’`]", "", s)
    s = re.sub(r"[^a-z0-9]+", "-", s)
    s = s.strip("-")
    return s[:96] or "conflict"


def classify_era(year: int) -> str:
    if year < -1200:
        return "Bronze Age & Early Antiquity"
    if year < 500:
        return "Classical Antiquity"
    if year < 1500:
        return "Post-Classical & Medieval"
    if year < 1789:
        return "Early Modern"
    if year < 1914:
        return "Long 19th Century"
    return "Modern & Contemporary"


def classify_region(lon: float | None, lat: float | None) -> str:
    if lon is None or lat is None:
        return "Global"
    # Central & Western Pacific islands (Hawaii/Pearl Harbor, Midway, Polynesia)
    if lon < -130 and -45 <= lat <= 35:
        return "Southeast Asia & Oceania"
    if lon > 155:
        return "Southeast Asia & Oceania"
    if lon < -30:
        return "Americas"
    # Anatolia, Levant, Mesopotamia, Arabian Peninsula, Iran & South Caucasus
    if 26 <= lon <= 63 and 12 <= lat < 41.8:
        # Exclude Greece, Balkans & Crimea/Ukraine
        if not (lon < 29.5 and lat >= 36.5) and not (lon < 40.0 and lat >= 41.2):
            return "Middle East & North Africa"
    if -20 <= lon <= 63 and 12 <= lat < 35:
        return "Middle East & North Africa"
    if -30 <= lon <= 60 and lat >= 35:
        return "Europe"
    if -25 <= lon <= 55 and lat < 12:
        return "Sub-Saharan Africa"
    if 55 < lon <= 90 and lat >= 35:
        return "Central Asia"
    if 63 < lon <= 95 and 5 <= lat < 35:
        return "South Asia"
    if 90 < lon <= 155 and lat >= 20:
        return "East Asia"
    if 90 < lon <= 180 and lat < 20:
        return "Southeast Asia & Oceania"
    return "Global"


def compute_duration_days(
    sy: int,
    sm: int | None,
    sd: int | None,
    ey: int,
    em: int | None,
    ed: int | None,
) -> int:
    """Compute realistic conflict duration in days using month/day precision when available."""
    if ey < sy:
        sy, ey = ey, sy
        sm, em = em, sm
        sd, ed = ed, sd
    if sy > 0 and ey > 0 and (sm is not None or em is not None):
        try:
            m1 = min(12, max(1, sm or 1))
            m2 = min(12, max(1, em or m1 if sy == ey else em or 12))
            d1 = min(28, max(1, sd or 1))
            d2 = min(28, max(1, ed or (d1 if (sy == ey and m1 == m2) else 28)))
            dt1 = date(sy, m1, d1)
            dt2 = date(ey, m2, d2)
            return max(1, (dt2 - dt1).days + 1)
        except ValueError:
            pass
    if ey > sy:
        m_diff = ((em or 6) - (sm or 6)) * 30
        return max(1, (ey - sy) * 365 + m_diff)
    if sm is not None and em is not None and em >= sm:
        d_diff = (ed or 15) - (sd or 1) if em > sm else max(0, (ed or 1) - (sd or 1))
        return max(1, (em - sm) * 30 + d_diff + 1)
    return 1


class RawEstimate(BaseModel):
    source_code: str
    metric: str = "total_deaths"  # total_deaths | military_deaths | civilian_deaths | displaced | force_size_a | force_size_b
    value_low: int | None = None
    value_best: int | None = None
    value_high: int | None = None
    citation_note: str | None = None
    source_url: str | None = None


class RawBelligerent(BaseModel):
    polity_name: str
    polity_type: str = "state"
    side: str = "side_a"  # side_a | side_b | side_c | mediator | participant
    role: str = "belligerent"
    joined_year: int | None = None
    left_year: int | None = None
    side_outcome: str = "unknown"
    cow_code: int | None = None
    wikidata_qid: str | None = None
    start_year: int | None = None
    end_year: int | None = None
    color_hex: str | None = None
    notes: str | None = None


class RawCommander(BaseModel):
    name: str
    side: str = "side_a"
    role: str = "commander"
    polity_name: str | None = None
    wikidata_qid: str | None = None


class RawRelation(BaseModel):
    target_slug: str | None = None
    target_wikidata_qid: str | None = None
    relation_type: str  # triggered | preceded_by | part_of | concurrent_theater | proxy_of | truce_broken_by
    notes: str | None = None


class RawConflict(BaseModel):
    source_code: str
    source_record_id: str
    slug: str | None = None
    name: str
    alt_names: list[str] = Field(default_factory=list)
    granularity: str = "war"  # war | campaign | theater | battle | siege | uprising
    parent_slug: str | None = None
    parent_wikidata_qid: str | None = None

    start_year: int
    start_month: int | None = None
    start_day: int | None = None
    start_precision: str = "year"
    end_year: int
    end_month: int | None = None
    end_day: int | None = None
    end_precision: str = "year"
    duration_days: int | None = None

    era: str | None = None
    region: str | None = None
    modern_countries: list[str] = Field(default_factory=list)
    conflict_types: list[str] = Field(default_factory=list)
    drivers: list[str] = Field(default_factory=list)
    geographic_scope: str = "local"
    outcome_type: str = "unknown"
    outcome_summary: str | None = None
    certainty_score: float = 0.8

    casualties_low: int | None = None
    casualties_best: int | None = None
    casualties_high: int | None = None
    military_deaths_best: int | None = None
    civilian_deaths_best: int | None = None

    wikidata_qid: str | None = None
    cow_war_num: str | None = None
    ucdp_conflict_id: str | None = None
    brecke_id: str | None = None
    wikipedia_url: str | None = None

    location_name: str | None = None
    lon: float | None = None
    lat: float | None = None
    theater_geojson: dict[str, Any] | None = None

    summary_md: str | None = None
    casus_belli_md: str | None = None
    aftermath_md: str | None = None

    belligerents: list[RawBelligerent] = Field(default_factory=list)
    commanders: list[RawCommander] = Field(default_factory=list)
    estimates: list[RawEstimate] = Field(default_factory=list)
    relations: list[RawRelation] = Field(default_factory=list)

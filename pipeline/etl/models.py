from __future__ import annotations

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
    if lon < -30:
        return "Americas"
    if -30 <= lon <= 60 and lat >= 35:
        return "Europe"
    if -20 <= lon <= 65 and 12 <= lat < 35:
        return "Middle East & North Africa"
    if -20 <= lon <= 55 and lat < 12:
        return "Sub-Saharan Africa"
    if 55 < lon <= 90 and lat >= 35:
        return "Central Asia"
    if 65 < lon <= 95 and 5 <= lat < 35:
        return "South Asia"
    if 90 < lon <= 155 and lat >= 20:
        return "East Asia"
    if 90 < lon <= 180 and lat < 20:
        return "Southeast Asia & Oceania"
    return "Global"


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
    side: str = "side_a"  # side_a | side_b | side_c | mediator
    role: str = "belligerent"
    joined_year: int | None = None
    left_year: int | None = None
    side_outcome: str = "unknown"
    cow_code: int | None = None
    wikidata_qid: str | None = None
    color_hex: str | None = None
    notes: str | None = None


class RawCommander(BaseModel):
    name: str
    side: str = "side_a"
    role: str = "commander"
    polity_name: str | None = None
    wikidata_qid: str | None = None


class RawRelation(BaseModel):
    target_slug: str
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

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Filter,
  GitBranch,
  MapPin,
  Maximize2,
  Minimize2,
  Scale,
  Search,
  Shield,
  Swords,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { ConflictDossier } from '../types/conflict';
import { useWorkbenchStore } from '../store/useWorkbenchStore';
import {
  formatMetricLabel,
  formatNumber,
  formatYearRange,
  getTypeColor,
} from '../utils/format';
import { CausalGraphView } from './CausalGraphView';

interface ConflictDrawerProps {
  dossier: ConflictDossier;
}

type TabKey = 'overview' | 'provenance' | 'belligerents' | 'battles' | 'causal';

export const ConflictDrawer: React.FC<ConflictDrawerProps> = ({ dossier }) => {
  const [tab, setTab] = useState<TabKey>('overview');
  const [battleQuery, setBattleQuery] = useState('');
  const [battleFilter, setBattleFilter] = useState<'all' | 'campaigns' | 'battles'>('all');
  const [battleLimit, setBattleLimit] = useState(120);
  const {
    dossierExpanded,
    activeBattleIndex,
    compareIds,
    scopedConflict,
    selectConflict,
    setDossierExpanded,
    setActiveBattleIndex,
    setScopedConflict,
    clearScopedConflict,
    flyTo,
    toggleArrayFilter,
    toggleCompareId,
  } = useWorkbenchStore();

  const { data: causalGraph } = useQuery({
    queryKey: ['causal-graph', dossier.id],
    queryFn: () => api.getCausalGraph(dossier.id, 2),
    enabled: tab === 'causal',
  });

  const geoChildren = useMemo(
    () => dossier.children.filter((c) => c.lon != null && c.lat != null),
    [dossier.children]
  );
  const filteredChildren = useMemo(() => {
    const q = battleQuery.trim().toLowerCase();
    return dossier.children.filter((ch) => {
      if (battleFilter === 'campaigns' && !['campaign', 'theater', 'war'].includes(ch.granularity)) {
        return false;
      }
      if (battleFilter === 'battles' && !['battle', 'siege', 'uprising'].includes(ch.granularity)) {
        return false;
      }
      if (!q) return true;
      return (
        ch.name.toLowerCase().includes(q) ||
        (ch.parent_name || '').toLowerCase().includes(q) ||
        (ch.location_name || '').toLowerCase().includes(q)
      );
    });
  }, [dossier.children, battleQuery, battleFilter]);
  const inCompare = compareIds.includes(dossier.id);

  const stepBattle = (delta: number) => {
    if (!geoChildren.length) return;
    const nextIdx =
      activeBattleIndex === null
        ? 0
        : (activeBattleIndex + delta + geoChildren.length) % geoChildren.length;
    setActiveBattleIndex(nextIdx);
    const b = geoChildren[nextIdx];
    if (b.lon != null && b.lat != null) {
      flyTo(b.lon, b.lat, 6.8);
    }
  };

  const sideGroups = ['side_a', 'side_b', 'side_c', 'mediator']
    .map((s) => ({
      side: s,
      label:
        s === 'side_a'
          ? 'Belligerent Side A'
          : s === 'side_b'
          ? 'Belligerent Side B'
          : s === 'side_c'
          ? 'Third Party / Faction C'
          : 'Mediators',
      items: dossier.belligerents.filter((b) => b.side === s),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div
      className={`fixed top-12 bottom-[114px] right-0 z-30 bg-slate-950/96 backdrop-blur-xl border-l border-slate-800/90 shadow-2xl flex flex-col transition-all duration-200 ${
        dossierExpanded ? 'left-0 md:left-80' : 'w-full sm:w-[460px]'
      }`}
    >
      {/* Top Header */}
      <div className="px-5 py-4 border-b border-slate-800/90">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: getTypeColor(dossier.conflict_types).hex }}
              />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                {dossier.granularity} • {dossier.era}
              </span>
              {dossier.parent && (
                <button
                  onClick={() => selectConflict(dossier.parent!.id)}
                  className="text-[10px] text-sky-400 hover:underline truncate cursor-pointer"
                >
                  Part of {dossier.parent.name}
                </button>
              )}
            </div>
            <h2 className="font-serif-display text-xl font-semibold text-white leading-tight">
              {dossier.name}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-mono-num text-amber-300 font-medium">
                {formatYearRange(
                  dossier.start_year,
                  dossier.end_year,
                  dossier.start_precision,
                  dossier.end_precision
                )}
              </span>
              <span>•</span>
              <span>{dossier.region}</span>
              {dossier.location_name && (
                <>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1 text-slate-300">
                    <MapPin className="w-3 h-3 text-slate-500" />
                    {dossier.location_name}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => {
                const isScoped =
                  scopedConflict?.id === dossier.id || scopedConflict?.slug === dossier.slug;
                if (isScoped) {
                  clearScopedConflict();
                } else {
                  setScopedConflict(
                    { id: dossier.id, slug: dossier.slug, name: dossier.name },
                    [dossier.start_year, dossier.end_year]
                  );
                }
              }}
              className={`px-2 py-1.5 rounded-lg border text-[11px] flex items-center gap-1 transition cursor-pointer ${
                scopedConflict?.id === dossier.id || scopedConflict?.slug === dossier.slug
                  ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
              }`}
              title="Filter map to only this conflict and all related battles/campaigns"
            >
              <Filter className="w-3.5 h-3.5" />
              {scopedConflict?.id === dossier.id || scopedConflict?.slug === dossier.slug
                ? 'Filtered'
                : 'Isolate'}
            </button>
            <button
              onClick={() => toggleCompareId(dossier.id)}
              className={`px-2 py-1.5 rounded-lg border text-[11px] flex items-center gap-1 transition cursor-pointer ${
                inCompare
                  ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
              }`}
              title="Add to Side-by-Side Comparison Tray"
            >
              <Scale className="w-3.5 h-3.5" />
              {inCompare ? 'Comparing' : 'Compare'}
            </button>
            <button
              onClick={() => setDossierExpanded(!dossierExpanded)}
              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
              title={dossierExpanded ? 'Collapse to Side Drawer' : 'Expand to Full Dossier'}
            >
              {dossierExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              onClick={() => selectConflict(null)}
              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
              title="Close Inspector"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Key KPI Strip */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2.5 py-2">
            <div className="text-[10px] uppercase text-slate-500">Est. Fatalities</div>
            <div className="font-mono-num text-sm font-semibold text-rose-300">
              {formatNumber(dossier.casualties_best)}
            </div>
            {(dossier.casualties_low || dossier.casualties_high) && (
              <div className="font-mono-num text-[10px] text-slate-500">
                {formatNumber(dossier.casualties_low)} – {formatNumber(dossier.casualties_high)}
              </div>
            )}
          </div>
          <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2.5 py-2">
            <div className="text-[10px] uppercase text-slate-500">Scope & Outcome</div>
            <div className="text-xs font-medium text-slate-200 capitalize truncate">
              {dossier.geographic_scope}
            </div>
            <div className="text-[10px] text-amber-300/90 capitalize truncate">
              {dossier.outcome_type.replace(/_/g, ' ')}
            </div>
          </div>
          <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2.5 py-2">
            <div className="text-[10px] uppercase text-slate-500">Historical Certainty</div>
            <div className="font-mono-num text-sm font-semibold text-emerald-300">
              {Math.round(dossier.certainty_score * 100)}%
            </div>
            <div className="text-[10px] text-slate-500">
              {dossier.source_codes.map((s) => s.toUpperCase()).join(', ')}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-3 flex items-center gap-1 overflow-x-auto">
          {[
            { id: 'overview' as const, label: 'Overview', icon: BookOpen },
            { id: 'provenance' as const, label: `Estimates (${dossier.estimates.length})`, icon: Shield },
            { id: 'belligerents' as const, label: `Actors (${dossier.belligerents.length})`, icon: Users },
            { id: 'battles' as const, label: `Battles (${dossier.children.length})`, icon: Swords },
            { id: 'causal' as const, label: 'Causal Graph', icon: GitBranch },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition cursor-pointer ${
                tab === id
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900 border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Body Content */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs leading-relaxed">
        {tab === 'overview' && (
          <>
            {/* Tags */}
            <div className="flex flex-wrap gap-1.5">
              {dossier.conflict_types.map((t) => (
                <span
                  key={t}
                  className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-800 text-slate-200 capitalize"
                >
                  {t}
                </span>
              ))}
              {dossier.drivers.map((d) => (
                <span
                  key={d}
                  className="px-2 py-0.5 rounded-full text-[11px] bg-purple-500/15 border border-purple-500/30 text-purple-200 capitalize"
                >
                  Driver: {d.replace(/_/g, ' ')}
                </span>
              ))}
            </div>

            {dossier.summary_md && (
              <div className="space-y-1.5">
                <h3 className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  Historical Summary
                </h3>
                <p className="text-slate-200 whitespace-pre-line leading-relaxed">
                  {dossier.summary_md}
                </p>
              </div>
            )}

            {dossier.casus_belli_md && (
              <div className="p-3 rounded-xl bg-amber-950/20 border border-amber-500/25 space-y-1">
                <h3 className="text-[11px] uppercase tracking-wider font-semibold text-amber-400">
                  Casus Belli & Causes
                </h3>
                <p className="text-slate-200">{dossier.casus_belli_md}</p>
              </div>
            )}

            {(dossier.outcome_summary || dossier.aftermath_md) && (
              <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1.5">
                <h3 className="text-[11px] uppercase tracking-wider font-semibold text-emerald-400">
                  Outcome & Historical Aftermath
                </h3>
                {dossier.outcome_summary && (
                  <p className="text-slate-100 font-medium">{dossier.outcome_summary}</p>
                )}
                {dossier.aftermath_md && <p className="text-slate-300">{dossier.aftermath_md}</p>}
              </div>
            )}

            {/* Quick Causal Links Preview */}
            {(dossier.incoming_relations.length > 0 || dossier.outgoing_relations.length > 0) && (
              <div className="space-y-2">
                <h3 className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  Causal Chain Links
                </h3>
                <div className="space-y-1.5">
                  {dossier.incoming_relations.map((r) => (
                    <button
                      key={`in-${r.id}`}
                      onClick={() => selectConflict(r.id)}
                      className="w-full text-left p-2.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] uppercase text-sky-400">
                          ← Preceded / Triggered By ({r.relation_type?.replace(/_/g, ' ')})
                        </div>
                        <div className="text-slate-100 font-medium truncate">{r.name}</div>
                        {r.notes && <div className="text-[11px] text-slate-400 mt-0.5">{r.notes}</div>}
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    </button>
                  ))}
                  {dossier.outgoing_relations.map((r) => (
                    <button
                      key={`out-${r.id}`}
                      onClick={() => selectConflict(r.id)}
                      className="w-full text-left p-2.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] uppercase text-amber-400">
                          → {r.relation_type?.replace(/_/g, ' ')}
                        </div>
                        <div className="text-slate-100 font-medium truncate">{r.name}</div>
                        {r.notes && <div className="text-[11px] text-slate-400 mt-0.5">{r.notes}</div>}
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* External Scholarly Identifiers */}
            <div className="pt-2 border-t border-slate-800 flex flex-wrap gap-2">
              {dossier.wikipedia_url && (
                <a
                  href={dossier.wikipedia_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 text-sky-300 text-[11px]"
                >
                  Wikipedia <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {dossier.wikidata_qid && (
                <a
                  href={`https://www.wikidata.org/wiki/${dossier.wikidata_qid}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 font-mono-num text-[11px]"
                >
                  Wikidata {dossier.wikidata_qid} <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {dossier.cow_war_num && (
                <span className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-amber-300 font-mono-num text-[11px]">
                  COW War #{dossier.cow_war_num}
                </span>
              )}
              {dossier.ucdp_conflict_id && (
                <span className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-emerald-300 font-mono-num text-[11px]">
                  UCDP #{dossier.ucdp_conflict_id}
                </span>
              )}
            </div>
          </>
        )}

        {tab === 'provenance' && (
          <div className="space-y-4">
            <p className="text-slate-400 text-[11px]">
              WarAtlas preserves independent scholarly estimates side-by-side rather than collapsing
              disputed figures into a single unverified number.
            </p>

            {dossier.estimates.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 text-slate-400 text-center">
                No quantitative fatality estimates recorded across ingested datasets for this entry.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-900 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2">Source</th>
                      <th className="px-3 py-2">Metric</th>
                      <th className="px-3 py-2 text-right">Low</th>
                      <th className="px-3 py-2 text-right">Best</th>
                      <th className="px-3 py-2 text-right">High</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {dossier.estimates.map((e, i) => (
                      <tr key={i} className="hover:bg-slate-900/50">
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-200 uppercase font-mono-num">
                            {e.source_code}
                          </div>
                          {e.citation_note && (
                            <div className="text-[10px] text-slate-500 mt-0.5 max-w-[180px]">
                              {e.citation_note}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-300">{formatMetricLabel(e.metric)}</td>
                        <td className="px-3 py-2 text-right font-mono-num text-slate-400">
                          {e.value_low != null ? formatNumber(e.value_low) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num text-amber-300 font-semibold">
                          {e.value_best != null ? formatNumber(e.value_best) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num text-slate-400">
                          {e.value_high != null ? formatNumber(e.value_high) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {dossier.sources.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  Contributing Dataset Citations
                </h3>
                {dossier.sources.map((s) => (
                  <div key={s.code} className="p-3 rounded-lg bg-slate-900/70 border border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-100">{s.name}</span>
                      <span className="text-[10px] font-mono-num text-slate-400">{s.license}</span>
                    </div>
                    {s.description && <p className="text-[11px] text-slate-400 mt-1">{s.description}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'belligerents' && (
          <div className="space-y-4">
            {sideGroups.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 text-slate-400 text-center">
                No structured belligerent records linked to this conflict yet.
              </div>
            ) : (
              sideGroups.map((grp) => (
                <div key={grp.side} className="space-y-1.5">
                  <h3 className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                    {grp.label}
                  </h3>
                  <div className="space-y-1.5">
                    {grp.items.map((b) => (
                      <div
                        key={`${b.polity_id}-${b.side}`}
                        className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <button
                            onClick={() => toggleArrayFilter('polityIds', b.polity_slug)}
                            className="font-medium text-slate-100 hover:text-amber-300 text-left truncate block cursor-pointer"
                            title="Filter entire map by this polity"
                          >
                            {b.polity_name}
                          </button>
                          <div className="text-[10px] text-slate-400 capitalize">
                            {b.role.replace(/_/g, ' ')}
                            {b.joined_year ? ` • ${b.joined_year}–${b.left_year || ''}` : ''}
                          </div>
                        </div>
                        {b.side_outcome !== 'unknown' && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] capitalize font-medium ${
                              b.side_outcome === 'victory'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : b.side_outcome === 'defeat'
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {b.side_outcome}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}

            {dossier.commanders.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <h3 className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  Key Commanders & Leaders
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {dossier.commanders.map((c) => (
                    <div
                      key={c.person_id}
                      className="p-2 rounded-lg bg-slate-900/70 border border-slate-800"
                    >
                      <div className="font-medium text-slate-100">{c.name}</div>
                      <div className="text-[10px] text-slate-400">
                        {c.polity_name || c.side.replace('_', ' ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'battles' && (
          <div className="space-y-3">
            {geoChildren.length > 0 && (
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30">
                <div className="text-[11px] text-amber-200">
                  <span className="font-semibold">Spatial Battle Stepper:</span>{' '}
                  {activeBattleIndex !== null
                    ? `${activeBattleIndex + 1} / ${geoChildren.length}`
                    : `${geoChildren.length} mapped engagements`}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => stepBattle(-1)}
                    className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-amber-300 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => stepBattle(1)}
                    className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-amber-300 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {dossier.children.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 text-slate-400 text-center">
                No child battles or campaigns linked beneath this conflict.
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={battleQuery}
                      onChange={(e) => {
                        setBattleQuery(e.target.value);
                        setBattleLimit(120);
                      }}
                      placeholder="Filter battles, sieges, or campaigns (e.g. Alamein)..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: `All (${dossier.children.length})` },
                        {
                          id: 'campaigns',
                          label: `Campaigns & Theaters (${
                            dossier.children.filter((c) =>
                              ['campaign', 'theater', 'war'].includes(c.granularity)
                            ).length
                          })`,
                        },
                        {
                          id: 'battles',
                          label: `Battles & Sieges (${
                            dossier.children.filter((c) =>
                              ['battle', 'siege', 'uprising'].includes(c.granularity)
                            ).length
                          })`,
                        },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() => {
                          setBattleFilter(opt.id);
                          setBattleLimit(120);
                        }}
                        className={`px-2 py-1 rounded-md border text-[10px] cursor-pointer ${
                          battleFilter === opt.id
                            ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  {filteredChildren.slice(0, battleLimit).map((ch) => {
                    const geoIdx = geoChildren.findIndex((g) => g.id === ch.id);
                    const isActive = geoIdx !== -1 && activeBattleIndex === geoIdx;
                    return (
                      <div
                        key={ch.id}
                        onClick={() => {
                          if (geoIdx !== -1) setActiveBattleIndex(geoIdx);
                          if (ch.lon != null && ch.lat != null) {
                            flyTo(ch.lon, ch.lat, 7.2);
                          }
                        }}
                        className={`p-2.5 rounded-lg border transition cursor-pointer flex items-center justify-between gap-2 ${
                          isActive
                            ? 'bg-amber-500/15 border-amber-500/60'
                            : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-num text-[10px] text-amber-400">
                              {formatYearRange(ch.start_year, ch.end_year)}
                            </span>
                            <span className="text-[10px] uppercase text-slate-500">{ch.granularity}</span>
                            {ch.parent_name && ch.depth && ch.depth > 1 && (
                              <span className="text-[10px] text-sky-400/90 truncate max-w-[180px]">
                                • {ch.parent_name}
                              </span>
                            )}
                          </div>
                          <div className="font-medium text-slate-100 truncate">{ch.name}</div>
                          {ch.location_name && (
                            <div className="text-[10px] text-slate-400 truncate">{ch.location_name}</div>
                          )}
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            selectConflict(ch.id);
                          }}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200 shrink-0 cursor-pointer"
                        >
                          Inspect
                        </button>
                      </div>
                    );
                  })}

                  {filteredChildren.length > battleLimit && (
                    <button
                      onClick={() => setBattleLimit((n) => n + 150)}
                      className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] text-amber-300 cursor-pointer"
                    >
                      Show more ({(filteredChildren.length - battleLimit).toLocaleString()} remaining)
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'causal' && (
          <div>
            {causalGraph ? (
              <CausalGraphView graph={causalGraph} onSelectNode={(id) => selectConflict(id)} />
            ) : (
              <div className="h-64 flex items-center justify-center text-slate-400">
                Loading historical causal network...
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

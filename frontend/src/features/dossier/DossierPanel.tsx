import React, { Suspense, useMemo, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Copy,
  Crosshair,
  ExternalLink,
  Filter,
  GitBranch,
  Link2,
  MapPin,
  Maximize2,
  Minimize2,
  Scale,
  Shield,
  Swords,
  Users,
  X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { toast } from 'sonner';
import { api } from '../../api/client';
import {
  Badge,
  Button,
  IconButton,
  RangeBar,
  Skeleton,
  StatCard,
} from '../../components/ui';
import { primaryTypeColor } from '../../theme/palette';
import type { ConflictDossier } from '../../types/conflict';
import { useWB, wb } from '../../store/useWorkbenchStore';
import {
  durationLabel,
  formatNumber,
  formatYearRange,
  humanize,
} from '../../utils/format';
import { ActorsView } from './ActorsView';
import { BattlesView } from './BattlesView';
import { EstimatesView } from './EstimatesView';

const LazyCausalGraphView = React.lazy(() => import('./CausalGraphView'));

interface DossierPanelProps {
  dossier?: ConflictDossier;
  isLoading: boolean;
  onStepBattle: (delta: -1 | 1) => void;
}

type TabKey = 'overview' | 'provenance' | 'belligerents' | 'battles' | 'causal';

function buildBibtex(d: ConflictDossier): string {
  const key = d.slug.replace(/[^a-z0-9]/gi, '_').slice(0, 32);
  return `@misc{waratlas_${key},
  title = {${d.name} (${formatYearRange(d.start_year, d.end_year)})},
  author = {{WarAtlas Spatiotemporal Conflict Archive}},
  year = {2026},
  note = {Sources: ${d.source_codes.map((s) => s.toUpperCase()).join(', ')}; Certainty: ${Math.round(
    d.certainty_score * 100
  )}\\%},
  howpublished = {\\url{${window.location.href}}}
}`;
}

export const DossierPanel: React.FC<DossierPanelProps> = ({
  dossier,
  isLoading,
  onStepBattle,
}) => {
  const [tab, setTab] = useState<TabKey>('overview');
  const [summaryExpanded, setSummaryExpanded] = useState(false);

  const {
    uiTheme,
    dossierExpanded,
    compareIds,
    scopedConflict,
    stackDepth,
  } = useWB((s) => ({
    uiTheme: s.uiTheme,
    dossierExpanded: s.dossierExpanded,
    compareIds: s.compareIds,
    scopedConflict: s.scopedConflict,
    stackDepth: s.rightStack.length,
  }));

  const { data: causalGraph, isLoading: causalLoading } = useQuery({
    queryKey: ['causal-graph', dossier?.id],
    queryFn: () => api.getCausalGraph(dossier!.id, 2),
    enabled: Boolean(dossier?.id) && (tab === 'causal' || dossierExpanded),
    staleTime: 60_000,
  });

  const swatch = useMemo(
    () => primaryTypeColor(dossier?.conflict_types, uiTheme),
    [dossier?.conflict_types, uiTheme]
  );

  if (isLoading || !dossier) {
    return (
      <div className="h-full flex flex-col p-5 space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-7 w-20" />
        </div>
        <Skeleton className="h-7 w-4/5" />
        <Skeleton className="h-4 w-1/2" />
        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
        <Skeleton className="h-8 w-full rounded-lg" />
        <Skeleton className="h-44 w-full rounded-xl" />
      </div>
    );
  }

  const inCompare = compareIds.includes(dossier.id);
  const isScoped =
    scopedConflict?.id === dossier.id || scopedConflict?.slug === dossier.slug;
  const longSummary = (dossier.summary_md?.length || 0) > 580;

  const copyBibtex = async () => {
    try {
      await navigator.clipboard.writeText(buildBibtex(dossier));
      toast.success('BibTeX citation copied to clipboard');
    } catch {
      toast.error('Failed to copy BibTeX');
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success('Dossier link copied');
    } catch {
      toast.error('Failed to copy link');
    }
  };

  const overviewNarrative = (
    <div className="space-y-4">
      {/* Typology & Driver Badges */}
      <div className="flex flex-wrap gap-1.5">
        {dossier.conflict_types.map((t) => (
          <Badge key={t} tone="neutral" className="capitalize">
            {humanize(t)}
          </Badge>
        ))}
        {dossier.drivers.map((d) => (
          <Badge key={d} tone="brass" className="capitalize">
            Driver: {humanize(d)}
          </Badge>
        ))}
        {dossier.modern_countries.slice(0, 4).map((mc) => (
          <Badge key={mc} tone="spatial">
            {mc}
          </Badge>
        ))}
      </div>

      {/* Historical Narrative */}
      {dossier.summary_md && (
        <div className="space-y-1.5">
          <h3 className="text-[10.5px] smallcaps font-semibold text-ink-faint">
            Historical Overview
          </h3>
          <div
            className={`relative text-xs text-ink leading-relaxed space-y-2 ${
              longSummary && !summaryExpanded ? 'max-h-40 overflow-hidden' : ''
            }`}
          >
            <ReactMarkdown>{dossier.summary_md}</ReactMarkdown>
            {longSummary && !summaryExpanded && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-surface to-transparent" />
            )}
          </div>
          {longSummary && (
            <button
              type="button"
              onClick={() => setSummaryExpanded((v) => !v)}
              className="text-[11px] font-medium text-accent hover:underline"
            >
              {summaryExpanded ? 'Collapse summary' : 'Read full historical summary'}
            </button>
          )}
        </div>
      )}

      {dossier.casus_belli_md && (
        <div className="p-3.5 rounded-xl bg-brass-soft border border-brass/35 space-y-1">
          <h3 className="text-[10.5px] smallcaps font-semibold text-brass">
            Casus Belli & Antecedents
          </h3>
          <div className="text-xs text-ink leading-relaxed">
            <ReactMarkdown>{dossier.casus_belli_md}</ReactMarkdown>
          </div>
        </div>
      )}

      {(dossier.outcome_summary || dossier.aftermath_md) && (
        <div className="p-3.5 rounded-xl bg-surface-2 border border-line space-y-1.5 shadow-card">
          <h3 className="text-[10.5px] smallcaps font-semibold text-certainty">
            Outcome & Historical Aftermath
          </h3>
          {dossier.outcome_summary && (
            <p className="text-xs text-ink font-medium">{dossier.outcome_summary}</p>
          )}
          {dossier.aftermath_md && (
            <div className="text-xs text-ink-muted leading-relaxed">
              <ReactMarkdown>{dossier.aftermath_md}</ReactMarkdown>
            </div>
          )}
        </div>
      )}

      {/* Causal Before -> Current -> After Strip */}
      {(dossier.incoming_relations.length > 0 || dossier.outgoing_relations.length > 0) && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[10.5px] smallcaps font-semibold text-ink-faint">
              Causal Lineage
            </h3>
            <button
              type="button"
              onClick={() => setTab('causal')}
              className="text-[11px] text-accent hover:underline"
            >
              Open network graph →
            </button>
          </div>
          <div className="space-y-1.5">
            {dossier.incoming_relations.map((r) => (
              <button
                key={`in-${r.id}`}
                type="button"
                onClick={() => wb().selectConflict(r.id)}
                className="w-full text-left p-2.5 rounded-xl bg-surface-2 hover:bg-surface-3/70 border border-line flex items-center justify-between gap-2 shadow-card"
              >
                <div className="min-w-0">
                  <div className="text-[10px] smallcaps font-semibold text-spatial">
                    ← Preceded / {humanize(r.relation_type)}
                  </div>
                  <div className="text-xs font-medium text-ink truncate">{r.name}</div>
                  {r.notes && <div className="text-[10.5px] text-ink-muted mt-0.5">{r.notes}</div>}
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-ink-faint shrink-0" />
              </button>
            ))}
            {dossier.outgoing_relations.map((r) => (
              <button
                key={`out-${r.id}`}
                type="button"
                onClick={() => wb().selectConflict(r.id)}
                className="w-full text-left p-2.5 rounded-xl bg-surface-2 hover:bg-surface-3/70 border border-line flex items-center justify-between gap-2 shadow-card"
              >
                <div className="min-w-0">
                  <div className="text-[10px] smallcaps font-semibold text-accent">
                    → {humanize(r.relation_type)}
                  </div>
                  <div className="text-xs font-medium text-ink truncate">{r.name}</div>
                  {r.notes && <div className="text-[10.5px] text-ink-muted mt-0.5">{r.notes}</div>}
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-ink-faint shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Scholarly Identifiers & Citation Chips */}
      <div className="pt-3 border-t border-line flex flex-wrap items-center gap-1.5">
        {dossier.wikipedia_url && (
          <a
            href={dossier.wikipedia_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-2 hover:bg-surface-3 border border-line text-spatial text-[11px] font-medium"
          >
            Wikipedia <ExternalLink className="w-3 h-3" />
          </a>
        )}
        {dossier.wikidata_qid && (
          <a
            href={`https://www.wikidata.org/wiki/${dossier.wikidata_qid}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-2 hover:bg-surface-3 border border-line text-ink-muted font-num text-[11px]"
          >
            {dossier.wikidata_qid} <ExternalLink className="w-3 h-3" />
          </a>
        )}
        {dossier.cow_war_num && (
          <span className="px-2.5 py-1 rounded-lg bg-surface-2 border border-line text-brass font-num text-[11px]">
            COW #{dossier.cow_war_num}
          </span>
        )}
        {dossier.ucdp_conflict_id && (
          <span className="px-2.5 py-1 rounded-lg bg-surface-2 border border-line text-certainty font-num text-[11px]">
            UCDP #{dossier.ucdp_conflict_id}
          </span>
        )}
        {dossier.brecke_id && (
          <span className="px-2.5 py-1 rounded-lg bg-surface-2 border border-line text-ink-muted font-num text-[11px]">
            Brecke #{dossier.brecke_id}
          </span>
        )}
        <Button variant="ghost" size="xs" icon={Copy} onClick={copyBibtex}>
          Copy BibTeX
        </Button>
      </div>
    </div>
  );

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Editorial Dossier Header */}
      <div className="px-5 pt-3.5 pb-3 border-b border-line bg-surface-2/45 shrink-0 space-y-2.5">
        {/* Top Navigation Breadcrumb + Window Controls */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 text-[11px]">
            {stackDepth > 1 && (
              <Button
                variant="ghost"
                size="xs"
                icon={ArrowLeft}
                onClick={() => wb().popRight()}
                title="Back to previous panel (Esc)"
              >
                Back
              </Button>
            )}
            {dossier.parent && (
              <button
                type="button"
                onClick={() => wb().selectConflict(dossier.parent!.id)}
                className="inline-flex items-center gap-0.5 text-spatial hover:underline truncate max-w-[220px]"
                title={`Navigate up to ${dossier.parent.name}`}
              >
                <span className="truncate">{dossier.parent.name}</span>
                <ChevronRight className="w-3 h-3 shrink-0" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {dossier.lon != null && dossier.lat != null && (
              <IconButton
                label="Center map on conflict"
                size="xs"
                onClick={() => wb().flyTo(dossier.lon!, dossier.lat!, 5.8)}
              >
                <Crosshair className="w-3.5 h-3.5" />
              </IconButton>
            )}
            <IconButton label="Copy link to dossier" size="xs" onClick={copyLink}>
              <Link2 className="w-3.5 h-3.5" />
            </IconButton>
            <IconButton
              label={dossierExpanded ? 'Restore standard panel width' : 'Expand to wide dossier'}
              size="xs"
              active={dossierExpanded}
              onClick={() => wb().setDossierExpanded(!dossierExpanded)}
            >
              {dossierExpanded ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </IconButton>
            <IconButton
              label="Close dossier"
              kbd="Esc"
              size="xs"
              onClick={() => wb().closeRight()}
            >
              <X className="w-3.5 h-3.5" />
            </IconButton>
          </div>
        </div>

        {/* Title & Metadata Eyebrow */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10.5px] smallcaps font-semibold text-brass">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: swatch }} />
              <span>
                {humanize(dossier.granularity)} · {dossier.era}
              </span>
            </div>
            <h2 className="font-display text-xl font-semibold text-ink leading-tight mt-0.5">
              {dossier.name}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
              <span className="font-num font-semibold text-brass">
                {formatYearRange(
                  dossier.start_year,
                  dossier.end_year,
                  dossier.start_precision,
                  dossier.end_precision
                )}
              </span>
              <span>·</span>
              <span>{dossier.region}</span>
              {dossier.location_name && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-ink-muted">
                    <MapPin className="w-3 h-3 text-ink-faint" />
                    {dossier.location_name}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="subtle"
              size="xs"
              icon={Filter}
              active={isScoped}
              onClick={() => {
                if (isScoped) {
                  wb().clearScopedConflict();
                  toast.message('Cleared conflict subtree filter');
                } else {
                  wb().setScopedConflict(
                    { id: dossier.id, slug: dossier.slug, name: dossier.name },
                    [dossier.start_year, dossier.end_year]
                  );
                  toast.success(`Isolated ${dossier.name} subtree on map`);
                }
              }}
              title="Filter map & timeline to this conflict and its battles"
            >
              {isScoped ? 'Isolated' : 'Isolate'}
            </Button>

            <Button
              variant="subtle"
              size="xs"
              icon={Scale}
              active={inCompare}
              onClick={() => {
                wb().toggleCompareId(dossier.id);
                if (!inCompare) toast.message(`Added ${dossier.name} to comparison`);
              }}
              title="Add/remove from side-by-side comparison"
            >
              {inCompare ? 'Queued' : 'Compare'}
            </Button>
          </div>
        </div>

        {/* KPI Cards Row */}
        <div
          className={`grid gap-2 ${
            dossierExpanded ? 'grid-cols-4' : 'grid-cols-2'
          }`}
        >
          <StatCard
            label="Est. Fatalities"
            tone="casualty"
            value={formatNumber(dossier.casualties_best)}
            sub={
              dossier.casualties_low || dossier.casualties_high
                ? `${formatNumber(dossier.casualties_low)} – ${formatNumber(dossier.casualties_high)}`
                : undefined
            }
          >
            <RangeBar
              low={dossier.casualties_low}
              best={dossier.casualties_best}
              high={dossier.casualties_high}
              compact
            />
          </StatCard>

          <StatCard
            label="Duration & Scope"
            tone="brass"
            value={durationLabel(dossier.start_year, dossier.end_year, dossier.duration_days)}
            sub={`${humanize(dossier.geographic_scope)} · ${humanize(dossier.outcome_type)}`}
          />

          {dossierExpanded && (
            <>
              <StatCard
                label="Epistemic Certainty"
                tone="certainty"
                value={`${Math.round(dossier.certainty_score * 100)}%`}
                sub={dossier.source_codes.map((s) => s.toUpperCase()).join(', ') || 'Archived'}
              />
              <StatCard
                label="Sub-Engagements"
                value={dossier.children.length.toLocaleString()}
                sub={`${dossier.belligerents.length} belligerent polities`}
              />
            </>
          )}
        </div>
      </div>

      {/* Tabs Body */}
      <Tabs.Root
        value={tab}
        onValueChange={(v) => setTab(v as TabKey)}
        className="flex-1 min-h-0 flex flex-col"
      >
        <Tabs.List
          aria-label="Dossier sections"
          className="px-3 py-1.5 border-b border-line bg-surface flex items-center gap-0.5 overflow-x-auto shrink-0"
        >
          {[
            { id: 'overview' as const, label: 'Overview', count: null, icon: BookOpen },
            {
              id: 'provenance' as const,
              label: 'Estimates',
              count: dossier.estimates.length,
              icon: Shield,
            },
            {
              id: 'belligerents' as const,
              label: 'Actors',
              count: dossier.belligerents.length,
              icon: Users,
            },
            {
              id: 'battles' as const,
              label: 'Battles',
              count: dossier.children.length,
              icon: Swords,
            },
            {
              id: 'causal' as const,
              label: dossierExpanded ? 'Causal DAG' : 'Causal',
              count: null,
              icon: GitBranch,
            },
          ].map(({ id, label, count, icon: Icon }) => (
            <Tabs.Trigger
              key={id}
              value={id}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap text-ink-muted hover:text-ink data-[state=active]:bg-accent-soft data-[state=active]:text-accent data-[state=active]:font-semibold transition-colors"
            >
              <Icon className="w-3 h-3 shrink-0" />
              <span>{label}</span>
              {count !== null && (
                <span className="font-num text-[10px] opacity-80">({count})</span>
              )}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <div className="flex-1 overflow-y-auto scroll-thin px-5 py-4">
          <Tabs.Content value="overview" className="focus:outline-none">
            {dossierExpanded ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                <div>{overviewNarrative}</div>
                <div className="space-y-5">
                  <ActorsView
                    belligerents={dossier.belligerents}
                    commanders={dossier.commanders}
                  />
                  <EstimatesView
                    estimates={dossier.estimates}
                    sources={dossier.sources}
                  />
                </div>
              </div>
            ) : (
              overviewNarrative
            )}
          </Tabs.Content>

          <Tabs.Content value="provenance" className="focus:outline-none">
            <EstimatesView estimates={dossier.estimates} sources={dossier.sources} />
          </Tabs.Content>

          <Tabs.Content value="belligerents" className="focus:outline-none">
            <ActorsView
              belligerents={dossier.belligerents}
              commanders={dossier.commanders}
            />
          </Tabs.Content>

          <Tabs.Content value="battles" className="focus:outline-none">
            <BattlesView
              childrenList={dossier.children}
              onStepBattle={onStepBattle}
            />
          </Tabs.Content>

          <Tabs.Content value="causal" className="focus:outline-none">
            {causalLoading || !causalGraph ? (
              <Skeleton className="h-72 w-full rounded-xl" />
            ) : (
              <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
                <LazyCausalGraphView
                  graph={causalGraph}
                  onSelectNode={(id) => wb().selectConflict(id)}
                />
              </Suspense>
            )}
          </Tabs.Content>
        </div>
      </Tabs.Root>
    </div>
  );
};

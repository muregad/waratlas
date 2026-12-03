import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Scale, Trash2, X } from 'lucide-react';
import { api } from '../../api/client';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  IconButton,
  RangeBar,
  Skeleton,
} from '../../components/ui';
import { useWB, wb } from '../../store/useWorkbenchStore';
import {
  durationLabel,
  formatNumber,
  formatYearRange,
  humanize,
} from '../../utils/format';

export const CompareTray: React.FC = () => {
  const { compareIds, compareOpen } = useWB((s) => ({
    compareIds: s.compareIds,
    compareOpen: s.compareOpen,
  }));

  if (compareIds.length === 0 || compareOpen) return null;

  return (
    <div className="absolute bottom-3 left-3 z-30 flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-2/96 paper backdrop-blur-md border border-brass/50 shadow-float text-xs animate-fade-in">
      <Scale className="w-3.5 h-3.5 text-brass shrink-0" />
      <span className="text-ink font-medium">
        Comparison Tray{' '}
        <span className="font-num text-brass font-semibold">({compareIds.length}/4)</span>
      </span>
      <Button variant="primary" size="xs" onClick={() => wb().setCompareOpen(true)}>
        Compare Now
      </Button>
      <IconButton
        label="Clear comparison tray"
        size="xs"
        onClick={() => wb().clearCompare()}
      >
        <X className="w-3 h-3" />
      </IconButton>
    </div>
  );
};

export const CompareModal: React.FC = () => {
  const { compareOpen, compareIds } = useWB((s) => ({
    compareOpen: s.compareOpen,
    compareIds: s.compareIds,
  }));

  const { data: dossiers, isLoading } = useQuery({
    queryKey: ['compare', compareIds.join(',')],
    queryFn: () => api.compareConflicts(compareIds),
    enabled: compareOpen && compareIds.length > 0,
  });

  const sharedLogCeiling = useMemo(() => {
    let maxVal = 1000;
    for (const d of dossiers || []) {
      for (const v of [d.casualties_low, d.casualties_best, d.casualties_high]) {
        if (v != null && v > maxVal) maxVal = v;
      }
    }
    return Math.max(4, Math.ceil(Math.log10(maxVal + 1)));
  }, [dossiers]);

  const maxCasId = useMemo(() => {
    if (!dossiers || dossiers.length < 2) return null;
    let bestId: string | null = null;
    let bestVal = -1;
    for (const d of dossiers) {
      if ((d.casualties_best || 0) > bestVal) {
        bestVal = d.casualties_best || 0;
        bestId = d.id;
      }
    }
    return bestVal > 0 ? bestId : null;
  }, [dossiers]);

  return (
    <Dialog
      open={compareOpen}
      onOpenChange={(o) => wb().setCompareOpen(o)}
      title={`Side-by-Side Conflict Comparison (${compareIds.length}/4)`}
      subtitle="Aligned temporal, mortality, belligerent, and epistemic certainty matrix"
      icon={<Scale className="w-5 h-5" />}
      maxWidthClass="max-w-5xl"
    >
      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : !dossiers?.length ? (
        <EmptyState
          icon={Scale}
          title="Comparison Tray is Empty"
          description='Open any conflict dossier or browse the Matched Index and click "Compare" to queue up to 4 conflicts.'
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-line">
                <th className="py-2.5 px-3 w-40 text-[10.5px] smallcaps font-semibold text-ink-faint">
                  Dimension
                </th>
                {dossiers.map((d) => (
                  <th key={d.id} className="py-2.5 px-3 align-top min-w-[200px]">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          wb().setCompareOpen(false);
                          wb().selectConflict(d.id);
                        }}
                        className="font-display text-base font-semibold text-ink hover:text-accent text-left leading-snug"
                      >
                        {d.name}
                      </button>
                      <IconButton
                        label={`Remove ${d.name}`}
                        size="xs"
                        onClick={() => wb().toggleCompareId(d.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </IconButton>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line/80">
              <tr>
                <td className="py-3 px-3 text-[10.5px] smallcaps font-semibold text-ink-faint">
                  Chronology & Duration
                </td>
                {dossiers.map((d) => (
                  <td key={d.id} className="py-3 px-3 align-top">
                    <div className="font-num font-semibold text-brass">
                      {formatYearRange(
                        d.start_year,
                        d.end_year,
                        d.start_precision,
                        d.end_precision
                      )}
                    </div>
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      {durationLabel(d.start_year, d.end_year, d.duration_days)}
                    </div>
                  </td>
                ))}
              </tr>

              <tr>
                <td className="py-3 px-3 text-[10.5px] smallcaps font-semibold text-ink-faint">
                  Era & Theater
                </td>
                {dossiers.map((d) => (
                  <td key={d.id} className="py-3 px-3 text-ink align-top">
                    <div>{d.era}</div>
                    <div className="text-[11px] text-ink-muted">{d.region}</div>
                  </td>
                ))}
              </tr>

              <tr>
                <td className="py-3 px-3 text-[10.5px] smallcaps font-semibold text-ink-faint">
                  Typology & Scope
                </td>
                {dossiers.map((d) => (
                  <td key={d.id} className="py-3 px-3 align-top">
                    <div className="flex flex-wrap gap-1">
                      {d.conflict_types.map((t) => (
                        <Badge key={t} className="capitalize">
                          {humanize(t)}
                        </Badge>
                      ))}
                      <Badge tone="brass" className="capitalize">
                        {humanize(d.geographic_scope)}
                      </Badge>
                    </div>
                  </td>
                ))}
              </tr>

              <tr>
                <td className="py-3 px-3 text-[10.5px] smallcaps font-semibold text-ink-faint">
                  Fatalities (Shared Scale)
                </td>
                {dossiers.map((d) => (
                  <td key={d.id} className="py-3 px-3 align-top space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-num font-semibold text-casualty text-sm">
                        {formatNumber(d.casualties_best)}
                      </span>
                      {maxCasId === d.id && <Badge tone="casualty">Highest</Badge>}
                    </div>
                    <RangeBar
                      low={d.casualties_low}
                      best={d.casualties_best}
                      high={d.casualties_high}
                      domainMaxLog={sharedLogCeiling}
                      showLabels
                    />
                  </td>
                ))}
              </tr>

              <tr>
                <td className="py-3 px-3 text-[10.5px] smallcaps font-semibold text-ink-faint">
                  Certainty & Provenance
                </td>
                {dossiers.map((d) => (
                  <td key={d.id} className="py-3 px-3 align-top">
                    <span className="font-num font-semibold text-certainty">
                      {Math.round(d.certainty_score * 100)}%
                    </span>
                    <span className="text-[11px] text-ink-muted ml-1.5 font-num">
                      ({d.source_codes.map((s) => s.toUpperCase()).join(', ')})
                    </span>
                  </td>
                ))}
              </tr>

              <tr>
                <td className="py-3 px-3 text-[10.5px] smallcaps font-semibold text-ink-faint">
                  Primary Belligerents
                </td>
                {dossiers.map((d) => (
                  <td key={d.id} className="py-3 px-3 text-ink-muted align-top leading-relaxed">
                    {d.belligerents
                      .slice(0, 6)
                      .map((b) => b.polity_name)
                      .join(' · ') || '—'}
                  </td>
                ))}
              </tr>

              <tr>
                <td className="py-3 px-3 text-[10.5px] smallcaps font-semibold text-ink-faint">
                  Outcome
                </td>
                {dossiers.map((d) => (
                  <td key={d.id} className="py-3 px-3 text-ink align-top leading-relaxed">
                    {d.outcome_summary || humanize(d.outcome_type)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Dialog>
  );
};

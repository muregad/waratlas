import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Scale, Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import { useWorkbenchStore } from '../store/useWorkbenchStore';
import { formatNumber, formatYearRange } from '../utils/format';

export const CompareModal: React.FC = () => {
  const { compareIds, toggleCompareId, setCompareOpen, selectConflict } = useWorkbenchStore();

  const { data: dossiers, isLoading } = useQuery({
    queryKey: ['compare', compareIds.join(',')],
    queryFn: () => api.compareConflicts(compareIds),
    enabled: compareIds.length > 0,
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-6xl max-h-[88vh] rounded-2xl bg-slate-950 border border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Scale className="w-5 h-5 text-sky-400" />
            <h2 className="font-serif-display text-lg font-semibold text-white">
              Side-by-Side Conflict Comparison ({compareIds.length}/4)
            </h2>
          </div>
          <button
            onClick={() => setCompareOpen(false)}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-5">
          {isLoading ? (
            <div className="py-16 text-center text-slate-400 text-sm">Loading dossiers...</div>
          ) : !dossiers?.length ? (
            <div className="py-16 text-center text-slate-400 text-sm">
              Select conflicts on the map and click "Compare" to compare them side-by-side.
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800">
                  <th className="py-3 px-3 w-40 text-[11px] uppercase text-slate-500">Dimension</th>
                  {dossiers.map((d) => (
                    <th key={d.id} className="py-3 px-3 align-top">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          onClick={() => {
                            setCompareOpen(false);
                            selectConflict(d.id);
                          }}
                          className="font-serif-display text-base text-amber-300 hover:underline text-left cursor-pointer"
                        >
                          {d.name}
                        </button>
                        <button
                          onClick={() => toggleCompareId(d.id)}
                          className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                          title="Remove from comparison"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {[
                  {
                    label: 'Date Range',
                    render: (d: (typeof dossiers)[0]) => (
                      <span className="font-mono-num text-amber-200">
                        {formatYearRange(d.start_year, d.end_year, d.start_precision, d.end_precision)}
                      </span>
                    ),
                  },
                  {
                    label: 'Era & Region',
                    render: (d: (typeof dossiers)[0]) => `${d.era} • ${d.region}`,
                  },
                  {
                    label: 'Types & Scope',
                    render: (d: (typeof dossiers)[0]) =>
                      `${d.conflict_types.join(', ')} (${d.geographic_scope})`,
                  },
                  {
                    label: 'Fatalities (Low / Best / High)',
                    render: (d: (typeof dossiers)[0]) => (
                      <span className="font-mono-num text-rose-300">
                        {formatNumber(d.casualties_low)} / <b>{formatNumber(d.casualties_best)}</b> /{' '}
                        {formatNumber(d.casualties_high)}
                      </span>
                    ),
                  },
                  {
                    label: 'Certainty & Sources',
                    render: (d: (typeof dossiers)[0]) => (
                      <span className="font-mono-num">
                        {Math.round(d.certainty_score * 100)}% ({d.source_codes.join(', ').toUpperCase()})
                      </span>
                    ),
                  },
                  {
                    label: 'Belligerents',
                    render: (d: (typeof dossiers)[0]) =>
                      d.belligerents.slice(0, 6).map((b) => b.polity_name).join(', ') || '—',
                  },
                  {
                    label: 'Outcome',
                    render: (d: (typeof dossiers)[0]) =>
                      d.outcome_summary || d.outcome_type.replace(/_/g, ' '),
                  },
                ].map((row) => (
                  <tr key={row.label} className="hover:bg-slate-900/40">
                    <td className="py-3 px-3 text-[11px] uppercase font-semibold text-slate-400">
                      {row.label}
                    </td>
                    {dossiers.map((d) => (
                      <td key={d.id} className="py-3 px-3 text-slate-200 align-top">
                        {row.render(d)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

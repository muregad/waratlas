import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy, Download, FileJson, FileSpreadsheet, FileType } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../api/client';
import { Badge, Button, Dialog } from '../../components/ui';
import { countActiveFilters, useFilterState, useWB, wb } from '../../store/useWorkbenchStore';
import { formatYearRange } from '../../utils/format';

interface ExportModalProps {
  totalMatched: number;
}

const FORMATS = [
  {
    id: 'csv' as const,
    title: 'CSV · Tabular Research',
    desc: 'Ready for R, Pandas, Stata, or Excel with signed BCE/CE years and belligerents.',
    icon: FileSpreadsheet,
  },
  {
    id: 'geojson' as const,
    title: 'GeoJSON · GIS & Cartography',
    desc: 'Georeferenced FeatureCollection for QGIS / ArcGIS bundled with query metadata.',
    icon: FileJson,
  },
  {
    id: 'parquet' as const,
    title: 'Apache Parquet · DuckDB / Polars',
    desc: 'Snappy-compressed columnar binary optimized for analytical pipelines.',
    icon: FileType,
  },
  {
    id: 'json' as const,
    title: 'JSON + Provenance Envelope',
    desc: 'Structured JSON snapshot with filter parameters, timestamp, and BibTeX sources.',
    icon: FileJson,
  },
];

export const ExportModal: React.FC<ExportModalProps> = ({ totalMatched }) => {
  const exportOpen = useWB((s) => s.exportOpen);
  const filters = useFilterState();
  const activeFilters = countActiveFilters(filters);

  const { data: sources } = useQuery({
    queryKey: ['sources'],
    queryFn: api.getSources,
    enabled: exportOpen,
    staleTime: 5 * 60_000,
  });

  const bibtexAll = (sources || [])
    .map((s) => s.citation_bibtex)
    .filter(Boolean)
    .join('\n\n');

  const copyBibtex = async () => {
    try {
      await navigator.clipboard.writeText(bibtexAll);
      toast.success('Dataset BibTeX citations copied');
    } catch {
      toast.error('Failed to copy BibTeX');
    }
  };

  return (
    <Dialog
      open={exportOpen}
      onOpenChange={(o) => wb().setExportOpen(o)}
      title="Export Filtered Research Corpus"
      subtitle={`${totalMatched.toLocaleString()} matched records · ${formatYearRange(
        filters.startYear,
        filters.endYear
      )}`}
      icon={<Download className="w-5 h-5" />}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Query Snapshot Summary */}
        <div className="p-3 rounded-xl bg-surface-2 border border-line flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="brass">
              Window: {formatYearRange(filters.startYear, filters.endYear)}
            </Badge>
            <Badge tone={activeFilters > 0 ? 'accent' : 'neutral'}>
              {activeFilters > 0 ? `${activeFilters} active filters` : 'Unfiltered corpus'}
            </Badge>
            <Badge tone="certainty">
              {totalMatched.toLocaleString()} rows
            </Badge>
          </div>
          <span className="text-[11px] text-ink-faint">Streaming download</span>
        </div>

        {/* Format Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {FORMATS.map(({ id, title, desc, icon: Icon }) => (
            <a
              key={id}
              href={api.getExportUrl(filters, id)}
              download
              onClick={() => toast.success(`Preparing ${id.toUpperCase()} export…`)}
              className="group p-3.5 rounded-xl bg-surface-2 hover:bg-surface-3/70 border border-line hover:border-accent/55 transition-colors shadow-card block"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="flex items-center gap-2 font-semibold text-xs text-ink group-hover:text-accent">
                  <Icon className="w-4 h-4 text-brass shrink-0" />
                  {title}
                </span>
                <Download className="w-3.5 h-3.5 text-ink-faint group-hover:text-accent" />
              </div>
              <p className="text-[11px] text-ink-muted leading-relaxed">{desc}</p>
            </a>
          ))}
        </div>

        {/* BibTeX Citations */}
        {bibtexAll && (
          <div className="pt-3 border-t border-line space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] smallcaps font-semibold text-ink-faint">
                Upstream Dataset BibTeX Citations
              </span>
              <Button variant="ghost" size="xs" icon={Copy} onClick={copyBibtex}>
                Copy All BibTeX
              </Button>
            </div>
            <pre className="max-h-36 overflow-auto scroll-thin p-3 rounded-xl bg-surface-2 border border-line text-[10px] font-num text-ink-muted whitespace-pre-wrap">
              {bibtexAll}
            </pre>
          </div>
        )}
      </div>
    </Dialog>
  );
};

export default ExportModal;

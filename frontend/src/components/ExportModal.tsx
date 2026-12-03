import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileJson, FileSpreadsheet, FileType, X } from 'lucide-react';
import { api } from '../api/client';
import { useWorkbenchStore } from '../store/useWorkbenchStore';

interface ExportModalProps {
  totalMatched: number;
}

export const ExportModal: React.FC<ExportModalProps> = ({ totalMatched }) => {
  const st = useWorkbenchStore();
  const { data: sources } = useQuery({
    queryKey: ['sources'],
    queryFn: api.getSources,
  });

  const formats = [
    {
      id: 'csv' as const,
      title: 'CSV (Tabular Research)',
      desc: 'Ready for R, Python/Pandas, Excel, or Stata with normalized BCE years and belligerents.',
      icon: FileSpreadsheet,
    },
    {
      id: 'geojson' as const,
      title: 'GeoJSON (GIS / QGIS)',
      desc: 'Georeferenced FeatureCollection bundled with active query parameters & source citations.',
      icon: FileJson,
    },
    {
      id: 'parquet' as const,
      title: 'Apache Parquet (DuckDB / Polars)',
      desc: 'Snappy-compressed columnar format optimized for large-scale quantitative analysis.',
      icon: FileType,
    },
    {
      id: 'json' as const,
      title: 'JSON + Provenance Metadata',
      desc: 'Structured JSON envelope including filter snapshot, timestamp, and BibTeX source list.',
      icon: FileJson,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-slate-950 border border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Download className="w-5 h-5 text-emerald-400" />
            <div>
              <h2 className="font-serif-display text-lg font-semibold text-white">
                Export Filtered Research Dataset
              </h2>
              <p className="text-xs text-slate-400">
                Exporting exact current query ({totalMatched.toLocaleString()} matched records)
              </p>
            </div>
          </div>
          <button
            onClick={() => st.setExportOpen(false)}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {formats.map(({ id, title, desc, icon: Icon }) => (
              <a
                key={id}
                href={api.getExportUrl(st, id)}
                download
                className="p-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/50 transition block"
              >
                <div className="flex items-center gap-2 text-slate-100 font-semibold text-xs mb-1">
                  <Icon className="w-4 h-4 text-amber-400" />
                  {title}
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{desc}</p>
              </a>
            ))}
          </div>

          {sources && sources.length > 0 && (
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                Recommended BibTeX Citations
              </div>
              <pre className="max-h-40 overflow-auto p-3 rounded-lg bg-slate-900 border border-slate-800 text-[10px] font-mono-num text-slate-300 whitespace-pre-wrap">
                {sources.map((s) => s.citation_bibtex).filter(Boolean).join('\n\n')}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

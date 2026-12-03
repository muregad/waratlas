import React, { useEffect, useMemo, useState } from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import { Command } from 'cmdk';
import {
  BarChart3,
  Clock,
  Compass,
  Download,
  Flag,
  Flame,
  Globe,
  Link2,
  List,
  Moon,
  Pentagon,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../api/client';
import { Kbd } from '../../components/ui';
import { ERAS, typeColor } from '../../theme/palette';
import { useWB, wb } from '../../store/useWorkbenchStore';
import { formatNumber, formatYearRange, humanize } from '../../utils/format';
import { FEATURED_DOSSIERS } from '../map/MapOverlays';

export const CommandPalette: React.FC = () => {
  const { paletteOpen, uiTheme, globeProjection, showHeatmap, showHistoricalBorders } = useWB(
    (s) => ({
      paletteOpen: s.paletteOpen,
      uiTheme: s.uiTheme,
      globeProjection: s.globeProjection,
      showHeatmap: s.showHeatmap,
      showHistoricalBorders: s.showHistoricalBorders,
    })
  );

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 130);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!paletteOpen) setQuery('');
  }, [paletteOpen]);

  const { data: suggestions, isFetching } = useQuery({
    queryKey: ['suggest', debounced],
    queryFn: ({ signal }) => api.suggest(debounced, 8, signal),
    enabled: paletteOpen && debounced.length >= 2,
    staleTime: 30_000,
  });

  const qLower = query.trim().toLowerCase();
  const matchLocal = (text: string) => !qLower || text.toLowerCase().includes(qLower);

  const close = () => wb().setPaletteOpen(false);

  const filteredFeatured = useMemo(
    () => FEATURED_DOSSIERS.filter((d) => matchLocal(`${d.label} ${d.years}`)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qLower]
  );

  const filteredEras = useMemo(
    () => ERAS.filter((e) => matchLocal(`${e.label} ${e.start} ${e.end}`)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qLower]
  );

  const actions = useMemo(
    () =>
      [
        {
          id: 'toggle-index',
          label: 'Open Matched Conflict Index',
          kbd: 'I',
          icon: List,
          run: () => wb().toggleRight('index'),
        },
        {
          id: 'toggle-analytics',
          label: 'Open Corpus & Viewport Analytics',
          kbd: 'A',
          icon: BarChart3,
          run: () => wb().toggleRight('analytics'),
        },
        {
          id: 'draw-region',
          label: 'Draw Custom Spatial Polygon Filter',
          kbd: 'D',
          icon: Pentagon,
          run: () => wb().setDrawingPolygon(true),
        },
        {
          id: 'toggle-globe',
          label: globeProjection ? 'Switch to Flat Mercator Projection' : 'Switch to 3D Globe Projection',
          icon: Globe,
          run: () => wb().setLayerField('globeProjection', !globeProjection),
        },
        {
          id: 'toggle-heatmap',
          label: showHeatmap ? 'Hide Fatality Density Heatmap' : 'Show Fatality Density Heatmap',
          icon: Flame,
          run: () => wb().setLayerField('showHeatmap', !showHeatmap),
        },
        {
          id: 'toggle-borders',
          label: showHistoricalBorders
            ? 'Hide Historical Political Borders'
            : 'Show Historical Political Borders',
          icon: Compass,
          run: () => wb().setLayerField('showHistoricalBorders', !showHistoricalBorders),
        },
        {
          id: 'toggle-theme',
          label:
            uiTheme === 'dark'
              ? 'Switch Theme to Parchment (Light)'
              : 'Switch Theme to Night Ink (Dark)',
          kbd: 'T',
          icon: uiTheme === 'dark' ? Sun : Moon,
          run: () => wb().toggleUiTheme(),
        },
        {
          id: 'export',
          label: 'Export Filtered Dataset (CSV, GeoJSON, Parquet)',
          icon: Download,
          run: () => wb().setExportOpen(true),
        },
        {
          id: 'copy-url',
          label: 'Copy Shareable Research View Link',
          icon: Link2,
          run: async () => {
            await navigator.clipboard.writeText(window.location.href);
            toast.success('Research view URL copied');
          },
        },
        {
          id: 'reset-filters',
          label: 'Reset All Filters & Full Time Span',
          icon: RotateCcw,
          run: () => {
            wb().resetFilters();
            toast.message('All filters reset');
          },
        },
      ].filter((a) => matchLocal(a.label)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qLower, globeProjection, showHeatmap, showHistoricalBorders, uiTheme]
  );

  const conflictHits = suggestions?.conflicts || [];
  const polityHits = suggestions?.polities || [];

  const itemClass =
    'px-3 py-2 rounded-lg flex items-center justify-between gap-3 text-xs text-ink cursor-pointer select-none data-[selected=true]:bg-accent-soft data-[selected=true]:text-ink';

  return (
    <RadixDialog.Root open={paletteOpen} onOpenChange={(o) => wb().setPaletteOpen(o)}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[3px] animate-fade-in" />
        <RadixDialog.Content className="fixed left-1/2 top-[13vh] -translate-x-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl rounded-2xl bg-surface paper border border-line shadow-float overflow-hidden focus:outline-none animate-fade-in">
          <RadixDialog.Title className="sr-only">
            WarAtlas Search and Command Palette
          </RadixDialog.Title>
          <RadixDialog.Description className="sr-only">
            Search historical wars, battles, polities, eras, and workbench actions
          </RadixDialog.Description>

          <Command shouldFilter={false} loop className="flex flex-col">
            <div className="px-3.5 h-12 border-b border-line flex items-center gap-2.5 bg-surface-2/60">
              <Search className="w-4 h-4 text-brass shrink-0" />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="Search wars, battles, empires, eras, or type a command…"
                className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none"
              />
              {isFetching && (
                <span className="text-[10px] text-brass font-num animate-pulse">Searching…</span>
              )}
              <Kbd>Esc</Kbd>
            </div>

            <Command.List className="max-h-[62vh] overflow-y-auto scroll-thin p-2 space-y-2">
              <Command.Empty className="py-8 text-center text-xs text-ink-faint">
                No matching records or commands.
              </Command.Empty>

              {/* Full-text filter shortcut */}
              {query.trim().length >= 2 && (
                <Command.Group
                  heading="Full-Text Corpus Filter"
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:smallcaps [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-ink-faint"
                >
                  <Command.Item
                    value={`fulltext-${query}`}
                    onSelect={() => {
                      wb().setFilterField('q', query.trim());
                      close();
                    }}
                    className={itemClass}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Search className="w-3.5 h-3.5 text-brass shrink-0" />
                      <span>
                        Filter map &amp; facets by full-text:{' '}
                        <strong className="text-accent">&ldquo;{query.trim()}&rdquo;</strong>
                      </span>
                    </span>
                    <Kbd>↵</Kbd>
                  </Command.Item>
                </Command.Group>
              )}

              {/* Live Conflict Hits */}
              {conflictHits.length > 0 && (
                <Command.Group
                  heading="Conflicts, Campaigns & Battles"
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:smallcaps [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-ink-faint"
                >
                  {conflictHits.map((c) => (
                    <Command.Item
                      key={c.id}
                      value={`conflict-${c.id}`}
                      onSelect={() => {
                        wb().setScopedConflict(
                          { id: c.id, slug: c.slug, name: c.name },
                          [c.start_year, c.end_year]
                        );
                        wb().selectConflict(c.id);
                        if (c.lon != null && c.lat != null) {
                          wb().flyTo(c.lon, c.lat, c.granularity === 'war' ? 4.2 : 6.8);
                        }
                        toast.message(`Scoped to ${c.name}`, {
                          action: {
                            label: 'Show all',
                            onClick: () => wb().clearScopedConflict(),
                          },
                        });
                        close();
                      }}
                      className={itemClass}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: typeColor(c.primary_type, uiTheme) }}
                          />
                          <span className="font-medium truncate">{c.name}</span>
                        </div>
                        <div className="mt-0.5 pl-4.5 flex items-center gap-1.5 text-[10.5px] text-ink-muted font-num">
                          <span className="text-brass">
                            {formatYearRange(c.start_year, c.end_year)}
                          </span>
                          <span>·</span>
                          <span className="capitalize font-sans">{humanize(c.granularity)}</span>
                          <span>·</span>
                          <span className="truncate font-sans">{c.region}</span>
                        </div>
                      </div>
                      {c.casualties_best ? (
                        <span className="font-num text-[11px] font-semibold text-casualty shrink-0">
                          {formatNumber(c.casualties_best)}
                        </span>
                      ) : null}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {/* Live Polity Hits */}
              {polityHits.length > 0 && (
                <Command.Group
                  heading="Empires, Kingdoms & Polities"
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:smallcaps [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-ink-faint"
                >
                  {polityHits.map((p) => (
                    <Command.Item
                      key={p.id}
                      value={`polity-${p.id}`}
                      onSelect={() => {
                        if (!wb().polityIds.includes(p.slug)) {
                          wb().toggleArrayFilter('polityIds', p.slug);
                        }
                        toast.success(`Filtered by polity: ${p.name}`);
                        close();
                      }}
                      className={itemClass}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Flag className="w-3.5 h-3.5 text-brass shrink-0" />
                        <span className="truncate">{p.name}</span>
                      </span>
                      <span className="font-num text-[11px] text-ink-faint shrink-0">
                        {p.conflict_count} conflicts
                      </span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {/* Featured Landmark Dossiers (shown when query empty or matching) */}
              {debounced.length < 2 && filteredFeatured.length > 0 && (
                <Command.Group
                  heading="Featured Landmark Dossiers"
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:smallcaps [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-ink-faint"
                >
                  {filteredFeatured.map((d) => (
                    <Command.Item
                      key={d.slug}
                      value={`featured-${d.slug}`}
                      onSelect={() => {
                        wb().selectConflict(d.slug);
                        close();
                      }}
                      className={itemClass}
                    >
                      <span className="flex items-center gap-2">
                        <Sparkles className="w-3.5 h-3.5 text-brass shrink-0" />
                        <span className="font-medium">{d.label}</span>
                      </span>
                      <span className="font-num text-[11px] text-ink-faint">{d.years}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {/* Historical Era Quick-Jumps */}
              {filteredEras.length > 0 && (
                <Command.Group
                  heading="Jump to Historical Era"
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:smallcaps [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-ink-faint"
                >
                  {filteredEras.map((e) => (
                    <Command.Item
                      key={e.id}
                      value={`era-${e.id}`}
                      onSelect={() => {
                        wb().setPlaying(false);
                        wb().setTimeRange(e.start, e.end);
                        close();
                      }}
                      className={itemClass}
                    >
                      <span className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-brass shrink-0" />
                        <span>{e.label}</span>
                      </span>
                      <span className="font-num text-[11px] text-ink-faint">
                        {formatYearRange(e.start, e.end)}
                      </span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {/* Workbench Commands */}
              {actions.length > 0 && (
                <Command.Group
                  heading="Workbench Commands"
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:smallcaps [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-ink-faint"
                >
                  {actions.map((a) => {
                    const Icon = a.icon;
                    return (
                      <Command.Item
                        key={a.id}
                        value={`cmd-${a.id}`}
                        onSelect={() => {
                          a.run();
                          close();
                        }}
                        className={itemClass}
                      >
                        <span className="flex items-center gap-2">
                          <Icon className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                          <span>{a.label}</span>
                        </span>
                        {a.kbd && <Kbd>{a.kbd}</Kbd>}
                      </Command.Item>
                    );
                  })}
                </Command.Group>
              )}
            </Command.List>
          </Command>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
};

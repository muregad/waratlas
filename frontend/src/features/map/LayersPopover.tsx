import React from 'react';
import { Compass, Flame, Layers, Map as MapIcon, Route, Shield } from 'lucide-react';
import { Button, Popover, Slider } from '../../components/ui';
import { useWB, wb, type BasemapTheme } from '../../store/useWorkbenchStore';

interface LayersPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const BASEMAPS: { id: BasemapTheme; label: string; desc: string; swatchClass: string }[] = [
  {
    id: 'atlas',
    label: 'Atlas',
    desc: 'Sepia parchment / ink',
    swatchClass: 'bg-gradient-to-br from-[#dfd5c0] via-[#b8a580] to-[#1a2330]',
  },
  {
    id: 'terrain',
    label: 'Relief',
    desc: 'Physical topography',
    swatchClass: 'bg-gradient-to-br from-[#cad9de] via-[#a3b899] to-[#7a6b52]',
  },
  {
    id: 'plain',
    label: 'Minimal',
    desc: 'Muted monochrome',
    swatchClass: 'bg-gradient-to-br from-[#e9e4da] via-[#9498a0] to-[#121821]',
  },
];

export const LayersPopover: React.FC<LayersPopoverProps> = ({ open, onOpenChange }) => {
  const {
    basemapTheme,
    showPoints,
    showHeatmap,
    showHistoricalBorders,
    showTheaters,
    showBattlePaths,
    borderOpacity,
  } = useWB((s) => ({
    basemapTheme: s.basemapTheme,
    showPoints: s.showPoints,
    showHeatmap: s.showHeatmap,
    showHistoricalBorders: s.showHistoricalBorders,
    showTheaters: s.showTheaters,
    showBattlePaths: s.showBattlePaths,
    borderOpacity: s.borderOpacity,
  }));

  const toggles = [
    { key: 'showPoints' as const, label: 'Conflict Markers', checked: showPoints, icon: MapIcon },
    { key: 'showHeatmap' as const, label: 'Fatality Density Heatmap', checked: showHeatmap, icon: Flame },
    {
      key: 'showHistoricalBorders' as const,
      label: 'Historical Political Borders',
      checked: showHistoricalBorders,
      icon: Compass,
    },
    { key: 'showTheaters' as const, label: 'War Theater Polygons', checked: showTheaters, icon: Shield },
    { key: 'showBattlePaths' as const, label: 'Campaign Battle Arcs', checked: showBattlePaths, icon: Route },
  ];

  return (
    <Popover
      open={open}
      onOpenChange={onOpenChange}
      align="end"
      side="left"
      className="w-72"
      trigger={
        <Button
          variant="subtle"
          size="sm"
          icon={Layers}
          active={open}
          title="Cartographic layers & basemap (L)"
        >
          Layers
        </Button>
      }
    >
      <div className="space-y-3.5">
        <div>
          <div className="text-[10px] smallcaps font-semibold text-ink-faint mb-2">
            Cartographic Basemap
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {BASEMAPS.map((b) => {
              const active = basemapTheme === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => wb().setLayerField('basemapTheme', b.id)}
                  className={`p-1.5 rounded-lg border text-left transition-colors ${
                    active
                      ? 'bg-accent-soft border-accent/60 text-ink'
                      : 'bg-surface-2 border-line hover:border-line-strong text-ink-muted'
                  }`}
                >
                  <div className={`w-full h-7 rounded mb-1 border border-line/60 ${b.swatchClass}`} />
                  <div className="text-[11px] font-semibold leading-tight">{b.label}</div>
                  <div className="text-[9px] text-ink-faint truncate">{b.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-line pt-3 space-y-1.5">
          <div className="text-[10px] smallcaps font-semibold text-ink-faint mb-1">
            Thematic Overlays
          </div>
          {toggles.map(({ key, label, checked, icon: Icon }) => (
            <label
              key={key}
              className="flex items-center justify-between gap-2 py-1 px-1.5 rounded-md hover:bg-surface-3/60 cursor-pointer"
            >
              <span className="flex items-center gap-2 text-ink">
                <Icon className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                <span>{label}</span>
              </span>
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => wb().setLayerField(key, e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-[var(--wa-accent)] cursor-pointer"
              />
            </label>
          ))}
        </div>

        {showHistoricalBorders && (
          <div className="border-t border-line pt-2.5">
            <div className="flex items-center justify-between text-[11px] text-ink-muted mb-1">
              <span>Historical Border Opacity</span>
              <span className="font-num text-ink">{Math.round(borderOpacity * 100)}%</span>
            </div>
            <Slider
              ariaLabel="Historical border opacity"
              value={borderOpacity}
              min={0.08}
              max={0.85}
              step={0.04}
              tone="brass"
              onChange={(v) => wb().setLayerField('borderOpacity', v)}
            />
          </div>
        )}
      </div>
    </Popover>
  );
};

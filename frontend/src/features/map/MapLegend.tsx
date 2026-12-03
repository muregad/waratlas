import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Compass } from 'lucide-react';
import { CONFLICT_TYPES, typeColor } from '../../theme/palette';
import { useWB, wb } from '../../store/useWorkbenchStore';
import { formatYear } from '../../utils/format';

interface MapLegendProps {
  targetBorderYear: number;
  hoveredPolity: string | null;
  hasBorders: boolean;
}

export const MapLegend: React.FC<MapLegendProps> = ({
  targetBorderYear,
  hoveredPolity,
  hasBorders,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const { uiTheme, activeTypes, showPoints, showHistoricalBorders } = useWB((s) => ({
    uiTheme: s.uiTheme,
    activeTypes: s.conflictTypes,
    showPoints: s.showPoints,
    showHistoricalBorders: s.showHistoricalBorders,
  }));

  return (
    <div className="absolute bottom-8 right-3 z-20 max-w-[252px] rounded-xl bg-surface/92 paper backdrop-blur-md border border-line shadow-float text-[11px] select-none overflow-hidden">
      {/* Header / Historical Borders Readout */}
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-surface-3/50 transition-colors text-left"
        aria-expanded={!collapsed}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <Compass className="w-3.5 h-3.5 text-brass shrink-0" />
          {showHistoricalBorders && hasBorders ? (
            <span className="truncate">
              <span className="text-ink-muted">Borders:</span>{' '}
              <span className="font-num font-semibold text-ink">
                {formatYear(targetBorderYear)}
              </span>
              {hoveredPolity && (
                <span className="text-accent font-medium"> · {hoveredPolity}</span>
              )}
            </span>
          ) : (
            <span className="smallcaps font-semibold text-ink-muted">Atlas Legend</span>
          )}
        </span>
        {collapsed ? (
          <ChevronUp className="w-3.5 h-3.5 text-ink-faint shrink-0" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-ink-faint shrink-0" />
        )}
      </button>

      {!collapsed && showPoints && (
        <div className="px-3 pb-2.5 pt-1.5 border-t border-line space-y-2.5">
          {/* Interactive typology swatches */}
          <div>
            <div className="flex items-center justify-between text-[9.5px] smallcaps font-semibold text-ink-faint mb-1">
              <span>Conflict Typology</span>
              {activeTypes.length > 0 && (
                <button
                  type="button"
                  onClick={() => wb().setFilterField('conflictTypes', [])}
                  className="text-accent hover:underline normal-case tracking-normal"
                >
                  All
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1">
              {Object.entries(CONFLICT_TYPES).map(([key, def]) => {
                const isSelected = activeTypes.includes(key);
                const dimmed = activeTypes.length > 0 && !isSelected;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => wb().toggleArrayFilter('conflictTypes', key)}
                    title={`Toggle ${def.label} filter`}
                    className={`flex items-center gap-1.5 text-left rounded px-1 py-0.5 transition-opacity hover:bg-surface-3/70 ${
                      dimmed ? 'opacity-40' : 'opacity-100'
                    } ${isSelected ? 'font-semibold text-ink bg-surface-3/80' : 'text-ink-muted'}`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-canvas"
                      style={{ backgroundColor: typeColor(key, uiTheme) }}
                    />
                    <span className="truncate text-[10.5px]">{def.label.split(' / ')[0]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Proportional scale key */}
          <div className="pt-2 border-t border-line/70 flex items-center justify-between gap-2">
            <span className="text-[9.5px] smallcaps font-semibold text-ink-faint">
              Est. Fatalities
            </span>
            <div className="flex items-center gap-2.5 font-num text-[10px] text-ink-muted">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-ink-muted/70 inline-block" />
                &lt;1k
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded-full bg-ink-muted/70 inline-block" />
                50k
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-4 h-4 rounded-full bg-ink-muted/70 inline-block" />
                1M+
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

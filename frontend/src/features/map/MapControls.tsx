import React from 'react';
import {
  Compass,
  Flame,
  Focus,
  Globe,
  Minus,
  Pentagon,
  Plus,
} from 'lucide-react';
import { Button, IconButton } from '../../components/ui';
import { useWB, wb } from '../../store/useWorkbenchStore';
import { LayersPopover } from './LayersPopover';

interface MapControlsProps {
  onZoom: (delta: number) => void;
  onResetCamera: () => void;
  layersOpen: boolean;
  onLayersOpenChange: (open: boolean) => void;
}

export const MapControls: React.FC<MapControlsProps> = ({
  onZoom,
  onResetCamera,
  layersOpen,
  onLayersOpenChange,
}) => {
  const { globeProjection, showHeatmap, isDrawingPolygon, hasDrawnPolygon } = useWB((s) => ({
    globeProjection: s.globeProjection,
    showHeatmap: s.showHeatmap,
    isDrawingPolygon: s.isDrawingPolygon,
    hasDrawnPolygon: Boolean(s.drawnPolygon),
  }));

  return (
    <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2 pointer-events-none">
      {/* Top quick-action bar */}
      <div className="pointer-events-auto flex items-center gap-1.5 p-1 rounded-xl bg-surface/92 paper backdrop-blur-md border border-line shadow-float">
        <Button
          variant="ghost"
          size="xs"
          icon={Globe}
          active={globeProjection}
          onClick={() => wb().setLayerField('globeProjection', !globeProjection)}
          title="Toggle 3D Globe / Flat Mercator"
        >
          {globeProjection ? 'Globe' : 'Flat'}
        </Button>

        <Button
          variant="ghost"
          size="xs"
          icon={Flame}
          active={showHeatmap}
          onClick={() => wb().setLayerField('showHeatmap', !showHeatmap)}
          title="Toggle fatality density heatmap"
        >
          Heatmap
        </Button>

        <Button
          variant={isDrawingPolygon || hasDrawnPolygon ? 'spatial' : 'ghost'}
          size="xs"
          icon={Pentagon}
          active={isDrawingPolygon || hasDrawnPolygon}
          onClick={() => wb().setDrawingPolygon(!isDrawingPolygon)}
          title="Draw custom polygon region filter (D)"
        >
          Region
        </Button>

        <LayersPopover open={layersOpen} onOpenChange={onLayersOpenChange} />
      </div>

      {/* Camera stack */}
      <div className="pointer-events-auto flex flex-col rounded-xl bg-surface/92 paper backdrop-blur-md border border-line shadow-float overflow-hidden">
        <IconButton
          label="Zoom in"
          tipSide="left"
          size="sm"
          className="rounded-none border-0 border-b border-line"
          onClick={() => onZoom(1)}
        >
          <Plus className="w-3.5 h-3.5" />
        </IconButton>
        <IconButton
          label="Zoom out"
          tipSide="left"
          size="sm"
          className="rounded-none border-0 border-b border-line"
          onClick={() => onZoom(-1)}
        >
          <Minus className="w-3.5 h-3.5" />
        </IconButton>
        <IconButton
          label="Fit camera to matched conflicts"
          tipSide="left"
          size="sm"
          className="rounded-none border-0 border-b border-line"
          onClick={() => wb().fitResults()}
        >
          <Focus className="w-3.5 h-3.5" />
        </IconButton>
        <IconButton
          label="Reset global view & bearing"
          tipSide="left"
          size="sm"
          className="rounded-none border-0"
          onClick={onResetCamera}
        >
          <Compass className="w-3.5 h-3.5" />
        </IconButton>
      </div>
    </div>
  );
};

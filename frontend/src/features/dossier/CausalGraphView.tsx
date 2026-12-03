import React, { useEffect, useRef } from 'react';
import cytoscape from 'cytoscape';
import { Focus, GitBranch } from 'lucide-react';
import { Button, EmptyState } from '../../components/ui';
import { typeColor } from '../../theme/palette';
import { useThemeTokens } from '../../theme/useThemeTokens';
import type { CausalGraphResponse } from '../../types/conflict';
import { formatYear } from '../../utils/format';

interface CausalGraphViewProps {
  graph: CausalGraphResponse;
  onSelectNode: (conflictId: string) => void;
}

export const CausalGraphView: React.FC<CausalGraphViewProps> = ({ graph, onSelectNode }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<cytoscape.Core | null>(null);
  const tokens = useThemeTokens();

  useEffect(() => {
    if (!ref.current || graph.nodes.length === 0) return;

    const sortedNodes = [...graph.nodes].sort((a, b) => a.start_year - b.start_year);
    const elements: cytoscape.ElementDefinition[] = [
      ...sortedNodes.map((n) => ({
        data: {
          id: n.id,
          label: `${n.name}\n${formatYear(n.start_year)}`,
          color: n.is_center ? tokens.accent : typeColor(n.primary_type, tokens.theme),
          isCenter: n.is_center ? 1 : 0,
        },
      })),
      ...graph.edges.map((e, i) => ({
        data: {
          id: `e-${i}`,
          source: e.source,
          target: e.target,
          label: e.relation_type.replace(/_/g, ' '),
          relType: e.relation_type,
        },
      })),
    ];

    const cy = cytoscape({
      container: ref.current,
      elements,
      style: [
        {
          selector: 'node',
          style: {
            'background-color': 'data(color)',
            label: 'data(label)',
            color: tokens.ink,
            'font-family': 'Inter, system-ui, sans-serif',
            'font-size': '10px',
            'text-wrap': 'wrap',
            'text-max-width': '116px',
            'text-valign': 'bottom',
            'text-margin-y': 6,
            width: 'mapData(isCenter, 0, 1, 22, 36)',
            height: 'mapData(isCenter, 0, 1, 22, 36)',
            'border-width': 'mapData(isCenter, 0, 1, 1.5, 3)',
            'border-color': tokens.ink,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 1.8,
            'line-color': tokens.lineStrong,
            'target-arrow-color': tokens.brass,
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            label: 'data(label)',
            'font-size': '9px',
            color: tokens.inkMuted,
            'text-background-color': tokens.surface2,
            'text-background-opacity': 0.92,
            'text-background-padding': '2px',
          },
        },
        {
          selector: 'edge[relType = "triggered"]',
          style: {
            'line-color': tokens.accent,
            'target-arrow-color': tokens.accent,
            width: 2.3,
          },
        },
      ],
      layout: {
        name: 'breadthfirst',
        directed: true,
        padding: 28,
        spacingFactor: 1.4,
      },
    });

    cy.on('tap', 'node', (evt) => {
      const id = evt.target.id();
      if (id && id !== graph.center_id) onSelectNode(id);
    });

    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [graph, onSelectNode, tokens]);

  if (graph.nodes.length <= 1 && graph.edges.length === 0) {
    return (
      <EmptyState
        icon={GitBranch}
        title="No Causal Graph Edges Recorded"
        description="No Preceded By, Triggered, or Escalated edges are currently catalogued for this conflict."
        compact
      />
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-accent inline-block" />
            <span>Triggered</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-line-strong inline-block" />
            <span>Preceded / Structural</span>
          </span>
        </div>
        <Button
          variant="ghost"
          size="xs"
          icon={Focus}
          onClick={() => cyRef.current?.fit(undefined, 28)}
        >
          Fit Graph
        </Button>
      </div>

      <div
        ref={ref}
        className="w-full h-80 rounded-xl bg-surface-2 border border-line shadow-card"
      />
      <p className="text-[10.5px] text-ink-faint">
        {graph.nodes.length} linked nodes · {graph.edges.length} directed edges · Click any node to
        open its dossier.
      </p>
    </div>
  );
};

export default CausalGraphView;

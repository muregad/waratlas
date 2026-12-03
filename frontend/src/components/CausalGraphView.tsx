import React, { useEffect, useRef } from 'react';
import cytoscape from 'cytoscape';
import type { CausalGraphResponse } from '../types/conflict';
import { CONFLICT_TYPE_COLORS, formatYear } from '../utils/format';

interface CausalGraphViewProps {
  graph: CausalGraphResponse;
  onSelectNode: (conflictId: string) => void;
}

export const CausalGraphView: React.FC<CausalGraphViewProps> = ({ graph, onSelectNode }) => {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!ref.current) return;

    const elements: cytoscape.ElementDefinition[] = [
      ...graph.nodes.map((n) => ({
        data: {
          id: n.id,
          label: `${n.name}\n(${formatYear(n.start_year)})`,
          color: n.is_center
            ? '#F59E0B'
            : CONFLICT_TYPE_COLORS[n.primary_type]?.hex || '#64748B',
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
            color: '#e2e8f0',
            'font-size': '10px',
            'text-wrap': 'wrap',
            'text-max-width': '110px',
            'text-valign': 'bottom',
            'text-margin-y': 6,
            width: 'mapData(isCenter, 0, 1, 24, 38)',
            height: 'mapData(isCenter, 0, 1, 24, 38)',
            'border-width': 'mapData(isCenter, 0, 1, 1.5, 3)',
            'border-color': '#ffffff',
          },
        },
        {
          selector: 'edge',
          style: {
            width: 2,
            'line-color': '#475569',
            'target-arrow-color': '#f59e0b',
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            label: 'data(label)',
            'font-size': '9px',
            color: '#94a3b8',
            'text-background-color': '#0f172a',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
          },
        },
        {
          selector: 'edge[relType = "triggered"]',
          style: {
            'line-color': '#f59e0b',
            'target-arrow-color': '#f59e0b',
          },
        },
      ],
      layout: {
        name: 'breadthfirst',
        directed: true,
        padding: 28,
        spacingFactor: 1.45,
      },
    });

    cy.on('tap', 'node', (evt) => {
      const id = evt.target.id();
      if (id && id !== graph.center_id) {
        onSelectNode(id);
      }
    });

    return () => {
      cy.destroy();
    };
  }, [graph, onSelectNode]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>
          {graph.nodes.length} linked conflicts • {graph.edges.length} causal/structural edges
        </span>
        <span className="text-amber-400/90">Click any node to navigate</span>
      </div>
      <div
        ref={ref}
        className="w-full h-72 rounded-xl bg-slate-900/90 border border-slate-800"
      />
    </div>
  );
};

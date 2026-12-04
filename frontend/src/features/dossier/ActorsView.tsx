import React from 'react';
import { Filter, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, EmptyState } from '../../components/ui';
import type { BelligerentInfo, CommanderInfo } from '../../types/conflict';
import { wb } from '../../store/useWorkbenchStore';
import { humanize } from '../../utils/format';

interface ActorsViewProps {
  belligerents: BelligerentInfo[];
  commanders: CommanderInfo[];
}

export const ActorsView: React.FC<ActorsViewProps> = ({ belligerents, commanders }) => {
  if (belligerents.length === 0 && commanders.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="No Structured Belligerents Recorded"
        description="Participant polities and commanders have not yet been linked to this record."
        compact
      />
    );
  }

  const sideA = belligerents.filter((b) => b.side === 'side_a');
  const sideB = belligerents.filter((b) => b.side === 'side_b');
  const others = belligerents.filter((b) => b.side !== 'side_a' && b.side !== 'side_b');

  const commandersForSide = (side: string) => commanders.filter((c) => c.side === side);
  const ungroupedCommanders = commanders.filter(
    (c) => c.side !== 'side_a' && c.side !== 'side_b'
  );

  const filterByPolity = (slug: string, name: string) => {
    wb().toggleArrayFilter('polityIds', slug);
    toast.message(`Polity filter toggled: ${name}`);
  };

  const renderColumn = (title: string, items: BelligerentInfo[], cmds: CommanderInfo[]) => (
    <div className="rounded-xl bg-surface-2 border border-line p-3 space-y-2 shadow-card">
      <div className="flex items-center justify-between border-b border-line pb-1.5">
        <span className="text-[10.5px] smallcaps font-semibold text-brass">{title}</span>
        <span className="font-num text-[10px] text-ink-faint">{items.length}</span>
      </div>

      {items.length === 0 ? (
        <div className="text-[11px] text-ink-faint italic py-2">Unspecified</div>
      ) : (
        <div className="space-y-1.5">
          {items.map((b) => (
            <div
              key={`${b.polity_id}-${b.side}`}
              className="p-2 rounded-lg bg-surface/80 border border-line/70 space-y-1"
            >
              <div className="flex items-start justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => filterByPolity(b.polity_slug, b.polity_name)}
                  title="Filter entire atlas by this polity"
                  className="group inline-flex items-center gap-1 font-medium text-ink hover:text-accent text-left leading-snug"
                >
                  <span>{b.polity_name}</span>
                  <Filter className="w-2.5 h-2.5 opacity-0 group-hover:opacity-100 text-accent transition-opacity shrink-0" />
                </button>
                {b.side_outcome && b.side_outcome !== 'unknown' && (
                  <Badge
                    tone={
                      b.side_outcome === 'victory'
                        ? 'certainty'
                        : b.side_outcome === 'defeat'
                        ? 'casualty'
                        : 'neutral'
                    }
                  >
                    {humanize(b.side_outcome)}
                  </Badge>
                )}
              </div>
              <div className="text-[10px] text-ink-faint capitalize">
                {humanize(b.role)}
                {b.joined_year ? ` · ${b.joined_year}–${b.left_year || ''}` : ''}
              </div>
            </div>
          ))}
        </div>
      )}

      {cmds.length > 0 && (
        <div className="pt-2 border-t border-line/70 space-y-1">
          <div className="text-[9.5px] smallcaps font-semibold text-ink-faint">Commanders</div>
          {cmds.map((c) => (
            <div key={c.person_id} className="text-[11px] flex items-baseline justify-between gap-2">
              <span className="font-medium text-ink">{c.name}</span>
              {c.polity_name && (
                <span className="text-[10px] text-ink-faint truncate">{c.polity_name}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-3.5">
      {/* Side-by-side Versus Grid */}
      {(sideA.length > 0 || sideB.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {renderColumn('Side A · Coalition', sideA, commandersForSide('side_a'))}
          {renderColumn('Side B · Opposing', sideB, commandersForSide('side_b'))}
        </div>
      )}

      {/* Unaligned Participants, Third Parties & Mediators */}
      {others.length > 0 && (
        <div className="rounded-xl bg-surface-2 border border-line p-3 space-y-1.5 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] smallcaps font-semibold text-ink-faint">
              {sideA.length === 0 && sideB.length === 0
                ? 'Documented Belligerents & Participants'
                : 'Additional Co-Belligerents, Faction C & Mediators'}
            </span>
            <span className="font-num text-[10px] text-ink-faint">{others.length}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {others.map((b) => (
              <button
                key={`${b.polity_id}-${b.side}`}
                type="button"
                onClick={() => filterByPolity(b.polity_slug, b.polity_name)}
                className="p-2 rounded-lg bg-surface border border-line/70 hover:border-accent/45 text-left"
              >
                <div className="font-medium text-ink truncate">{b.polity_name}</div>
                <div className="text-[10px] text-ink-faint capitalize">
                  {humanize(b.side)} · {humanize(b.role)}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {ungroupedCommanders.length > 0 && (
        <div className="rounded-xl bg-surface-2 border border-line p-3 space-y-1.5 shadow-card">
          <div className="text-[10.5px] smallcaps font-semibold text-ink-faint">
            Additional Commanders & Leaders
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {ungroupedCommanders.map((c) => (
              <div key={c.person_id} className="p-2 rounded-lg bg-surface border border-line/70">
                <div className="font-medium text-ink">{c.name}</div>
                <div className="text-[10px] text-ink-faint">
                  {c.polity_name || humanize(c.role)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

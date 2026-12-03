import React from 'react';
import { Keyboard } from 'lucide-react';
import { Dialog, Kbd } from '../../components/ui';
import { useWB, wb } from '../../store/useWorkbenchStore';

const SHORTCUTS = [
  { keys: ['⌘K', '/'], desc: 'Open search & command palette' },
  { keys: ['Space'], desc: 'Play / pause timeline chronicle' },
  { keys: ['F'], desc: 'Toggle research filter panel' },
  { keys: ['L'], desc: 'Toggle cartographic layers popover' },
  { keys: ['I'], desc: 'Toggle matched conflict index' },
  { keys: ['A'], desc: 'Toggle corpus & spatial analytics' },
  { keys: ['D'], desc: 'Start / cancel custom spatial polygon' },
  { keys: ['[', ']'], desc: 'Step previous / next engagement in dossier' },
  { keys: ['←', '→'], desc: 'Nudge focused timeline handle (±1y, Shift ±10y)' },
  { keys: ['T'], desc: 'Toggle Parchment (Light) / Night Ink (Dark) theme' },
  { keys: ['Esc'], desc: 'Close dialog or pop previous panel in stack' },
  { keys: ['?'], desc: 'Show this keyboard reference' },
];

export const ShortcutsDialog: React.FC = () => {
  const open = useWB((s) => s.shortcutsOpen);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => wb().setShortcutsOpen(o)}
      title="Keyboard Navigation & Shortcuts"
      subtitle="Rapid research controls across the WarAtlas workbench"
      icon={<Keyboard className="w-5 h-5" />}
      maxWidthClass="max-w-lg"
    >
      <div className="divide-y divide-line/80">
        {SHORTCUTS.map((s) => (
          <div key={s.desc} className="py-2 flex items-center justify-between gap-4 text-xs">
            <span className="text-ink">{s.desc}</span>
            <span className="flex items-center gap-1 shrink-0">
              {s.keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </span>
          </div>
        ))}
      </div>
    </Dialog>
  );
};

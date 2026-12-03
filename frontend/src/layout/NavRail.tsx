import React from 'react';
import {
  BarChart3,
  Download,
  HelpCircle,
  List,
  Moon,
  Scale,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { IconButton } from '../components/ui';
import { countActiveFilters, useFilterState, useWB, wb } from '../store/useWorkbenchStore';

export const NavRail: React.FC = () => {
  const filters = useFilterState();
  const activeFilterCount = countActiveFilters(filters);

  const { filtersOpen, rightTopKind, compareCount, uiTheme } = useWB((s) => ({
    filtersOpen: s.filtersOpen,
    rightTopKind: s.rightStack[s.rightStack.length - 1]?.kind ?? null,
    compareCount: s.compareIds.length,
    uiTheme: s.uiTheme,
  }));

  return (
    <nav
      aria-label="Workbench navigation"
      className="w-[52px] shrink-0 h-full bg-surface paper border-r border-line py-2.5 flex flex-col items-center justify-between z-25 select-none"
    >
      <div className="flex flex-col items-center gap-1.5">
        <IconButton
          label={filtersOpen ? 'Hide research filters' : 'Show research filters'}
          kbd="F"
          tipSide="right"
          size="md"
          active={filtersOpen}
          badge={activeFilterCount > 0 ? activeFilterCount : null}
          onClick={() => wb().setFiltersOpen(!filtersOpen)}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </IconButton>

        <IconButton
          label="Matched conflict index"
          kbd="I"
          tipSide="right"
          size="md"
          active={rightTopKind === 'index'}
          onClick={() => wb().toggleRight('index')}
        >
          <List className="w-4 h-4" />
        </IconButton>

        <IconButton
          label="Corpus & viewport analytics"
          kbd="A"
          tipSide="right"
          size="md"
          active={rightTopKind === 'analytics'}
          onClick={() => wb().toggleRight('analytics')}
        >
          <BarChart3 className="w-4 h-4" />
        </IconButton>

        <div className="w-6 h-px bg-line my-1" />

        <IconButton
          label="Side-by-side comparison"
          tipSide="right"
          size="md"
          active={compareCount > 0}
          badge={compareCount > 0 ? compareCount : null}
          onClick={() => wb().setCompareOpen(true)}
        >
          <Scale className="w-4 h-4" />
        </IconButton>

        <IconButton
          label="Export filtered dataset"
          tipSide="right"
          size="md"
          onClick={() => wb().setExportOpen(true)}
        >
          <Download className="w-4 h-4" />
        </IconButton>
      </div>

      <div className="flex flex-col items-center gap-1.5">
        <IconButton
          label={uiTheme === 'dark' ? 'Switch to Parchment (Light)' : 'Switch to Night Ink (Dark)'}
          kbd="T"
          tipSide="right"
          size="md"
          onClick={() => wb().toggleUiTheme()}
        >
          {uiTheme === 'dark' ? (
            <Sun className="w-4 h-4 text-brass" />
          ) : (
            <Moon className="w-4 h-4 text-spatial" />
          )}
        </IconButton>

        <IconButton
          label="Keyboard shortcuts"
          kbd="?"
          tipSide="right"
          size="md"
          onClick={() => wb().setShortcutsOpen(true)}
        >
          <HelpCircle className="w-4 h-4" />
        </IconButton>
      </div>
    </nav>
  );
};

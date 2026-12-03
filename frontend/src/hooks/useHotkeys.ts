import { useEffect } from 'react';
import { wb } from '../store/useWorkbenchStore';

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (target.closest('[cmdk-root]')) return true;
  return false;
}

interface HotkeyCallbacks {
  onToggleLayersPopover?: () => void;
  onStepBattle?: (delta: -1 | 1) => void;
}

export function useHotkeys({ onToggleLayersPopover, onStepBattle }: HotkeyCallbacks = {}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const s = wb();

      // Command palette: Cmd/Ctrl + K works everywhere
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        s.setPaletteOpen(!s.paletteOpen);
        return;
      }

      // Escape: close active drawing, dialog, or pop top right-panel view
      if (e.key === 'Escape') {
        if (s.isDrawingPolygon) {
          e.preventDefault();
          s.setDrawingPolygon(false);
          return;
        }
        if (s.paletteOpen || s.compareOpen || s.exportOpen || s.shortcutsOpen) {
          // Radix Dialog handles its own Escape
          return;
        }
        if (s.rightStack.length > 0) {
          e.preventDefault();
          s.popRight();
        }
        return;
      }

      if (isEditableTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      // Polygon drawing shortcuts
      if (s.isDrawingPolygon) {
        if (e.key === 'Enter' && s.draftPolygonPoints.length >= 3) {
          e.preventDefault();
          s.finishDraftPolygon();
          return;
        }
        if (e.key === 'Backspace' && s.draftPolygonPoints.length > 0) {
          e.preventDefault();
          s.undoDraftPoint();
          return;
        }
      }

      switch (e.key) {
        case '/':
          e.preventDefault();
          s.setPaletteOpen(true);
          break;
        case ' ':
          // Don't hijack Space when a button/slider is focused so normal activation works
          if (e.target instanceof HTMLElement && e.target.closest('button, [role="slider"], a')) {
            return;
          }
          e.preventDefault();
          s.setPlaying(!s.isPlaying);
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          s.setFiltersOpen(!s.filtersOpen);
          break;
        case 'l':
        case 'L':
          e.preventDefault();
          onToggleLayersPopover?.();
          break;
        case 'i':
        case 'I':
          e.preventDefault();
          s.toggleRight('index');
          break;
        case 'a':
        case 'A':
          e.preventDefault();
          s.toggleRight('analytics');
          break;
        case 'd':
        case 'D':
          e.preventDefault();
          s.setDrawingPolygon(!s.isDrawingPolygon);
          break;
        case 't':
        case 'T':
          e.preventDefault();
          s.toggleUiTheme();
          break;
        case '[':
          if (s.selectedConflictId && onStepBattle) {
            e.preventDefault();
            onStepBattle(-1);
          }
          break;
        case ']':
          if (s.selectedConflictId && onStepBattle) {
            e.preventDefault();
            onStepBattle(1);
          }
          break;
        case '?':
          e.preventDefault();
          s.setShortcutsOpen(!s.shortcutsOpen);
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onToggleLayersPopover, onStepBattle]);
}

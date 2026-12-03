import { describe, expect, it } from 'vitest';
import { countActiveFilters, DEFAULT_FILTERS, useWorkbenchStore } from '../store/useWorkbenchStore';

describe('workbenchStore & filter helpers', () => {
  it('counts active filters accurately', () => {
    expect(countActiveFilters(DEFAULT_FILTERS)).toBe(0);
    expect(
      countActiveFilters({
        ...DEFAULT_FILTERS,
        conflictTypes: ['interstate', 'civil'],
        minCertainty: 0.5,
        q: 'rome',
      })
    ).toBe(4);
  });

  it('maintains right-panel back-stack when navigating Index -> Dossier -> Back', () => {
    const st = useWorkbenchStore.getState();
    st.closeRight();
    expect(useWorkbenchStore.getState().rightStack).toEqual([]);

    st.toggleRight('index');
    expect(useWorkbenchStore.getState().rightStack).toEqual([{ kind: 'index' }]);
    expect(useWorkbenchStore.getState().selectedConflictId).toBeNull();

    st.selectConflict('second-punic-war');
    expect(useWorkbenchStore.getState().rightStack).toEqual([
      { kind: 'index' },
      { kind: 'dossier', id: 'second-punic-war' },
    ]);
    expect(useWorkbenchStore.getState().selectedConflictId).toBe('second-punic-war');

    st.selectConflict('battle-of-cannae');
    expect(useWorkbenchStore.getState().rightStack).toHaveLength(3);
    expect(useWorkbenchStore.getState().selectedConflictId).toBe('battle-of-cannae');

    st.popRight();
    expect(useWorkbenchStore.getState().selectedConflictId).toBe('second-punic-war');

    st.popRight();
    expect(useWorkbenchStore.getState().rightStack).toEqual([{ kind: 'index' }]);
    expect(useWorkbenchStore.getState().selectedConflictId).toBeNull();
  });
});

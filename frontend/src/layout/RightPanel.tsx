import React, { Suspense } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Skeleton } from '../components/ui';
import { DossierPanel } from '../features/dossier/DossierPanel';
import { IndexPanel } from '../features/index/IndexPanel';
import type {
  AnalyticsSummaryResponse,
  ConflictDossier,
  ConflictMapItem,
} from '../types/conflict';
import { useWB } from '../store/useWorkbenchStore';

const LazyAnalyticsPanel = React.lazy(() => import('../features/analytics/AnalyticsPanel'));

interface RightPanelProps {
  conflicts: ConflictMapItem[];
  totalMatched: number;
  selectedDossier?: ConflictDossier;
  dossierLoading: boolean;
  analytics?: AnalyticsSummaryResponse;
  analyticsLoading: boolean;
  onStepBattle: (delta: -1 | 1) => void;
}

export const RightPanel: React.FC<RightPanelProps> = ({
  conflicts,
  totalMatched,
  selectedDossier,
  dossierLoading,
  analytics,
  analyticsLoading,
  onStepBattle,
}) => {
  const { rightStack, dossierExpanded } = useWB((s) => ({
    rightStack: s.rightStack,
    dossierExpanded: s.dossierExpanded,
  }));

  const top = rightStack[rightStack.length - 1] ?? null;
  const hasIndexInStack = rightStack.some((v) => v.kind === 'index');
  const isWide = top?.kind === 'dossier' && dossierExpanded;

  return (
    <AnimatePresence initial={false}>
      {top && (
        <motion.aside
          key="right-panel"
          aria-label="Inspector panel"
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 18 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          style={{ width: isWide ? 'min(920px, 58vw)' : '440px' }}
          className="shrink-0 h-full bg-surface paper border-l border-line flex flex-col overflow-hidden z-20 transition-[width] duration-200"
        >
          {/* Keep IndexPanel mounted while hidden underneath a dossier so scroll offset survives Back */}
          {hasIndexInStack && (
            <div className={top.kind === 'index' ? 'h-full' : 'hidden'}>
              <IndexPanel conflicts={conflicts} totalMatched={totalMatched} />
            </div>
          )}

          {top.kind === 'dossier' && (
            <DossierPanel
              dossier={selectedDossier}
              isLoading={dossierLoading}
              onStepBattle={onStepBattle}
            />
          )}

          {top.kind === 'analytics' && (
            <Suspense
              fallback={
                <div className="p-5 space-y-3">
                  <Skeleton className="h-8 w-1/2" />
                  <Skeleton className="h-48 w-full rounded-xl" />
                </div>
              }
            >
              <LazyAnalyticsPanel analytics={analytics} isLoading={analyticsLoading} />
            </Suspense>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
};

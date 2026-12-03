export const DEFAULT_VISIBLE_LIMIT = 10;
export const VISIBLE_INCREMENT_STEP = 10;

export interface PaginationMeta {
  shownCount: number;
  totalItems: number;
  remainingCount: number;
  hasMore: boolean;
  canShowAll: boolean;
  canCollapse: boolean;
}

export function computeNextVisibleLimit(currentLimit: number, totalItems: number): number {
  if (totalItems <= 0) return DEFAULT_VISIBLE_LIMIT;
  return Math.min(currentLimit + VISIBLE_INCREMENT_STEP, totalItems);
}

export function getPaginationMeta(visibleLimit: number, totalItems: number): PaginationMeta {
  const safeTotal = Math.max(0, totalItems);
  const shownCount = Math.min(visibleLimit, safeTotal);
  const remainingCount = Math.max(0, safeTotal - shownCount);
  return {
    shownCount,
    totalItems: safeTotal,
    remainingCount,
    hasMore: remainingCount > 0,
    canShowAll: remainingCount > VISIBLE_INCREMENT_STEP,
    canCollapse: shownCount > DEFAULT_VISIBLE_LIMIT,
  };
}

interface TablePaginationFooterProps {
  visibleLimit: number;
  totalItems: number;
  onShowMore: () => void;
  onShowAll: () => void;
  onCollapse: () => void;
}

export function TablePaginationFooter({
  visibleLimit,
  totalItems,
  onShowMore,
  onShowAll,
  onCollapse,
}: TablePaginationFooterProps) {
  if (totalItems === 0) return null;

  const { shownCount, hasMore, canShowAll, canCollapse } = getPaginationMeta(
    visibleLimit,
    totalItems
  );

  return (
    <div className="px-5 py-3 border-t border-slate-800/70 bg-[#0F1318]/60 flex flex-wrap items-center justify-between gap-2.5">
      <span className="text-xs font-mono tabular-nums text-slate-400">
        Showing {shownCount.toLocaleString()} of {totalItems.toLocaleString()}
      </span>

      {(hasMore || canCollapse) && (
        <div className="flex flex-wrap items-center gap-2">
          {hasMore && (
            <button
              type="button"
              onClick={onShowMore}
              className="px-2.5 py-1 text-xs font-medium text-slate-200 bg-[#12161C] border border-slate-700 rounded hover:border-[#1DB954]/70 hover:text-[#1DB954] transition-colors whitespace-nowrap"
            >
              Show 10 More
            </button>
          )}
          {canShowAll && (
            <button
              type="button"
              onClick={onShowAll}
              className="px-2.5 py-1 text-xs font-medium text-slate-300 bg-[#12161C] border border-slate-800 rounded hover:border-slate-600 hover:text-white transition-colors whitespace-nowrap"
            >
              Show All
            </button>
          )}
          {canCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              className="px-2 py-1 text-xs font-medium text-slate-400 hover:text-slate-100 rounded transition-colors whitespace-nowrap"
            >
              Show Top 10
            </button>
          )}
        </div>
      )}
    </div>
  );
}

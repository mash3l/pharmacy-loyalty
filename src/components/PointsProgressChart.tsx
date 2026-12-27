'use client';

import type { CSSProperties } from 'react';

export type ProgressReward = {
  id: number | string;
  name_ar: string;
  points_cost: number;
  active?: boolean;
};

const STAGE_COLORS = ['#0e6b55', '#1a6b9a', '#b8860b', '#6b4c9a', '#c45c26'];

type Props = {
  points: number;
  rewards: ProgressReward[];
  compact?: boolean;
};

export default function PointsProgressChart({ points, rewards, compact }: Props) {
  const sorted = [...rewards]
    .filter((r) => r.active !== false)
    .sort((a, b) => a.points_cost - b.points_cost);

  if (sorted.length === 0) {
    return (
      <div className={`progress-chart ${compact ? 'compact' : ''}`}>
        <p className="muted">لا توجد مكافآت مفعّلة لعرض التقدّم.</p>
      </div>
    );
  }

  const max = Math.max(sorted[sorted.length - 1].points_cost, 1);
  const pct = Math.min(100, Math.max(0, (points / max) * 100));
  const next = sorted.find((r) => points < r.points_cost);
  const ready = sorted.filter((r) => points >= r.points_cost);

  return (
    <div className={`progress-chart ${compact ? 'compact' : ''}`}>
      <div className="progress-head">
        <span className="progress-balance">
          رصيدك: <strong>{points}</strong> نقطة
        </span>
        <span className="muted">حتى {max} نقطة</span>
      </div>

      <div className="progress-track" role="img" aria-label={`التقدم ${Math.round(pct)}٪ من المكافآت`}>
        <div className="progress-fill" style={{ width: `${pct}%` }} />
        {sorted.map((r, i) => {
          const left = (r.points_cost / max) * 100;
          const reached = points >= r.points_cost;
          const color = STAGE_COLORS[i % STAGE_COLORS.length];
          return (
            <div
              key={String(r.id)}
              className={`progress-mark ${reached ? 'reached' : ''}`}
              style={{ insetInlineStart: `${left}%`, '--mark': color } as CSSProperties}
              title={`${r.name_ar} — ${r.points_cost} نقطة`}
            >
              <span className="progress-dot" />
              {!compact && <span className="progress-mark-label">{r.points_cost}</span>}
            </div>
          );
        })}
      </div>

      <div className="progress-stages">
        {sorted.map((r, i) => {
          const reached = points >= r.points_cost;
          const color = STAGE_COLORS[i % STAGE_COLORS.length];
          return (
            <div
              key={String(r.id)}
              className={`progress-stage ${reached ? 'ready' : ''}`}
              style={{ '--stage': color } as CSSProperties}
            >
              <span className="progress-stage-dot" />
              <span className="progress-stage-name">{r.name_ar}</span>
              <span className="progress-stage-cost">{r.points_cost} نقطة</span>
              {reached && <span className="progress-ready-badge">جاهزة للصرف</span>}
            </div>
          );
        })}
      </div>

      <p className="progress-hint">
        {next ? (
          <>
            باقي <strong>{next.points_cost - points}</strong> نقطة على «{next.name_ar}»
          </>
        ) : ready.length > 0 ? (
          <>كل المكافآت جاهزة للصرف — أحسن اختيار اللي تناسبك.</>
        ) : null}
      </p>
    </div>
  );
}

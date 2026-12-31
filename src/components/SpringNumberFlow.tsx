import React from 'react';

export interface SpringNumberFlowProps {
  value: number;
  suffix?: string;
  prefix?: string;
  durationMs?: number;
  className?: string;
  formatFn?: (val: number) => string;
}

/**
 * 금액 즉시 표시 컴포넌트 (v161: 카운트업 롤링 애니메이션 영구 제거)
 * - 최종 합계 금액만 지연이나 롤링 없이 즉시 정적으로 표시하며 tabular-nums로 자릿수 정렬을 유지합니다.
 */
export const SpringNumberFlow: React.FC<SpringNumberFlowProps> = ({
  value,
  suffix = '',
  prefix = '',
  className = '',
  formatFn,
}) => {
  const safeTarget = Number.isFinite(value) ? Math.round(value) : 0;
  const formattedExact = formatFn
    ? formatFn(safeTarget)
    : safeTarget.toLocaleString('ko-KR');

  return (
    <span
      className={`inline-flex items-baseline font-mono tabular-nums tracking-tight ${className}`}
      style={{
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <span className="no-print-number-anim inline-block">
        {prefix}
        {formattedExact}
        {suffix}
      </span>
      <span className="only-print-number-static hidden">
        {prefix}
        {formattedExact}
        {suffix}
      </span>
    </span>
  );
};

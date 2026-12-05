import { cx } from "./cx";

export function Meter({ ratio, className }: { ratio: number | null; className?: string | undefined }) {
  const filled = Math.round(Math.min(Math.max(ratio ?? 0, 0), 1) * 100);

  return (
    <span className={cx("bar", className)} aria-hidden="true">
      <i style={{ width: `${filled}%` }}></i>
    </span>
  );
}

export default function Skeleton({
  width,
  height,
  radius = "12px",
  className = "",
}: {
  width?: string;
  height?: string;
  radius?: string;
  className?: string;
}) {
  return (
    <div
      className={`skeleton-pulse ${className}`}
      style={{ width, height, borderRadius: radius }}
    />
  );
}

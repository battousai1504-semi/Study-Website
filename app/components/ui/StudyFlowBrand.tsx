import Image from "next/image";

export default function StudyFlowBrand({ compact = false }: { compact?: boolean }) {
  return <span className={`studyflow-brand ${compact ? "compact" : ""}`} role="img" aria-label="StudyFlow">
    <Image src="/brand/studyflow-mark.svg" width={38} height={38} alt="" unoptimized />
    {!compact && <span aria-hidden="true">Study<span>Flow</span></span>}
  </span>;
}

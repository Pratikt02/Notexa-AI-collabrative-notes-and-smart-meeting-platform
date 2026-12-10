export default function Mark({ size = 40, light = false }) {
  return (
    <div className="notexa-mark flex items-center gap-2 select-none">
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <rect x="4" y="13" width="5" height="14" rx="2.5" fill="#009b83" />
        <rect x="10.5" y="10" width="5" height="20" rx="2.5" fill="#11bfd0" />
        <rect x="17.5" y="5" width="5" height="30" rx="2.5" fill="#ffb900" />
        <rect x="24.5" y="10" width="5" height="20" rx="2.5" fill="#6752e8" />
        <rect x="31" y="13" width="5" height="14" rx="2.5" fill="#009b83" />
      </svg>
      <span className="font-display text-[1.35rem] tracking-tight" style={{ color: light ? '#12131a' : '#f8f5ec' }}>
        Notexa
      </span>
    </div>
  )
}

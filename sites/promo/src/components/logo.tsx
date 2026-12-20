export function Logo({ className }: { className?: string }) {
  return (
    <div className="inline-flex items-center gap-x-1 mt-1">
      <svg
        className={className}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M12 2L3 15H7.5L12 7L16.5 15H21L12 2Z"
          fill="#60a5fa"
        />
        <path
          d="M6 18C6 18 8 16 10 16C11 16 11.5 17 12 17C12.5 17 13 16 14 16C16 16 18 18 18 18"
          stroke="#60a5fa"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M12 18V22"
          stroke="#60a5fa"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      <span className="text-lg font-semibold">Headwater</span>
    </div>
  )
}

export function Mark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M12 2L3 15H7.5L12 7L16.5 15H21L12 2Z"
        fill="#60a5fa"
      />
      <path
        d="M6 18C6 18 8 16 10 16C11 16 11.5 17 12 17C12.5 17 13 16 14 16C16 16 18 18 18 18"
        stroke="#60a5fa"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M12 18V22"
        stroke="#60a5fa"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

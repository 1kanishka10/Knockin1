export default function DefaultAvatar({
  alt = 'Visitor photo',
  className = 'w-16 h-16 rounded-2xl',
}) {
  return (
    <div
      role="img"
      aria-label={alt}
      className={`${className} overflow-hidden flex items-center justify-center bg-[#E0F2FE] shrink-0`}
    >
      <svg
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
        aria-hidden="true"
      >
        <rect width="100" height="100" fill="#E0F2FE" />
        <circle cx="50" cy="36" r="18" fill="#1E4E8C" />
        <path
          d="M16 92c0-18.778 15.222-34 34-34s34 15.222 34 34v8H16v-8Z"
          fill="#1E4E8C"
        />
      </svg>
    </div>
  )
}

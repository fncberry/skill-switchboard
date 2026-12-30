const PATHS = {
  lock: "M8 1.5a3 3 0 0 0-3 3V7H4a1 1 0 0 0-1 1v5.5a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1h-1V4.5a3 3 0 0 0-3-3ZM9.6 7H6.4V4.5a1.6 1.6 0 0 1 3.2 0Z",
  chevron: "m3.5 6 1-1L8 8.5 11.5 5l1 1L8 10.6Z",
  refresh:
    "M8 2.5a5.5 5.5 0 1 0 5.4 6.6h-1.6A4 4 0 1 1 11 5.2L9 7.2h5v-5l-1.9 1.9A5.5 5.5 0 0 0 8 2.5Z",
  info: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm0 1.4a5.1 5.1 0 1 1 0 10.2A5.1 5.1 0 0 1 8 2.9Zm-.75 4.35h1.5v4h-1.5Zm0-2.5h1.5v1.5h-1.5Z",
  pin: "M5 2h6v1.6l-1 .7v3.1l2 1.9v1.5H8.6v3.4L8 15.2l-.6-1v-3.4H4V9.3l2-1.9V4.3l-1-.7Z",
  search:
    "M7 2a5 5 0 1 0 3 9l3.2 3.2 1.1-1.1L11 9.9A5 5 0 0 0 7 2Zm0 1.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z",
};

export const Icon = ({
  name,
  className = "",
}: {
  name: keyof typeof PATHS;
  className?: string;
}) => (
  <svg
    viewBox="0 0 16 16"
    fill="currentColor"
    aria-hidden="true"
    className={`shrink-0 ${className || "size-4"}`}
  >
    <path d={PATHS[name]} />
  </svg>
);

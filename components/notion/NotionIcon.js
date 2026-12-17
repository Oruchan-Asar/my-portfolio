export default function NotionIcon({ icon, size = "md", className = "" }) {
  if (!icon) return null;

  const sizeMap = {
    sm: "w-4 h-4 text-base",
    md: "w-6 h-6 text-xl",
    lg: "w-9 h-9 text-3xl",
  };

  if (icon.type === "emoji") {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex items-center justify-center leading-none shrink-0 ${sizeMap[size]} ${className}`}
      >
        {icon.value}
      </span>
    );
  }

  if (icon.type === "image" && icon.value) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={icon.value}
        alt=""
        aria-hidden="true"
        className={`inline-block object-contain rounded-sm shrink-0 ${sizeMap[size]} ${className}`}
      />
    );
  }

  return null;
}

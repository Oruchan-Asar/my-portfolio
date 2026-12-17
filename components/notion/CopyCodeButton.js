"use client";

import { useState } from "react";

export default function CopyCodeButton({ code }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? "Code copied" : "Copy code to clipboard"}
      className="px-2 py-0.5 text-xs font-medium rounded transition-colors cursor-pointer text-stone-500 hover:text-stone-800 hover:bg-stone-200/70 dark:text-stone-400 dark:hover:text-stone-100 dark:hover:bg-stone-700/70"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

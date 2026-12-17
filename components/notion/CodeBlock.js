import { codeToHtml } from "shiki";
import CopyCodeButton from "./CopyCodeButton";
import RichText from "./RichText";

const LANGUAGE_ALIASES = {
  "plain text": "text",
  "c++": "cpp",
  "c#": "csharp",
  "f#": "fsharp",
  "objective-c": "objc",
  shell: "bash",
  sh: "bash",
  py: "python",
  js: "javascript",
  ts: "typescript",
  yml: "yaml",
  latex: "latex",
  tex: "latex",
  pseudocode: "text",
};

function normalizeLanguage(lang) {
  if (!lang) return "text";
  const lower = lang.toLowerCase().trim();
  return LANGUAGE_ALIASES[lower] || lower;
}

export default async function CodeBlock({ code, language, caption }) {
  const lang = normalizeLanguage(language);
  let highlightedHtml = null;

  try {
    highlightedHtml = await codeToHtml(code, {
      lang,
      themes: {
        light: "github-light",
        dark: "github-dark-dimmed",
      },
      defaultColor: false,
    });
  } catch {
    // Fallback for unsupported Notion languages
    highlightedHtml = null;
  }

  return (
    <figure className="my-5">
      <div className="overflow-hidden border rounded-lg border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
        <div className="flex items-center justify-between px-4 py-2 border-b border-stone-200 bg-stone-50/90 dark:border-stone-800 dark:bg-stone-900/90">
          <span className="font-mono text-xs tracking-wide uppercase text-stone-500 dark:text-stone-400">
            {language && language !== "plain text" ? language : "code"}
          </span>
          <CopyCodeButton code={code} />
        </div>
        {highlightedHtml ? (
          <div
            className="notion-code-block overflow-x-auto p-4 text-xs sm:text-[13px] leading-relaxed"
            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
          />
        ) : (
          <pre className="overflow-x-auto p-4 font-mono text-xs sm:text-[13px] leading-relaxed text-stone-800 dark:text-stone-200">
            <code>{code}</code>
          </pre>
        )}
      </div>
      {caption?.length > 0 && (
        <figcaption className="mt-2 text-xs text-center text-stone-500 dark:text-stone-400">
          <RichText richText={caption} />
        </figcaption>
      )}
    </figure>
  );
}

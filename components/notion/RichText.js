import katex from "katex";

const COLOR_MAP = {
  gray: "text-stone-500 dark:text-stone-400",
  brown: "text-amber-800 dark:text-amber-400",
  orange: "text-orange-700 dark:text-orange-400",
  yellow: "text-yellow-700 dark:text-yellow-400",
  green: "text-emerald-700 dark:text-emerald-400",
  blue: "text-sky-700 dark:text-sky-400",
  purple: "text-purple-700 dark:text-purple-400",
  pink: "text-pink-700 dark:text-pink-400",
  red: "text-red-700 dark:text-red-400",
  gray_background: "bg-stone-200/70 dark:bg-stone-800 px-1 rounded",
  brown_background: "bg-amber-100/80 dark:bg-amber-950/60 px-1 rounded",
  orange_background: "bg-orange-100/80 dark:bg-orange-950/60 px-1 rounded",
  yellow_background: "bg-yellow-100/80 dark:bg-yellow-950/50 px-1 rounded",
  green_background: "bg-emerald-100/80 dark:bg-emerald-950/60 px-1 rounded",
  blue_background: "bg-sky-100/80 dark:bg-sky-950/60 px-1 rounded",
  purple_background: "bg-purple-100/80 dark:bg-purple-950/60 px-1 rounded",
  pink_background: "bg-pink-100/80 dark:bg-pink-950/60 px-1 rounded",
  red_background: "bg-red-100/80 dark:bg-red-950/60 px-1 rounded",
};

export function getNotionColorClass(color) {
  if (!color || color === "default") return "";
  return COLOR_MAP[color] || "";
}

function renderInlineMath(expression) {
  try {
    return katex.renderToString(expression, {
      displayMode: false,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return null;
  }
}

export default function RichText({ richText }) {
  if (!Array.isArray(richText) || richText.length === 0) return null;

  return (
    <>
      {richText.map((item, idx) => {
        const { annotations = {}, plain_text = "", href } = item;
        const colorClass = getNotionColorClass(annotations.color);

        let content;
        if (item.type === "equation" && item.equation?.expression) {
          const html = renderInlineMath(item.equation.expression);
          content = html ? (
            <span
              className="inline-block align-baseline"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <code className="px-1 py-0.5 text-sm rounded bg-stone-100 dark:bg-stone-800">
              {item.equation.expression}
            </code>
          );
        } else if (item.type === "mention" && item.mention?.type === "date") {
          const start = item.mention.date?.start || plain_text;
          const end = item.mention.date?.end;
          content = (
            <span className="inline-flex items-center px-1.5 py-0.5 text-xs font-medium rounded bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300">
              {end ? `${start} → ${end}` : start}
            </span>
          );
        } else {
          content = plain_text;
        }

        if (annotations.code) {
          content = (
            <code className="px-1.5 py-0.5 mx-0.5 font-mono text-[0.85em] rounded bg-stone-200/75 text-clay-800 dark:bg-stone-800 dark:text-clay-300">
              {content}
            </code>
          );
        }

        if (annotations.bold) {
          content = (
            <strong className="font-semibold text-stone-900 dark:text-stone-50">
              {content}
            </strong>
          );
        }
        if (annotations.italic) content = <em>{content}</em>;
        if (annotations.strikethrough) content = <s>{content}</s>;
        if (annotations.underline) {
          content = <span className="underline underline-offset-2">{content}</span>;
        }

        if (colorClass) {
          content = <span className={colorClass}>{content}</span>;
        }

        if (href) {
          const isExternal = /^https?:\/\//i.test(href);
          return (
            <a
              key={idx}
              href={href}
              target={isExternal ? "_blank" : undefined}
              rel={isExternal ? "noopener noreferrer" : undefined}
              className="underline decoration-clay-400/70 underline-offset-2 text-clay-700 hover:text-clay-900 dark:text-clay-300 dark:hover:text-clay-200 transition-colors"
            >
              {content}
            </a>
          );
        }

        return <span key={idx}>{content}</span>;
      })}
    </>
  );
}

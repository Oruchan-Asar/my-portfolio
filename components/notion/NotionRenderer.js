import Link from "next/link";
import katex from "katex";
import RichText, { getNotionColorClass } from "./RichText";
import CodeBlock from "./CodeBlock";
import NotionIcon from "./NotionIcon";
import { extractRichTextPlain } from "@/utils/notion";
import { extractStandaloneEquationFromRichText } from "@/utils/mathText";

/**
 * Groups consecutive list items into semantic <ul> / <ol> wrappers.
 */
function groupBlocks(blocks = []) {
  const grouped = [];
  let i = 0;

  while (i < blocks.length) {
    const block = blocks[i];
    if (
      block.type === "bulleted_list_item" ||
      block.type === "numbered_list_item"
    ) {
      const listType = block.type;
      const items = [];
      while (i < blocks.length && blocks[i].type === listType) {
        items.push(blocks[i]);
        i += 1;
      }
      grouped.push({ type: `__group_${listType}`, id: items[0].id, items });
    } else {
      grouped.push(block);
      i += 1;
    }
  }

  return grouped;
}

function renderBlockMath(expression) {
  try {
    return katex.renderToString(expression, {
      displayMode: true,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return null;
  }
}

function getYoutubeEmbedUrl(url) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes("youtu.be")) {
      const id = parsed.pathname.slice(1);
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (parsed.hostname.includes("youtube.com")) {
      const id = parsed.searchParams.get("v");
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
  } catch {
    return null;
  }
  return null;
}

function getHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

async function renderBlock(block, context) {
  const { headingIdMap, headings, childPageMap } = context;

  switch (block.type) {
    case "__group_bulleted_list_item":
      return (
        <ul
          key={block.id}
          className="my-3 pl-6 space-y-1.5 list-disc marker:text-clay-500 dark:marker:text-clay-400"
        >
          {await Promise.all(
            block.items.map(async (item) => (
              <li
                key={item.id}
                className={`leading-7 text-stone-700 dark:text-stone-300 ${getNotionColorClass(
                  item.bulleted_list_item?.color
                )}`}
              >
                <RichText richText={item.bulleted_list_item?.rich_text} />
                {item.children?.length > 0 && (
                  <div className="mt-1">
                    <NotionRenderer
                      blocks={item.children}
                      headings={headings}
                      childPageMap={childPageMap}
                      headingIdMap={headingIdMap}
                    />
                  </div>
                )}
              </li>
            ))
          )}
        </ul>
      );

    case "__group_numbered_list_item":
      return (
        <ol
          key={block.id}
          className="my-3 pl-6 space-y-1.5 list-decimal marker:text-clay-600 dark:marker:text-clay-400 marker:font-medium"
        >
          {await Promise.all(
            block.items.map(async (item) => (
              <li
                key={item.id}
                className={`leading-7 text-stone-700 dark:text-stone-300 ${getNotionColorClass(
                  item.numbered_list_item?.color
                )}`}
              >
                <RichText richText={item.numbered_list_item?.rich_text} />
                {item.children?.length > 0 && (
                  <div className="mt-1">
                    <NotionRenderer
                      blocks={item.children}
                      headings={headings}
                      childPageMap={childPageMap}
                      headingIdMap={headingIdMap}
                    />
                  </div>
                )}
              </li>
            ))
          )}
        </ol>
      );

    case "paragraph": {
      const richText = block.paragraph?.rich_text || [];
      if (richText.length === 0 && !block.children?.length) {
        return <div key={block.id} className="h-3" aria-hidden="true" />;
      }

      const standaloneEq = !block.children?.length
        ? extractStandaloneEquationFromRichText(richText)
        : null;
      if (standaloneEq) {
        const html = renderBlockMath(standaloneEq);
        if (html) {
          return (
            <div
              key={block.id}
              className="my-5 overflow-x-auto rounded-lg border border-stone-200/70 bg-white/80 px-4 py-3 text-center dark:border-stone-800 dark:bg-stone-900/60"
            >
              <div dangerouslySetInnerHTML={{ __html: html }} />
            </div>
          );
        }
      }

      return (
        <div key={block.id} className="my-3">
          <p
            className={`leading-7 text-stone-700 dark:text-stone-300 ${getNotionColorClass(
              block.paragraph?.color
            )}`}
          >
            <RichText richText={richText} />
          </p>
          {block.children?.length > 0 && (
            <div className="pl-5 mt-2 border-l border-stone-200 dark:border-stone-800">
              <NotionRenderer
                blocks={block.children}
                headings={headings}
                childPageMap={childPageMap}
                headingIdMap={headingIdMap}
              />
            </div>
          )}
        </div>
      );
    }

    case "heading_1":
    case "heading_2":
    case "heading_3":
    case "heading_4": {
      const data = block[block.type];
      const anchorId = headingIdMap.get(block.id);
      const colorClass = getNotionColorClass(data?.color);
      const styleByType = {
        heading_1:
          "mt-10 mb-4 font-serif text-2xl sm:text-3xl font-normal tracking-tight text-stone-900 dark:text-stone-50 scroll-mt-24",
        heading_2:
          "mt-8 mb-3 font-serif text-xl sm:text-2xl font-normal tracking-tight text-stone-900 dark:text-stone-100 scroll-mt-24",
        heading_3:
          "mt-6 mb-2 font-serif text-lg sm:text-xl font-normal text-stone-800 dark:text-stone-100 scroll-mt-24",
        heading_4:
          "mt-5 mb-2 font-medium text-base text-stone-800 dark:text-stone-200 scroll-mt-24",
      };

      // Toggleable headings use <details>/<summary> without nesting <h*> inside <summary>
      if (data?.is_toggleable && block.children?.length > 0) {
        return (
          <details
            key={block.id}
            id={anchorId}
            className="notion-toggle my-4 rounded-lg border border-stone-200/80 bg-white/70 px-4 py-3 dark:border-stone-800 dark:bg-stone-900/50 scroll-mt-24"
          >
            <summary
              className={`font-serif cursor-pointer text-stone-900 dark:text-stone-100 ${
                block.type === "heading_1"
                  ? "text-2xl"
                  : block.type === "heading_2"
                  ? "text-xl"
                  : block.type === "heading_3"
                  ? "text-lg"
                  : "text-base"
              } ${colorClass}`}
            >
              <span>
                <RichText richText={data.rich_text} />
              </span>
            </summary>
            <div className="pt-3 pl-5">
              <NotionRenderer
                blocks={block.children}
                headings={headings}
                childPageMap={childPageMap}
                headingIdMap={headingIdMap}
              />
            </div>
          </details>
        );
      }

      const Tag =
        block.type === "heading_1"
          ? "h2"
          : block.type === "heading_2"
          ? "h3"
          : block.type === "heading_3"
          ? "h4"
          : "h5";

      return (
        <Tag
          key={block.id}
          id={anchorId}
          className={`${styleByType[block.type]} ${colorClass}`}
        >
          <RichText richText={data?.rich_text} />
        </Tag>
      );
    }

    case "to_do": {
      const checked = Boolean(block.to_do?.checked);
      return (
        <div key={block.id} className="my-2">
          <div className="flex items-start gap-2.5 leading-7 text-stone-700 dark:text-stone-300">
            <span
              aria-hidden="true"
              className={`mt-1.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] ${
                checked
                  ? "border-clay-600 bg-clay-600 text-white dark:border-clay-500 dark:bg-clay-500"
                  : "border-stone-300 bg-white dark:border-stone-600 dark:bg-stone-900"
              }`}
            >
              {checked ? "✓" : ""}
            </span>
            <span className={checked ? "line-through text-stone-400 dark:text-stone-500" : ""}>
              <RichText richText={block.to_do?.rich_text} />
            </span>
          </div>
          {block.children?.length > 0 && (
            <div className="pl-6 mt-1">
              <NotionRenderer
                blocks={block.children}
                headings={headings}
                childPageMap={childPageMap}
                headingIdMap={headingIdMap}
              />
            </div>
          )}
        </div>
      );
    }

    case "toggle":
      return (
        <details
          key={block.id}
          className="notion-toggle my-3 rounded-lg border border-stone-200/80 bg-white/60 px-4 py-2.5 dark:border-stone-800 dark:bg-stone-900/40"
        >
          <summary
            className={`cursor-pointer font-medium text-stone-800 dark:text-stone-100 leading-7 ${getNotionColorClass(
              block.toggle?.color
            )}`}
          >
            <span>
              <RichText richText={block.toggle?.rich_text} />
            </span>
          </summary>
          {block.children?.length > 0 && (
            <div className="pt-2 pl-5">
              <NotionRenderer
                blocks={block.children}
                headings={headings}
                childPageMap={childPageMap}
                headingIdMap={headingIdMap}
              />
            </div>
          )}
        </details>
      );

    case "callout": {
      const rawIcon = block.callout?.icon;
      let icon = null;
      if (rawIcon?.type === "emoji") {
        icon = { type: "emoji", value: rawIcon.emoji };
      } else if (rawIcon?.type === "external") {
        icon = { type: "image", value: rawIcon.external.url };
      } else if (rawIcon?.type === "file") {
        icon = {
          type: "image",
          value: `/api/notion-image/${block.id}?kind=callout-icon`,
        };
      }

      return (
        <aside
          key={block.id}
          className="my-5 flex gap-3.5 rounded-lg border border-clay-200/80 bg-clay-50/70 p-4 dark:border-stone-800 dark:bg-stone-900/80"
        >
          {icon && <NotionIcon icon={icon} size="md" className="mt-0.5" />}
          <div className="min-w-0 flex-1 text-stone-700 dark:text-stone-300 leading-7">
            <RichText richText={block.callout?.rich_text} />
            {block.children?.length > 0 && (
              <div className="mt-2">
                <NotionRenderer
                  blocks={block.children}
                  headings={headings}
                  childPageMap={childPageMap}
                  headingIdMap={headingIdMap}
                />
              </div>
            )}
          </div>
        </aside>
      );
    }

    case "quote":
      return (
        <blockquote
          key={block.id}
          className="my-5 border-l-2 border-clay-400 pl-4 py-0.5 italic text-stone-700 dark:border-clay-600 dark:text-stone-300 leading-7"
        >
          <RichText richText={block.quote?.rich_text} />
          {block.children?.length > 0 && (
            <div className="mt-2 not-italic">
              <NotionRenderer
                blocks={block.children}
                headings={headings}
                childPageMap={childPageMap}
                headingIdMap={headingIdMap}
              />
            </div>
          )}
        </blockquote>
      );

    case "divider":
      return (
        <hr
          key={block.id}
          className="my-8 border-t border-stone-200 dark:border-stone-800"
        />
      );

    case "code": {
      const codeText = extractRichTextPlain(block.code?.rich_text);
      return (
        <CodeBlock
          key={block.id}
          code={codeText}
          language={block.code?.language}
          caption={block.code?.caption}
        />
      );
    }

    case "equation": {
      const expression = block.equation?.expression || "";
      const html = renderBlockMath(expression);
      return (
        <div
          key={block.id}
          className="my-5 overflow-x-auto rounded-lg border border-stone-200/70 bg-white/80 px-4 py-3 text-center dark:border-stone-800 dark:bg-stone-900/60"
        >
          {html ? (
            <div dangerouslySetInnerHTML={{ __html: html }} />
          ) : (
            <code className="font-mono text-sm text-stone-700 dark:text-stone-300">
              {expression}
            </code>
          )}
        </div>
      );
    }

    case "table": {
      const rows = block.children || [];
      if (rows.length === 0) return null;
      const hasColHeader = Boolean(block.table?.has_column_header);
      const hasRowHeader = Boolean(block.table?.has_row_header);
      const headerRow = hasColHeader ? rows[0] : null;
      const bodyRows = hasColHeader ? rows.slice(1) : rows;

      return (
        <div
          key={block.id}
          tabIndex={0}
          role="region"
          aria-label="Data table"
          className="notion-table-wrapper my-6 overflow-x-auto rounded-lg border border-stone-200 bg-white focus:outline-none focus:ring-2 focus:ring-clay-400 dark:border-stone-800 dark:bg-stone-900"
        >
          <table className="w-full text-left text-sm border-separate border-spacing-0">
            {headerRow && (
              <thead className="sticky top-0 z-10 bg-stone-100 dark:bg-stone-800">
                <tr>
                  {(headerRow.table_row?.cells || []).map((cell, cIdx) => (
                    <th
                      key={cIdx}
                      scope="col"
                      className="px-4 py-2.5 font-semibold text-stone-800 border-b border-stone-200 whitespace-nowrap dark:text-stone-100 dark:border-stone-700"
                    >
                      <RichText richText={cell} />
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {bodyRows.map((row, rIdx) => (
                <tr
                  key={row.id || rIdx}
                  className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors"
                >
                  {(row.table_row?.cells || []).map((cell, cIdx) => {
                    const isRowHeader = hasRowHeader && cIdx === 0;
                    const CellTag = isRowHeader ? "th" : "td";
                    return (
                      <CellTag
                        key={cIdx}
                        scope={isRowHeader ? "row" : undefined}
                        className={`px-4 py-2.5 align-top border-b border-stone-200/70 dark:border-stone-800 ${
                          isRowHeader
                            ? "sticky left-0 bg-stone-50 font-medium text-stone-900 dark:bg-stone-900 dark:text-stone-100"
                            : "text-stone-700 dark:text-stone-300"
                        }`}
                      >
                        <RichText richText={cell} />
                      </CellTag>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    case "image": {
      const img = block.image;
      const src =
        img?.type === "file"
          ? `/api/notion-image/${block.id}`
          : img?.external?.url;
      if (!src) return null;
      const captionText = extractRichTextPlain(img?.caption);

      return (
        <figure key={block.id} className="my-6">
          <div className="overflow-hidden rounded-lg border border-stone-200 bg-white p-2 sm:p-3 dark:border-stone-700/80 dark:bg-stone-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={captionText || "Lecture note diagram"}
              loading="lazy"
              className="mx-auto max-h-[640px] w-auto rounded object-contain dark:brightness-95"
            />
          </div>
          {img?.caption?.length > 0 && (
            <figcaption className="mt-2 text-xs text-center text-stone-500 dark:text-stone-400">
              <RichText richText={img.caption} />
            </figcaption>
          )}
        </figure>
      );
    }

    case "bookmark":
    case "link_preview":
    case "embed": {
      const payload = block[block.type];
      const url = payload?.url;
      if (!url) return null;
      const captionText = extractRichTextPlain(payload?.caption);

      return (
        <a
          key={block.id}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="my-4 flex items-center justify-between gap-4 rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm transition-colors hover:border-clay-300 hover:bg-clay-50/40 dark:border-stone-800 dark:bg-stone-900 dark:hover:border-clay-800 dark:hover:bg-stone-800/80"
        >
          <div className="min-w-0">
            <p className="truncate font-medium text-stone-800 dark:text-stone-100">
              {captionText || getHostname(url)}
            </p>
            <p className="truncate text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              {url}
            </p>
          </div>
          <span aria-hidden="true" className="text-stone-400 shrink-0">
            ↗
          </span>
        </a>
      );
    }

    case "video": {
      const video = block.video;
      const externalUrl = video?.type === "external" ? video.external?.url : null;
      const youtubeUrl = getYoutubeEmbedUrl(externalUrl);
      const src =
        video?.type === "file" ? `/api/notion-image/${block.id}` : externalUrl;

      if (youtubeUrl) {
        return (
          <figure key={block.id} className="my-6">
            <div className="aspect-video overflow-hidden rounded-lg border border-stone-200 dark:border-stone-800">
              <iframe
                src={youtubeUrl}
                title={extractRichTextPlain(video?.caption) || "Embedded video"}
                className="h-full w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </figure>
        );
      }

      if (!src) return null;
      return (
        <figure key={block.id} className="my-6">
          <video
            src={src}
            controls
            className="w-full rounded-lg border border-stone-200 dark:border-stone-800"
          />
        </figure>
      );
    }

    case "pdf":
    case "file": {
      const payload = block[block.type];
      const href =
        payload?.type === "file"
          ? `/api/notion-image/${block.id}`
          : payload?.external?.url;
      if (!href) return null;
      const label =
        extractRichTextPlain(payload?.caption) ||
        payload?.name ||
        (block.type === "pdf" ? "View PDF attachment" : "Download attachment");

      return (
        <a
          key={block.id}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="my-4 inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2.5 text-sm font-medium text-stone-800 transition-colors hover:border-clay-300 hover:bg-clay-50/50 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200 dark:hover:border-clay-800"
        >
          <span aria-hidden="true">{block.type === "pdf" ? "📄" : "📎"}</span>
          <span>{label}</span>
          <span aria-hidden="true" className="text-stone-400">
            ↗
          </span>
        </a>
      );
    }

    case "column_list": {
      const columns = block.children || [];
      if (columns.length === 0) return null;
      const gridCols =
        columns.length === 2
          ? "md:grid-cols-2"
          : columns.length === 3
          ? "md:grid-cols-3"
          : "md:grid-cols-2 lg:grid-cols-4";

      return (
        <div key={block.id} className={`my-5 grid grid-cols-1 gap-6 ${gridCols}`}>
          {columns.map((col) => (
            <div key={col.id} className="min-w-0">
              <NotionRenderer
                blocks={col.children || []}
                headings={headings}
                childPageMap={childPageMap}
                headingIdMap={headingIdMap}
              />
            </div>
          ))}
        </div>
      );
    }

    case "synced_block":
      if (!block.children?.length) return null;
      return (
        <div key={block.id}>
          <NotionRenderer
            blocks={block.children}
            headings={headings}
            childPageMap={childPageMap}
            headingIdMap={headingIdMap}
          />
        </div>
      );

    case "child_page": {
      const child = childPageMap?.[block.id];
      if (!child) return null;
      return (
        <Link
          key={block.id}
          href={child.href}
          className="group my-2 flex items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white px-4 py-3 transition-all hover:border-clay-300 hover:bg-clay-50/40 dark:border-stone-800 dark:bg-stone-900 dark:hover:border-clay-800 dark:hover:bg-stone-800/70"
        >
          <div className="flex items-center gap-3 min-w-0">
            {child.icon ? (
              <NotionIcon icon={child.icon} size="sm" />
            ) : (
              <span
                aria-hidden="true"
                className="text-stone-400 dark:text-stone-500 text-sm"
              >
                📄
              </span>
            )}
            <span className="font-medium leading-snug text-stone-800 group-hover:text-clay-800 dark:text-stone-100 dark:group-hover:text-clay-300 transition-colors">
              {child.title}
            </span>
          </div>
          <span
            aria-hidden="true"
            className="text-stone-400 group-hover:translate-x-0.5 group-hover:text-clay-600 dark:group-hover:text-clay-400 transition-transform"
          >
            →
          </span>
        </Link>
      );
    }

    case "table_of_contents": {
      if (!headings?.length) return null;
      return (
        <nav
          key={block.id}
          aria-label="Table of contents"
          className="my-5 rounded-lg border border-stone-200 bg-stone-50/80 p-4 dark:border-stone-800 dark:bg-stone-900/60"
        >
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Contents
          </p>
          <ul className="space-y-1 text-sm">
            {headings.filter((h) => h.level <= 3).map((h) => (
              <li
                key={h.id}
                style={{ paddingLeft: `${(h.level - 1) * 0.75}rem` }}
              >
                <a
                  href={`#${h.id}`}
                  className="text-stone-600 hover:text-clay-700 dark:text-stone-400 dark:hover:text-clay-300 transition-colors"
                >
                  {h.richText?.length ? (
                    <RichText richText={h.richText} />
                  ) : (
                    h.text
                  )}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      );
    }

    default:
      return null;
  }
}

export default async function NotionRenderer({
  blocks = [],
  headings = [],
  childPageMap = {},
  headingIdMap: providedHeadingMap,
}) {
  const headingIdMap =
    providedHeadingMap || new Map(headings.map((h) => [h.blockId, h.id]));
  const grouped = groupBlocks(blocks);

  const rendered = await Promise.all(
    grouped.map((block) =>
      renderBlock(block, { headingIdMap, headings, childPageMap })
    )
  );

  return <div className="notion-content">{rendered}</div>;
}

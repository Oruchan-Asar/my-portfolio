import Link from "next/link";
import { notFound } from "next/navigation";
import NotionIcon from "@/components/notion/NotionIcon";
import NotionRenderer from "@/components/notion/NotionRenderer";
import RichText from "@/components/notion/RichText";
import { getSemestersAndCourses, resolveNoteBySlugPath } from "@/utils/notion";

export const revalidate = 21600;
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    const semesters = await getSemestersAndCourses();
    const params = [];
    for (const semester of semesters) {
      params.push({ slug: [semester.slug] });
      for (const course of semester.courses) {
        params.push({ slug: [semester.slug, course.slug] });
      }
    }
    return params;
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  try {
    const resolved = await resolveNoteBySlugPath(slug);
    if (!resolved) {
      return { title: "Note Not Found | Oruchan Asar" };
    }
    const courseTitle = resolved.breadcrumbs[2]?.title;
    const title =
      resolved.isSemesterRoot || resolved.isCourseRoot || !courseTitle
        ? `${resolved.page.title} | Notes`
        : `${resolved.page.title} — ${courseTitle}`;
    return {
      title: `${title} | Oruchan Asar`,
      description: `Lecture notes for ${resolved.page.title}.`,
    };
  } catch {
    return { title: "Notes | Oruchan Asar" };
  }
}

function formatDate(dateString) {
  if (!dateString) return "";
  return new Date(dateString).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default async function NoteDetailPage({ params }) {
  const { slug } = await params;
  const resolved = await resolveNoteBySlugPath(slug);

  if (!resolved) {
    notFound();
  }

  const {
    isSemesterRoot,
    page,
    semester,
    breadcrumbs,
    blocks,
    headings,
    childPages,
    childPageMap,
    prevPage,
    nextPage,
  } = resolved;

  if (isSemesterRoot) {
    return (
      <div className="space-y-8">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-1.5 text-sm text-stone-500 dark:text-stone-400"
        >
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <span key={crumb.href} className="inline-flex items-center gap-1.5">
                {idx > 0 && (
                  <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                    /
                  </span>
                )}
                {isLast ? (
                  <span
                    aria-current="page"
                    className="font-medium text-stone-800 dark:text-stone-200"
                  >
                    {crumb.title}
                  </span>
                ) : (
                  <Link
                    href={crumb.href}
                    className="hover:text-clay-700 dark:hover:text-clay-300 transition-colors"
                  >
                    {crumb.title}
                  </Link>
                )}
              </span>
            );
          })}
        </nav>

        <header className="flex items-center gap-3 pb-4 border-b border-stone-200 dark:border-stone-800">
          <NotionIcon icon={page.icon} size="lg" />
          <div>
            <h1 className="font-serif text-3xl sm:text-4xl text-stone-900 dark:text-stone-50">
              {page.title}
            </h1>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              {childPages.length} {childPages.length === 1 ? "course" : "courses"}
            </p>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 laptop:grid-cols-3">
          {childPages.map((course) => (
            <Link
              key={course.id}
              href={course.href}
              className="group flex flex-col justify-between p-5 bg-white border rounded-xl shadow-xs transition-all duration-200 border-stone-200 hover:-translate-y-0.5 hover:border-clay-300 hover:shadow-md dark:bg-stone-900 dark:border-stone-800 dark:hover:border-clay-800"
            >
              <div className="space-y-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {course.icon ? (
                    <NotionIcon icon={course.icon} size="md" />
                  ) : (
                    <span aria-hidden="true" className="text-lg leading-none">
                      📘
                    </span>
                  )}
                  <h2 className="font-serif text-lg leading-snug text-stone-900 group-hover:text-clay-800 dark:text-stone-100 dark:group-hover:text-clay-300 transition-colors">
                    {course.title}
                  </h2>
                </div>
                {course.previewLectures?.length > 0 && (
                  <ul className="space-y-1 text-xs text-stone-500 dark:text-stone-400">
                    {course.previewLectures.map((lectureTitle, idx) => (
                      <li key={idx} className="truncate">
                        • {lectureTitle}
                      </li>
                    ))}
                    {course.lectureCount > course.previewLectures.length && (
                      <li className="text-stone-400 dark:text-stone-500">
                        + {course.lectureCount - course.previewLectures.length} more
                      </li>
                    )}
                  </ul>
                )}
              </div>
              <div className="flex items-center justify-between pt-4 mt-4 text-xs border-t border-stone-100 text-stone-500 dark:border-stone-800/80 dark:text-stone-400">
                <span className="px-2 py-0.5 font-medium rounded bg-clay-50 text-clay-800 dark:bg-clay-950/60 dark:text-clay-300">
                  {course.lectureCount}{" "}
                  {course.lectureCount === 1 ? "note" : "notes"}
                </span>
                {course.lastEditedTime && (
                  <span>Updated {formatDate(course.lastEditedTime)}</span>
                )}
              </div>
            </Link>
          ))}
        </div>
      </div>
    );
  }

  const hasInlineTocBlock = blocks.some((b) => b.type === "table_of_contents");
  const tocHeadings = headings.filter((h) => h.level <= 3);

  return (
    <article className="mx-auto max-w-4xl">
      {/* Breadcrumbs */}
      <nav
        aria-label="Breadcrumb"
        className="mb-6 flex flex-wrap items-center gap-1.5 text-sm text-stone-500 dark:text-stone-400"
      >
        {breadcrumbs.map((crumb, idx) => {
          const isLast = idx === breadcrumbs.length - 1;
          return (
            <span key={crumb.href} className="inline-flex items-center gap-1.5">
              {idx > 0 && (
                <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                  /
                </span>
              )}
              {isLast ? (
                <span
                  aria-current="page"
                  className="font-medium text-stone-800 dark:text-stone-200"
                >
                  {crumb.title}
                </span>
              ) : (
                <Link
                  href={crumb.href}
                  className="hover:text-clay-700 dark:hover:text-clay-300 transition-colors"
                >
                  {crumb.title}
                </Link>
              )}
            </span>
          );
        })}
      </nav>

      {/* Optional Notion cover */}
      {page.cover && (
        <div className="mb-8 overflow-hidden rounded-xl border border-stone-200 dark:border-stone-800">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={page.cover}
            alt=""
            className="h-44 sm:h-56 w-full object-cover"
          />
        </div>
      )}

      {/* Header */}
      <header className="pb-6 mb-8 border-b border-stone-200 dark:border-stone-800">
        <div className="flex items-start gap-3">
          <NotionIcon icon={page.icon} size="lg" className="mt-1" />
          <div className="space-y-2 min-w-0">
            <h1 className="font-serif text-3xl sm:text-4xl leading-tight text-stone-900 dark:text-stone-50">
              {page.title}
            </h1>
            <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500 dark:text-stone-400">
              {semester?.title && (
                <span className="px-2 py-0.5 font-medium rounded bg-clay-50 text-clay-800 dark:bg-clay-950/60 dark:text-clay-300">
                  {semester.title}
                </span>
              )}
              {page.lastEditedTime && (
                <span>Last updated {formatDate(page.lastEditedTime)}</span>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Auto Table of Contents for longer notes */}
      {!hasInlineTocBlock && tocHeadings.length >= 2 && (
        <details className="notion-toggle mb-8 rounded-xl border border-stone-200 bg-white/80 px-4 py-3 dark:border-stone-800 dark:bg-stone-900/60">
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300">
            <span>On this page ({tocHeadings.length} sections)</span>
          </summary>
          <nav aria-label="On this page" className="pt-3 pl-4">
            <ul className="space-y-1.5 text-sm">
              {tocHeadings.map((h) => (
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
        </details>
      )}

      {/* Page Body */}
      {blocks.length === 0 ? (
        <p className="text-sm italic text-stone-500 dark:text-stone-400">
          This note does not have any content yet.
        </p>
      ) : (
        <NotionRenderer
          blocks={blocks}
          headings={headings}
          childPageMap={childPageMap}
        />
      )}

      {/* Previous / Next Lecture Navigation */}
      {(prevPage || nextPage) && (
        <nav
          aria-label="Adjacent notes"
          className="grid grid-cols-1 gap-4 pt-8 mt-12 border-t sm:grid-cols-2 border-stone-200 dark:border-stone-800"
        >
          {prevPage ? (
            <Link
              href={prevPage.href}
              className="group flex flex-col p-4 bg-white border rounded-xl border-stone-200 hover:border-clay-300 dark:bg-stone-900 dark:border-stone-800 dark:hover:border-clay-800 transition-colors"
            >
              <span className="text-xs text-stone-400 dark:text-stone-500">
                ← Previous
              </span>
              <span className="mt-1 font-medium text-stone-800 group-hover:text-clay-800 dark:text-stone-100 dark:group-hover:text-clay-300 truncate">
                {prevPage.title}
              </span>
            </Link>
          ) : (
            <div />
          )}

          {nextPage && (
            <Link
              href={nextPage.href}
              className="group flex flex-col items-end p-4 text-right bg-white border rounded-xl border-stone-200 hover:border-clay-300 dark:bg-stone-900 dark:border-stone-800 dark:hover:border-clay-800 transition-colors"
            >
              <span className="text-xs text-stone-400 dark:text-stone-500">
                Next →
              </span>
              <span className="mt-1 font-medium text-stone-800 group-hover:text-clay-800 dark:text-stone-100 dark:group-hover:text-clay-300 truncate max-w-full">
                {nextPage.title}
              </span>
            </Link>
          )}
        </nav>
      )}
    </article>
  );
}

import Link from "next/link";
import NotionIcon from "@/components/notion/NotionIcon";
import { getSemestersAndCourses, isNotionConfigured } from "@/utils/notion";

export const revalidate = 21600;

export const metadata = {
  title: "Notes | Oruchan Asar",
  description: "University lecture notes synced live from Notion.",
};

function formatDate(dateString) {
  if (!dateString) return "";
  return new Date(dateString).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function SetupNotice({ missing }) {
  return (
    <section className="max-w-2xl p-6 mx-auto bg-white border rounded-xl border-stone-200 dark:bg-stone-900 dark:border-stone-800">
      <h1 className="font-serif text-2xl text-stone-900 dark:text-stone-100">
        Connect your Notion workspace
      </h1>
      <p className="mt-2 text-sm leading-6 text-stone-600 dark:text-stone-400">
        Lecture notes are powered by the Notion API with hourly ISR caching. To
        enable them, add the missing environment variables to{" "}
        <code className="px-1.5 py-0.5 text-xs rounded bg-stone-100 dark:bg-stone-800">
          .env.local
        </code>{" "}
        (and your Vercel project settings):
      </p>

      <ul className="mt-4 space-y-1.5 text-sm">
        {missing.map((key) => (
          <li
            key={key}
            className="font-mono text-xs text-clay-700 dark:text-clay-300"
          >
            • {key}
          </li>
        ))}
      </ul>

      <ol className="mt-5 space-y-2 text-sm list-decimal list-inside text-stone-700 dark:text-stone-300">
        <li>
          Create an internal integration at{" "}
          <span className="font-mono text-xs">
            notion.so/profile/integrations
          </span>{" "}
          and copy the secret into{" "}
          <code className="px-1 py-0.5 text-xs rounded bg-stone-100 dark:bg-stone-800">
            NOTION_TOKEN
          </code>
          .
        </li>
        <li>
          Open your semester page (e.g. <strong>WS-26/27</strong>) in Notion,
          click <strong>••• → Connections</strong>, and connect your
          integration.
        </li>
        <li>
          Copy the semester page URL or ID into{" "}
          <code className="px-1 py-0.5 text-xs rounded bg-stone-100 dark:bg-stone-800">
            NOTION_ROOT_PAGE_IDS
          </code>{" "}
          (comma-separated if you have multiple semesters).
        </li>
      </ol>
    </section>
  );
}

export default async function NotesPage() {
  const config = isNotionConfigured();
  if (!config.configured) {
    return <SetupNotice missing={config.missing} />;
  }

  const semesters = await getSemestersAndCourses();

  return (
    <div className="space-y-12">
      <header className="space-y-3">
        <h1 className="font-serif text-3xl sm:text-4xl text-stone-900 dark:text-stone-50">
          Lecture Notes
        </h1>
        <p className="max-w-2xl text-sm sm:text-base font-light leading-relaxed text-stone-600 dark:text-stone-400">
          Course summaries, derivations, and study notes synced directly from my
          Notion workspace.
        </p>
      </header>

      {semesters.length === 0 ? (
        <div className="p-8 text-center bg-white border rounded-xl border-stone-200 dark:bg-stone-900 dark:border-stone-800">
          <p className="text-sm text-stone-600 dark:text-stone-400">
            No published courses found yet. Make sure your semester page is
            shared with your Notion integration.
          </p>
        </div>
      ) : (
        semesters.map((semester) => (
          <section key={semester.id} id={semester.slug} className="space-y-5 scroll-mt-24">
            <div className="flex items-center justify-between gap-4 pb-2 border-b border-stone-200 dark:border-stone-800">
              <Link
                href={`/notes/${semester.slug}`}
                className="flex items-center gap-2.5 group"
              >
                <NotionIcon icon={semester.icon} size="md" />
                <h2 className="font-serif text-2xl text-stone-800 group-hover:text-clay-800 dark:text-stone-100 dark:group-hover:text-clay-300 transition-colors">
                  {semester.title}
                </h2>
              </Link>
              <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                {semester.courses.length}{" "}
                {semester.courses.length === 1 ? "course" : "courses"}
              </span>
            </div>

            {semester.courses.length === 0 ? (
              <p className="text-sm text-stone-500 dark:text-stone-400">
                No course subpages found under {semester.title}.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 laptop:grid-cols-3">
                {semester.courses.map((course) => (
                  <Link
                    key={course.id}
                    href={course.href}
                    className="group flex flex-col justify-between p-5 bg-white border rounded-xl shadow-xs transition-all duration-200 border-stone-200 hover:-translate-y-0.5 hover:border-clay-300 hover:shadow-md dark:bg-stone-900 dark:border-stone-800 dark:hover:border-clay-800"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {course.icon ? (
                            <NotionIcon icon={course.icon} size="md" />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="text-lg leading-none"
                            >
                              📘
                            </span>
                          )}
                          <h3 className="font-serif text-lg leading-snug text-stone-900 group-hover:text-clay-800 dark:text-stone-100 dark:group-hover:text-clay-300 transition-colors">
                            {course.title}
                          </h3>
                        </div>
                      </div>

                      {course.previewLectures.length > 0 && (
                        <ul className="space-y-1 text-xs text-stone-500 dark:text-stone-400">
                          {course.previewLectures.map((lectureTitle, idx) => (
                            <li key={idx} className="truncate">
                              • {lectureTitle}
                            </li>
                          ))}
                          {course.lectureCount > course.previewLectures.length && (
                            <li className="text-stone-400 dark:text-stone-500">
                              + {course.lectureCount - course.previewLectures.length}{" "}
                              more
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
            )}
          </section>
        ))
      )}
    </div>
  );
}

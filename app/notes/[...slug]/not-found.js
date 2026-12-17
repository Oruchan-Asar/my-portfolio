import Link from "next/link";

export default function NoteNotFound() {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
      <h2 className="font-serif text-2xl text-stone-800 dark:text-stone-100">
        Note not found
      </h2>
      <p className="max-w-md text-sm text-stone-600 dark:text-stone-400">
        This lecture note doesn&apos;t exist, was moved, or isn&apos;t shared
        with the portfolio integration.
      </p>
      <Link
        href="/notes"
        className="px-4 py-2 text-sm font-medium rounded-md bg-clay-100 text-clay-900 hover:bg-clay-200 dark:bg-clay-900 dark:text-clay-100 dark:hover:bg-clay-800 transition-colors"
      >
        ← Back to all notes
      </Link>
    </div>
  );
}

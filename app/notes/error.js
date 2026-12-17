"use client";

export default function NotesError({ reset }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
      <h2 className="font-serif text-2xl text-stone-800 dark:text-stone-100">
        Unable to load lecture notes
      </h2>
      <p className="max-w-md text-sm text-stone-600 dark:text-stone-400">
        Something went wrong while fetching data from Notion. Check your
        integration token and page permissions, or try again.
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="px-4 py-2 text-sm font-medium text-white rounded-md cursor-pointer bg-clay-600 hover:bg-clay-700 transition-colors"
      >
        Try again
      </button>
    </div>
  );
}

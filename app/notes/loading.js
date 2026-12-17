export default function NotesLoading() {
  return (
    <div className="space-y-8 animate-pulse">
      <div className="space-y-3">
        <div className="w-48 h-9 rounded-md bg-stone-200 dark:bg-stone-800" />
        <div className="w-80 max-w-full h-4 rounded bg-stone-200 dark:bg-stone-800" />
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 laptop:grid-cols-3">
        {[...Array(6)].map((_, i) => (
          <div
            key={i}
            className="h-44 rounded-xl bg-stone-200 dark:bg-stone-800"
          />
        ))}
      </div>
    </div>
  );
}

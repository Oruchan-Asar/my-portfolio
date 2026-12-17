import "katex/dist/katex.min.css";

export default function NotesLayout({ children }) {
  return (
    <div className="flex justify-center w-full min-h-screen px-6">
      <div className="w-full max-w-5xl my-12">{children}</div>
    </div>
  );
}

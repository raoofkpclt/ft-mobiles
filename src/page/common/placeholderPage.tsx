export default function PlaceholderPage({ title }: { title: string }) {
  return (
    <div>
      <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">{title}</h1>
      <p className="mt-2 text-sm text-neutral-500">This page is not built yet.</p>
    </div>
  );
}
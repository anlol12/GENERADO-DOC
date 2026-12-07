export function ErrorAlert({ error }: { error: string | null }) {
  if (!error) return null;
  return <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-brand-red">{error}</p>;
}

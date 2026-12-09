/** Legal/source disclaimer. Required on every page. */
export default function Footer({ compact = false }) {
  return (
    <footer className="border-t border-line bg-surface px-4 py-2.5 pb-20 text-center text-[10px] leading-relaxed text-ink-muted md:pb-3">
      <p className="font-semibold">Academic project. No real rides, payments or drivers.</p>
      {!compact ? <p className="mt-0.5">Maps © OpenStreetMap contributors · Nominatim · OSRM</p> : null}
    </footer>
  );
}

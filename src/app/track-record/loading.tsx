export default function TrackRecordLoading() {
  return (
    <div className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-8 space-y-8 animate-pulse">
      <div className="space-y-2">
        <div className="h-8 w-64 bg-paper-raised/60 rounded-xl" />
        <div className="h-4 w-96 bg-paper-raised/40 rounded-lg" />
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 bg-paper-raised/40 rounded-2xl border border-line/40" />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 h-[500px] bg-paper-raised/40 rounded-2xl border border-line/40" />
        <div className="lg:col-span-7 h-[500px] bg-paper-raised/40 rounded-2xl border border-line/40" />
      </div>
    </div>
  );
}


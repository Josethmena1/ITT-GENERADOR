interface CalmLoaderProps {
  message?: string;
  submessage?: string;
}

export function CalmLoader({
  message = 'Cargando...',
  submessage,
}: CalmLoaderProps) {
  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 text-center space-y-3 shadow-xs">
      <div className="mx-auto w-9 h-9 rounded-full border-2 border-slate-200 border-t-[#1E3A5F] animate-spin" />
      <p className="text-base font-medium text-slate-800">{message}</p>
      {submessage && <p className="text-sm text-slate-500">{submessage}</p>}
    </div>
  );
}

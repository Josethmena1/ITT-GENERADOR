import { X } from 'lucide-react';

interface PdfPreviewModalProps {
  html: string;
  onClose: () => void;
}

export function PdfPreviewModal({ html, onClose }: PdfPreviewModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl h-[90vh] flex flex-col overflow-hidden border border-slate-200">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-slate-900">Vista previa del documento</h3>
            <p className="text-xs text-slate-500">
              Diseño con membrete corporativo antes de generar el PDF final.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            aria-label="Cerrar vista previa"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 bg-slate-100 p-2 sm:p-4">
          <iframe
            title="Vista previa del informe"
            srcDoc={html}
            sandbox="allow-same-origin"
            className="w-full h-full bg-white rounded-lg border border-slate-200"
          />
        </div>
      </div>
    </div>
  );
}

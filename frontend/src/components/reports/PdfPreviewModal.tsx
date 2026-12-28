import { ExternalLink, X } from 'lucide-react';

interface PdfPreviewModalProps {
  html?: string | null;
  pdfUrl?: string | null;
  onClose: () => void;
}

export function PdfPreviewModal({ html, pdfUrl, onClose }: PdfPreviewModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl h-[90vh] flex flex-col overflow-hidden border border-slate-200">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-slate-900">Vista previa del PDF</h3>
            <p className="text-xs text-slate-500">
              {pdfUrl
                ? 'Así quedará el informe redactado por Gemini sobre tu membrete corporativo.'
                : 'Diseño con membrete corporativo antes de generar el PDF final.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {pdfUrl && (
              <a
                href={pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Abrir en pestaña
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              aria-label="Cerrar vista previa"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100 p-2 sm:p-4">
          {pdfUrl ? (
            <iframe
              title="Vista previa del informe PDF"
              src={pdfUrl}
              className="w-full h-full bg-white rounded-lg border border-slate-200"
            />
          ) : (
            <iframe
              title="Vista previa del informe"
              srcDoc={html || ''}
              sandbox="allow-same-origin"
              className="w-full h-full bg-white rounded-lg border border-slate-200"
            />
          )}
        </div>
      </div>
    </div>
  );
}

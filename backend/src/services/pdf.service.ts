import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { chromium } from 'playwright';
import type { GeneratedReport } from '../schemas/report.schema.js';
import { BUCKETS, downloadPrivateFile } from './storage.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_CANDIDATES = [
  path.resolve(__dirname, '../assets/logo.png'),
  path.resolve(__dirname, '../../src/assets/logo.png'),
];

export interface BrandConfig {
  nombre_empresa: string;
  color_primario: string;
  color_secundario: string;
  fuente: string;
  logo_storage_path?: string | null;
  pie_direccion: string;
  pie_telefono: string;
  pie_correo: string;
  pie_web: string;
  plantilla_html_custom?: string | null;
  membrete_pdf_storage_path?: string | null;
  membrete_pdf_filename?: string | null;
  membrete_margen_top?: number | null;
  membrete_margen_bottom?: number | null;
  membrete_margen_left?: number | null;
  membrete_margen_right?: number | null;
  membrete_mostrar_paginacion?: boolean | null;
}

export interface PdfPhotoItem {
  id: string;
  dataUri: string;
  descripcion: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function resolveLogoDataUri(logoStoragePath?: string | null): Promise<string> {
  if (logoStoragePath) {
    try {
      const buf = await downloadPrivateFile(BUCKETS.BRAND, logoStoragePath);
      const ext = logoStoragePath.toLowerCase().endsWith('.svg')
        ? 'image/svg+xml'
        : logoStoragePath.toLowerCase().endsWith('.webp')
          ? 'image/webp'
          : 'image/png';
      return `data:${ext};base64,${buf.toString('base64')}`;
    } catch {
      // Fallback al logo local por defecto
    }
  }

  for (const candidate of LOGO_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      const buf = fs.readFileSync(candidate);
      return `data:image/png;base64,${buf.toString('base64')}`;
    }
  }

  return '';
}

function buildHeaderBarSvg(): string {
  return `
    <div style="display:flex;width:240px;height:14px;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact;">
      <span style="flex:1;background:#E63946;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></span>
      <span style="flex:1;background:#F39C12;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></span>
      <span style="flex:1;background:#F1C40F;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></span>
      <span style="flex:1;background:#00A8D6;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></span>
      <span style="flex:1;background:#1976D2;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></span>
      <span style="flex:1;background:#006B54;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></span>
      <span style="flex:1;background:#009B77;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></span>
    </div>
  `;
}

export function buildReportBodyHtml(params: {
  report: GeneratedReport;
  photos: PdfPhotoItem[];
  brand: BrandConfig;
  logoDataUri: string;
  includeInlineHeaderFooter?: boolean;
  transparentBackground?: boolean;
}): string {
  const {
    report,
    photos,
    brand,
    logoDataUri,
    includeInlineHeaderFooter,
    transparentBackground,
  } = params;
  const primary = brand.color_primario || '#1E3A5F';
  const secondary = brand.color_secundario || '#475569';
  const font = brand.fuente || 'Inter';

  const photoCardsHtml =
    photos.length > 0
      ? `
      <section class="section">
        <h2 class="section-title">Evidencia fotográfica</h2>
        <div class="photo-grid">
          ${photos
            .map(
              (p, idx) => `
              <figure class="photo-card">
                <div class="photo-frame">
                  <img src="${p.dataUri}" alt="Evidencia ${idx + 1}" />
                </div>
                <figcaption class="photo-caption">
                  <span class="photo-index">Foto ${idx + 1}.</span> ${escapeHtml(p.descripcion)}
                </figcaption>
              </figure>
            `
            )
            .join('')}
        </div>
      </section>
    `
      : '';

  const listBlock = (title: string, items: string[]) => `
    <section class="section">
      <h2 class="section-title">${escapeHtml(title)}</h2>
      ${
        items.length > 0
          ? `<ul class="bullet-list">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
          : `<p class="body-text muted">No especificado</p>`
      }
    </section>
  `;

  const inlineHeader = includeInlineHeaderFooter
    ? `
      <div class="preview-header">
        <div>${buildHeaderBarSvg()}</div>
        ${logoDataUri ? `<img src="${logoDataUri}" alt="${escapeHtml(brand.nombre_empresa)}" class="preview-logo" />` : `<strong>${escapeHtml(brand.nombre_empresa)}</strong>`}
      </div>
    `
    : '';

  const inlineFooter = includeInlineHeaderFooter
    ? `
      <div class="preview-footer">
        <div class="footer-dots">
          <span style="background:#38B28B"></span>
          <span style="background:#00A8D6"></span>
          <span style="background:#E0B422"></span>
          <span style="background:#C2185B"></span>
        </div>
        <div>${escapeHtml(brand.pie_telefono)} · ${escapeHtml(brand.pie_direccion)}</div>
        <div>${escapeHtml(brand.pie_correo)} · ${escapeHtml(brand.pie_web)}</div>
      </div>
    `
    : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <style>
    * { box-sizing: border-box; }
    html {
      background: ${transparentBackground ? 'transparent' : '#FFFFFF'};
    }
    body {
      margin: 0;
      padding: ${includeInlineHeaderFooter ? '24px 32px' : '0'};
      font-family: '${escapeHtml(font)}', 'Segoe UI', Arial, sans-serif;
      color: #1E293B;
      font-size: 10.5pt;
      line-height: 1.55;
      background: ${transparentBackground ? 'transparent' : '#FFFFFF'};
    }
    .preview-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      padding-bottom: 14px;
      margin-bottom: 18px;
      border-bottom: 1px solid #E2E8F0;
    }
    .preview-logo {
      height: 54px;
      width: auto;
      object-fit: contain;
    }
    .doc-title-block {
      margin-bottom: 18px;
      padding-bottom: 12px;
      border-bottom: 2px solid ${escapeHtml(primary)};
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .doc-kicker {
      font-size: 8.5pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: ${escapeHtml(secondary)};
      margin-bottom: 4px;
    }
    .doc-title {
      margin: 0;
      font-size: 17pt;
      font-weight: 700;
      color: ${escapeHtml(primary)};
      line-height: 1.25;
    }
    .meta-box {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px 18px;
      background: ${transparentBackground ? 'rgba(248, 250, 252, 0.88)' : '#F8FAFC'};
      border: 1px solid #E2E8F0;
      border-radius: 6px;
      padding: 12px 16px;
      margin-bottom: 20px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .meta-item {
      font-size: 9.5pt;
    }
    .meta-label {
      display: block;
      font-size: 8pt;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: ${escapeHtml(secondary)};
    }
    .meta-value {
      font-weight: 600;
      color: #0F172A;
    }
    .section {
      margin-bottom: 18px;
    }
    .section-title {
      font-size: 12pt;
      font-weight: 700;
      color: ${escapeHtml(primary)};
      border-left: 4px solid ${escapeHtml(primary)};
      padding-left: 10px;
      margin: 0 0 8px 0;
      break-after: avoid;
      page-break-after: avoid;
    }
    .body-text {
      margin: 0;
      text-align: justify;
      white-space: pre-line;
    }
    .muted {
      color: #64748B;
      font-style: italic;
    }
    .bullet-list {
      margin: 0;
      padding-left: 20px;
    }
    .bullet-list li {
      margin-bottom: 5px;
    }
    .photo-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      margin-top: 8px;
    }
    .photo-card {
      margin: 0;
      border: 1px solid #E2E8F0;
      border-radius: 6px;
      padding: 8px;
      background: ${transparentBackground ? 'rgba(255, 255, 255, 0.92)' : '#FFFFFF'};
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .photo-frame {
      width: 100%;
      height: 175px;
      background: #F8FAFC;
      border-radius: 4px;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 8px;
    }
    .photo-frame img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
    }
    .photo-caption {
      font-size: 9pt;
      color: #334155;
      line-height: 1.4;
    }
    .photo-index {
      font-weight: 700;
      color: ${escapeHtml(primary)};
    }
    .preview-footer {
      margin-top: 28px;
      padding-top: 12px;
      border-top: 1px solid #E2E8F0;
      text-align: center;
      font-size: 8.5pt;
      color: ${escapeHtml(primary)};
    }
    .footer-dots {
      display: flex;
      justify-content: center;
      gap: 10px;
      margin-bottom: 6px;
    }
    .footer-dots span {
      width: 8px;
      height: 8px;
      display: inline-block;
      transform: rotate(45deg);
    }
  </style>
</head>
<body>
  ${inlineHeader}

  <div class="doc-title-block">
    <div class="doc-kicker">Informe Técnico de Servicio · ${escapeHtml(brand.nombre_empresa)}</div>
    <h1 class="doc-title">${escapeHtml(report.titulo)}</h1>
  </div>

  <div class="meta-box">
    <div class="meta-item">
      <span class="meta-label">Cliente</span>
      <span class="meta-value">${escapeHtml(report.cliente)}</span>
    </div>
    <div class="meta-item">
      <span class="meta-label">Servicio / Proyecto</span>
      <span class="meta-value">${escapeHtml(report.servicio_o_proyecto)}</span>
    </div>
    <div class="meta-item">
      <span class="meta-label">Sitio o Ubicación</span>
      <span class="meta-value">${escapeHtml(report.sitio)}</span>
    </div>
    <div class="meta-item">
      <span class="meta-label">Fecha del Servicio</span>
      <span class="meta-value">${escapeHtml(report.fecha)}</span>
    </div>
    <div class="meta-item">
      <span class="meta-label">Técnico Responsable</span>
      <span class="meta-value">${escapeHtml(report.tecnico_responsable)}</span>
    </div>
  </div>

  <section class="section">
    <h2 class="section-title">Resumen ejecutivo</h2>
    <p class="body-text">${escapeHtml(report.resumen_ejecutivo)}</p>
  </section>

  ${listBlock('Actividades realizadas', report.actividades_realizadas)}
  ${listBlock('Hallazgos', report.hallazgos)}
  ${photoCardsHtml}
  ${listBlock('Recomendaciones', report.recomendaciones)}

  <section class="section">
    <h2 class="section-title">Conclusiones</h2>
    <p class="body-text">${escapeHtml(report.conclusiones)}</p>
  </section>

  ${inlineFooter}
</body>
</html>`;
}

export async function inspectLetterheadPdf(buffer: Buffer): Promise<{
  pageCount: number;
  widthPt: number;
  heightPt: number;
  formatLabel: string;
}> {
  const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const pageCount = doc.getPageCount();
  if (pageCount === 0) {
    throw new Error('El PDF no contiene páginas.');
  }
  const { width, height } = doc.getPage(0).getSize();
  const isLetter = Math.abs(width - 612) < 8 && Math.abs(height - 792) < 8;
  const isA4 = Math.abs(width - 595.28) < 8 && Math.abs(height - 841.89) < 8;
  const isLegal = Math.abs(width - 612) < 8 && Math.abs(height - 1008) < 8;
  const formatLabel = isLetter
    ? 'Carta'
    : isA4
      ? 'A4'
      : isLegal
        ? 'Oficio'
        : `${Math.round((width * 25.4) / 72)}×${Math.round((height * 25.4) / 72)} mm`;

  return { pageCount, widthPt: width, heightPt: height, formatLabel };
}

function clampMargin(value: number | null | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(400, Math.round(value)));
}

async function mergeWithLetterheadPdf(params: {
  letterheadBytes: Buffer;
  contentBytes: Buffer;
  showPagination: boolean;
  marginBottomPx: number;
  marginRightPx: number;
}): Promise<Buffer> {
  const letterheadDoc = await PDFDocument.load(params.letterheadBytes, {
    ignoreEncryption: true,
  });
  const contentDoc = await PDFDocument.load(params.contentBytes);
  const letterheadPageCount = letterheadDoc.getPageCount();
  if (letterheadPageCount === 0) {
    throw new Error('El PDF del membrete no contiene páginas.');
  }

  const outputDoc = await PDFDocument.create();
  const font = params.showPagination
    ? await outputDoc.embedFont(StandardFonts.Helvetica)
    : null;
  const firstLetterheadIndices = letterheadPageCount > 1 ? [0, 1] : [0];
  const embeddedLetterheads = await outputDoc.embedPdf(
    letterheadDoc,
    firstLetterheadIndices
  );
  const embeddedContentPages = await outputDoc.embedPages(contentDoc.getPages());
  const totalPages = embeddedContentPages.length;
  const marginBottomPt = params.marginBottomPx * 0.75;
  const marginRightPt = params.marginRightPx * 0.75;

  for (let i = 0; i < totalPages; i++) {
    const bgIndex = i === 0 || embeddedLetterheads.length === 1 ? 0 : 1;
    const bgPage = embeddedLetterheads[bgIndex];
    const contentPage = embeddedContentPages[i];
    const targetWidth = bgPage.width;
    const targetHeight = bgPage.height;

    const outPage = outputDoc.addPage([targetWidth, targetHeight]);
    outPage.drawPage(bgPage, {
      x: 0,
      y: 0,
      width: targetWidth,
      height: targetHeight,
    });
    outPage.drawPage(contentPage, {
      x: 0,
      y: 0,
      width: targetWidth,
      height: targetHeight,
    });

    if (font && params.showPagination) {
      const label = `Página ${i + 1} de ${totalPages}`;
      const fontSize = 8;
      const textWidth = font.widthOfTextAtSize(label, fontSize);
      const x = Math.max(12, targetWidth - marginRightPt - textWidth);
      const y = Math.max(10, marginBottomPt - 14);
      outPage.drawText(label, {
        x,
        y,
        size: fontSize,
        font,
        color: rgb(0.39, 0.45, 0.55),
      });
    }
  }

  const mergedBytes = await outputDoc.save();
  return Buffer.from(mergedBytes);
}

export async function generateReportPdfBuffer(params: {
  report: GeneratedReport;
  photos: PdfPhotoItem[];
  brand: BrandConfig;
}): Promise<Buffer> {
  const usePdfLetterhead = Boolean(params.brand.membrete_pdf_storage_path);
  let letterheadBytes: Buffer | null = null;
  let letterheadWidthPt = 612;
  let letterheadHeightPt = 792;

  if (usePdfLetterhead && params.brand.membrete_pdf_storage_path) {
    try {
      letterheadBytes = await downloadPrivateFile(
        BUCKETS.BRAND,
        params.brand.membrete_pdf_storage_path
      );
      const info = await inspectLetterheadPdf(letterheadBytes);
      letterheadWidthPt = info.widthPt;
      letterheadHeightPt = info.heightPt;
    } catch {
      throw new Error(
        'No se pudo cargar o leer el membrete PDF configurado. Revisa el archivo en Administración → Membrete y PDF.'
      );
    }
  }

  const logoDataUri = usePdfLetterhead
    ? ''
    : await resolveLogoDataUri(params.brand.logo_storage_path);

  const html = buildReportBodyHtml({
    report: params.report,
    photos: params.photos,
    brand: params.brand,
    logoDataUri,
    includeInlineHeaderFooter: false,
    transparentBackground: usePdfLetterhead,
  });

  const primary = params.brand.color_primario || '#1E3A5F';
  const showPagination = params.brand.membrete_mostrar_paginacion !== false;

  const headerTemplate = usePdfLetterhead
    ? '<div></div>'
    : `
    <div style="width:100%;padding:0 36px 8px 36px;display:flex;justify-content:space-between;align-items:flex-start;font-family:Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact;">
      <div>${buildHeaderBarSvg()}</div>
      <div>
        ${
          logoDataUri
            ? `<img src="${logoDataUri}" style="height:50px;width:auto;object-fit:contain;" />`
            : `<span style="font-size:12px;font-weight:700;color:${escapeHtml(primary)};">${escapeHtml(params.brand.nombre_empresa)}</span>`
        }
      </div>
    </div>
  `;

  const marginTop = clampMargin(params.brand.membrete_margen_top, 110);
  const marginBottom = clampMargin(params.brand.membrete_margen_bottom, 95);
  const marginLeft = clampMargin(params.brand.membrete_margen_left, 48);
  const marginRight = clampMargin(params.brand.membrete_margen_right, 48);

  const footerTemplate = usePdfLetterhead
    ? showPagination
      ? `
        <div style="width:100%;padding:0 ${marginRight}px 8px ${marginLeft}px;font-family:Arial,sans-serif;font-size:8px;color:#475569;text-align:right;">
          Página <span class="pageNumber"></span> de <span class="totalPages"></span>
        </div>
      `
      : '<div></div>'
    : `
    <div style="width:100%;padding:6px 36px 0 36px;font-family:Arial,sans-serif;font-size:8px;color:${escapeHtml(primary)};text-align:center;border-top:1px solid #E2E8F0;-webkit-print-color-adjust:exact;print-color-adjust:exact;">
      <div style="margin-bottom:3px;-webkit-print-color-adjust:exact;print-color-adjust:exact;">
        <span style="display:inline-block;width:6px;height:6px;background:#38B28B;margin:0 4px;-webkit-print-color-adjust:exact;"></span>
        <span style="display:inline-block;width:6px;height:6px;background:#00A8D6;margin:0 4px;-webkit-print-color-adjust:exact;"></span>
        <span style="display:inline-block;width:6px;height:6px;background:#E0B422;margin:0 4px;-webkit-print-color-adjust:exact;"></span>
        <span style="display:inline-block;width:6px;height:6px;background:#C2185B;margin:0 4px;-webkit-print-color-adjust:exact;"></span>
      </div>
      <div>${escapeHtml(params.brand.pie_telefono)} · ${escapeHtml(params.brand.pie_direccion)}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:2px;">
        <span style="flex:1;text-align:center;">${escapeHtml(params.brand.pie_correo)} · ${escapeHtml(params.brand.pie_web)}</span>
        <span style="color:#64748B;white-space:nowrap;">Página <span class="pageNumber"></span> de <span class="totalPages"></span></span>
      </div>
    </div>
  `;

  const browser = await chromium.launch({
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  let contentPdfBuffer: Buffer;
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle' });
    const pdfUint8 = await page.pdf(
      usePdfLetterhead
        ? {
            width: `${(letterheadWidthPt / 72).toFixed(4)}in`,
            height: `${(letterheadHeightPt / 72).toFixed(4)}in`,
            printBackground: true,
            displayHeaderFooter: false,
            margin: {
              top: `${marginTop}px`,
              bottom: `${marginBottom}px`,
              left: `${marginLeft}px`,
              right: `${marginRight}px`,
            },
          }
        : {
            format: 'Letter',
            printBackground: true,
            displayHeaderFooter: true,
            headerTemplate,
            footerTemplate,
            margin: {
              top: '100px',
              bottom: '88px',
              left: '42px',
              right: '42px',
            },
          }
    );
    contentPdfBuffer = Buffer.from(pdfUint8);
  } finally {
    await browser.close();
  }

  if (usePdfLetterhead && letterheadBytes) {
    return mergeWithLetterheadPdf({
      letterheadBytes,
      contentBytes: contentPdfBuffer,
      showPagination,
      marginBottomPx: marginBottom,
      marginRightPx: marginRight,
    });
  }

  return contentPdfBuffer;
}

export async function generateReportPreviewHtml(params: {
  report: GeneratedReport;
  photos: PdfPhotoItem[];
  brand: BrandConfig;
}): Promise<string> {
  const logoDataUri = await resolveLogoDataUri(params.brand.logo_storage_path);
  return buildReportBodyHtml({
    report: params.report,
    photos: params.photos,
    brand: params.brand,
    logoDataUri,
    includeInlineHeaderFooter: true,
  });
}

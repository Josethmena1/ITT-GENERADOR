import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
}): string {
  const { report, photos, brand, logoDataUri, includeInlineHeaderFooter } = params;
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
    body {
      margin: 0;
      padding: ${includeInlineHeaderFooter ? '24px 32px' : '0'};
      font-family: '${escapeHtml(font)}', 'Segoe UI', Arial, sans-serif;
      color: #1E293B;
      font-size: 10.5pt;
      line-height: 1.55;
      background: #FFFFFF;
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
      background: #F8FAFC;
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
      background: #FFFFFF;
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

export async function generateReportPdfBuffer(params: {
  report: GeneratedReport;
  photos: PdfPhotoItem[];
  brand: BrandConfig;
}): Promise<Buffer> {
  const logoDataUri = await resolveLogoDataUri(params.brand.logo_storage_path);
  const html = buildReportBodyHtml({
    report: params.report,
    photos: params.photos,
    brand: params.brand,
    logoDataUri,
    includeInlineHeaderFooter: false,
  });

  const primary = params.brand.color_primario || '#1E3A5F';
  const headerTemplate = `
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

  const footerTemplate = `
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

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle' });
    const pdfUint8 = await page.pdf({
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
    });
    return Buffer.from(pdfUint8);
  } finally {
    await browser.close();
  }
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

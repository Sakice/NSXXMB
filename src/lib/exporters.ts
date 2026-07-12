import { toCsv } from './csv';

export function downloadText(text: string, fileName: string, type = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type });
  downloadBlob(blob, fileName);
}

export function downloadJson(value: unknown, fileName: string) {
  downloadText(JSON.stringify(value, null, 2), fileName, 'application/json;charset=utf-8');
}

export function downloadCsv<T extends object>(rows: T[], fileName: string) {
  downloadText(
    `\uFEFF${toCsv(rows.map((row) => ({ ...row })) as Array<Record<string, unknown>>)}`,
    fileName.endsWith('.csv') ? fileName : `${fileName}.csv`,
    'text/csv;charset=utf-8',
  );
}

export async function downloadXlsx<T extends object>(rows: T[], fileName: string) {
  const XLSX = await import('xlsx');
  const sheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, '数据');
  XLSX.writeFile(workbook, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

export async function downloadElementImage(element: HTMLElement, fileName: string) {
  const dataUrl = await elementImageDataUrl(element);
  downloadDataUrl(dataUrl, fileName);
}

export async function elementImageDataUrl(element: HTMLElement) {
  const { toPng } = await import('html-to-image');
  const maxDimension = Math.max(element.scrollWidth, element.scrollHeight, 1);
  return toPng(element, {
    cacheBust: true,
    pixelRatio: Math.min(2, 8192 / maxDimension),
    backgroundColor: getComputedStyle(element).backgroundColor || '#101723',
  });
}

export function downloadDataUrl(dataUrl: string, fileName: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
  link.click();
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

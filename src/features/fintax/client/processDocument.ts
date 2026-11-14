import * as pdfjs from 'pdfjs-dist';
import { unzipSync } from 'fflate';
import { emptyDemoFields, extractDemoFields, type DemoFields } from '../shared/demoWorkflow';

if (typeof window !== 'undefined') {
  pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version || '4.10.38'}/build/pdf.worker.min.mjs`;
}

export interface ExtractedPage {
  page: number;
  confidence: number;
  text: string;
}

export interface LocalDocumentExtraction {
  fields: DemoFields;
  confidence: number;
  pageCount: number | null;
  text: string;
  pages: ExtractedPage[];
  note: string;
  ocrEngine: string;
  language: string;
  ocrConfidence: number;
}

export class DocumentProcessingError extends Error {
  constructor(message: string, public readonly code: 'password_required' | 'invalid_pdf' | 'invalid_document' | 'unreadable_document' | 'too_many_pages' | 'unsupported_image' | 'ocr_failed') {
    super(message);
    this.name = 'DocumentProcessingError';
  }
}

const PAGE_LIMIT = 200;
const OCR_PAGE_LIMIT = 10;
const TEXT_LIMIT = 250_000;
const UNREADABLE_DOCUMENT_MESSAGE = 'We could not read this file. Check that it is the correct, uncorrupted document. For a photo or scan, use a clear, upright, well-lit image, then upload it again.';
export type OcrLanguage = 'eng' | 'deu' | 'ara' | 'eng+deu+ara' | 'deu+eng' | 'deu+eng+ara';

type ProgressCallback = (progress: number, stage?: string) => void;

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Document processing was canceled.', 'AbortError');
}

async function createOcrWorker(language: OcrLanguage, onProgress: ProgressCallback) {
  const { createWorker, OEM } = await import('tesseract.js');
  return createWorker(language, OEM.LSTM_ONLY, {
    workerBlobURL: false,
    langPath: '/tessdata',
    gzip: false,
    logger: ({ status, progress }) => {
      if (typeof progress === 'number') onProgress(Math.round(progress * 100), status);
    },
  });
}

async function preprocessImage(file: File): Promise<HTMLCanvasElement> {
  if (/\.heic$/i.test(file.name) || file.type === 'image/heic' || file.type === 'image/heif') {
    throw new DocumentProcessingError('HEIC/HEIF images are not supported in this browser demo. Please convert the photo to JPEG or PNG and upload it again.', 'unsupported_image');
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new DocumentProcessingError('This image could not be opened. Check that it is a valid photo or scan, then upload it again. If it is TIFF or BMP, convert it to JPEG or PNG first.', 'invalid_document');
  }
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    bitmap.close();
    throw new DocumentProcessingError('The browser could not prepare this image for local OCR.', 'ocr_failed');
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const grayscale = pixels.data[index] * 0.299 + pixels.data[index + 1] * 0.587 + pixels.data[index + 2] * 0.114;
    const contrasted = Math.max(0, Math.min(255, (grayscale - 128) * 1.25 + 128));
    pixels.data[index] = contrasted;
    pixels.data[index + 1] = contrasted;
    pixels.data[index + 2] = contrasted;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

function isPdf(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

function extensionOf(file: File): string {
  return file.name.toLowerCase().split('.').pop() ?? '';
}

function containsReadableText(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text);
}

async function validateFileSignature(file: File, extension: string): Promise<void> {
  const header = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const startsWith = (...bytes: number[]) => bytes.every((byte, index) => header[index] === byte);
  const headerText = new TextDecoder('latin1').decode(header);

  if (extension === 'pdf' && !headerText.includes('%PDF-')) {
    throw new DocumentProcessingError('The file contents do not match a valid PDF. Choose the correct document and upload it again.', 'invalid_document');
  }
  if (['xlsx', 'docx'].includes(extension) && !startsWith(0x50, 0x4b, 0x03, 0x04)) {
    throw new DocumentProcessingError(`The file contents do not match a valid ${extension.toUpperCase()} document. Choose the correct file and upload it again.`, 'invalid_document');
  }
  if (['txt', 'csv'].includes(extension)) {
    const isKnownBinary = headerText.startsWith('%PDF-')
      || startsWith(0x50, 0x4b, 0x03, 0x04)
      || startsWith(0x89, 0x50, 0x4e, 0x47)
      || startsWith(0xff, 0xd8, 0xff)
      || startsWith(0x42, 0x4d)
      || startsWith(0x49, 0x49, 0x2a, 0x00)
      || startsWith(0x4d, 0x4d, 0x00, 0x2a);
    const controlBytes = header.filter((byte) => byte === 0 || (byte < 32 && byte !== 9 && byte !== 10 && byte !== 13)).length;
    if (isKnownBinary || (header.length > 0 && controlBytes / header.length > 0.05)) {
      throw new DocumentProcessingError('This does not look like a readable text or CSV file. Choose the correct document and upload it again.', 'invalid_document');
    }
  }
}

function decodeXml(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, code: string) => {
    if (code[0] === '#') {
      const codePoint = code[1].toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : entity;
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[code.toLowerCase()] ?? entity;
  });
}

function xmlText(xml: string): string {
  return [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1])).join('');
}

function spreadsheetText(bytes: Uint8Array): string {
  const files = unzipSync(bytes);
  const sharedStringsXml = files['xl/sharedStrings.xml'];
  const sharedStrings = sharedStringsXml
    ? [...new TextDecoder().decode(sharedStringsXml).matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((match) => xmlText(match[1]))
    : [];
  const sheetNames = Object.keys(files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
  if (!sheetNames.length) throw new Error('The XLSX workbook contains no readable worksheets.');
  const sheets = sheetNames.map((name) => {
    const xml = new TextDecoder().decode(files[name]);
    const rows = [...xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)].map((row) => {
      const values = [...row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((cell) => {
        const type = cell[1].match(/\bt="([^"]+)"/)?.[1];
        const value = cell[2] ?? '';
        if (type === 's') {
          const index = Number(value.match(/<v>([\s\S]*?)<\/v>/)?.[1]);
          return Number.isInteger(index) ? sharedStrings[index] ?? '' : '';
        }
        if (type === 'inlineStr') return xmlText(value);
        const raw = value.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? '';
        return decodeXml(raw);
      });
      return values.join('\t');
    }).filter(Boolean);
    return rows.join('\n');
  }).filter(Boolean);
  return sheets.join('\n\n').slice(0, TEXT_LIMIT);
}

function csvText(source: string): string {
  const rows: string[] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === '"' && quoted && source[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if ((character === ',' || character === ';' || character === '\t') && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row.join('\t'));
      row = [];
      cell = '';
      if (character === '\r' && source[index + 1] === '\n') index += 1;
    } else {
      cell += character;
    }
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row.join('\t'));
  return rows.join('\n').slice(0, TEXT_LIMIT);
}

async function extractOfficeDocument(file: File, onProgress: ProgressCallback): Promise<LocalDocumentExtraction> {
  const extension = extensionOf(file);
  let text = '';
  let engine = 'Local text extraction';
  if (extension === 'xlsx') {
    onProgress(30, 'Reading spreadsheet cells');
    text = spreadsheetText(new Uint8Array(await file.arrayBuffer()));
    engine = 'XLSX cell extraction';
  } else if (extension === 'docx') {
    onProgress(30, 'Reading Word document text');
    const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
    const documentXml = files['word/document.xml'];
    if (!documentXml) throw new Error('The DOCX file does not contain a readable document body.');
    text = [...new TextDecoder().decode(documentXml).matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)]
      .map((paragraph) => xmlText(paragraph[1]))
      .filter(Boolean)
      .join('\n')
      .slice(0, TEXT_LIMIT);
    engine = 'DOCX text extraction';
  } else {
    onProgress(30, extension === 'csv' ? 'Reading CSV rows' : 'Reading text file');
    const content = await file.text();
    text = extension === 'csv' ? csvText(content) : content.slice(0, TEXT_LIMIT).trim();
    engine = extension === 'csv' ? 'CSV cell extraction' : 'Text file extraction';
  }
  if (!containsReadableText(text)) {
    throw new DocumentProcessingError(UNREADABLE_DOCUMENT_MESSAGE, 'unreadable_document');
  }
  const extraction = extractDemoFields(text);
  onProgress(100, 'Extraction complete');
  return {
    ...extraction,
    pageCount: null,
    text,
    pages: [{ page: 1, confidence: 1, text }],
    note: text.trim()
      ? 'Text was extracted locally. Verify every value against the original document.'
      : 'No readable text or cell values were found. Review the original document.',
    ocrEngine: engine,
    language: 'Source language preserved',
    ocrConfidence: 1,
  };
}

export async function processLocalDocument(
  file: File,
  onProgress: ProgressCallback,
  password?: string,
  language: OcrLanguage = 'eng+deu+ara',
  signal?: AbortSignal,
): Promise<LocalDocumentExtraction> {
  throwIfAborted(signal);
  const extension = extensionOf(file);
  if (file.size === 0) {
    throw new DocumentProcessingError('This file is empty. Choose a valid document and upload it again.', 'invalid_document');
  }
  await validateFileSignature(file, extension);
  if (['xlsx', 'csv', 'txt', 'docx'].includes(extension)) {
    try {
      const extraction = await extractOfficeDocument(file, onProgress);
      throwIfAborted(signal);
      return extraction;
    } catch (error) {
      if (signal?.aborted) throw new DOMException('Document processing was canceled.', 'AbortError');
      if (error instanceof DocumentProcessingError) throw error;
      throw new DocumentProcessingError(UNREADABLE_DOCUMENT_MESSAGE, 'invalid_document');
    }
  }
  const pageResults: ExtractedPage[] = [];
  let pageCount: number | null = 1;
  let worker: Awaited<ReturnType<typeof createOcrWorker>> | undefined;
  let terminateWorker: (() => void) | undefined;
  const ocrPages: { page: number; image: HTMLCanvasElement }[] = [];

  if (isPdf(file)) {
    const data = new Uint8Array(await file.arrayBuffer());
    throwIfAborted(signal);
    const loadingTask = pdfjs.getDocument({ data, password, isEvalSupported: false, useWorkerFetch: false });
    let pdf: pdfjs.PDFDocumentProxy;
    try {
      pdf = await loadingTask.promise;
    } catch (error) {
      await loadingTask.destroy();
      if (signal?.aborted) throw new DOMException('Document processing was canceled.', 'AbortError');
      if (error instanceof Error && error.name === 'PasswordException') {
        throw new DocumentProcessingError('This PDF needs a password or the password was incorrect.', 'password_required');
      }
      throw new DocumentProcessingError('The PDF could not be read. Check that it is a valid, uncorrupted PDF.', 'invalid_pdf');
    }
    pageCount = pdf.numPages;
    if (pdf.numPages > PAGE_LIMIT) {
      await pdf.destroy();
      throw new DocumentProcessingError(`This PDF has ${pdf.numPages} pages; this demo accepts a maximum of ${PAGE_LIMIT}.`, 'too_many_pages');
    }
    if (pdf.numPages < 1) {
      await pdf.destroy();
      throw new DocumentProcessingError('The PDF contains no pages.', 'invalid_pdf');
    }

    try {
      let extractedLength = 0;
      let ocrPageCount = 0;
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        throwIfAborted(signal);
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        const text = content.items.map((item) => 'str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : '').join('').trim();
        if (text.length < 20 && ocrPageCount < OCR_PAGE_LIMIT) {
          const viewport = page.getViewport({ scale: 2 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext('2d');
          if (!context) throw new DocumentProcessingError('The browser could not render a scanned PDF page for OCR.', 'ocr_failed');
          await page.render({ canvasContext: context, viewport }).promise;
          ocrPages.push({ page: pageNumber, image: canvas });
          ocrPageCount += 1;
        } else {
          pageResults.push({ page: pageNumber, confidence: text ? 1 : 0, text });
        }
        extractedLength += text.length;
        onProgress(Math.round((pageNumber / pdf.numPages) * 20), 'Reading PDF text');
        if (extractedLength >= TEXT_LIMIT) break;
      }
    } finally {
      await pdf.destroy();
    }
  } else {
    if (!/^image\/(jpeg|png|webp|tiff|bmp)$/i.test(file.type) && !/\.(jpe?g|png|webp|tiff?|bmp)$/i.test(file.name)) {
      throw new DocumentProcessingError('Choose a PDF, JPEG, PNG, WebP, TIFF, BMP, XLSX, CSV, TXT, or DOCX file for local processing.', 'unsupported_image');
    }
    ocrPages.push({ page: 1, image: await preprocessImage(file) });
    throwIfAborted(signal);
  }

  try {
    if (ocrPages.length) {
      throwIfAborted(signal);
      onProgress(20, `Preparing OCR for ${ocrPages.length} page${ocrPages.length === 1 ? '' : 's'}`);
      worker = await createOcrWorker(language, onProgress);
      terminateWorker = () => { void worker?.terminate(); };
      signal?.addEventListener('abort', terminateWorker, { once: true });
      for (let index = 0; index < ocrPages.length; index += 1) {
        throwIfAborted(signal);
        const page = ocrPages[index];
        onProgress(20 + Math.round((index / ocrPages.length) * 70), `Reading page ${page.page}`);
        const result = await worker.recognize(page.image);
        throwIfAborted(signal);
        pageResults.push({
          page: page.page,
          confidence: Math.max(0, Math.min(1, result.data.confidence / 100)),
          text: result.data.text.trim(),
        });
      }
    }
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Document processing was canceled.', 'AbortError');
    if (error instanceof DocumentProcessingError) throw error;
    throw new DocumentProcessingError('Local OCR could not finish. Check that the selected language data is installed under /tessdata, then try again.', 'ocr_failed');
  } finally {
    if (terminateWorker) signal?.removeEventListener('abort', terminateWorker);
    await worker?.terminate();
  }

  throwIfAborted(signal);
  pageResults.sort((left, right) => left.page - right.page);
  const text = pageResults.map((page) => page.text).join('\n').slice(0, TEXT_LIMIT).trim();
  const extraction = text ? extractDemoFields(text) : { fields: emptyDemoFields(), confidence: 0 };
  const ocrPageResults = pageResults.filter((page) => ocrPages.some((ocrPage) => ocrPage.page === page.page));
  const meanOcrConfidence = ocrPageResults.length
    ? ocrPageResults.reduce((total, page) => total + page.confidence, 0) / ocrPageResults.length
    : 1;
  if (!containsReadableText(text) || (ocrPageResults.length > 0 && meanOcrConfidence < 0.2)) {
    throw new DocumentProcessingError(UNREADABLE_DOCUMENT_MESSAGE, 'unreadable_document');
  }
  const note = !text
    ? 'No readable text was found. Review the original and enter the fields manually.'
    : `Text was read locally with ${ocrPages.length ? 'Tesseract OCR' : 'the PDF text layer'}. Verify every extracted field against the original${pageCount && pageCount > OCR_PAGE_LIMIT && ocrPages.length === OCR_PAGE_LIMIT ? `; OCR is capped at ${OCR_PAGE_LIMIT} scanned pages per PDF` : ''}${language.includes('ara') ? '. Arabic OCR language data was requested and may be inaccurate' : ''}.`;

  onProgress(100, 'Extraction complete');
  return {
    ...extraction,
    confidence: Math.max(0, Math.min(1, extraction.confidence * meanOcrConfidence)),
    pageCount,
    text,
    pages: pageResults,
    note,
    ocrEngine: ocrPages.length ? 'Tesseract.js' : 'PDF text layer',
    language: language.includes('ara') ? 'English, German, Arabic' : language === 'eng' ? 'English' : language === 'deu' ? 'German' : 'German, English',
    ocrConfidence: meanOcrConfidence,
  };
}

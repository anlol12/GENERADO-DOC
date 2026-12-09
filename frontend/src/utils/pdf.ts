export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const UPLOAD_ACCEPT = `.pdf,.docx,application/pdf,${DOCX_MIME}`;
export const UNSUPPORTED_FORMAT = 'Formato no soportado. Sube un archivo .pdf o .docx';

export function isPdf(file: File): boolean {
  return file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
}

export function isDocx(file: File): boolean {
  return file.name.toLowerCase().endsWith('.docx') || file.type === DOCX_MIME;
}

export function isSupportedUpload(file: File): boolean {
  return isPdf(file) || isDocx(file);
}

/** Formato original con el que se subió el documento (el servidor siempre guarda un PDF). */
export function documentFormat(fileName: string): 'PDF' | 'DOCX' {
  return fileName.toLowerCase().endsWith('.docx') ? 'DOCX' : 'PDF';
}

/** Nombre con el que se trabaja el archivo ya convertido: un .docx se sirve como .pdf. */
export function pdfFileName(fileName: string): string {
  return fileName.toLowerCase().endsWith('.docx') ? fileName.replace(/\.docx$/i, '.pdf') : fileName;
}

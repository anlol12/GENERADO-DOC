import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export async function renderPdfPages(
  file: File,
  mount: HTMLElement,
  isCancelled: () => boolean,
  scale: number,
  onPage?: (page: pdfjsLib.PDFPageProxy) => Promise<void> | void,
  onPageRendered?: () => void,
): Promise<void> {
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });
  try {
    const pdf = await loadingTask.promise;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    for (let n = 1; n <= pdf.numPages; n++) {
      if (isCancelled()) return;
      if (n > 1) await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale });
      if (onPage) await onPage(page);
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.display = 'block';
      canvas.style.maxWidth = '100%';
      canvas.style.height = 'auto';
      const wrap = document.createElement('div');
      wrap.dataset.pageIndex = String(n);
      wrap.className = 'mx-auto mb-4 bg-white shadow-md';
      wrap.style.width = `${viewport.width}px`;
      wrap.style.height = 'auto';
      wrap.style.maxWidth = '100%';
      wrap.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
      wrap.appendChild(canvas);
      if (isCancelled()) return;
      mount.appendChild(wrap);
      await page.render({
        canvas,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      }).promise;
      if (onPageRendered) requestAnimationFrame(onPageRendered);
    }
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}

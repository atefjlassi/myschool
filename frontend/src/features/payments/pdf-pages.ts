'use client';

/**
 * The pages of a PDF as pictures, for the screen and for the printer. Phone browsers do not show a
 * PDF inside a page (F-105 design, gap 2). pdf.js and its worker are loaded here only, from our own
 * origin; the "legacy" build also runs on older phones.
 */
const SCALE = 200 / 72; // 200 dpi: sharp on paper

export async function pdfPages(pdf: Blob): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await pdf.arrayBuffer()) });
  const urls: string[] = [];
  try {
    const document = await task.promise;
    for (let n = 1; n <= document.numPages; n++) {
      const page = await document.getPage(n);
      const viewport = page.getViewport({ scale: SCALE });
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const picture = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
      if (!picture) throw new Error('No picture of the page');
      urls.push(URL.createObjectURL(picture));
    }
    return urls;
  } catch (e) {
    for (const url of urls) URL.revokeObjectURL(url);
    throw e;
  } finally {
    await task.destroy();
  }
}

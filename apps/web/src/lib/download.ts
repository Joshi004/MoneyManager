/**
 * Save a generated file (CSV, SQL backup, JSON Lines). A Blob link with `download` works on the Mac and on
 * iOS Safari 13+; where a browser can't download (some installed iOS web apps), the share sheet
 * is offered instead, which can save to Files. Resolves to false only when the share sheet was
 * cancelled (nothing saved).
 */
export async function saveFile(name: string, content: string, type: string): Promise<boolean> {
  const file = new File([content], name, { type });
  const standalone =
    typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches;
  const ios = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (standalone && ios && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      // Cancelling the share sheet isn't an error; anything else falls back to a download.
      if (e instanceof DOMException && e.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  // A browser download can't be confirmed; it counts as saved.
  return true;
}

export const CSV_TYPE = 'text/csv;charset=utf-8';
export const SQL_TYPE = 'application/sql';
export const JSONL_TYPE = 'application/jsonl';

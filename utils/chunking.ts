/** Chunking parameters shared by App (extraction) and TextAnalysisView (stats). */
export const CHUNK_SIZE = 32000;
export const CHUNK_OVERLAP = 1000;

/** Split text into overlapping chunks of at most `size` chars. Empty text gives no chunks. */
export const splitIntoChunks = (text: string, size = CHUNK_SIZE, overlap = CHUNK_OVERLAP): string[] => {
  const chunks: string[] = [];
  const step = size - overlap;
  for (let i = 0; i < text.length; i += step) {
    chunks.push(text.substring(i, i + size));
    // Last chunk reached the end: another one would be pure overlap.
    if (i + size >= text.length) break;
  }
  return chunks;
};

/** Stats of the full extracted text, computed before any truncation for storage. */
export interface TextStats {
  words: number;
  chars: number;
  chunks: number;
}

export const countWords = (text: string): number => {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
};

/** Pass `chunkCount` when the chunks were already split, to avoid splitting twice. */
export const computeTextStats = (text: string, chunkCount?: number): TextStats => ({
  words: countWords(text),
  chars: text.length,
  chunks: chunkCount ?? splitIntoChunks(text).length,
});

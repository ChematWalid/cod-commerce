import { IMPORT_FORMATS, IMPORT_MAX_BYTES, type ImportFormat } from '@cod/shared';

interface NamedFile {
  readonly name: string;
  readonly size: number;
}

export const SHEET_FILE_ACCEPT = IMPORT_FORMATS.map((format) => `.${format}`).join(',');

export const formatOf = ({ name }: NamedFile): ImportFormat | null =>
  IMPORT_FORMATS.find((format) => name.toLowerCase().endsWith(`.${format}`)) ?? null;

export function fileProblemOf(file: NamedFile): string | null {
  if (formatOf(file) === null) return 'inventory.file-type';
  if (file.size === 0) return 'inventory.file-empty';
  return file.size > IMPORT_MAX_BYTES ? 'inventory.code-sheet-too-large' : null;
}

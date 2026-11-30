import { ImageIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** Stands in a list row for an item with no image yet: a muted tile with an image glyph, sized by `className`. */
export function ThumbnailPlaceholder({ className }: { readonly className: string }): ReactNode {
  return (
    <span aria-hidden className={`${className} bg-muted text-muted-foreground grid place-items-center`}>
      <ImageIcon className="size-4" />
    </span>
  );
}

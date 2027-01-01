import { useRef, type ComponentProps } from 'react';
import { AppButton } from './AppButton.tsx';

/**
 * A button that opens the system's file picker (PLAT-R27): a real one, so Tab reaches it, ↵, Space and N press it, and a
 * screen reader names it, where a label around the field answered only a pointer. The field itself is never shown; it
 * stands before the button, which so stays the last of its row. `busy` dims it and opens nothing, and keeps the focus on
 * it. The same files can be picked again.
 */
export function FileButton({
  accept,
  multiple,
  busy = false,
  testId,
  onFiles,
  className,
  ...button
}: { accept: string; multiple?: boolean; busy?: boolean; testId: string; onFiles: (files: File[]) => void } & Pick<
  ComponentProps<typeof AppButton>,
  'variant' | 'className' | 'children' | 'title' | 'aria-label'
> & { 'data-new'?: string }) {
  const field = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={field}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        disabled={busy}
        data-testid={testId}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
      <AppButton
        {...button}
        aria-disabled={busy || undefined}
        onClick={() => field.current?.click()}
        className={`${className ?? ''} ${busy ? 'opacity-50 cursor-default! pointer-events-none' : ''}`}
      />
    </>
  );
}

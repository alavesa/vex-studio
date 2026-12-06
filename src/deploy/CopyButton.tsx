import { useState } from 'react';
import { copyText } from './download';

export function CopyButton({ text, label = 'Copy', className = 'btn' }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        const ok = await copyText(text);
        setDone(ok);
        setTimeout(() => setDone(false), 1500);
      }}
      aria-label={`${label} to clipboard`}
    >
      {done ? '✓ Copied' : label}
    </button>
  );
}

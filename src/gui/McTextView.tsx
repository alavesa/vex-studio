import { parseMcText } from './mcText';

/** Renders Minecraft & colour-coded text as styled spans. */
export function McText({ text, defaultColor = '#FFFFFF', className = '' }: { text: string; defaultColor?: string; className?: string }) {
  const segs = parseMcText(text, defaultColor);
  return (
    <span className={`mc-text ${className}`}>
      {segs.map((s, i) => (
        <span
          key={i}
          className={[s.bold ? 'b' : '', s.italic ? 'i' : '', s.underline ? 'u' : '', s.strike ? 's' : ''].join(' ')}
          style={{ color: s.color }}
        >
          {s.obfuscated ? s.text.replace(/./g, '▒') : s.text}
        </span>
      ))}
    </span>
  );
}

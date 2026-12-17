import { useRef } from 'react';

let nextId = 0;

/**
 * An SVG definition id (gradient, clip path) unique to this drawing. On iOS,
 * react-native-svg can resolve `url(#id)` to a same-named definition in another
 * Svg on screen, so fixed ids like "g" leak between drawings.
 */
export function useSvgId(prefix: string): string {
  const ref = useRef<string | null>(null);
  if (!ref.current) ref.current = `${prefix}${++nextId}`;
  return ref.current;
}

import { useEffect, useRef, type ReactNode } from 'react';
import { MAP_H, MAP_W } from '../lib/stateShapes';

/** The part of the drawing the card can cover from the top right corner. On tablets it takes a third of the width. */
export function underCard([x, y]: [number, number]): boolean {
  return x > MAP_W * 0.55 && y < MAP_H * 0.55;
}

/** Holds the map's place while its outlines load, so nothing below it moves. */
export function MapSpace() {
  return <div className="mt-3" style={{ aspectRatio: `${MAP_W} / ${MAP_H}` }} />;
}

interface Props {
  /** Center of the state shown, in the map's 975×610 drawing space. */
  anchor: [number, number];
  /** Called on a press outside the map. iOS sends no mouseleave for one. */
  onDismiss: () => void;
  children: ReactNode;
}

/**
 * Details of the hovered, focused or tapped state on the companion maps. The
 * parent must be the map's `relative` box. On phones the card is wider than
 * half the map, so it hangs below it (the surrounding card needs a z-index to
 * keep the next one from covering it); from sm up it takes the top right
 * corner, or the top left one when the state itself is in the northeastern part of the map.
 */
export function MapTooltip({ anchor, onDismiss, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  });

  useEffect(() => {
    const onPress = (e: PointerEvent) => {
      const map = ref.current?.parentElement;
      if (map && !map.contains(e.target as Node)) dismiss.current();
    };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, []);

  return (
    <div
      ref={ref}
      className={
        'absolute z-10 top-full mt-1 inset-x-0 sm:mt-0 sm:top-2 sm:w-56 bg-white border border-stone-200 rounded-xl px-3 py-2.5 shadow-lg text-sm pointer-events-none ' +
        (underCard(anchor) ? 'sm:left-2 sm:right-auto' : 'sm:right-2 sm:left-auto')
      }
    >
      {children}
    </div>
  );
}

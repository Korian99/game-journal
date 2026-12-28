import { useLayoutEffect, useRef } from "react";

const positions = new Map<string, number>();

/**
 * Keeps how far a box was scrolled while the reader visits another screen.
 * Its content can arrive in steps, so it is tried again as the content grows.
 */
export function useKeptScroll(key: string, visible: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const placed = useRef<number | null>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    const target = positions.get(key) ?? 0;
    if (!box || !visible || !target) return;
    const observer = new ResizeObserver(place);
    function place() {
      // The reader scrolled since the last try, so their position wins.
      if (placed.current !== null && box!.scrollTop !== placed.current) return observer.disconnect();
      box!.scrollTop = target;
      placed.current = box!.scrollTop;
      if (Math.abs(placed.current - target) <= 1) observer.disconnect();
    }
    place();
    if (box.firstElementChild) observer.observe(box.firstElementChild);
    return () => {
      observer.disconnect();
      placed.current = null;
    };
  }, [key, visible]);
  return {
    ref,
    onScroll: () => {
      const top = ref.current?.scrollTop;
      if (visible && top !== undefined && top !== placed.current) positions.set(key, top);
    },
  };
}

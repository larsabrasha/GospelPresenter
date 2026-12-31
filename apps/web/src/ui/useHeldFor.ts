import { useEffect, useState } from 'react';

/** Whether `holds` has been true for `ms` without a break; false at once as it ends. What lasts a moment only never flashes by. */
export function useHeldFor(holds: boolean, ms: number): boolean {
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (!holds) return;
    const timer = setTimeout(() => setLong(true), ms);
    return () => {
      clearTimeout(timer);
      setLong(false);
    };
  }, [holds, ms]);
  return holds && long;
}

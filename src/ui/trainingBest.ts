const KEY = 'saltline.camp-pendleton.best';

/** The best final time on the obstacle course, or null before the first run. The title page reads it too. */
export const bestRun = (): number | null => { try { return Number(localStorage.getItem(KEY)) || null; } catch { return null; } };

export const saveRun = (total: number): { time: number; beaten: boolean } => {
  const old = bestRun(), beaten = old === null || total < old;
  if (beaten) try { localStorage.setItem(KEY, String(total)); } catch { /* Private windows may refuse. */ }
  return { time: beaten ? total : old, beaten };
};

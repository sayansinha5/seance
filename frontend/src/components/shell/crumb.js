import { createContext, useContext, useEffect } from 'react';

// Lets a page name itself in the top bar. The app shell provides a setter; a page such as a summon's
// details calls `usePageCrumb(name)` to show its project name after "Summon ›". The name is cleared
// when the page goes away.
export const CrumbContext = createContext(null);

export function usePageCrumb(label) {
  const setCrumb = useContext(CrumbContext);
  useEffect(() => {
    if (!setCrumb) return undefined;
    setCrumb(label || null);
    return () => setCrumb(null);
  }, [setCrumb, label]);
}

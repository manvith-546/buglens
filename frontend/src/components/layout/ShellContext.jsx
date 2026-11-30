import { createContext, useContext, useEffect } from 'react';

export const ShellContext = createContext({
  projects: [],
  reloadProjects: () => {},
  status: null,
  setCrumbs: () => {},
});

export function useShell() {
  return useContext(ShellContext);
}

/** Pages declare their breadcrumb trail; the top bar renders it. */
export function useCrumbs(crumbs) {
  const { setCrumbs } = useShell();
  const key = JSON.stringify(crumbs);
  useEffect(() => {
    setCrumbs(crumbs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, setCrumbs]);
}

import type { Sheet } from '../model/types';
import { useProjectStore } from './projectStore';
import { useUiStore } from './uiStore';

/** The sheet currently shown in the viewer, or null. */
export function useActiveSheet(): Sheet | null {
  const id = useUiStore((s) => s.activeSheetId);
  return useProjectStore((s) => s.project?.sheets.find((sh) => sh.id === id) ?? null);
}

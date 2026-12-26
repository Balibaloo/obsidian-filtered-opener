export type FilterSet = {
  name: string;
  includePathName: string;
  excludePathName: string;
}

export type NoteFilterSet = FilterSet & {
  /** Permanent id, kept when the set is renamed. The set's command is named after it, so hotkeys survive a rename */
  id?: string;
  includeNoteName: string;
  excludeNoteName: string;
  includeTags: string;
  excludeTags: string;
}

export type FolderFilterSet = FilterSet & {
  rootFolder: string;
  depth: number, 
  includeParents: boolean;
  includeFolderName: string;
  excludeFolderName: string;
}
export const ASCENSION_RECORDS_TOP_SIZE = 3;

export interface AscensionRecordLine {
  rank: number;
  displayName: string;
  characterId: string;
  characterName: string;
  time: string;
  achievedAt: Date | null;
}

export interface AscensionCourseRecords {
  name: string;
  difficulty: string;
  top: AscensionRecordLine[];
}

export type AscensionRecordsSource = (limit: number) => Promise<AscensionCourseRecords[]>;

import { characterById, DEFAULT_CHARACTER_ID } from '../../features/ascension/characters';
import { COURSES } from '../../features/ascension/game/courses';
import { formatRunTime } from '../../features/ascension/game/run-time';
import { AscensionRecordRepository } from '../../features/ascension/repositories/ascension-record.repository';
import { rankRecords } from '../../features/ascension/services/ascension.service';
import type { AscensionRecordsSource } from '../../features/refuge/refuge-records.types';

function recordCharacter(id: string) {
  const character = characterById(id) ?? characterById(DEFAULT_CHARACTER_ID)!;
  return { characterId: character.id, characterName: character.name };
}

export const ascensionRecordsSource: AscensionRecordsSource = limit =>
  Promise.all(
    COURSES.map(async course => {
      const records = await AscensionRecordRepository.top(course, limit);
      const top = rankRecords(records).map((entry, i) => ({
        rank: entry.rank,
        displayName: entry.displayName,
        ...recordCharacter(entry.characterId),
        time: formatRunTime(entry.bestMs),
        achievedAt: records[i].achievedAt ?? null,
      }));
      return { name: course.name, difficulty: course.difficulty, top };
    }),
  );

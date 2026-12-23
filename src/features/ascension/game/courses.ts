export interface AscensionCourse {
  id: string;
  name: string;
  seed: number;
}

export const CURRENT_COURSE: AscensionCourse = { id: 'ridge-1', name: 'Le Ridge', seed: 20261223 };

const COURSES: AscensionCourse[] = [CURRENT_COURSE];

export const courseById = (id: string) => COURSES.find(course => course.id === id) ?? null;

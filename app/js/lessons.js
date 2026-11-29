// LESSONS PLUG-IN POINT (the only one for lessons, mini-lessons and flashcards)
// data/lessons holds no lessons yet. When the publish tool adds them, it
// also lists them in data/questions/index.json as "lessons": { "count": n }.
// Then loadLessons() reads data/lessons/index.json once, and:
//  - the Learn tab can show them (instead of "coming later"),
//  - lessonFor(question) can return the mini-lesson for a missed question
//    (matched by its lesson_title), shown after the reasons.
// No reader is built here for a lesson format that does not exist yet.

import { PATHS } from './engine/data.js';

let lessons = null;

export function lessonsAvailable(index) {
  return !!(index && index.lessons && Number(index.lessons.count) > 0);
}

export async function loadLessons(getJson, index) {
  if (!lessonsAvailable(index)) return null;
  if (!lessons) lessons = await getJson(PATHS.lessonsIndex);
  return lessons;
}

export function lessonFor(/* question */) {
  return null;
}

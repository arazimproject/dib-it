import { selectedGroups, type CatalogCourses, type CatalogGroup } from "./catalog"
import { collectExams, parseDateString, type CourseExam } from "./exams"
import type { DibItCourse } from "./models"
import { MILLISECONDS_IN_DAY, parseTime } from "./utilities"

/** One weekly meeting. Minutes are counted from midnight. */
export interface LessonSlot {
  courseId: string
  semester: string
  day: string
  start: number
  end: number
}

/** What the student already has in one semester. Only selected groups occupy time. */
export interface PlanSemester {
  semester: string
  catalog: CatalogCourses
  courses: DibItCourse[]
  slots: LessonSlot[]
  /** Courses with a selected group that left the catalog, or whose times are missing or contradictory, so `slots` lacks them. */
  unverified: string[]
  scheduledExams: CourseExam[]
}

/** A course the student is considering, or one that is already in the schedule. */
export interface PlanCandidate {
  id: string
  /** Groups already chosen; lesson types without a chosen group stay open. */
  selected: readonly string[]
  /** Groups that continue into the other semester of the same year. */
  annual: readonly string[]
}

interface GroupOption {
  group: string
  type: string
  slots: LessonSlot[]
  /** False when some meeting time is unpublished, contradictory or not loaded. */
  complete: boolean
}

export type LessonFit =
  | { status: "fits" }
  /**
   * hours: a group still to be chosen has unknown times. selected: only groups already chosen do.
   * types: only a lesson type that may not be required is blocked, or the course's own types always overlap.
   */
  | { status: "unknown"; reason: "hours" | "selected" | "types" }
  /** selected: the groups already chosen are what clashes, not only groups that are still open. */
  | { status: "clash"; selected: boolean; types: string[]; clashes: LessonSlot[] }

/**
 * How much it matters that two sittings are close, by which sittings they are:
 * 3 — both מועד א', 2 — מועד א' and מועד ב', 1 — both מועד ב', 0 — any special or later sitting.
 */
export type ExamImpact = 0 | 1 | 2 | 3

/** One sitting of the candidate beside one scheduled exam of another course. */
export interface ExamPair {
  own: CourseExam
  exam: CourseExam
  name: string
  days: number
  impact: ExamImpact
}

const groupSlots = (courseId: string, semester: string, group?: CatalogGroup) => {
  const lessons = group?.status === "ready" ? group.data.lessons ?? [] : []
  const slots = lessons.flatMap((lesson): LessonSlot[] => {
    const times = lesson.time?.split("-") ?? []
    const start = parseTime(times[0]), end = parseTime(times[1])
    return times.length === 2 && /^[א-ו]$/.test(lesson.day ?? "") && start !== undefined && end !== undefined && end > start
      ? [{ courseId, semester, day: lesson.day!, start, end }] : []
  })
  return { slots, complete: lessons.length > 0 && slots.length === lessons.length }
}

const overlap = (a: LessonSlot, b: LessonSlot) =>
  a.semester === b.semester && a.day === b.day && a.start < b.end && b.start < a.end

const anyOverlap = (a: readonly LessonSlot[], b: readonly LessonSlot[]) =>
  a.some(slot => b.some(other => overlap(slot, other)))

export const planSemester = (semester: string, catalog: CatalogCourses, courses: DibItCourse[]): PlanSemester => {
  const selected = courses.flatMap(course => selectedGroups(course, catalog[course.id])
    .map(group => ({ id: course.id, ...groupSlots(course.id, semester, group) })))
  return {
    semester, catalog, courses,
    slots: selected.flatMap(({ slots }) => slots),
    unverified: [...new Set(courses.map(course => course.id).filter((id, index) =>
      courses[index]!.groups?.some(group => !catalog[id]?.groups.has(group))
      || selected.some(group => group.id === id && !group.complete)))],
    scheduledExams: collectExams(courses, catalog),
  }
}

/** Pick one option from every choice so that no two picks overlap. */
const findCombination = (choices: GroupOption[][], chosen: GroupOption[] = []): GroupOption[] | undefined => {
  const [next, ...rest] = choices
  if (!next) return chosen
  return next
    .filter(option => !chosen.some(other => anyOverlap(option.slots, other.slots)))
    .reduce<GroupOption[] | undefined>((found, option) => found ?? findCombination(rest, [...chosen, option]), undefined)
}

/**
 * The source does not say which lesson types are required. Some courses list a seminar or personal
 * guidance at the very hour of their lecture, so those types cannot prove that a course does not fit.
 */
const possiblyRequired = (types: string[], open: string[]): string[][] => {
  if (types.length < 2) return []
  const needed = open.filter(type => type !== "הדרכה אישית")
  const alternatives = ["שיעור", "סמינר"]
  return [needed, ...alternatives.every(type => types.includes(type))
    ? alternatives.map(skipped => needed.filter(type => type !== skipped)) : []]
}

/**
 * A course fits when one group of every lesson type (lecture, tutorial, ...) can be attended
 * together with the rest of the schedule. Annual groups must fit in both semesters, because
 * their meeting times may differ between them.
 */
export const lessonFit = (candidate: PlanCandidate, current: PlanSemester, other?: PlanSemester): LessonFit => {
  const { id, selected, annual } = candidate
  const options = [...current.catalog[id]?.groups.values() ?? []].map((group): GroupOption => {
    const here = groupSlots(id, current.semester, group)
    const there = annual.includes(group.group)
      ? groupSlots(id, other?.semester ?? "", other?.catalog[id]?.groups.get(group.group))
      : { slots: [], complete: true }
    const data = group.status === "ready" ? group.data : group.records[0]
    return {
      group: group.group,
      type: data?.lessons?.[0]?.type ?? "",
      slots: [...here.slots, ...there.slots],
      complete: here.complete && there.complete,
    }
  })
  if (!options.length) return { status: "unknown", reason: "hours" }

  const chosen = options.filter(option => selected.includes(option.group))
  const types = [...new Set(options.map(option => option.type))]
  const openTypes = types
    .filter(type => !chosen.some(option => option.type === type))
  const choicesFor = (open: string[]) => [
    ...chosen.map(option => [option]),
    ...open.map(type => options.filter(option => option.type === type)),
  ]
  const choices = choicesFor(openTypes)
  const busy = [...current.slots, ...other?.slots ?? []].filter(slot => slot.courseId !== id)
  const onlyFree = (from: GroupOption[][]) => from.map(choice => choice.filter(option => !anyOverlap(option.slots, busy)))
  const free = onlyFree(choices)

  if (findCombination(free.map(choice => choice.filter(option => option.complete)))) return { status: "fits" }
  if (findCombination(free)) {
    const openComplete = free.map(choice => choice.filter(option => option.complete || chosen.includes(option)))
    return { status: "unknown", reason: findCombination(openComplete) ? "selected" : "hours" }
  }
  if (possiblyRequired(types, openTypes).some(open => findCombination(onlyFree(choicesFor(open))))) {
    return { status: "unknown", reason: "types" }
  }

  // With no blocked type, every type has a free group but those groups overlap one another.
  const blocked = choices.filter((_, index) => !free[index]!.length)
  const clashSelected = !findCombination(onlyFree(choicesFor([])))
  // Groups that could never be combined, whatever the schedule, cannot all be required.
  if (!blocked.length && !clashSelected && !findCombination(choices)) return { status: "unknown", reason: "types" }
  const blockedSlots = blocked.flat().flatMap(option => option.slots)
  return {
    status: "clash",
    selected: clashSelected,
    types: [...new Set((blocked.length ? blocked : choices).flat().map(option => option.type))],
    clashes: busy.filter(slot => blockedSlots.some(own => overlap(own, slot))),
  }
}

/** Every sitting of the course, beside the semester it must be compared with. */
const candidateSittings = ({ id, selected, annual }: PlanCandidate, current: PlanSemester, other?: PlanSemester) => {
  const chosenAnnual = annual.filter(group => selected.includes(group))
  return [
    { semester: current, exams: selected.length
      ? collectExams([{ id, groups: [...selected] }], current.catalog)
      : collectExams([{ id }], current.catalog, "catalog") },
    // An annual course brings the exams of its other semester too.
    ...other && annual.length && (!selected.length || chosenAnnual.length) ? [{ semester: other,
      exams: collectExams([{ id, groups: [...selected.length ? chosenAnnual : annual] }], other.catalog) }] : [],
  ].flatMap(({ semester, exams }) => exams.map(own => ({ semester, own })))
}

const examImpact = (a: CourseExam, b: CourseExam): ExamImpact => {
  const second = [a, b].filter(exam => exam.moed === "ב").length
  // An exam without a listed sitting is the course's only one, so it counts as the first.
  const regular = [a, b].every(exam => ["", "א", "ב"].includes(exam.moed))
  return !regular ? 0 : second === 0 ? 3 : second === 1 ? 2 : 1
}

/** A home exam lasts until its submission date, which the source writes only inside the exam type. */
const examEnd = ({ date, type }: CourseExam) => {
  const due = parseDateString(/הגשה: (\d{1,2}\/\d{1,2}\/\d{4})/.exec(type)?.[1])
  return due && due > date ? due : date
}

/** Days from the end of the earlier exam to the start of the later one; 0 when they share a day. */
const daysBetween = (a: CourseExam, b: CourseExam) => Math.max(0, Math.round(Math.max(
  b.date.getTime() - examEnd(a).getTime(), a.date.getTime() - examEnd(b).getTime(),
) / MILLISECONDS_IN_DAY))

/**
 * One comparison behind every exam badge. Clashes are same-day pairs, most important first.
 * Gaps hold the closest pair of each importance; special sittings are left out because
 * they are rarely taken, so `gaps[0]` is the distance that matters most.
 */
export const compareExams = (candidate: PlanCandidate, current: PlanSemester, other?: PlanSemester) => {
  const sittings = candidateSittings(candidate, current, other)
  const pairs = sittings.flatMap(({ semester, own }) => semester.scheduledExams
    .filter(exam => exam.course.id !== candidate.id)
    .map((exam): ExamPair => ({
      own, exam,
      name: semester.catalog[exam.course.id]?.name ?? exam.course.id,
      days: daysBetween(own, exam),
      impact: examImpact(own, exam),
    })))
  return {
    sittings: sittings.length,
    clashes: pairs.filter(pair => pair.days === 0).sort((a, b) => b.impact - a.impact),
    gaps: ([3, 2, 1] as const).flatMap(impact =>
      pairs.filter(pair => pair.impact === impact).sort((a, b) => a.days - b.days).slice(0, 1)),
  }
}

/** Ascending order puts the course that disturbs the exam period least first. */
export const examSortKey = ({ sittings, clashes, gaps }: ReturnType<typeof compareExams>): number[] => {
  const worst = clashes[0]?.impact ?? -1
  // A clash between regular sittings outweighs any gap; a special sitting only breaks ties.
  return sittings === 0 ? [-1] : [Math.max(0, worst), -(gaps[0]?.days ?? 0), worst]
}

export const compareKeys = (a: readonly number[], b: readonly number[]) =>
  a.map((value, index) => value - (b[index] ?? 0)).find(difference => difference !== 0) ?? 0

/** For a course missing from this semester: the other semester this year, the next one, or the last one. */
export const alternativeSemester = (semesters: readonly string[] | undefined, semester: string) => {
  const offered = [...semesters ?? []].filter(value => value !== semester).sort()
  const sameYear = offered.find(value => value.slice(0, 4) === semester.slice(0, 4))
  const next = sameYear ?? offered.find(value => value > semester)
  const last = offered[offered.length - 1]
  return next ? { semester: next, past: false } : last ? { semester: last, past: true } : undefined
}

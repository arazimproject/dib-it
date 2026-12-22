import type { CatalogCourses, CatalogGroup } from "./catalog"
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

interface GroupOption {
  slots: LessonSlot[]
  /** False when some meeting time is unpublished, contradictory or not loaded. */
  complete: boolean
}

/** One group has to be picked from the options of every choice. */
interface GroupChoice {
  type: string
  options: GroupOption[]
}

/** A course the student intends to take. Which of its groups were chosen does not matter here. */
interface ScheduledCourse {
  id: string
  semester: string
  annual: readonly string[]
  choices: GroupChoice[]
}

/** What the student intends to take in one semester. */
export interface PlanSemester {
  semester: string
  catalog: CatalogCourses
  scheduled: ScheduledCourse[]
  /** Scheduled courses without full published times, which therefore cannot rule anything out. */
  unverified: string[]
  scheduledExams: CourseExam[]
}

/** A course the student is considering, or one that is already in the schedule. */
export interface PlanCandidate {
  id: string
  /** Groups that continue into the other semester of the same year. */
  annual: readonly string[]
}

/** A scheduled course that leaves no room for the candidate, and its unavoidable meetings that are in the way. */
export interface Blocker {
  courseId: string
  semester: string
  slots: LessonSlot[]
}

export type LessonFit =
  | { status: "fits" }
  /** hours: some group has unknown times. types: only a lesson type that may not be required is in the way. */
  | { status: "unknown"; reason: "hours" | "types" }
  /** No choice of groups works. Without blockers, the course fits beside each scheduled course but not beside all of them. */
  | { status: "clash"; types: string[]; blockers: Blocker[] }

/**
 * Which sittings are compared. The first two cases have equal priority but different labels.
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

/** One choice for every lesson type (lecture, tutorial, ...), without groups that meet at the same hours. */
const groupChoices = (groups: { type: string; option: GroupOption }[]): GroupChoice[] =>
  [...new Set(groups.map(({ type }) => type))].map(type => ({
    type,
    options: [...new Map(groups.filter(group => group.type === type)
      .map(({ option }) => [JSON.stringify([option.complete, option.slots]), option])).values()],
  }))

const groupType = (group: CatalogGroup) =>
  (group.status === "ready" ? group.data : group.records[0])?.lessons?.[0]?.type ?? ""

/**
 * The source does not say which lesson types are required. Some courses list a seminar or personal
 * guidance at the very hour of their lecture, so only what is surely required can prove a clash:
 * no personal guidance, and either the lecture or the seminar.
 */
const surelyRequired = (choices: GroupChoice[]): GroupChoice[] => {
  if (choices.length < 2) return choices
  const either = choices.filter(({ type }) => ["שיעור", "סמינר"].includes(type))
  const rest = choices.filter(choice => choice.type !== "הדרכה אישית" && !either.includes(choice))
  return [...either.length < 2 ? either
    : [{ type: either.map(({ type }) => type).join(" / "), options: either.flatMap(({ options }) => options) }], ...rest]
}

/** Whether one group can be picked from every choice without any overlap. The tightest choice goes first. */
const canCombine = (choices: GroupChoice[]): boolean => {
  if (!choices.length) return true
  const tightest = choices.reduce((best, choice) => choice.options.length < best.options.length ? choice : best)
  const rest = choices.filter(choice => choice !== tightest)
  // An option that rules out nothing dominates every alternative. Don't backtrack over unrelated classes.
  if (tightest.options.some(option => rest.every(choice =>
    choice.options.every(other => !anyOverlap(option.slots, other.slots))))) return canCombine(rest)
  return tightest.options.some(option => canCombine(rest
    .map(choice => ({ ...choice, options: choice.options.filter(other => !anyOverlap(option.slots, other.slots)) }))))
}

const missingHours = (scheduled: ScheduledCourse[]) => scheduled.filter(({ choices }) => !choices.length
  || choices.some(({ options }) => !options.some(option => option.complete))).map(({ id }) => id)

export const planSemester = (semester: string, catalog: CatalogCourses, courses: DibItCourse[],
  annualGroups: (id: string) => readonly string[] = id => [...catalog[id]?.groupExamData.keys() ?? []]): PlanSemester => {
  const scheduled = courses.map(({ id }): ScheduledCourse => ({ id, semester, annual: annualGroups(id),
    choices: surelyRequired(groupChoices([...catalog[id]?.groups.values() ?? []]
      .map(group => ({ type: groupType(group), option: groupSlots(id, semester, group) })))) }))
  return {
    semester, catalog, scheduled,
    unverified: missingHours(scheduled),
    scheduledExams: collectExams(courses, catalog, "catalog"),
  }
}

const combineOptions = (a: GroupOption, b: GroupOption): GroupOption =>
  ({ slots: [...a.slots, ...b.slots], complete: a.complete && b.complete })

/** An annual group is one choice across both schedules. Semester-only alternatives remain independent. */
export const jointSchedule = (current: PlanSemester, other: PlanSemester) => {
  const shared = current.scheduled.filter(course => course.annual.length && other.scheduled.some(next => next.id === course.id))
  const separate = [...current.scheduled, ...other.scheduled].filter(course => !shared.some(item => item.id === course.id))
  const scheduled = [...separate, ...shared.map(course => {
    const { id, annual } = course
    const groups = (plan: PlanSemester) => [...plan.catalog[id]?.groups.values() ?? []]
    const annualOptions = annual.map(group => {
      const a = current.catalog[id]?.groups.get(group), b = other.catalog[id]?.groups.get(group)
      return { type: a ? groupType(a) : b ? groupType(b) : "",
        option: combineOptions(groupSlots(id, current.semester, a), groupSlots(id, other.semester, b)) }
    })
    const single = (plan: PlanSemester) => groupChoices(groups(plan).filter(group => !annual.includes(group.group))
      .map(group => ({ type: groupType(group), option: groupSlots(id, plan.semester, group) })))
    const here = single(current), there = single(other)
    const types = [...new Set([...here, ...there].map(choice => choice.type))]
    const alternatives = types.flatMap(type => {
      const a = here.find(choice => choice.type === type), b = there.find(choice => choice.type === type)
      const options = a && b ? a.options.flatMap(first => b.options.map(second => combineOptions(first, second)))
        : annualOptions.some(option => option.type === type) ? [] : (a ?? b)!.options
      return options.map(option => ({ type, option }))
    })
    return { ...course, choices: surelyRequired(groupChoices([...annualOptions, ...alternatives])) }
  })]
  return { scheduled, linked: shared.length > 0, unverified: missingHours(scheduled) }
}

/**
 * A course fits when some choice of groups, of this course and of everything in the schedule, has no overlap.
 * The groups already chosen do not count, since they can be changed. Annual groups must fit in both
 * semesters, because their meeting times may differ between them.
 */
export const lessonFit = ({ id, annual }: PlanCandidate, current: PlanSemester, other?: PlanSemester,
  joint = other && jointSchedule(current, other)): LessonFit => {
  const choices = groupChoices([...current.catalog[id]?.groups.values() ?? []].map(group => {
    const here = groupSlots(id, current.semester, group)
    const there = annual.includes(group.group)
      ? groupSlots(id, other?.semester ?? "", other?.catalog[id]?.groups.get(group.group))
      : { slots: [], complete: true }
    return { type: groupType(group), option: combineOptions(here, there) }
  }))
  if (!choices.length) return { status: "unknown", reason: "hours" }

  // A scheduled course that cannot be attended even alone says nothing about this one.
  const scheduled = (joint && (annual.length || joint.linked) ? joint.scheduled : current.scheduled)
    .filter(course => course.id !== id && canCombine(course.choices))
  const everything = scheduled.flatMap(course => course.choices)
  // Courses that already clash with one another are each compared alone.
  const together = canCombine(everything)
  const blocking = (own: GroupChoice[]) => scheduled.filter(course => !canCombine([...own, ...course.choices]))
  // Courses with no published alternative already have a notice above the plan. When a known
  // alternative exists, a fit that depends on choosing an untimed group still needs a row warning.
  const verified = (choice: GroupChoice) => ({ ...choice, options: choice.options.filter(option => option.complete) })
  const known = (choice: GroupChoice) => choice.options.some(option => option.complete) ? verified(choice) : choice
  const fits = (own: GroupChoice[], checkHours = false) => {
    const options = (list: GroupChoice[]) => checkHours ? list.map(known) : list
    return together ? canCombine([...own, ...options(everything)])
      : canCombine(own) && scheduled.every(course => canCombine([...own, ...options(course.choices)]))
  }

  if (fits(choices.map(verified), true)) return { status: "fits" }
  if (fits(choices)) return { status: "unknown", reason: "hours" }
  const required = surelyRequired(choices)
  if (fits(required) || !canCombine(required)) return { status: "unknown", reason: "types" }

  const blockers = blocking(required)
  const blocked = required.filter(choice => blockers.some(course => !canCombine([choice, ...course.choices])))
  const ownSlots = required.flatMap(({ options }) => options).flatMap(({ slots }) => slots)
  return {
    status: "clash",
    types: (blocked.length ? blocked : required).map(({ type }) => type),
    blockers: blockers.map(course => ({
      courseId: course.id,
      semester: course.semester,
      slots: course.choices.filter(({ options }) => options.length === 1).flatMap(({ options }) => options[0]!.slots)
        .filter(slot => ownSlots.some(own => overlap(own, slot))),
    })),
  }
}

/** Every sitting of the course, beside the semester it must be compared with. */
const candidateSittings = ({ id, annual }: PlanCandidate, current: PlanSemester, other?: PlanSemester) => [
  { semester: current, exams: collectExams([{ id }], current.catalog, "catalog") },
  // An annual course brings the exams of its other semester too.
  ...other && annual.length ? [{ semester: other, exams: collectExams([{ id, groups: [...annual] }], other.catalog) }] : [],
].flatMap(({ semester, exams }) => exams.map(own => ({ semester, own })))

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

/** Both first–first and first–second pairs need the same space in the exam period. */
const examPriority = ({ impact }: Pick<ExamPair, "impact">) => impact === 3 ? 2 : impact

/** 2 is a conflict, 1 is a warning and 0 is only information. */
export const examSeverity = (pair: Pick<ExamPair, "impact" | "days">): 0 | 1 | 2 => {
  const priority = examPriority(pair)
  if (priority === 0) return 0
  if (priority === 1) return pair.days <= 1 ? 2 : pair.days <= 3 ? 1 : 0
  return pair.days <= 3 ? 2 : pair.days <= 6 ? 1 : 0
}

/**
 * One comparison behind every exam detail. `issues` are the pairs worth a warning, worst first.
 * `others` are information: the closest pair of each type when it is far enough apart,
 * then special sittings on the same day.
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
    // On an exact tie, show the first–first label first. Both pairs rank equally in course sorting.
    issues: pairs.filter(pair => examSeverity(pair) > 0)
      .sort((a, b) => examSeverity(b) - examSeverity(a) || a.days - b.days || b.impact - a.impact),
    others: [
      ...([3, 2, 1] as const).flatMap(impact =>
        pairs.filter(pair => pair.impact === impact).sort((a, b) => a.days - b.days).slice(0, 1))
        .filter(pair => examSeverity(pair) === 0),
      ...pairs.filter(pair => pair.impact === 0 && pair.days === 0),
    ],
  }
}

/** Show every warning. Only the nearest first-sitting gap is useful even without a warning. */
export const examPairsForDisplay = ({ issues, others }: ReturnType<typeof compareExams>) =>
  [...issues, ...others.filter(pair => pair.impact === 3)]

/** Ascending order puts the course that disturbs the exam period least first. */
export const examSortKey = ({ sittings, issues, others }: ReturnType<typeof compareExams>): number[] => {
  if (sittings === 0) return [-1]
  const [worst] = issues
  const regular = [...issues, ...others].filter(pair => pair.impact > 0)
  const important = Math.max(...regular.map(examPriority))
  const gap = Math.min(...regular.filter(pair => examPriority(pair) === important).map(pair => pair.days))
  return [
    worst ? examSeverity(worst) : 0, -(worst?.days ?? 0), worst ? examPriority(worst) : 0,
    // Among equals, more room between the most important sittings wins; a special sitting only breaks ties.
    regular.length ? -gap : 0, others.some(pair => pair.impact === 0) ? 1 : 0,
  ]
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

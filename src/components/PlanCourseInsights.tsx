import { Badge, Tooltip, type BadgeProps } from "@mantine/core"
import type { CatalogCourse } from "../catalog"
import type { CourseExam } from "../exams"
import { alternativeSemester, type ExamImpact, type ExamPair, type LessonFit, type LessonSlot } from "../planFit"
import { formatSemester, SEMESTERS_TO_HEBREW } from "../utilities"

export interface PlanCourseInsightsProps {
  semester: string
  /** Missing when the course is not offered in this semester. */
  info: CatalogCourse | undefined
  weight: string | number | undefined
  annualGroups: string[]
  offeredSemesters: string[] | undefined
  included: boolean
  hasGroups: boolean
  hasSchedule: boolean
  courseName: (courseId: string) => string
  fit: LessonFit | undefined
  exams: { clashes: ExamPair[]; gaps: ExamPair[] } | undefined
}

const formatTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`

const formatDate = (date: Date) => `${date.getDate()}.${date.getMonth() + 1}.${date.getFullYear()}`

const formatSitting = ({ moed, type }: CourseExam) =>
  [moed && (moed === "מ" ? "מועד מיוחד" : `מועד ${moed}'`), type !== "בחינה סופית" && type].filter(Boolean).join(", ") || "בחינה"

const clashLabels: Record<ExamImpact, string> = {
  3: "מועדי א'",
  2: "מועד א' ומועד ב'",
  1: "מועדי ב'",
  0: "מועד מיוחד",
}
const sameDate = ({ own, exam }: ExamPair) => own.key === exam.key
const gapLabels: Record<ExamImpact, string> = {
  3: "בין מועדי א'", 2: "בין מועד א' למועד ב'", 1: "בין מועדי ב'", 0: "ממועד מיוחד",
}
/** Special sittings are rarely taken, so sharing a day with one is only information. */
const clashStyle = (impact: ExamImpact): BadgeProps =>
  impact === 3 ? { color: "red.9" } : impact === 0 ? { variant: "default" } : { color: "orange.9" }

const semesterName = (semester: string) => `סמסטר ${SEMESTERS_TO_HEBREW[semester[4] ?? ""] ?? ""}`

const unique = (values: string[]) => [...new Set(values)]

/** A short fact beside the course; its details open on hover, keyboard focus or touch.
 * No fade: re-sorting the list during a fade-out can strand the tooltip on screen. */
const InsightBadge = ({ icon, details, children, ...props }: BadgeProps & { icon?: string; details: string[] }) => (
  <Tooltip
    multiline maw={360} transitionProps={{ duration: 0 }} events={{ hover: true, focus: true, touch: true }}
    label={details.map(line => <div key={line}>{line}</div>)}
  >
    <Badge mr={5} variant="filled" tabIndex={0} {...props}
      leftSection={icon && <i className={`fa-solid fa-${icon}`} aria-hidden="true" />}>
      {children}
    </Badge>
  </Tooltip>
)

const PlanCourseInsights = ({
  semester, info, weight, annualGroups, offeredSemesters, included, hasGroups, hasSchedule,
  courseName, fit, exams,
}: PlanCourseInsightsProps) => {
  const formatSlot = (slot: LessonSlot) => `${courseName(slot.courseId)} (יום ${slot.day}' ${formatTime(slot.start)}–${formatTime(slot.end)}${
    slot.semester === semester ? "" : `, ${semesterName(slot.semester)}`})`

  const partlyAnnual = annualGroups.length > 0 && !!info && [...info.groups.keys()].some(group => !annualGroups.includes(group))
  const alternative = info ? undefined : alternativeSemester(offeredSemesters, semester)
  // Unknown times of groups already chosen are named once, in the notice above the list.
  const unknownFit = fit?.status === "unknown" && hasSchedule && fit.reason !== "selected" ? fit.reason : undefined

  const clashDetails = fit?.status !== "clash" ? [] : fit.clashes.length
    ? [`${fit.types.join(", ")} — חופף ל:`, ...unique(fit.clashes.map(formatSlot))]
    : [`הקבוצות הפנויות (${fit.types.join(", ")}) חופפות זו לזו`]
  const formatGap = (days: number) => days === 1 ? "יום אחד" : `${days} ימים`
  const clash = exams?.clashes[0]
  const gap = exams?.gaps[0]
  const clashExams = unique((exams?.clashes ?? []).map(pair => {
    const { own, exam, name } = pair
    return sameDate(pair) ? `${formatDate(own.date)}: ${formatSitting(own)} של קורס זה, ${formatSitting(exam)} של ${name}`
      : `${formatSitting(own)} של קורס זה (${formatDate(own.date)}), ${formatSitting(exam)} של ${name} (${formatDate(exam.date)})`
  }))
  const gapExams = (exams?.gaps ?? []).filter(({ days }) => days > 0).map(({ own, exam, name, days }) =>
    `${formatSitting(own)} (${formatDate(own.date)}) — ${formatGap(days)} מ${name}, ${formatSitting(exam)} (${formatDate(exam.date)})`)

  return (
    <>
      {clashDetails.length > 0 && (
        <InsightBadge color="red.9" icon="calendar-xmark" details={clashDetails}>
          {fit?.status === "clash" && fit.selected ? "התנגשות במערכת" : "לא משתלב במערכת"}
        </InsightBadge>
      )}

      {unknownFit && (
        <InsightBadge variant="default" icon="circle-question"
          details={[unknownFit === "hours" ? "לחלק מהקבוצות אין שעות מלאות או מאומתות, ולכן לא ניתן לשלול חפיפה."
            : "חלק מסוגי הקבוצות בקורס חופפים, אך ייתכן שלא כולם נדרשים. כדאי לבדוק את דרישות הקורס."]}>
          לא ניתן לבדוק התאמה לשעות
        </InsightBadge>
      )}

      {clash && (
        <InsightBadge {...clashStyle(clash.impact)} icon="file-circle-exclamation" details={clashExams}>
          {clashLabels[clash.impact]} {sameDate(clash) ? "באותו יום" : "בימים חופפים"}
        </InsightBadge>
      )}

      {!included && gap && gap.days > 0 && (
        <InsightBadge variant="default" icon="clock" details={gapExams}>
          {formatGap(gap.days)} {gapLabels[gap.impact]}
        </InsightBadge>
      )}

      {annualGroups.length > 0 && (
        <InsightBadge variant="default" icon="arrows-rotate" details={[partlyAnnual
          ? `קבוצות שנתיות: ${annualGroups.join(", ")}. שאר הקבוצות סמסטריאליות.`
          : "הקורס נמשך לאורך שני הסמסטרים. ההתאמה למערכת נבדקת בשניהם."]}>
          {partlyAnnual ? "שנתי בחלק מהקבוצות" : "שנתי"}
        </InsightBadge>
      )}

      {included && info && !hasGroups && (
        <InsightBadge color="orange.9" details={["עד לבחירת קבוצה, השעות והמבחנים של הקורס אינם נכללים בבדיקת ההתנגשויות."]}>
          לא נבחרה קבוצה
        </InsightBadge>
      )}

      {alternative && (
        <Badge mr={5} variant="default" leftSection={<i className="fa-solid fa-calendar" aria-hidden="true" />}>
          {alternative.past ? "נלמד לאחרונה ב-" : "עובר ב-"}{formatSemester(alternative.semester)}
        </Badge>
      )}

      {Number(weight) > 0 && <Badge mr={5} variant="default">משקל: {weight}</Badge>}
    </>
  )
}

export default PlanCourseInsights

import { Fragment, useRef, useState, type ReactNode } from "react"
import { Badge, Button, Tooltip } from "@mantine/core"
import type { CatalogCourse } from "../catalog"
import type { CourseExam } from "../exams"
import { examPairsForDisplay, examSeverity, type Blocker, type compareExams, type ExamImpact, type ExamPair, type LessonFit } from "../planFit"
import { SEMESTERS_TO_HEBREW } from "../utilities"

export interface PlanCourseRowProps {
  id: string
  name: string | undefined
  semester: string
  /** Missing when the course is not offered in this semester. */
  info: CatalogCourse | undefined
  /** Where else the course belongs, such as when it was taken or is offered. */
  status: Record<"taken" | "planned" | "offered", string | undefined>
  included: boolean
  hasSchedule: boolean
  annualGroups: string[]
  courseName: (courseId: string) => string
  fit: LessonFit | undefined
  exams: ReturnType<typeof compareExams> | undefined
  /** The source confirms that no exam dates were published. */
  noExams: boolean
  missingPrerequisites: string | undefined
  onAdd: () => void
}

const formatTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`

const formatDate = (date: Date) => `${date.getDate()}.${date.getMonth() + 1}.${date.getFullYear()}`

const formatGap = (days: number) => days === 1 ? "יום" : `${days} ימים`

const formatSitting = ({ moed, type }: CourseExam) =>
  [moed && (moed === "מ" ? "מועד מיוחד" : `מועד ${moed}'`), type !== "בחינה סופית" && type].filter(Boolean).join(", ") || "בחינה"

const clashLabels: Record<ExamImpact, string> = {
  3: "מועדי א'", 2: "מועדי א' וב'", 1: "מועדי ב'", 0: "מועד מיוחד",
}
const gapLabels: Record<ExamImpact, string> = {
  3: "בין מועדי א'", 2: "בין מועד א' למועד ב'", 1: "בין מועדי ב'", 0: "ממועד מיוחד",
}

const sameDate = ({ own, exam }: ExamPair) => own.key === exam.key

const examLabel = (pair: ExamPair) => pair.days > 0 ? `${formatGap(pair.days)} ${gapLabels[pair.impact]}`
  : `${clashLabels[pair.impact]} ${sameDate(pair) ? "באותו יום" : "בימים חופפים"}`

const examDetails = (pair: ExamPair) => {
  const { own, exam, name, days } = pair
  return days > 0 ? `${formatSitting(own)} (${formatDate(own.date)}) — ${formatGap(days)} מ${name}, ${formatSitting(exam)} (${formatDate(exam.date)})`
    : sameDate(pair) ? `${formatDate(own.date)}: ${formatSitting(own)} של קורס זה, ${formatSitting(exam)} של ${name}`
    : `${formatSitting(own)} של קורס זה (${formatDate(own.date)}), ${formatSitting(exam)} של ${name} (${formatDate(exam.date)})`
}

const semesterName = (semester: string) => `סמסטר ${SEMESTERS_TO_HEBREW[semester[4] ?? ""] ?? ""}`

const unique = (values: string[]) => [...new Set(values)]

/** Keep the trigger and its portal in the same hover area so a long list can be scrolled.
 * No fade: re-sorting during a fade-out can strand the tooltip on screen. */
const Details = ({ lines, children }: { lines: string[]; children: ReactNode }) => {
  const [opened, setOpened] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  return (
    <span className="plan-details" onMouseEnter={() => setOpened(true)} onMouseLeave={() => setOpened(false)}>
      <Tooltip
        multiline opened={opened} offset={0} maw="min(360px, calc(100vw - 16px))"
        styles={{ tooltip: { pointerEvents: "auto" } }}
        transitionProps={{ duration: 0 }} events={{ hover: false, focus: false, touch: false }}
        label={<div className="plan-lines" ref={panel}>{lines.map(line => <div key={line}>{line}</div>)}</div>}
      >
        <button type="button" aria-expanded={opened}
          onFocus={() => setOpened(true)} onBlur={() => setOpened(false)}
          onClick={event => { event.currentTarget.focus({ preventScroll: true }); setOpened(true) }}
          onKeyDown={event => {
            if (event.key === "Escape") setOpened(false)
            const list = panel.current
            if (!list || list.scrollHeight <= list.clientHeight) return
            const distance = { PageDown: list.clientHeight, PageUp: -list.clientHeight, ArrowDown: 40, ArrowUp: -40 }[event.key]
            if (distance) {
              event.preventDefault()
              list.scrollBy(0, distance)
            }
          }}>
          {children}
        </button>
      </Tooltip>
    </span>
  )
}

/** A badge with details. 2 is a conflict, 1 is a tight spot and 0 is only information. */
const Insight = ({ severity, icon, details, children }: { severity: 0 | 1 | 2; icon: string; details: string[]; children: ReactNode }) => (
  <Details lines={details}>
    <Badge component="span" className="plan-badge" {...severity ? { variant: "filled", color: severity === 2 ? "red.9" : "yellow.4", autoContrast: true } : { variant: "default" }}
      leftSection={<i className={`fa-solid fa-${icon}`} aria-hidden="true" />}
      rightSection={<i className="fa-solid fa-chevron-down" aria-hidden="true" />}>
      <span>{children}</span>
    </Badge>
  </Details>
)

const PlanCourseRow = ({
  id, name, semester, info, status, included, hasSchedule, annualGroups,
  courseName, fit, exams, noExams, missingPrerequisites, onAdd,
}: PlanCourseRowProps) => {
  const formatBlocker = (blocker: Blocker) => {
    const notes = [
      ...unique(blocker.slots.map(slot => `יום ${slot.day}' ${formatTime(slot.start)}–${formatTime(slot.end)}`
        + (slot.semester === semester ? "" : `, ${semesterName(slot.semester)}`))),
      ...blocker.slots.length || blocker.semester === semester ? [] : [semesterName(blocker.semester)],
    ]
    return courseName(blocker.courseId) + (notes.length ? ` (${notes.join(", ")})` : "")
  }
  const partlyAnnual = annualGroups.length > 0 && !!info && [...info.groups.keys()].some(group => !annualGroups.includes(group))
  const issues = exams?.issues ?? []
  const pairs = exams ? examPairsForDisplay(exams) : []
  // The distance between first sittings has a badge of its own, apart from sittings that clash.
  // For a course that is already in the schedule it is shown only when it is tight.
  const closest = pairs.find(pair => pair.impact === 3)
  const gap = closest && closest.days > 0 && (!included || examSeverity(closest) > 0) ? closest : undefined
  const examBadges = [
    { kind: "issues", shown: gap ? issues.filter(pair => pair.impact !== 3) : issues },
    { kind: "first-gap", shown: gap ? [gap, ...issues.filter(pair => pair.impact === 3 && pair !== gap)] : [] },
  ].flatMap(({ kind, shown }) => shown[0] ? [{ kind, pair: shown[0], lines: unique(shown.map(examDetails)) }] : [])
  const facts = closest && !gap && examSeverity(closest) === 0 ? [examDetails(closest)] : []
  const title = name ? `${name} (${id})` : `קורס מספר ${id}`

  return (
    <li className="plan-row" data-course={id}>
      {facts.length ? <Details lines={facts}><span className="plan-more">{title}</span></Details> : <span>{title}</span>}{" "}
      {!included && info && (
        <Button variant="default" size="xs" leftSection={<i className="fa-solid fa-plus" aria-hidden="true" />} onClick={onAdd}>
          הוספה
        </Button>
      )}{" "}
      {!info && (
        <Badge className="plan-badge" variant="default" leftSection={<i className="fa-solid fa-calendar" aria-hidden="true" />}>
          לא עובר בסמסטר הנבחר
        </Badge>
      )}{" "}
      {(included || status.taken) && (
        <Badge className="plan-badge" variant="filled" color="#257d37" leftSection={<i className="fa-solid fa-check" aria-hidden="true" />}>
          {included ? "נמצא במערכת" : status.taken}
        </Badge>
      )}{" "}
      {status.planned && (
        <Badge className="plan-badge" variant="filled" color="#257d37" leftSection={<i className="fa-solid fa-calendar" aria-hidden="true" />}>
          {status.planned}
        </Badge>
      )}{" "}
      {missingPrerequisites !== undefined && (
        <Insight severity={2} icon="exclamation-circle" details={[`לפי הקורסים שרשומים בסמסטרים קודמים, חסר ${missingPrerequisites}`]}>
          חסרות דרישות קדם
        </Insight>
      )}{" "}
      {fit?.status === "clash" && (
        <Insight severity={2} icon="calendar-xmark" details={fit.blockers.length
          ? [`${fit.types.join(", ")} — חופף בכל בחירת קבוצות ל:`, ...unique(fit.blockers.map(formatBlocker))]
          : ["הקורס משתלב עם כל אחד מהקורסים במערכת בנפרד, אך אין בחירת קבוצות שמשלבת את כולם יחד."]}>
          חפיפת שעות
        </Insight>
      )}{" "}
      {examBadges.map(({ kind, pair, lines }) => (
        <Fragment key={kind}>
          <Insight severity={examSeverity(pair)} icon="clock" details={lines}>
            {examLabel(pair)}{lines.length > 1 && <> <span dir="ltr">+{lines.length - 1}</span></>}
          </Insight>{" "}
        </Fragment>
      ))}
      {noExams && (
        <Badge className="plan-badge" variant="filled" color="#257d37">
          אין מועדי בחינות שפורסמו
        </Badge>
      )}{" "}
      {fit?.status === "unknown" && hasSchedule && (
        <Insight severity={0} icon="circle-question" details={[fit.reason === "types"
          ? "לא ניתן לבדוק שעות: חלק מסוגי הקבוצות בקורס חופפים, אך ייתכן שלא כולם נדרשים. כדאי לבדוק את דרישות הקורס."
          : "לא ניתן לבדוק שעות: לחלק מהקבוצות אין שעות מלאות או מאומתות."]}>
          לא ניתן לבדוק שעות
        </Insight>
      )}{" "}
      {annualGroups.length > 0 && (
        <Details lines={[partlyAnnual
          ? `קבוצות שנתיות: ${annualGroups.join(", ")}. שאר הקבוצות סמסטריאליות.`
          : "הקורס נמשך לאורך שני הסמסטרים. ההתאמה למערכת נבדקת בשניהם."]}>
          <span className="plan-note plan-more">{partlyAnnual ? "שנתי בחלק מהקבוצות" : "שנתי"}</span>
        </Details>
      )}{" "}
      {status.offered && <span className="plan-note">{status.offered}</span>}{" "}
    </li>
  )
}

export default PlanCourseRow

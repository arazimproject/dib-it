import { dataUrls } from "../dataUrls"
import { allTimeCoursesSchema, booleanSchema, generalInfoSchema, semesterPlansSchema } from "../schemas"
import { courseExamSources } from "../exams"
import ExamDataNotice from "./ExamDataNotice"
import {
  ActionIcon,
  Alert,
  Button,
  Loader,
  Select,
  Switch,
  Text,
  Tooltip,
  isLightColor,
  useMantineColorScheme,
} from "@mantine/core"
import { annualGroupIds, otherSemester } from "../annualCourses"
import { useCourseInfo } from "../CourseInfoContext"
import hash from "../color-hash"
import { useLocalStorage, useURLValue } from "../hooks"
import { refreshAnnualClassification, useDibIt } from "../models"
import { alternativeSemester, compareExams, compareKeys, examSortKey, jointSchedule, lessonFit, planSemester } from "../planFit"
import { saveStudyPlan } from "../plans"
import { useCatalog } from "../useCatalog"
import PlanCourseRow from "./PlanCourseRow"
import {
  checkPrerequisites,
  FIRST_SEMESTER,
  formatSemester,
  getPastAndPresentCourses,
} from "../utilities"

/** A category's color laid over the page, with whichever text color stands out more against the result. */
const categoryColors = (category: string, page: number) => {
  const opacity = 0xbb / 255
  const fill = `rgb(${hash.rgb(category).map(channel => Math.round(channel * opacity + page * (1 - opacity))).join(", ")})`
  return { borderColor: hash.hex(category), backgroundColor: fill, color: isLightColor(fill) ? "black" : "white" }
}

const StudyPlan = () => {
  const { colorScheme } = useMantineColorScheme()
  const [dibIt, setDibIt] = useDibIt()
  const [sorted, setSorted] = useLocalStorage({
    schema: booleanSchema,
    key: "Study Plan Sorted",
    defaultValue: false,
  })
  const [hideTakenCourses, setHideTakenCourses] = useLocalStorage({
    schema: booleanSchema,
    key: "Hide Taken Courses",
    defaultValue: false,
  })
  const courseInfo = useCourseInfo()
  const savedStudyPlans = dibIt.savedStudyPlans ?? []
  const savedIndex = savedStudyPlans.findIndex(plan =>
    plan.school === dibIt.school && plan.studyPlan === dibIt.studyPlan)
  const [allTimeCourseInfo, loadingAllTimeCourseInfo, courseLoad] =
    useURLValue(dataUrls.courses, allTimeCoursesSchema)
  const [generalInfo, loadingSemesters, semesterLoad] = useURLValue(
    dataUrls.info, generalInfoSchema
  )
  const [plans, loadingPlans, planLoad] = useURLValue(dibIt.degreeStartYear ? dataUrls.plans(dibIt.degreeStartYear) : null, semesterPlansSchema)
  const dataReady = !loadingAllTimeCourseInfo && !loadingSemesters && !loadingPlans && !courseLoad.failed && !semesterLoad.failed && !planLoad.failed
  const planOptions = Object.entries(plans).flatMap(([school, programs]) =>
    Object.keys(programs ?? {}).sort().map(studyPlan => ({
      value: JSON.stringify([school, studyPlan]), label: `${studyPlan} — ${school}`, school, studyPlan,
    })))

  const semester = dibIt.semester
  const other = semester && otherSemester(semester)
  const otherCatalog = useCatalog(other, dibIt.customCourses)
  if (!semester || !other) return null
  const currentCourses = dibIt.courses?.[semester] ?? []
  const selectedPlan = plans[dibIt.school ?? ""]?.[dibIt.studyPlan ?? ""] ?? {}

  const annualGroups = (id: string) => annualGroupIds(dibIt, semester, id)
  const current = planSemester(semester, courseInfo, currentCourses, annualGroups)
  const otherPlan = otherCatalog.ready ? planSemester(other, otherCatalog.courses, dibIt.courses?.[other] ?? [], annualGroups) : undefined
  // An annual course already in the schedule can constrain a single-semester addition too.
  const joint = otherPlan && jointSchedule(current, otherPlan)
  const hasAnnual = current.scheduled.some(course => course.annual.length) || Object.values(selectedPlan).some(category =>
    Object.keys(category?.courses ?? {}).some(id => annualGroups(id).length > 0))
  const courseName = (id: string) => courseInfo[id]?.name ?? otherCatalog.courses[id]?.name ?? id
  const unverified = [...new Set([...current.unverified, ...hasAnnual && joint ? joint.unverified : []])]
  const planCandidate = (courseId: string) => ({
    id: courseId,
    annual: annualGroups(courseId),
  })

  const savedSemesters = (courseId: string) => Object.keys(dibIt.courses ?? {}).sort()
    .filter(saved => dibIt.courses?.[saved]?.some(course => course.id === courseId))

  /** Where else the course belongs: when it was taken or is planned, and when it is offered if not now. */
  const courseStatus = (courseId: string) => {
    const all = savedSemesters(courseId)
    // A course in the selected schedule is about this semester, wherever else it was saved.
    const saved = all.includes(semester) ? [] : all
    // Like the prerequisites, whatever comes before the selected semester counts as taken.
    const taken = saved.filter(value => value < semester || value <= (generalInfo.currentSemester ?? "")).pop()
    const planned = taken ? undefined : saved[0]
    const alternative = courseInfo[courseId] ? undefined : alternativeSemester(allTimeCourseInfo[courseId]?.semesters, semester)
    return {
      taken: taken && `נלקח בסמסטר ${formatSemester(taken)}`,
      planned: planned && `מתוכנן לסמסטר ${formatSemester(planned)}`,
      offered: alternative && alternative.semester !== planned
        ? `${alternative.past ? "נלמד לאחרונה ב-" : "עובר ב-"}${formatSemester(alternative.semester)}`
        : undefined,
    }
  }

  const getSortKey = (courseId: string) => currentCourses.some(course => course.id === courseId)
    ? [Number.MAX_SAFE_INTEGER] : examSortKey(compareExams(planCandidate(courseId), current, otherPlan))

  const possiblySortAndFilter = (a: string[]) => {
    let result = [...a]
    if (hideTakenCourses) {
      result = result.filter(
        (x) => savedSemesters(x).length === 0
      )
    }

    if (sorted) {
      result = result
        .filter((x) => courseInfo[x] !== undefined)
        .map((id) => ({ id, key: getSortKey(id) }))
        .sort((x, y) => compareKeys(x.key, y.key))
        .map(({ id }) => id)
    }

    return result
  }

  const [pastCourses, pastAndPresentCourses] = getPastAndPresentCourses(
    dibIt,
    dibIt.semester
  )

  return (
    <div
      style={{
        overflow: "auto",
        paddingTop: 10,
        marginBottom: 10,
        marginLeft: 10,
      }}
    >
      <ExamDataNotice courses={currentCourses} scope="catalog" />
      {(planLoad.failed || courseLoad.failed || semesterLoad.failed) && <Alert color="red" role="alert" mb="xs">
        לא ניתן לטעון את נתוני תוכניות הלימוד. הבחירות שלכם נשמרו.
        <Button variant="subtle" color="gray" onClick={() => { planLoad.retry(); courseLoad.retry(); semesterLoad.retry() }}>ניסיון נוסף</Button>
      </Alert>}
      {dataReady && hasAnnual && otherCatalog.failed && <Alert color="red" role="alert" mb="xs">
        לא ניתן לטעון את נתוני סמסטר {formatSemester(other)}, ולכן קורסים שנתיים נבדקו רק מול הסמסטר הנבחר.
        <Button variant="subtle" color="gray" onClick={otherCatalog.retry}>ניסיון נוסף</Button>
      </Alert>}
      {dataReady && Object.keys(selectedPlan).length > 0 && otherCatalog.annualListMissing && <Alert color="yellow" role="alert" mb="xs">
        רשימת הקורסים השנתיים של השנה הנבחרת אינה זמינה, ולכן קורסים שנתיים אינם מסומנים ונבדקו רק מול הסמסטר הנבחר.
        <Button variant="subtle" color="gray" onClick={() => void refreshAnnualClassification().catch(() => {})}>ניסיון נוסף</Button>
      </Alert>}
      {dataReady && Object.keys(selectedPlan).length > 0 && unverified.length > 0 && <Alert color="yellow" mb="xs">
        בדיקת החפיפות חלקית: לקורסים הבאים במערכת אין שעות מלאות ומאומתות בקטלוג ({unverified.map(courseName).join(", ")}).
      </Alert>}
      {(loadingAllTimeCourseInfo || loadingSemesters || loadingPlans) && (
        <p
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 10,
          }}
        >
          <Loader size="sm" ml="xs" /> טוען נתוני תוכנית לימודים...
        </p>
      )}
      {savedStudyPlans.length > 0 && (
        <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
          <Select
            style={{ flex: 1, minWidth: 0 }}
            label="מעבר מהיר בין תוכניות"
            placeholder="בחירת תוכנית"
            searchable
            allowDeselect={false}
            value={savedIndex < 0 ? null : String(savedIndex)}
            data={savedStudyPlans.map((plan, index) => ({
              value: String(index), label: `${plan.studyPlan} — ${plan.school}`,
            }))}
            onChange={value => {
              const plan = value === null ? undefined : savedStudyPlans[Number(value)]
              if (plan) setDibIt(current => ({ ...current, school: plan.school, studyPlan: plan.studyPlan }))
            }}
          />
          {savedIndex >= 0 && (
            <Tooltip label="הסרה מהמעבר המהיר">
              <ActionIcon size="lg" variant="subtle" color="gray" aria-label="הסרה מהמעבר המהיר"
                onClick={() => {
                  const removed = savedStudyPlans[savedIndex]!
                  setDibIt(current => ({ ...current, savedStudyPlans: current.savedStudyPlans?.filter(plan =>
                    plan.school !== removed.school || plan.studyPlan !== removed.studyPlan) ?? [],
                  }))
                }}>
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </ActionIcon>
            </Tooltip>
          )}
        </div>
      )}
      <Select
        mt="xs"
        allowDeselect
        label="שנת התחלת התואר"
        disabled={loadingSemesters || semesterLoad.failed}
        leftSection={<i className="fa-solid fa-calendar" />}
        value={dibIt.degreeStartYear || null}
        onChange={(v) => setDibIt(current => ({ ...current, degreeStartYear: v ?? "" }))}
        data={[
          ...new Set(
            Object.keys(generalInfo.semesters ?? {})
              .sort()
              .filter((semester) => semester >= FIRST_SEMESTER)
              .map((key) => key.slice(0, 4))
          ),
        ].sort()}
      />
      <Select
        mt="xs"
        size="md"
        label="תוכנית לימוד"
        placeholder={dibIt.degreeStartYear ? "חיפוש תוכנית בכל הפקולטות" : "בחרו תחילה שנת התחלת תואר"}
        searchable
        allowDeselect={false}
        disabled={!dibIt.degreeStartYear || !dataReady}
        rightSection={loadingPlans ? <Loader size="xs" /> : undefined}
        leftSection={<i className="fa-solid fa-book" aria-hidden="true" />}
        data={planOptions}
        value={dibIt.school && dibIt.studyPlan ? JSON.stringify([dibIt.school, dibIt.studyPlan]) : null}
        onChange={value => {
          const plan = planOptions.find(option => option.value === value)
          if (plan) setDibIt(current => ({ ...current, school: plan.school, studyPlan: plan.studyPlan }))
        }}
        nothingFoundMessage="לא נמצאו תוכניות מתאימות"
        limit={30}
        maxDropdownHeight={250}
      />
      {dibIt.school && <Text size="xs" c="dimmed" mt={4}>{dibIt.school}</Text>}
      {savedIndex < 0 && <Button
        mt="xs"
        size="compact-sm"
        variant="subtle" color="gray"
        leftSection={<i className="fa-solid fa-bookmark" aria-hidden="true" />}
        disabled={!plans[dibIt.school ?? ""]?.[dibIt.studyPlan ?? ""]}
        onClick={() => setDibIt(saveStudyPlan)}
      >
        שמירה למעבר מהיר
      </Button>}

      <Switch
        mt="xs"
        label="הסתר קורסים שנלקחו"
        checked={hideTakenCourses}
        onChange={(e) => setHideTakenCourses(e.currentTarget.checked)}
      />

      <Switch
        mt="xs"
        label="הצג רק קורסים שעוברים בסמסטר הנבחר ומיין לפי השתלבות בתקופת מבחנים"
        checked={sorted}
        onChange={(e) => setSorted(e.currentTarget.checked)}
      />

      {dataReady && (plans[dibIt.school!] ?? {})[dibIt.studyPlan ?? ""] !== undefined &&
        Object.keys(selectedPlan).map(
          (key) => {
            const categoryCourses = selectedPlan[key]

            if (!categoryCourses?.courses) {
              return <></>
            }

            const courseIds = possiblySortAndFilter(Object.keys(categoryCourses.courses))

            return (
              <section key={key} className="plan-category" style={categoryColors(key, colorScheme === "dark" ? 0x22 : 0xff)}>
                <h2>{key}</h2>
                {/* A moved row gets no pointer-leave event, so a new order remounts the rows to close open details. */}
                <ul key={courseIds.join()}>{courseIds.map((courseId: string) => {
                  const info = courseInfo[courseId]
                  const candidate = planCandidate(courseId)
                  const included = currentCourses.some(course => course.id === courseId)
                  // Hours matter before a course is added; afterwards they are arranged in the schedule itself.
                  // Without the other semester, an annual course is judged by the selected semester alone.
                  const fit = info && !included ? lessonFit(otherPlan ? candidate : { ...candidate, annual: [] }, current, otherPlan, joint) : undefined
                  const exams = info ? compareExams(candidate, current, otherPlan) : undefined

                  return (
                    <PlanCourseRow
                      key={courseId}
                      id={courseId}
                      name={(info ?? allTimeCourseInfo[courseId])?.name}
                      semester={semester}
                      info={info}
                      status={courseStatus(courseId)}
                      included={included}
                      hasSchedule={current.scheduled.length > 0 || (candidate.annual.length > 0 && !!otherPlan?.scheduled.length)}
                      annualGroups={candidate.annual}
                      courseName={courseName}
                      fit={fit}
                      exams={exams}
                      noExams={info !== undefined && exams?.sittings === 0 && (!candidate.annual.length || (!!otherPlan
                        && candidate.annual.every(group => otherPlan.catalog[courseId]?.groups.has(group))
                        && courseExamSources({ id: courseId, groups: candidate.annual }, otherPlan.catalog[courseId])
                          .every(source => source.status === "ready")))
                        && courseExamSources({ id: courseId }, info, "catalog").every(source => source.status === "ready")}
                      missingPrerequisites={checkPrerequisites(info?.prerequisites, pastCourses, pastAndPresentCourses,
                        id => `${allTimeCourseInfo[id]?.name} (${id})`)}
                      onAdd={() => setDibIt(current => {
                        const courses = current.courses?.[semester] ?? []
                        return courses.some(course => course.id === courseId) ? current : {
                          ...current, courses: { ...current.courses, [semester]: [...courses, { id: courseId }] },
                        }
                      })}
                    />
                  )
                })}</ul>
              </section>
            )
          }
        )}
    </div>
  )
}

export default StudyPlan

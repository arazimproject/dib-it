import { Fragment } from "react"
import { dataUrls } from "../dataUrls"
import { allTimeCoursesSchema, booleanSchema, generalInfoSchema, semesterPlansSchema } from "../schemas"
import { courseExamSources } from "../exams"
import ExamDataNotice from "./ExamDataNotice"
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Loader,
  Select,
  Switch,
  Text,
  Tooltip,
} from "@mantine/core"
import { annualGroupIds, otherSemester } from "../annualCourses"
import { useCourseInfo } from "../CourseInfoContext"
import hash from "../color-hash"
import { useLocalStorage, useURLValue } from "../hooks"
import { refreshAnnualClassification, useDibIt } from "../models"
import { compareExams, compareKeys, examSortKey, lessonFit, planSemester } from "../planFit"
import { saveStudyPlan } from "../plans"
import { useCatalog } from "../useCatalog"
import PlanCourseInsights from "./PlanCourseInsights"
import {
  checkPrerequisites,
  FIRST_SEMESTER,
  formatSemester,
  getPastAndPresentCourses,
} from "../utilities"

const StudyPlan = () => {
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

  const current = planSemester(semester, courseInfo, currentCourses)
  const otherPlan = otherCatalog.ready ? planSemester(other, otherCatalog.courses, dibIt.courses?.[other] ?? []) : undefined
  // The other semester matters only to annual courses.
  const hasAnnual = Object.values(selectedPlan).some(category =>
    Object.keys(category?.courses ?? {}).some(id => annualGroupIds(dibIt, semester, id).length > 0))
  const courseName = (id: string) => courseInfo[id]?.name ?? otherCatalog.courses[id]?.name ?? id
  const unverified = [...new Set([...current.unverified, ...hasAnnual && otherPlan ? otherPlan.unverified : []])]
  const planCandidate = (courseId: string) => ({
    id: courseId,
    // A saved group can disappear from the catalog; the course then has no usable selection.
    selected: (currentCourses.find(course => course.id === courseId)?.groups ?? [])
      .filter(group => courseInfo[courseId]?.groups.has(group)),
    annual: annualGroupIds(dibIt, semester, courseId),
  })

  const getSortKey = (courseId: string) => currentCourses.some(course => course.id === courseId)
    ? [Number.MAX_SAFE_INTEGER] : examSortKey(compareExams(planCandidate(courseId), current, otherPlan))

  const possiblySortAndFilter = (a: string[]) => {
    let result = [...a]
    if (hideTakenCourses) {
      result = result.filter(
        (x) => courseIdToFirstSemesterTaken[x] === undefined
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

  const courseIdToFirstSemesterTaken: Record<string, string> = {}
  for (const semester in dibIt.courses) {
    for (const course of dibIt.courses[semester] ?? []) {
      courseIdToFirstSemesterTaken[course.id] = semester
    }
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
      <ExamDataNotice courses={currentCourses} />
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
        בדיקת החפיפות חלקית: במערכת יש קבוצות שאינן בקטלוג או שאין להן שעות מלאות ומאומתות ({unverified.map(courseName).join(", ")}).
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
            const textColor = hash.hsl(key)[2] > 0.5 ? "black" : "white"
            const categoryCourses = selectedPlan[key]

            if (!categoryCourses?.courses) {
              return <></>
            }

            const courseIds = possiblySortAndFilter(Object.keys(categoryCourses.courses))

            return (
              <div
                key={key}
                style={{
                  borderColor: hash.hex(key),
                  borderWidth: 5,
                  borderStyle: "solid",
                  backgroundColor: hash.hex(key) + "bb",
                  color: textColor,
                  marginTop: 10,
                  borderRadius: 10,
                  padding: 5,
                  paddingRight: 10,
                  paddingLeft: 10,
                }}
              >
                <h2 style={{ marginBottom: 10 }}>{key}</h2>
                {/* A moved row gets no pointer-leave event, so a new order remounts the rows to close open details. */}
                <Fragment key={courseIds.join()}>{courseIds.map((courseId: string) => {
                  const info =
                    courseInfo[courseId] ?? allTimeCourseInfo[courseId]
                  const name = info?.name
                    ? `${info.name} (${courseId})`
                    : `קורס מספר ${courseId}`
                  const included = currentCourses.some(
                    (course) => course.id === courseId
                  )
                  const candidate = planCandidate(courseId)
                  const offered = courseInfo[courseId] !== undefined
                  // Without the other semester, an annual course is judged by the selected semester alone.
                  const fit = offered ? lessonFit(otherPlan ? candidate : { ...candidate, annual: [] }, current, otherPlan) : undefined
                  // Chosen groups without hours are already named in the notice above the list.
                  const explained = fit?.status === "unknown" && fit.reason === "selected" && unverified.includes(courseId)
                  const exams = offered ? compareExams(candidate, current, otherPlan) : undefined
                  const prerequisitesIssue = checkPrerequisites(
                    courseInfo[courseId]?.prerequisites,
                    pastCourses,
                    pastAndPresentCourses,
                    (courseId) =>
                      `${allTimeCourseInfo[courseId]?.name} (${courseId})`
                  )

                  return (
                    <div
                      key={courseId}
                      style={{ marginTop: 5, marginBottom: 5 }}
                    >
                      <span style={{ color: textColor }}>{name}</span>

                      {courseInfo[courseId] !== undefined && !included && (
                        <Button
                          variant="default"
                          style={{ marginInlineStart: 5 }}
                          leftSection={<i className="fa-solid fa-plus" />}
                          size="xs"
                          onClick={() => {
                            setDibIt(current => {
                              const courses = current.courses?.[semester] ?? []
                              return courses.some(course => course.id === courseId) ? current : {
                                ...current, courses: { ...current.courses, [semester]: [...courses, { id: courseId }] },
                              }
                            })
                          }}
                        >
                          הוספה
                        </Button>
                      )}

                      {included && (
                        <Badge
                          mr={5}
                          variant="filled"
                          color="green.9"
                          leftSection={<i className="fa-solid fa-check" />}
                        >
                          נמצא במערכת
                        </Badge>
                      )}

                      {!included &&
                        courseIdToFirstSemesterTaken[courseId] !==
                          undefined && (
                          <Badge
                            mr={5}
                            variant="filled"
                            color="green.9"
                            leftSection={<i className="fa-solid fa-check" />}
                          >
                            נלקח בסמסטר{" "}
                            {formatSemester(
                              courseIdToFirstSemesterTaken[courseId]
                            )}
                          </Badge>
                        )}

                      {prerequisitesIssue !== undefined && (
                        <Tooltip
                          transitionProps={{ duration: 0 }}
                          label={
                            "לפי הקורסים שרשומים בסמסטרים קודמים, חסר " +
                            prerequisitesIssue
                          }
                        >
                          <Badge
                            mr={5}
                            variant="filled"
                            color="orange.9"
                            leftSection={<i className="fa-solid fa-exclamation-circle" />}
                          >
                            חסרות דרישות קדם
                          </Badge>
                        </Tooltip>
                      )}

                      {!sorted &&
                        !included &&
                        courseInfo[courseId] === undefined && (
                          <Badge
                            mr={5}
                            variant="filled"
                            color="gray.7"
                            leftSection={<i className="fa-solid fa-xmark" />}
                          >
                            לא עובר בסמסטר הנבחר
                          </Badge>
                        )}

                      {courseInfo[courseId] !== undefined &&
                        courseExamSources({ id: courseId }, courseInfo[courseId], "catalog").every(source => source.status === "ready") &&
                        exams?.sittings === 0 && (!candidate.annual.length || otherPlan) && (
                          <Badge
                            mr={5}
                            variant="default"
                            leftSection={<i className="fa-solid fa-check" />}
                          >
                            אין מועדי בחינות שפורסמו
                          </Badge>
                        )}

                      <PlanCourseInsights
                        semester={semester}
                        info={courseInfo[courseId]}
                        weight={categoryCourses.courses[courseId]?.weight}
                        annualGroups={candidate.annual}
                        offeredSemesters={allTimeCourseInfo[courseId]?.semesters}
                        included={included}
                        hasGroups={candidate.selected.length > 0}
                        hasSchedule={current.slots.length > 0 || (candidate.annual.length > 0 && !!otherPlan?.slots.length)}
                        courseName={courseName}
                        fit={explained ? undefined : fit}
                        exams={exams}
                      />
                    </div>
                  )
                })}</Fragment>
              </div>
            )
          }
        )}
    </div>
  )
}

export default StudyPlan

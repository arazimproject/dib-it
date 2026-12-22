import { describe, expect, test } from "bun:test"
import { importSemesterCourses, resolveCatalog } from "../src/catalog"
import { alternativeSemester, compareExams, compareKeys, examPairsForDisplay, examSeverity, examSortKey, type ExamImpact, jointSchedule, lessonFit, planSemester } from "../src/planFit"

const group = (id: string, type: string, ...times: [string, string][]) => ({
  group: id, lecturer: "", lessons: times.map(([day, time]) => ({ day, time, type, building: "", room: "" })),
})
const source = (b = false) => ({
  busy: { name: "קורס תפוס", exams: [{ moed: "א", date: "12/02/2027", hour: "09:00", type: "בחינה סופית" }],
    groups: [group("01", "שיעור", ["ג", "12:00-14:00"]), group("02", "תרגיל", ["ד", "10:00-12:00"])] },
  free: { name: "פנוי", exams: [], groups: [group("01", "שיעור", ["ג", "14:00-16:00"])] },
  blocked: { name: "חסום", exams: [{ moed: "א", date: "01/02/2027" }, { moed: "ב", date: "12/02/2027" }],
    groups: [group("01", "שיעור", ["ג", "13:00-15:00"]), group("02", "תרגיל", ["א", "10:00-12:00"])] },
  second: { name: "קבוצה שנייה", groups: [group("01", "שיעור", ["ג", "13:00-15:00"]), group("02", "שיעור", ["א", "08:00-10:00"])] },
  self: { name: "חופף לעצמו", groups: [group("01", "שיעור", ["א", "08:00-10:00"]), group("02", "תרגיל", ["א", "09:00-11:00"])] },
  squeezed: { name: "נדחק", groups: [group("01", "שיעור", ["א", "08:00-10:00"]), group("02", "תרגיל", ["א", "09:00-11:00"]), group("03", "תרגיל", ["ג", "12:00-14:00"])] },
  untimed: { name: "ללא שעות", groups: [group("01", "שיעור", ["א", "08:00-10:00"]), group("02", "תרגיל", ["", ""])] },
  annual: { name: "שנתי", groups: [group("01", "שיעור", b ? ["ה", "10:00-12:00"] : ["א", "10:00-12:00"])] },
  springOnly: { name: "אביב", exams: [{ moed: "א", date: "01/07/2027" }], groups: [group("01", "שיעור", ["ה", "11:00-13:00"])] },
})
const annual = {
  source: "https://www.ims.tau.ac.il/Tal/KR/Search_P.aspx" as const, filter: "ckSem=0" as const, verifiedAt: "2026-12-01",
  groups: { annual: ["01"] },
  exams: { annual: { verifiedAt: "2026-12-01T00:00:00Z", groups: { "01": [{ moed: "א", date: "01/07/2027", type: "בחינה סופית" }] } } },
}
const catalog = (semester: string) => resolveCatalog(semester, importSemesterCourses(semester, source(semester.endsWith("b"))), annual)
const autumn = planSemester("2027a", catalog("2027a"), [{ id: "busy", groups: ["01"] }])
const spring = planSemester("2027b", catalog("2027b"), [{ id: "springOnly", groups: ["01"] }])
const course = (id: string, annualGroups: string[] = []) => ({ id, annual: annualGroups })
const tuesday = { courseId: "busy", semester: "2027a", day: "ג", start: 720, end: 840 }
const at = (day: string, time: string): [string, string] => [day, time]
const planOf = (courses: Record<string, ReturnType<typeof group>[]>, ids: string[]) => planSemester("2027a",
  importSemesterCourses("2027a", Object.fromEntries(Object.entries(courses).map(([id, groups]) => [id, { name: id, groups }]))),
  ids.map(id => ({ id })))

describe("lesson fit", () => {
  test("back-to-back lessons fit", () => {
    expect(lessonFit(course("free"), autumn)).toEqual({ status: "fits" })
  })
  test("one blocked lesson type makes the whole course clash and names the cause", () => {
    expect(lessonFit(course("blocked"), autumn)).toEqual({ status: "clash", types: ["שיעור"],
      blockers: [{ courseId: "busy", semester: "2027a", slots: [tuesday] }] })
  })
  test("another group of the same type resolves the clash", () => {
    expect(lessonFit(course("second"), autumn)).toEqual({ status: "fits" })
  })
  test("the groups chosen in the schedule never matter", () => {
    const groups = [undefined, [], ["01"], ["02"], ["01", "02"], ["99"]]
    const plans = groups.map(chosen => planSemester("2027a", catalog("2027a"), [chosen ? { id: "busy", groups: chosen } : { id: "busy" }]))
    for (const id of ["free", "blocked", "second", "squeezed"]) {
      expect(plans.map(plan => lessonFit(course(id), plan))).toEqual(plans.map(() => lessonFit(course(id), autumn)))
    }
    expect(plans.map(plan => compareExams(course("blocked"), plan).issues.length)).toEqual(groups.map(() => 1))
  })
  test("a scheduled course that can move to another group leaves room", () => {
    const plan = planOf({ flexible: [group("01", "שיעור", at("א", "10:00-12:00")), group("02", "שיעור", at("ב", "10:00-12:00"))],
      wanted: [group("01", "שיעור", at("א", "10:00-12:00"))] }, ["flexible"])
    expect(lessonFit(course("wanted"), plan)).toEqual({ status: "fits" })
  })
  test("a course that fits beside each course but not beside all of them clashes without a single blocker", () => {
    const either = [group("01", "שיעור", at("א", "10:00-12:00")), group("02", "שיעור", at("ב", "10:00-12:00"))]
    const plan = planOf({ one: either, two: either, wanted: either }, ["one", "two"])
    expect(lessonFit(course("wanted"), plan)).toEqual({ status: "clash", types: ["שיעור"], blockers: [] })
  })
  test("scheduled courses that already clash with one another are compared one by one", () => {
    const fixed = [group("01", "שיעור", at("א", "10:00-12:00"))]
    const plan = planOf({ one: fixed, two: fixed, elsewhere: [group("01", "שיעור", at("ב", "10:00-12:00"))], wanted: fixed }, ["one", "two"])
    expect(lessonFit(course("elsewhere"), plan)).toEqual({ status: "fits" })
    expect(lessonFit(course("wanted"), plan)).toMatchObject({ status: "clash", blockers: [{ courseId: "one" }, { courseId: "two" }] })
  })
  test("free groups that only overlap each other clash when the schedule blocks the alternatives", () => {
    expect(lessonFit(course("squeezed"), autumn)).toEqual({ status: "clash", types: ["שיעור", "תרגיל"],
      blockers: [{ courseId: "busy", semester: "2027a", slots: [tuesday] }] })
  })
  test("a course whose own types always overlap is not blamed on the schedule, nor blamed from inside it", () => {
    expect(lessonFit(course("self"), autumn)).toEqual({ status: "unknown", reason: "types" })
    expect(lessonFit(course("second"), planSemester("2027a", catalog("2027a"), [{ id: "self" }]))).toEqual({ status: "fits" })
  })
  test("unpublished times are never reported as fitting", () => {
    expect(["untimed", "missing"].map(id => lessonFit(course(id), autumn))).toEqual(Array(2).fill({ status: "unknown", reason: "hours" }))
  })
  test("an untimed alternative in the schedule cannot prove a fit", () => {
    const fixed = group("01", "שיעור", at("ג", "12:00-14:00"))
    const plan = planOf({ scheduled: [fixed, group("02", "שיעור", at("", ""))],
      wanted: [fixed], free: [group("01", "שיעור", at("ד", "12:00-14:00"))] }, ["scheduled"])
    expect(plan.unverified).toEqual([])
    expect(lessonFit(course("wanted"), plan)).toEqual({ status: "unknown", reason: "hours" })
    expect(lessonFit(course("free"), plan)).toEqual({ status: "fits" })
  })
  test("a scheduled annual group cannot change between semesters to make room", () => {
    const early = at("ג", "10:00-12:00"), late = at("ג", "12:00-14:00")
    const term = (semester: string, annual: string[]) => planSemester(semester, importSemesterCourses(semester, {
      scheduled: { name: "שנתי", groups: [group("01", "שיעור", early), group("02", "שיעור", late)] },
      wanted: { name: "מועמד", groups: [group("01", "שיעור", semester.endsWith("a") ? early : late)] },
    }), [{ id: "scheduled" }], () => annual)
    const fit = (annual: string[]) => lessonFit(course("wanted", ["01"]), term("2027a", annual), term("2027b", annual))
    expect(fit(["01", "02"])).toMatchObject({ status: "clash", blockers: [{ courseId: "scheduled" }] })
    expect(fit([])).toEqual({ status: "fits" })
  })
  test("a spring constraint on an annual group can block a fall-only candidate", () => {
    const early = group("01", "שיעור", at("ג", "10:00-12:00")), late = group("02", "שיעור", at("ג", "12:00-14:00"))
    const term = (semester: string, groups: typeof early[]) => planSemester(semester, importSemesterCourses(semester, {
      both: { name: "שנתי", groups },
      wanted: { name: "סתיו", groups: [early] },
      spring: { name: "אביב", groups: [late] },
    }), semester.endsWith("a") ? [{ id: "both" }] : [{ id: "both" }, { id: "spring" }], id => id === "both" ? ["01", "02"] : [])
    const fall = term("2027a", [early, late])
    expect(lessonFit(course("wanted"), fall)).toEqual({ status: "fits" })
    expect(lessonFit(course("wanted"), fall, term("2027b", [early, late]))).toMatchObject({ status: "clash" })
    const partialFall = term("2027a", [early, group("02", "שיעור", at("", ""))])
    const partialSpring = term("2027b", [group("01", "שיעור", at("", "")), late])
    expect([...partialFall.unverified, ...partialSpring.unverified]).toEqual([])
    expect(jointSchedule(partialFall, partialSpring).unverified).toEqual(["both"])
  })
  test("a course never clashes with its own copy in the schedule", () => {
    expect(lessonFit(course("busy"), autumn).status).toBe("fits")
  })
  test("annual groups must fit in both semesters", () => {
    expect(lessonFit(course("annual", ["01"]), autumn, spring)).toEqual({ status: "clash", types: ["שיעור"],
      blockers: [{ courseId: "springOnly", semester: "2027b", slots: [{ courseId: "springOnly", semester: "2027b", day: "ה", start: 660, end: 780 }] }] })
    expect(lessonFit(course("annual", ["01"]), autumn).status).toBe("unknown")
    expect(lessonFit(course("annual"), autumn, spring).status).toBe("fits")
  })
  test("contradictory source records are unknown, not free", () => {
    const conflicting = { x: [group("01", "שיעור", at("א", "08:00-10:00")), group("01", "שיעור", at("ב", "08:00-10:00"))] }
    expect(lessonFit(course("x"), planOf(conflicting, [])).status).toBe("unknown")
    expect(planOf(conflicting, ["x"]).unverified).toEqual(["x"])
  })
  test("scheduled courses without full hours are reported, and rule nothing out", () => {
    const plan = planSemester("2027a", catalog("2027a"), [{ id: "busy", groups: ["99"] }, { id: "gone" }, { id: "untimed" }])
    expect(plan.unverified).toEqual(["gone", "untimed"])
    expect(lessonFit(course("free"), plan)).toEqual({ status: "fits" })
  })
  test("a type that may not be required cannot prove a clash, on either side", () => {
    const lecture = group("01", "שיעור", at("ג", "08:00-10:00")), noon = at("ג", "12:00-14:00")
    const courses = {
      busy: [group("01", "שיעור", noon)],
      sameHour: [lecture, group("02", "סמינר", at("ג", "08:00-10:00"))],
      seminarBlocked: [lecture, group("02", "סמינר", noon)],
      guidanceBlocked: [lecture, group("02", "הדרכה אישית", noon)],
      bothBlocked: [group("01", "שיעור", noon), group("02", "סמינר", at("ג", "13:00-15:00"))],
      onlyGuidance: [group("01", "הדרכה אישית", noon)],
    }
    const plan = planOf(courses, ["busy"])
    expect(["sameHour", "seminarBlocked", "guidanceBlocked"].map(id => lessonFit(course(id), plan)))
      .toEqual(Array(3).fill({ status: "unknown", reason: "types" }))
    expect(["bothBlocked", "onlyGuidance"].map(id => lessonFit(course(id), plan).status)).toEqual(["clash", "clash"])
    expect(["seminarBlocked", "guidanceBlocked", "bothBlocked"].map(id => lessonFit(course("busy"), planOf(courses, [id])).status))
      .toEqual(["fits", "fits", "clash"])
  })
})

describe("exam comparison", () => {
  const exam = (moed: string, date: string) => ({ moed, date, type: "בחינה סופית" })
  const lesson = [group("01", "שיעור", ["א", "08:00-10:00"])]
  const examCatalog = importSemesterCourses("2027a", {
    taken: { name: "נלקח", exams: [exam("א", "01/02/2027"), exam("ב", "01/03/2027"), exam("מ", "01/04/2027")], groups: lesson },
    bothFirst: { name: "א-א", exams: [exam("א", "01/02/2027"), exam("ב", "10/03/2027")], groups: lesson },
    firstSecond: { name: "א-ב", exams: [exam("א", "25/01/2027"), exam("ב", "01/02/2027")], groups: lesson },
    bothSecond: { name: "ב-ב", exams: [exam("א", "08/02/2027"), exam("ב", "01/03/2027")], groups: lesson },
    special: { name: "מיוחד", exams: [exam("א", "08/02/2027"), exam("ב", "10/03/2027"), exam("מ", "01/04/2027")], groups: lesson },
    specialOnFirst: { name: "מיוחד על א", exams: [exam("א", "08/02/2027"), exam("מ", "01/02/2027")], groups: lesson },
    clear: { name: "פנוי", exams: [exam("א", "08/02/2027"), exam("ב", "10/03/2027")], groups: lesson },
    near: { name: "קרוב", exams: [exam("א", "02/02/2027")], groups: lesson },
    none: { name: "ללא", exams: [], groups: lesson },
  })
  const taken = planSemester("2027a", examCatalog, [{ id: "taken", groups: ["01"] }])
  const compare = (id: string) => compareExams(course(id), taken)

  test("the sittings decide how much a clash matters", () => {
    expect(["bothFirst", "firstSecond", "bothSecond", "special", "specialOnFirst", "clear"].map(id => compare(id).issues[0]?.impact))
      .toEqual([3, 2, 1, undefined, undefined, undefined])
  })
  test("only second–second pairs have shorter thresholds among regular sittings", () => {
    const days = [0, 1, 2, 3, 4, 5, 6, 7]
    expect(([3, 2, 1, 0] as ExamImpact[]).map(impact => days.map(gap => examSeverity({ impact, days: gap })))).toEqual([
      [2, 2, 2, 2, 1, 1, 1, 0],
      [2, 2, 2, 2, 1, 1, 1, 0],
      [2, 2, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0],
    ])
    expect(compare("near").issues.map(({ impact, days }) => [impact, days])).toEqual([[3, 1]])
  })
  test("special sittings remain available for sorting but stay out of the details", () => {
    expect(compare("special").others.map(({ impact, days }) => [impact, days])).toEqual([[3, 7], [2, 21], [1, 9], [0, 0]])
    expect(examPairsForDisplay(compare("special")).map(pair => pair.days)).toEqual([7])
  })
  test("details keep warnings and the nearest first sitting, even when it is far away", () => {
    const details = (id: string) => examPairsForDisplay(compare(id)).map(({ impact, days }) => [impact, days])
    expect(details("firstSecond")).toEqual([[2, 0], [3, 7]])
    expect(details("bothSecond")).toEqual([[1, 0], [3, 7]])
    expect(details("bothFirst")).toEqual([[3, 0]])
    expect(details("none")).toEqual([])
  })
  test("the nearest first sitting can be a final even when a midterm is 67 days from the schedule", () => {
    const info = importSemesterCourses("2027a", {
      candidate: { name: "פונקציות ממשיות", groups: lesson, exams: [
        { ...exam("א", "27/11/2026"), type: "בחינת ביניים" }, exam("א", "11/02/2027")] },
      numbers: { name: "תורת המספרים", groups: lesson, exams: [exam("א", "02/02/2027")] },
      calculus: { name: "חדו״א", groups: lesson, exams: [exam("א", "11/02/2027")] },
    })
    const plan = planSemester("2027a", info, [{ id: "numbers" }, { id: "calculus" }])
    expect(examPairsForDisplay(compareExams(course("candidate"), plan)).map(pair => pair.days)).toEqual([0])
  })
  test("a one-day first-sitting conflict does not expose 17- and 37-day gaps", () => {
    const catalog = importSemesterCourses("2027a", {
      candidate: { name: "גיאומטריה", groups: lesson, exams: [exam("א", "15/02/2027"), exam("ב", "18/04/2027")] },
      numbers: { name: "תורת המספרים", groups: lesson, exams: [exam("א", "02/02/2027"), exam("ב", "04/03/2027")] },
      probability: { name: "הסתברות", groups: lesson, exams: [exam("א", "16/02/2027"), exam("ב", "12/03/2027")] },
    })
    const plan = planSemester("2027a", catalog, [{ id: "numbers" }, { id: "probability" }])
    const comparison = compareExams(course("candidate"), plan)
    expect(comparison.others.map(pair => pair.days)).toEqual([17, 37])
    expect(examPairsForDisplay(comparison).map(({ name, days }) => [name, days])).toEqual([["הסתברות", 1]])
  })
  test("the gap compares first sittings, whatever the other sittings do", () => {
    expect(["firstSecond", "bothSecond", "special"].map(id => [compare(id).others[0]!.impact, compare(id).others[0]!.days]))
      .toEqual([[3, 7], [3, 7], [3, 7]])
    expect(compare("bothFirst").others.some(pair => pair.impact === 3)).toBe(false)
  })
  test("sorting follows the same severity and lets special sittings only break ties", () => {
    expect(examSortKey(compare("bothFirst"))).toEqual(examSortKey(compare("firstSecond")))
    expect(["bothFirst", "firstSecond", "near", "bothSecond", "special", "clear", "none"]
      .map(id => ({ id, key: examSortKey(compare(id)) })).sort((a, b) => compareKeys(a.key, b.key)).map(({ id }) => id))
      .toEqual(["none", "clear", "special", "near", "bothSecond", "bothFirst", "firstSecond"])
  })
  test("mixed sittings in either order rank like first sittings, including the closest gap for sorting", () => {
    const comparePair = (own: string, other: string, days: number) => {
      const catalog = importSemesterCourses("2027a", {
        candidate: { name: "מועמד", groups: lesson, exams: [exam(own, "01/02/2027")] },
        scheduled: { name: "במערכת", groups: lesson, exams: [exam(other, `0${days + 1}/02/2027`)] },
      })
      return compareExams(course("candidate"), planSemester("2027a", catalog, [{ id: "scheduled" }]))
    }
    for (const days of [0, 1, 2, 3, 4, 5, 6, 7]) {
      const first = comparePair("א", "א", days)
      for (const mixed of [comparePair("א", "ב", days), comparePair("ב", "א", days)]) {
        expect(examSortKey(mixed)).toEqual(examSortKey(first))
        expect(examPairsForDisplay(mixed).map(pair => pair.days)).toEqual(days <= 6 ? [days] : [])
      }
      expect(examPairsForDisplay(comparePair("ב", "ב", days)).map(pair => pair.days)).toEqual(days <= 3 ? [days] : [])
    }
  })
  test("a home exam counts until its submission date", () => {
    const home = (id: string, start: string, due: string) => ({ [id]: { name: id, groups: lesson,
      exams: [{ moed: "א", date: start, type: `בחינת בית (הגשה: ${due})` }] } })
    const homes = importSemesterCourses("2027a", {
      taken: { name: "נלקח", exams: [exam("א", "19/07/2027")], groups: lesson },
      ...home("around", "18/07/2027", "20/07/2027 09:00"), ...home("before", "14/07/2027", "16/07/2027 "),
      ...home("after", "21/07/2027", "23/07/2027 09:00"), ...home("wrongYear", "18/07/2027", "20/07/2026 09:00"),
    })
    const plan = planSemester("2027a", homes, [{ id: "taken", groups: ["01"] }])
    expect(["around", "before", "after", "wrongYear"].map(id => compareExams(course(id), plan))
      .map(({ issues }) => issues.map(pair => pair.days))).toEqual([[0], [3], [2], [1]])
  })
  test("annual courses include the other semester's exams", () => {
    const { issues, sittings } = compareExams(course("annual", ["01"]), autumn, spring)
    expect([issues[0]!.name, sittings]).toEqual(["אביב", 1])
    expect(compareExams(course("annual"), autumn, spring).issues).toEqual([])
  })
  test("a course is not compared with itself", () => {
    expect(compareExams(course("busy"), autumn)).toEqual({ sittings: 1, issues: [], others: [] })
  })
})

test("a missing course points to the same year, then the next semester, then the last one", () => {
  expect(alternativeSemester(["2027b", "2025a", "2027a"], "2027a")).toEqual({ semester: "2027b", past: false })
  expect(alternativeSemester(["2028a", "2025a"], "2027b")).toEqual({ semester: "2028a", past: false })
  expect(alternativeSemester(["2025a", "2025b"], "2027b")).toEqual({ semester: "2025b", past: true })
  expect(alternativeSemester(undefined, "2027b")).toBeUndefined()
})

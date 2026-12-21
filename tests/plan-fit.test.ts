import { describe, expect, test } from "bun:test"
import { importSemesterCourses, resolveCatalog } from "../src/catalog"
import { alternativeSemester, compareExams, compareKeys, examSortKey, lessonFit, planSemester } from "../src/planFit"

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
const course = (id: string, selected: string[] = [], annualGroups: string[] = []) => ({ id, selected, annual: annualGroups })

describe("lesson fit", () => {
  test("back-to-back lessons fit", () => {
    expect(lessonFit(course("free"), autumn)).toEqual({ status: "fits" })
  })
  test("one blocked lesson type makes the whole course clash and names the cause", () => {
    expect(lessonFit(course("blocked"), autumn)).toEqual({ status: "clash", selected: false, types: ["שיעור"],
      clashes: [{ courseId: "busy", semester: "2027a", day: "ג", start: 720, end: 840 }] })
  })
  test("another group of the same type resolves the clash, unless the blocked one was chosen", () => {
    expect(lessonFit(course("second"), autumn)).toEqual({ status: "fits" })
    expect(lessonFit(course("second", ["01"]), autumn).status).toBe("clash")
  })
  test("free groups that only overlap each other clash when the schedule blocks the alternatives", () => {
    expect(lessonFit(course("squeezed"), autumn)).toEqual({ status: "clash", selected: false, types: ["שיעור", "תרגיל"], clashes: [] })
  })
  test("a course whose own types always overlap is not blamed on the schedule", () => {
    expect(lessonFit(course("self"), autumn)).toEqual({ status: "unknown", reason: "types" })
    expect(lessonFit(course("self", ["01"]), autumn)).toEqual({ status: "unknown", reason: "types" })
    expect(lessonFit(course("self", ["01", "02"]), autumn)).toMatchObject({ status: "clash", selected: true })
  })
  test("unpublished times are never reported as fitting", () => {
    expect(lessonFit(course("untimed"), autumn).status).toBe("unknown")
    expect(lessonFit(course("missing"), autumn)).toEqual({ status: "unknown", reason: "hours" })
  })
  test("unknown times are told apart by whether the group was already chosen", () => {
    const reason = (groups: string[]) => lessonFit(course("untimed", groups), autumn)
    expect([[], ["01"], ["02"], ["01", "02"]].map(reason)).toEqual(
      (["hours", "hours", "selected", "selected"] as const).map(value => ({ status: "unknown", reason: value })))
  })
  test("a course never clashes with its own copy in the schedule", () => {
    expect(lessonFit(course("busy", ["01"]), autumn).status).toBe("fits")
  })
  test("courses without a selected group do not occupy time", () => {
    expect(lessonFit(course("blocked"), planSemester("2027a", catalog("2027a"), [{ id: "busy" }])).status).toBe("fits")
  })
  test("annual groups must fit in both semesters", () => {
    expect(lessonFit(course("annual", [], ["01"]), autumn, spring)).toEqual({ status: "clash", selected: false, types: ["שיעור"],
      clashes: [{ courseId: "springOnly", semester: "2027b", day: "ה", start: 660, end: 780 }] })
    expect(lessonFit(course("annual", [], ["01"]), autumn).status).toBe("unknown")
    expect(lessonFit(course("annual"), autumn, spring).status).toBe("fits")
  })
  test("contradictory source records are unknown, not free", () => {
    const conflicting = importSemesterCourses("2027a", { x: { name: "סותר", groups: [
      group("01", "שיעור", ["א", "08:00-10:00"]), group("01", "שיעור", ["ב", "08:00-10:00"])] } })
    expect(lessonFit(course("x"), planSemester("2027a", conflicting, [])).status).toBe("unknown")
    expect(planSemester("2027a", conflicting, [{ id: "x", groups: ["01"] }]).unverified).toEqual(["x"])
    expect(autumn.unverified).toEqual([])
  })
  test("a scheduled group that left the catalog is reported, not treated as free time", () => {
    const plan = planSemester("2027a", catalog("2027a"), [{ id: "busy", groups: ["01", "99"] }, { id: "gone", groups: ["01"] }, { id: "free" }])
    expect(plan.unverified).toEqual(["busy", "gone"])
    expect(plan.slots).toHaveLength(1)
  })
  test("a clash says whether the groups already chosen cause it", () => {
    const selected = (groups: string[]) => lessonFit(course("blocked", groups), autumn)
    expect(selected(["02"])).toMatchObject({ status: "clash", selected: false, types: ["שיעור"] })
    expect(selected(["01"])).toMatchObject({ status: "clash", selected: true })
  })
  test("a type that may not be required cannot prove a clash", () => {
    const at = (time: string) => ["ג", time] as [string, string]
    const mixed = importSemesterCourses("2027a", {
      busy: { name: "תפוס", groups: [group("01", "שיעור", at("12:00-14:00"))] },
      sameHour: { name: "א", groups: [group("01", "שיעור", at("08:00-10:00")), group("02", "סמינר", at("08:00-10:00"))] },
      seminarBlocked: { name: "ב", groups: [group("01", "שיעור", at("08:00-10:00")), group("02", "סמינר", at("12:00-14:00"))] },
      guidanceBlocked: { name: "ג", groups: [group("01", "שיעור", at("08:00-10:00")), group("02", "הדרכה אישית", at("12:00-14:00"))] },
      bothBlocked: { name: "ד", groups: [group("01", "שיעור", at("12:00-14:00")), group("02", "סמינר", at("13:00-15:00"))] },
      onlyGuidance: { name: "ה", groups: [group("01", "הדרכה אישית", at("12:00-14:00"))] },
    })
    const plan = planSemester("2027a", mixed, [{ id: "busy", groups: ["01"] }])
    expect(["sameHour", "seminarBlocked", "guidanceBlocked"].map(id => lessonFit(course(id), plan)))
      .toEqual(Array(3).fill({ status: "unknown", reason: "types" }))
    expect(["bothBlocked", "onlyGuidance"].map(id => lessonFit(course(id), plan).status)).toEqual(["clash", "clash"])
    expect(lessonFit(course("seminarBlocked", ["02"]), plan)).toMatchObject({ status: "clash", selected: true })
  })
})

describe("exam comparison", () => {
  const exam = (moed: string, date: string) => ({ moed, date, type: "בחינה סופית" })
  const lesson = [group("01", "שיעור", ["א", "08:00-10:00"])]
  const examCatalog = importSemesterCourses("2027a", {
    taken: { name: "נלקח", exams: [exam("א", "01/02/2027"), exam("ב", "01/03/2027"), exam("מ", "01/04/2027")], groups: lesson },
    bothFirst: { name: "א-א", exams: [exam("א", "01/02/2027"), exam("ב", "10/03/2027")], groups: lesson },
    firstSecond: { name: "א-ב", exams: [exam("א", "05/02/2027"), exam("ב", "01/02/2027")], groups: lesson },
    bothSecond: { name: "ב-ב", exams: [exam("א", "05/02/2027"), exam("ב", "01/03/2027")], groups: lesson },
    special: { name: "מיוחד", exams: [exam("א", "05/02/2027"), exam("ב", "10/03/2027"), exam("מ", "01/04/2027")], groups: lesson },
    specialOnFirst: { name: "מיוחד על א", exams: [exam("א", "05/02/2027"), exam("מ", "01/02/2027")], groups: lesson },
    clear: { name: "פנוי", exams: [exam("א", "05/02/2027"), exam("ב", "10/03/2027")], groups: lesson },
    near: { name: "קרוב", exams: [exam("א", "02/02/2027")], groups: lesson },
    none: { name: "ללא", exams: [], groups: lesson },
  })
  const taken = planSemester("2027a", examCatalog, [{ id: "taken", groups: ["01"] }])
  const compare = (id: string) => compareExams(course(id), taken)

  test("the sittings decide how much a clash matters", () => {
    expect(["bothFirst", "firstSecond", "bothSecond", "special", "specialOnFirst", "clear"].map(id => compare(id).clashes[0]?.impact))
      .toEqual([3, 2, 1, 0, 0, undefined])
  })
  test("the gap compares first sittings, whatever the other sittings do", () => {
    expect(["firstSecond", "bothSecond", "special"].map(id => [compare(id).gaps[0]!.impact, compare(id).gaps[0]!.days]))
      .toEqual([[3, 4], [3, 4], [3, 4]])
    expect(compare("bothFirst").gaps[0]!.days).toBe(0)
  })
  test("sorting ranks regular clashes by importance and lets special sittings only break ties", () => {
    expect(["bothFirst", "firstSecond", "near", "bothSecond", "special", "clear", "none"]
      .map(id => ({ id, key: examSortKey(compare(id)) })).sort((a, b) => compareKeys(a.key, b.key)).map(({ id }) => id))
      .toEqual(["none", "clear", "special", "near", "bothSecond", "firstSecond", "bothFirst"])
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
      .map(({ clashes, gaps }) => [clashes.length, gaps[0]!.days])).toEqual([[1, 0], [0, 3], [0, 2], [0, 1]])
  })
  test("annual courses include the other semester's exams", () => {
    const { clashes, sittings } = compareExams(course("annual", [], ["01"]), autumn, spring)
    expect([clashes[0]!.name, sittings]).toEqual(["אביב", 1])
    expect(compareExams(course("annual"), autumn, spring).clashes).toEqual([])
  })
  test("a course is not compared with itself", () => {
    expect(compareExams(course("busy", ["01"]), autumn)).toEqual({ sittings: 1, clashes: [], gaps: [] })
  })
})

test("a missing course points to the same year, then the next semester, then the last one", () => {
  expect(alternativeSemester(["2027b", "2025a", "2027a"], "2027a")).toEqual({ semester: "2027b", past: false })
  expect(alternativeSemester(["2028a", "2025a"], "2027b")).toEqual({ semester: "2028a", past: false })
  expect(alternativeSemester(["2025a", "2025b"], "2027b")).toEqual({ semester: "2025b", past: true })
  expect(alternativeSemester(undefined, "2027b")).toBeUndefined()
})

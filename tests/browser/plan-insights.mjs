import assert from "node:assert/strict"
import { chromium } from "playwright"
import { createServer } from "vite"

const lesson = (group, type, day, time) => ({ group, lecturer: "", lessons: [{ day, time, type, building: "", room: "" }] })
const final = (moed, date) => ({ moed, date, hour: "09:00", type: "בחינה סופית" })
const catalog = spring => ({
  "10000001": { name: "קורס במערכת", exams: spring ? [] : [final("א", "01/02/2027")], groups: [lesson("01", "שיעור", "ג", "12:00-14:00")] },
  "10000002": { name: "קורס חופף", prerequisites: { kind: "all", courses: ["10000003"] }, exams: [final("א", "20/01/2027"), final("ב", "01/02/2027")], groups: [lesson("01", "שיעור", "ג", "13:00-15:00"), lesson("02", "תרגיל", "א", "10:00-12:00")] },
  "10000003": { name: "קורס פנוי", exams: [final("א", "05/02/2027")], groups: [lesson("01", "שיעור", "ד", "10:00-12:00")] },
  "10000006": { name: "קורס עם הרצאה פנויה", exams: [final("א", "20/02/2027")], groups: [lesson("01", "שיעור", "ו", "08:00-10:00"), lesson("02", "תרגיל", "ג", "12:00-14:00")] },
  "10000008": { name: "קורס עם הדרכה", exams: [], groups: [lesson("01", "שיעור", "ו", "10:00-12:00"), lesson("02", "הדרכה אישית", "ג", "12:00-14:00")] },
  "10000009": { name: "קורס עם תרגיל ללא שעות", exams: [], groups: [lesson("01", "שיעור", "ו", "12:00-14:00"), lesson("02", "תרגיל", "", "")] },
  "10000010": { name: "שנתי שחסר בסמסטר השני", exams: [], groups: [lesson(spring ? "02" : "01", "שיעור", "ו", "14:00-16:00")] },
  "10000011": { name: "שנתי בלי שעות", exams: [], groups: [lesson("01", "שיעור", "", "")] },
  "10000007": { name: "קורס בלי שעות", exams: [], groups: [lesson("01", "שיעור", "", "")] },
  "10000004": { name: "קורס לאורך השנה", exams: [], groups: [lesson("01", "שיעור", spring ? "ה" : "ב", "10:00-12:00")] },
  ...spring ? { "10000005": { name: "קורס אביב", exams: [], groups: [lesson("01", "שיעור", "ה", "11:00-13:00")] } } : {},
})
const ids = ["10000001", "10000002", "10000003", "10000004", "10000005", "10000006", "10000007", "10000008", "10000009", "10000010", "10000011"]
const annual = { version: 1, years: { "2027": {
  source: "https://www.ims.tau.ac.il/Tal/KR/Search_P.aspx", filter: "ckSem=0", verifiedAt: "2026-12-01",
  groups: { "10000004": ["01"], "10000010": ["01"], "10000011": ["01"] }, exams: Object.fromEntries(["10000004", "10000010", "10000011"].map(id =>
    [id, { verifiedAt: "2026-12-01T00:00:00Z", groups: { "01": [] } }])),
} } }
const server = await createServer({ define: { "import.meta.env.VITE_ENABLE_GOOGLE_SYNC": '"false"' },
  cacheDir: "node_modules/.vite-test-plan-insights", server: { host: "127.0.0.1", port: 0 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch()
  const open = async (width, courses) => {
    const page = await browser.newPage({ viewport: { width, height: 844 } })
    page.setDefaultTimeout(10000)
    const errors = []
    const failing = new Set()
    page.on("pageerror", error => errors.push(error.message))
    await page.route("**/*", route => {
      const url = new URL(route.request().url())
      if (url.hostname !== "127.0.0.1") return route.abort()
      if (!url.pathname.startsWith("/data/")) return route.continue()
      const filename = url.pathname.split("/").pop()
      if (failing.has(filename)) return route.fulfill({ status: 500 })
      return route.fulfill({ json: filename === "info.json" ? { currentSemester: "2027a", semesters: { "2027a": {}, "2027b": {} } }
        : filename === "annual-groups.json" ? annual
        : filename === "plans-2027.json" ? { "פקולטה": { "תוכנית": { "חובה": { count: 1, courses: Object.fromEntries(ids.map(id => [id, { id, weight: "4" }])) } } } }
        : filename === "courses.json" ? Object.fromEntries(ids.map(id => [id, { name: catalog(true)[id].name, semesters: id === "10000005" ? ["2027b"] : ["2027a", "2027b"] }]))
        : filename === "courses-2027a.json" ? catalog(false) : filename === "courses-2027b.json" ? catalog(true) : {} })
    })
    await page.addInitScript(courses => {
      localStorage.setItem("Dib It Fork Intro Seen", "true")
      if (!localStorage.getItem("Dib It")) localStorage.setItem("Dib It", JSON.stringify({
        semester: "2027a", tab: "study-plan", degreeStartYear: "2027", school: "פקולטה", studyPlan: "תוכנית",
        courses,
      }))
    }, courses)
    const row = id => page.locator("#content div").filter({ has: page.locator(`xpath=./span[contains(., "(${id})")]`) }).last()
    const details = async (id, badge) => {
      await row(id).getByText(badge, { exact: true }).hover()
      const tooltip = page.getByRole("tooltip")
      await tooltip.waitFor()
      const text = await tooltip.innerText()
      await page.mouse.move(0, 0)
      await tooltip.waitFor({ state: "detached" })
      return text
    }
    const load = () => page.goto(`http://127.0.0.1:${server.httpServer.address().port}`)
    return { page, errors, failing, row, details, load }
  }
  const taken = { id: "10000001", groups: ["01"] }, springTaken = { id: "10000005", groups: ["01"] }
  for (const width of [1280, 390]) {
    const { page, errors, row, details, load } = await open(width, { "2027a": [taken], "2027b": [springTaken] })
    await load()
    await row("10000004").getByText("לא משתלב במערכת", { exact: true }).waitFor()

    const clash = await row("10000002").innerText()
    assert.doesNotMatch(clash, /חופף ל|1\.2\.2027/, "details stay out of the list until hover")
    assert.match(await details("10000002", "לא משתלב במערכת"), /שיעור — חופף ל:\s+קורס במערכת \(יום ג' 12:00–14:00\)/)
    assert.equal(await details("10000002", "מועד א' ומועד ב' באותו יום"), "1.2.2027: מועד ב' של קורס זה, מועד א' של קורס במערכת")
    assert.equal(await details("10000002", "12 ימים בין מועדי א'"), "מועד א' (20.1.2027) — 12 ימים מקורס במערכת, מועד א' (1.2.2027)")
    assert.match(clash, /משקל: 4/)

    const free = await row("10000003").innerText()
    assert.doesNotMatch(free, /משתלב|לא ניתן לבדוק|באותו יום/, "a course that fits needs no badge")
    assert.match(await details("10000003", "4 ימים בין מועדי א'"),
      /מועד א' \(5\.2\.2027\) — 4 ימים מקורס במערכת, מועד א' \(1\.2\.2027\)/, "the gap names the course it is measured from")

    const yearly = await row("10000004").innerText()
    assert.match(yearly, /שנתי/)
    assert.match(await details("10000004", "לא משתלב במערכת"), /קורס אביב \(יום ה' 11:00–13:00, סמסטר ב'\)/, "an annual course is checked in its other semester")

    assert.match(await row("10000005").innerText(), /לא עובר בסמסטר הנבחר[\s\S]*עובר ב-2027ב'/)
    assert.doesNotMatch(await row("10000001").innerText(), /התנגשות|באותו יום/, "a course does not conflict with itself")
    if (process.env.DIBIT_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.DIBIT_SCREENSHOT_DIR}/plan-insights-${width}.png`, fullPage: true })

    // Re-sorting right after leaving a badge must not strand its details on screen.
    const sort = page.locator("label").filter({ hasText: "הצג רק קורסים" })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 })
    for (const badge of ["מועד א' ומועד ב' באותו יום", "חסרות דרישות קדם"]) {
      await row("10000002").getByText(badge, { exact: true }).hover()
      await page.getByRole("tooltip").waitFor()
      await sort.click()
      await page.getByRole("tooltip").waitFor({ state: "detached" })
      await sort.click()
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 })

    // Nor may re-sorting from the keyboard, while the pointer rests on the badge.
    await page.getByRole("switch").or(page.getByRole("checkbox")).last().focus()
    await row("10000002").getByText("חסרות דרישות קדם", { exact: true }).hover()
    await page.getByRole("tooltip").filter({ hasText: "קורס פנוי" }).waitFor()
    await page.keyboard.press("Space")
    await page.getByRole("tooltip").filter({ hasText: "לפי הקורסים שרשומים" }).waitFor({ state: "detached" })
    await page.keyboard.press("Space")
    await page.mouse.move(0, 0)

    // Keyboard and touch users can open the same details.
    await row("10000002").getByRole("button", { name: "הוספה" }).focus()
    await page.keyboard.press("Tab")
    await page.getByRole("tooltip").waitFor()

    // Adding the clashing course anyway keeps its warning and asks for a group.
    await row("10000002").getByRole("button", { name: "הוספה" }).click()
    await row("10000002").getByText("לא נבחרה קבוצה", { exact: true }).waitFor()
    assert.match(await row("10000002").innerText(), /לא משתלב במערכת/)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal page overflow")
    assert.deepEqual(errors, [])
    await page.close()
  }

  // A saved group that left the catalog, an open type that is blocked, and scheduled groups without hours.
  const partial = await open(1280, { "2027a": [taken, { id: "10000002", groups: ["99"] }, { id: "10000006", groups: ["01"] }, { id: "10000007", groups: ["01"] }, { id: "10000008", groups: ["01"] }, { id: "10000009", groups: ["01"] }, { id: "10000010", groups: ["01"] }] })
  await partial.load()
  await partial.row("10000002").getByText("לא נבחרה קבוצה", { exact: true }).waitFor()
  const stale = await partial.row("10000002").innerText()
  assert.match(stale, /מועד א' ומועד ב' באותו יום/)
  assert.doesNotMatch(stale, /אין מועדי בחינות/)
  const openType = await partial.row("10000006").innerText()
  assert.match(openType, /לא משתלב במערכת/)
  assert.doesNotMatch(openType, /התנגשות במערכת/, "only the unselected exercise group is blocked")
  await partial.row("10000008").getByText("לא ניתן לבדוק התאמה לשעות", { exact: true }).waitFor()
  await partial.row("10000009").getByText("לא ניתן לבדוק התאמה לשעות", { exact: true }).waitFor()
  await partial.row("10000010").getByText("לא ניתן לבדוק התאמה לשעות", { exact: true }).waitFor()
  assert.doesNotMatch(await partial.row("10000007").innerText(), /לא ניתן לבדוק/, "the notice already names it")
  assert.match(await partial.page.getByRole("alert").filter({ hasText: "בדיקת החפיפות חלקית" }).innerText(), /\(קורס חופף, קורס בלי שעות\)/)
  assert.deepEqual(partial.errors, [])
  await partial.page.close()

  // A failed load of the other semester is named as such, and can be retried.
  const failed = await open(1280, { "2027a": [taken], "2027b": [springTaken] })
  failed.failing.add("courses-2027b.json")
  await failed.load()
  const alert = failed.page.getByRole("alert").filter({ hasText: "2027ב'" })
  await alert.waitFor()
  assert.doesNotMatch(await failed.row("10000004").innerText(), /לא ניתן לבדוק/)
  await failed.row("10000011").getByText("לא ניתן לבדוק התאמה לשעות", { exact: true }).waitFor()
  failed.failing.clear()
  await alert.getByRole("button").click()
  await failed.row("10000004").getByText("לא משתלב במערכת", { exact: true }).waitFor()
  await alert.waitFor({ state: "detached" })
  assert.deepEqual(failed.errors, [])
  await failed.page.close()

  // Without the annual list, annual courses cannot be recognized; the plan says so and can retry.
  const unlisted = await open(1280, { "2027a": [taken], "2027b": [springTaken] })
  unlisted.failing.add("annual-groups.json")
  await unlisted.load()
  const missingList = unlisted.page.getByRole("alert").filter({ hasText: "רשימת הקורסים השנתיים" })
  await missingList.waitFor()
  assert.doesNotMatch(await unlisted.row("10000004").innerText(), /שנתי|משתלב/)
  unlisted.failing.clear()
  await missingList.getByRole("button").click()
  await unlisted.row("10000004").getByText("לא משתלב במערכת", { exact: true }).waitFor()
  await missingList.waitFor({ state: "detached" })
  assert.deepEqual(unlisted.errors, [])
  await unlisted.page.close()
  console.log("PASS plan insights: lesson clashes, exam-day conflicts, annual courses across semesters, other-semester offering")
} finally {
  await browser?.close()
  await server.close()
}

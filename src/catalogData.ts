import { dataUrls } from "./dataUrls"
import { cachedFetch } from "./hooks"
import { generalInfoSchema, semesterCoursesSchema } from "./schemas"
import { assertCourseCatalog, importSemesterCourses, type CatalogCourses } from "./catalog"
import { refreshAnnualFeed } from "./annualRegistry"

let catalogs: Record<string, CatalogCourses> = {}
let version = 0
let annualFeed: "loading" | "ready" | "failed" = "loading"
let defaultSemester: string | undefined
const listeners = new Set<() => void>()
const changed = () => { version += 1; listeners.forEach(listener => listener()) }
export const subscribeCatalog = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const catalogVersion = () => version
export const getSemesterCatalogs = () => catalogs
export const hasAnnualFeedFailed = () => annualFeed === "failed"
export const isAnnualFeedLoading = () => annualFeed === "loading"
export const getDefaultSemester = () => defaultSemester
export const cacheSemesterCourses = (semester: string, source: unknown) => {
  const imported = importSemesterCourses(semester, source)
  catalogs = { ...catalogs, [semester]: imported }
  changed()
  return imported
}
const startDateString = `date=${encodeURIComponent(new Date().toDateString())}`
export const loadSemesterCourses = async (semester: string) => {
  const source = await cachedFetch(`${dataUrls.semesterCourses(semester)}?${startDateString}`,
    semesterCoursesSchema, assertCourseCatalog)
  return cacheSemesterCourses(semester, source)
}
export const loadGeneralInfo = () => cachedFetch(dataUrls.info, generalInfoSchema).then(info => {
  if (defaultSemester !== info.currentSemester) { defaultSemester = info.currentSemester; changed() }
  return info
})
export const refreshAnnualData = async () => {
  try {
    await refreshAnnualFeed()
    annualFeed = "ready"
  } catch (error) {
    annualFeed = "failed"
    throw error
  } finally { changed() }
}

import type { CatalogManifest, CatalogPayload, CatalogSemester } from '../types/courseCatalog'
import { publicAssetUrl } from '../../../shared/api/url'

const cache = new Map<CatalogSemester, Promise<CatalogPayload>>()
let manifest: Promise<CatalogManifest> | undefined
const loaded = new Map<string, number>()
function fresh(key: string) {
  const now = Date.now()
  if (now - (loaded.get(key) ?? 0) < 15 * 60_000) return true
  loaded.set(key, now)
  return false
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { cache: 'no-cache' })
  if (!response.ok) throw new Error('강의 목록을 불러오지 못했습니다.')
  return response.json() as Promise<T>
}

export function loadCatalogManifest() {
  if (!fresh('manifest')) manifest = undefined
  manifest ??= getJson<CatalogManifest>(publicAssetUrl('course-catalog/manifest.json'))
    .catch((error) => {
      manifest = undefined
      throw error
    })
  return manifest
}

export function loadCourseCatalog(semester: CatalogSemester) {
  if (!fresh(semester)) cache.delete(semester)
  const cached = cache.get(semester)
  if (cached) return cached
  // 응답이 오기 전 같은 학기를 열어도 요청을 공유하고, 실패한 요청만 다시 시도한다.
  const request = getJson<CatalogPayload>(publicAssetUrl(`course-catalog/${semester}.json`))
    .catch((error) => {
      cache.delete(semester)
      throw error
    })
  cache.set(semester, request)
  return request
}

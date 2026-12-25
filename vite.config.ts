import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { buildRequiredMajorIndex } from './src/features/schedule/services/requiredMajorCourses.ts'
import { applyHandbookMajors } from './src/features/schedule/services/handbookMajors.ts'
import type { CatalogManifest, CatalogPayload } from './src/features/schedule/types/courseCatalog.ts'

// 원본 강의 목록을 갱신하면 개발 서버와 정적 배포 모두 같은 전필 색인을 사용한다.
function requiredMajorCatalog(): Plugin {
  const moduleId = 'virtual:required-majors'
  return {
    name: 'required-major-catalog',
    resolveId(id) {
      if (id === moduleId) return '\0' + moduleId
    },
    load(id) {
      if (id !== '\0' + moduleId) return
      const readCatalog = <T,>(name: string): T => {
        const file = resolve(import.meta.dirname, 'public/course-catalog', name + '.json')
        this.addWatchFile(file)
        return JSON.parse(readFileSync(file, 'utf8'))
      }
      const { semesters } = readCatalog<CatalogManifest>('manifest')
      const index = buildRequiredMajorIndex(semesters.map(({ key }) => readCatalog<CatalogPayload>(key)))
      const handbook = resolve(import.meta.dirname, 'chatbot/kku_data/extra/yoram.jsonl')
      this.addWatchFile(handbook)
      applyHandbookMajors(index, readFileSync(handbook, 'utf8'))
      return `export default ${JSON.stringify(index)}`
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({mode})=>({
  base: mode==='free' ? '/' : process.env.VITE_BASE_PATH || '/',
  // The free deployment must not inherit a billable map key or an external API URL from .env.local.
  define: mode==='free' ? {
    'import.meta.env.VITE_NAVER_MAP_KEY': '""',
    'import.meta.env.VITE_API_BASE_URL': '""',
  } : {},
  plugins: [react(), requiredMajorCatalog()],
  server: {
    // Keep the development server's default exclusions and protect local
    // database snapshots and the server-only notification keys.
    fs: {
      deny: [
        '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**',
        '**/server/data/**', '**/.kustom-notifications.json', '**/*.db', '**/*.db-*',
        '**/.wrangler/**', '**/.dev.vars*', '**/*.sqlite', '**/*.sqlite-*',
      ],
    },
    proxy: {
      '/api': 'http://localhost:5174',
    },
  },
}))

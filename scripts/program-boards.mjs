import { schoolBoards } from '../src/features/schedule/data/schoolSources.ts'

// 기존 다전공 수집 대상과 졸업·교과목 보조 게시판을 구분한다.
export const boards = schoolBoards.filter(b=>!['lis350','formativeart170','kkubme130','int80'].includes(b.host+b.menu))
export const extraBoards = schoolBoards.filter(b=>!boards.includes(b))

export const advanced = ['배터리반도체융합산업전공','AI빅데이터전공','스마트푸드테크산업전공']
export const lifelong = ['다문화·한국어교육전공','상담심리전공','창업경영전공']

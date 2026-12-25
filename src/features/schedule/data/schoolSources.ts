// 공개 공지사항 메뉴와 게시판 식별자를 함께 고정한다. 메뉴 개편 시 다른 게시판으로 넘어가지 않는다.
export const sources: [string,string,number,number,number][] = [
  ['학사요람','www',590,2,13],
  ['학사공지','www',1740,2,18],
  ['산업디자인학과','kkuid',190,52,2],
  ['실내디자인학과','interior',140,48,2],
  ['패션디자인학과','fashion',160,34,3],
  ['시각영상디자인학과','visualad',160,78,1],
  ['미디어콘텐츠학과','mediacontents',160,65,3],
  ['조형예술학과','formativeart',160,38,3],
  ['경제통상학과','trade',180,77,2],
  ['경영학과','biz',90,18,2],
  ['경찰학과','police',250,70,3],
  ['소방방재융합학과','fire',150,35,1],
  ['문헌정보학과','lis',340,62,7],
  ['유아교육과','ece',170,31,1],
  ['사회복지학과','sw',220,75,1],
  ['신문방송학과','masscom',240,12,2],
  ['동화·한국어문화학과','dongwha',160,27,1],
  ['영어문화학과','kuell',160,60,1],
  ['메카트로닉스공학과','mechatronics',100,63,1],
  ['컴퓨터공학과','cs',140,23,3],
  ['바이오메디컬공학과','kkubme',180,50,2],
  ['녹색기술융합학과','greentech',190,42,1],
  ['에너지신소재공학과','chemistry',100,21,1],
  ['간호학과','nursing',330,68,7],
  ['바이오의약학과','biomedchem',230,19,1],
  ['생명공학과','biotech',270,20,2],
  ['식품영양학과','foodbio',230,37,1],
  ['뷰티화장품학과','beauty',180,17,1],
  ['스포츠건강학과','sports',350,73,8],
  ['골프산업학과','golf',280,40,10],
  ['평생교육학부','kle',310,54,1],
  ['문헌정보학과','lis',350,62,8],
  ['조형예술학과','formativeart',170,38,4],
  ['바이오메디컬공학과','kkubme',130,50,1],
  ['국제교류','int',80,7,1],
]
export const schoolBoards = sources.map(([department,host,menu,site,seq])=>({department,host,menu,site,seq}))

// 학교가 학과 공지와 별도로 운영하는 학부 자료실·교육과정 게시판.
const archives: [string,number,number][] = [
  ['beauty',190,2], ['biomedchem',280,6], ['biomedchem',310,8], ['biomedchem',320,9],
  ['biomedchem',330,10], ['biotech',290,4], ['biz',180,4], ['chemistry',190,5],
  ['cs',90,1], ['cs',220,8], ['dongwha',190,4], ['fashion',140,1], ['fashion',180,5],
  ['fire',170,3], ['foodbio',240,2], ['formativeart',140,1], ['interior',160,1],
  ['interior',170,4], ['int',230,5], ['kkubme',210,5], ['kkubme',240,7], ['kkubme',250,8],
  ['kkuid',180,1], ['kkuid',210,4], ['kuell',200,5], ['masscom',270,5],
  ['mediacontents',140,1], ['sports',410,9], ['trade',210,5], ['visualad',140,4],
  ['visualad',170,3], ['www',1880,29],
]
export const archiveBoards = archives.map(([host,menu,seq])=>{
  const parent=schoolBoards.find(b=>b.host===host)!
  return {...parent,department:host==='www'?'학사공지':parent.department,menu,seq}
})

const pages: [string,number,string][] = [
  ['police',200,'경찰학과'], ['kuell',130,'영어문화학과'], ['nursing',110,'간호학과'],
  ['nursing',170,'간호학과'], ['kle',130,'배터리반도체융합산업전공'], ['kle',160,'스마트푸드테크산업전공'],
  ['kle',190,'AI빅데이터전공'], ['kle',270,'상담심리전공'], ['kle',280,'다문화·한국어교육전공'], ['kle',290,'창업경영전공'],
]
export const departmentPages = pages.map(([host,menu,department])=>({
  department,url:'https://'+host+'.kku.ac.kr/cms/FR_CON/index.do?MENU_ID='+menu,
}))

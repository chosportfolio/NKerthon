import { ArrowUpRight, ChevronRight } from 'lucide-react'
import { useBackLayer } from '../../../shared/utils/appHistory'
import { useState } from 'react'
import { useCampus, type Transfer } from '../../../shared/api/campus'

export default function TransferCredits() {
  const { transfer, saveTransfer } = useCampus()
  const [edit, setEdit] = useState(false)
  useBackLayer(edit, () => setEdit(false))
  const [draft, setDraft] = useState<Transfer | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const open = () => {
    setDraft(transfer ?? { kind: '일반편입', total: 66, required: 0, elective: 0, designated: '' })
    setError('')
    setEdit(true)
  }
  const store = async (value: Transfer | null) => {
    if (busy) return
    if (value && value.required + value.elective > Math.min(15, value.total)) {
      return setError('전공 인정분은 총 인정학점 안에서 최대 15학점까지 입력할 수 있어요.')
    }
    setBusy(true)
    try {
      await saveTransfer(value)
      setEdit(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '저장하지 못했어요.')
    } finally {
      setBusy(false)
    }
  }
  return <section className="transfer-box" aria-label="편입학 인정학점">
    {!edit || !draft ? (
      <button type="button" onClick={open}>
        {transfer ? transfer.kind + ' · 전적대 ' + transfer.total + '학점 인정' : '편입생이라면 이전 학점 등록'} <span>{transfer ? '수정' : '설정'} <ChevronRight size={16} aria-hidden="true"/></span>
      </button>
    ) : (
      <form onSubmit={(event) => { event.preventDefault(); void store(draft) }}>
        <strong>전적대 인정학점</strong>
        <p>학교가 승인한 총학점을 입력하세요. 66학점은 예시입니다. 3학년 편입은 전적대 취득학점과 학과의 2학년 수료학점 이내입니다. 전적대 과목은 따로 추가하지 마세요.</p>
        <label>편입 유형<select value={draft.kind} onChange={event => setDraft({ ...draft, kind: event.target.value as Transfer['kind'] })}>
          <option>일반편입</option><option>학사편입</option>
        </select></label>
        {([['total', '총 인정학점'], ['required', '그중 전공필수'], ['elective', '그중 전공선택']] as const).map(([key, name]) =>
          <label key={key}>{name}<input type="number" required min={0} max={key === 'total' ? 300 : 15} step="0.5"
            value={Number.isFinite(draft[key]) ? draft[key] : ''} onChange={event => setDraft({ ...draft, [key]: event.target.valueAsNumber })} /></label>)}
        <p>교양은 이수 인정됩니다. 전공으로 인정된 학점만 전필·전선에 나누어 적으세요. 합계는 최대 15학점입니다.</p>
        <label className="transfer-wide">학과에서 별도로 지정한 교양 (선택)
          <input maxLength={200} value={draft.designated} onChange={event => setDraft({ ...draft, designated: event.target.value })} />
        </label>
        {error && <p role="alert">{error}</p>}
        <div><button type="button" disabled={busy} onClick={() => setEdit(false)}>취소</button>
          {transfer && <button type="button" disabled={busy} onClick={() => { if (window.confirm('편입 인정학점 설정을 해제할까요?')) void store(null) }}>편입 해제</button>}
          <button type="submit" disabled={busy}>{busy ? '저장 중…' : '인정학점 저장'}</button></div>
      </form>
    )}
    {(transfer || edit) && <>
      <p>전적대 성적은 평점에 포함하지 않습니다. 편입한 연도와 학년에 맞는 교육과정을 선택하세요. 전공은 최소 66학점이며, 별도 지정 교양과 전필 과목 인정은 학과 확인이 필요합니다.</p>
      {transfer?.designated && <p>별도 지정 교양 · {transfer.designated}</p>}
      <a href="https://www.kku.ac.kr/cms/FR_CON/index.do?CONTENTS_NO=3&MENU_ID=1320&P_TAB_NO=3" target="_blank" rel="noopener noreferrer">학교 편입학 인정 기준 <ArrowUpRight size={15} aria-hidden="true"/></a>
    </>}
  </section>
}

// 這一題拿得走的範本（6.5.0）：文字版不必一步一步點開才找得到。
import type { Topic } from './knowledgeViewModel'
import { useTemplateDownload } from './SearchAnswerPanel'

export function TopicDocs({ t, pw }: { t: Topic; pw: string }) {
  const dl = useTemplateDownload(pw), docs = [...new Map((t.steps ?? []).flatMap((s, i) => s.docs.map((d) => [d.templateId, { d, no: i + 1, step: s.title }] as const))).values()]
  if (docs.length === 0) return null
  return (
    <section className="om-ans-step" data-testid="topic-docs" aria-label="拿得走的範本">
      <h3 className="om-lb">拿得走的範本</h3>
      <ul className="om-ans-list">
        {docs.map(({ d, no, step }) => (
          <li key={d.templateId}>
            <button type="button" className="om-ans-dl" disabled={dl.busy.has(d.templateId)} onClick={() => dl.download(d.templateId, d.family)} aria-label={`下載範本：${d.family}（${d.docType}）`}>
              <span>⬇ {d.family}</span><span className="om-ans-sub">{d.docType}　第 {no} 步「{step}」{d.others > 0 ? `　另有 ${d.others} 個舊版` : ''}</span>
            </button>
            {dl.errs[d.templateId] && <span className="om-ans-err" role="status">{dl.errs[d.templateId]}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

import { MessageCircle, RefreshCw, ExternalLink } from 'lucide-react'
import {
  reportSections,
  commentLink,
  laneRows,
  type CommentAnalysis,
  type CommentSample,
} from '../../lib/comment-study'

export function CommentSummary({
  analysis,
  pending,
  busy,
  status,
  error,
  supported,
  onGenerate,
  onCancel,
}: {
  analysis?: CommentAnalysis
  pending?: CommentSample
  busy: boolean
  status: string
  error: string
  supported: boolean
  onGenerate: (refresh?: boolean, partial?: boolean, purpose?: string) => void
  onCancel: () => void
}) {
  const purpose =
    '综合提炼这批评论最重要的态度、不同观点和实质建议，按内容自然组织。总正文约200至350字，最多4个短段落。不逐条复述、不铺陈所有评论、不凑栏目、不输出代表评论，representativeIds为空。没有实质信息就直说。热门只作传播信号，最新也非全体共识。'
  const report =
    analysis?.combined ||
    (analysis
      ? {
          sections: (['hot', 'latest'] as const).flatMap((lane) =>
            reportSections(analysis[lane]).map((section) => ({
              ...section,
              title: `旧${lane === 'hot' ? '热门' : '最新'}结果${section.title ? ' · ' + section.title : ''}`,
            })),
          ),
          representativeIds: Array.from(
            new Set([...analysis.hot.representativeIds, ...analysis.latest.representativeIds]),
          ),
        }
      : undefined)
  const sample = analysis?.sample || pending
  return (
    <section className="m-comment-summary">
      {!analysis && (
        <div className="m-feature-action">
          <h2>评论综合概要</h2>
          <p>
            结合热度前20条与时间前40条，补齐楼中楼并去重，提炼成一份简短概要。点击后才读取评论并调用已配置的总结模型。
          </p>
          <p className="m-hint">评论较多时会分段分析；格式或来源校验失败时会自动修正一次，可能增加模型请求。</p>
          <button
            className="m-primary"
            disabled={busy || !supported || !purpose}
            onClick={() => onGenerate(Boolean(pending && !pending.latest.allRepliesRead), false, purpose)}
          >
            <MessageCircle size={17} />
            {busy ? '正在读取与分析…' : '生成评论总结'}
          </button>
          {!supported && <p className="m-hint">目前支持B站视频评论；纯文本记录没有评论来源。</p>}
        </div>
      )}
      {busy && (
        <>
          <p role="status">{status}</p>
          <button className="m-cancel" onClick={onCancel}>
            停止评论读取与生成
          </button>
        </>
      )}
      {error && (
        <p className="m-error" role="alert">
          {error}
        </p>
      )}
      {pending && pending.uniqueCount > 0 && !pending.latest.allRepliesRead && (
        <button className="m-secondary" disabled={busy || !purpose} onClick={() => onGenerate(false, true, purpose)}>
          仅总结已读部分（不完整）
        </button>
      )}
      {analysis && pending && (
        <p className="m-hint">新一轮已读取 {pending.uniqueCount} 条评论，尚未完成生成；下面保留上次已保存的结果。</p>
      )}
      {sample && (
        <div className="m-comment-scope">
          <strong>基于实际读取的 {sample.uniqueCount} 条评论</strong>
          <p>
            热度主评论 {sample.hot.rootIds.length}/20 · 时间主评论 {sample.latest.rootIds.length}/40 · 去重楼中楼{' '}
            {sample.replyCount} 条
          </p>
          <details>
            <summary>采样范围与读取时间</summary>
            <small>两组重叠 {sample.overlapCount} 条主评论，各自保留来源，比较时不重复计权。热度不等于可信度。</small>
            <p>读取时间：{new Date(sample.fetchedAt).toLocaleString('zh-CN')}，不会后台更新。</p>
          </details>
          {(!sample.hot.allRepliesRead || !sample.latest.allRepliesRead) && (
            <p className="m-error">
              部分评论或楼中楼未读完：
              {sample.latest.issue || sample.hot.issue || '可能受删除、隐藏、登录或平台限制影响'}。未当作完整样本。
            </p>
          )}
        </div>
      )}
      {analysis && (
        <>
          {analysis.purpose && <p className="m-hint">评论结论仅代表这次读取的样本，不代表全体观众。</p>}
          {!analysis.combined && <p className="m-hint"></p>}
          {!analysis.combined && <p className="m-hint">这是旧版详细结果，可用当前样本重新生成综合概要。</p>}
          <details className="m-comment-report" open={Boolean(analysis.combined)}>
            <summary>{analysis.combined ? '综合概要' : '旧版详细结果（点击展开）'}</summary>
            {reportSections(report!).length === 0 && (
              <p className="m-hint">已读取的评论中没有足够的实质信息可供提炼。</p>
            )}
            {reportSections(report!).map((section, sectionIndex) => (
              <section className="m-comment-section" key={sectionIndex}>
                {section.title && <h3>{section.title}</h3>}
                {section.items.length ? (
                  section.items.map((item, index) => (
                    <article key={index}>
                      <p>{item.text}</p>
                      <div className="m-comment-sources">
                        {item.sources.slice(0, 3).map((id) => (
                          <a key={id} href={commentLink(sample!, id)} target="_blank" rel="noreferrer">
                            评论 {id} <ExternalLink size={11} />
                          </a>
                        ))}
                        {item.sources.length > 3 && (
                          <details>
                            <summary>其余 {item.sources.length - 3} 条依据</summary>
                            {item.sources.slice(3).map((id) => (
                              <a key={id} href={commentLink(sample!, id)} target="_blank" rel="noreferrer">
                                评论 {id}
                              </a>
                            ))}
                          </details>
                        )}
                      </div>
                    </article>
                  ))
                ) : (
                  <p className="m-hint">本组已读样本中未找到对应内容。</p>
                )}
              </section>
            ))}
            {report!.representativeIds.length > 0 && (
              <details className="m-comment-section">
                <summary>查看来源原文</summary>
                {report!.representativeIds.map((id) => {
                  const row = laneRows(sample!, 'combined').find((row) => row.id === id)!
                  return (
                    <blockquote key={id}>
                      <p>{row.text}</p>
                      <small>
                        {row.isUp ? 'UP 主 · ' : ''}点赞 {row.likes}（传播信息）
                      </small>
                      <a href={commentLink(sample!, id)} target="_blank" rel="noreferrer">
                        原站回看 · {id} <ExternalLink size={12} />
                      </a>
                    </blockquote>
                  )
                })}
              </details>
            )}
          </details>
          <p className="m-hint">
            原站可能需要登录或手动展开评论；保留原文和评论编号便于核对。评论提供的信息尚未独立核实，不代表全体观众共识。
          </p>

          <button className="m-secondary" disabled={busy} onClick={() => onGenerate(false, false, purpose)}>
            用当前样本重新生成概要
          </button>
          <button className="m-secondary" disabled={busy} onClick={() => onGenerate(true, false, purpose)}>
            <RefreshCw size={15} />
            重新读取并生成
          </button>
        </>
      )}
    </section>
  )
}

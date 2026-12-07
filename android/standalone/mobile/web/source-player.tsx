import React, { useEffect, useState } from 'react'

export function SourcePlayer({ src, sourceUrl }: { src: string; sourceUrl: string }) {
  const [revision, setRevision] = useState(0)
  const [showHelp, setShowHelp] = useState(false)
  useEffect(() => {
    setShowHelp(false)
    // A cross-origin iframe load event cannot confirm that its media is playable.
    const timer = window.setTimeout(() => setShowHelp(true), 12000)
    return () => window.clearTimeout(timer)
  }, [src, revision])
  const original = new URL(sourceUrl)
  const player = new URL(src)
  original.searchParams.set('t', player.searchParams.get('start') || player.searchParams.get('t') || '0')
  return (
    <>
      <iframe
        key={revision}
        title="原视频"
        src={src}
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
      />
      <details className="m-player-help">
        <summary>{showHelp ? '加载慢或黑屏？' : '播放帮助'}</summary>
        <div>
          {showHelp && <span role="status">若仍黑屏、00:00/00:00 或无法播放，请重载或用原站打开。</span>}
          <button onClick={() => setRevision((value) => value + 1)}>重载播放器</button>
          <a href={original.href} target="_blank" rel="noreferrer">
            在原站打开此时间点
          </a>
        </div>
      </details>
    </>
  )
}

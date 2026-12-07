import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus, Expand, RotateCcw } from 'lucide-react'
import type { SavedStudy } from '~/lib/local-study'

function wrap(text: string, width: number) {
  const lines: string[] = []
  let line = ''
  let size = 0
  for (const character of text) {
    const step = /[\x00-\x7F]/.test(character) ? 0.55 : 1
    if (size + step > width) {
      lines.push(line)
      line = ''
      size = 0
    }
    line += character
    size += step
  }
  if (line) lines.push(line)
  return lines
}
export default function StudyMindMap({ study }: { study: SavedStudy }) {
  const [collapsed, setCollapsed] = useState<number[]>([])
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  useEffect(() => {
    setCollapsed([])
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }, [study.id])
  const layout = useMemo(() => {
    let y = 35
    const branches = study.mindmap.map((branch, i) => {
      const leaves = collapsed.includes(i)
        ? []
        : branch.points.map((point) => {
            const lines = wrap(point, 27)
            const height = lines.length * 18 + 22
            const result = { point, lines, y: y + height / 2, height }
            y += height + 12
            return result
          })
      const by = leaves.length ? (leaves[0].y + leaves[leaves.length - 1].y) / 2 : y + 30
      if (!leaves.length) y += 80
      y += 35
      return { ...branch, i, y: by, leaves, lines: wrap(branch.topic, 12) }
    })
    return {
      branches,
      height: Math.max(400, y),
      rootY: branches.length ? (branches[0].y + branches[branches.length - 1].y) / 2 : 200,
    }
  }, [study, collapsed])
  const colors = ['#22a9df', '#ea76ad', '#8d83cc', '#55b4a0', '#dfad54', '#738fa8']
  return (
    <div className="learn-map">
      <div className="learn-map-hint">拖动平移 · 点击分支收起 · 用右下角按钮缩放</div>
      <svg
        role="group"
        aria-label="视频知识思维导图"
        viewBox={`0 0 960 ${layout.height}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={(e) => {
          if ((e.target as Element).closest('[data-node]')) return
          drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!drag.current) return
          const rect = e.currentTarget.getBoundingClientRect()
          const scale = Math.min(rect.width / 960, rect.height / layout.height)
          setPan({
            x: drag.current.px + (e.clientX - drag.current.x) / scale,
            y: drag.current.py + (e.clientY - drag.current.y) / scale,
          })
        }}
        onPointerUp={() => {
          drag.current = null
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
      >
        <g
          transform={`translate(${pan.x} ${pan.y}) translate(480 ${layout.height / 2}) scale(${zoom}) translate(-480 ${
            -layout.height / 2
          })`}
        >
          {layout.branches.map((branch) => {
            const color = colors[branch.i % colors.length]
            return (
              <g key={branch.i}>
                <path
                  d={`M 205 ${layout.rootY} C 245 ${layout.rootY},245 ${branch.y},285 ${branch.y}`}
                  fill="none"
                  stroke={color}
                  strokeWidth="1.6"
                />
                {branch.leaves.map((leaf, j) => (
                  <g key={j}>
                    <path
                      d={`M 455 ${branch.y} C 480 ${branch.y},480 ${leaf.y},515 ${leaf.y}`}
                      fill="none"
                      stroke={color}
                      strokeWidth="1.1"
                    />
                    <line
                      x1="515"
                      x2="930"
                      y1={leaf.y + leaf.height / 2 - 6}
                      y2={leaf.y + leaf.height / 2 - 6}
                      stroke={color}
                      strokeWidth="1"
                    />
                    <text x="525" y={leaf.y - leaf.lines.length * 9 + 6} className="learn-map-leaf">
                      {leaf.lines.map((line, k) => (
                        <tspan key={k} x="525" dy={k ? 18 : 0}>
                          {line}
                        </tspan>
                      ))}
                    </text>
                  </g>
                ))}
                <g
                  data-node
                  role="button"
                  tabIndex={0}
                  aria-label={`${collapsed.includes(branch.i) ? '展开' : '收起'}${branch.topic}`}
                  onClick={() =>
                    setCollapsed((current) =>
                      current.includes(branch.i) ? current.filter((i) => i !== branch.i) : [...current, branch.i],
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setCollapsed((current) =>
                        current.includes(branch.i) ? current.filter((i) => i !== branch.i) : [...current, branch.i],
                      )
                    }
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x="285"
                    y={branch.y - branch.lines.length * 10 - 10}
                    width="170"
                    height={branch.lines.length * 20 + 20}
                    rx="6"
                    fill="var(--learn-surface)"
                    stroke={color}
                  />
                  <text x="300" y={branch.y - (branch.lines.length - 1) * 10} className="learn-map-topic">
                    {branch.lines.map((line, k) => (
                      <tspan key={k} x="300" dy={k ? 20 : 0}>
                        {line}
                      </tspan>
                    ))}
                  </text>
                  <circle
                    cx="455"
                    cy={branch.y}
                    r="4"
                    fill={collapsed.includes(branch.i) ? color : 'var(--learn-surface)'}
                    stroke={color}
                  />
                </g>
              </g>
            )
          })}
          <rect
            x="15"
            y={layout.rootY - 50}
            width="190"
            height="100"
            rx="8"
            fill="var(--learn-surface)"
            stroke="#22a9df"
            strokeWidth="1.6"
          />
          <text x="28" y={layout.rootY - 25} className="learn-map-topic">
            {wrap(study.title, 11)
              .slice(0, 4)
              .map((line, k) => (
                <tspan key={k} x="28" dy={k ? 19 : 0}>
                  {line}
                </tspan>
              ))}
          </text>
        </g>
      </svg>
      <div className="learn-map-tools">
        <button aria-label="放大导图" onClick={() => setZoom((z) => Math.min(4, z * 1.25))}>
          <Plus size={16} />
        </button>
        <button aria-label="缩小导图" onClick={() => setZoom((z) => Math.max(0.4, z / 1.25))}>
          <Minus size={16} />
        </button>
        <button
          aria-label="导图适应窗口"
          onClick={() => {
            setZoom(1)
            setPan({ x: 0, y: 0 })
          }}
        >
          <Expand size={16} />
        </button>
        <button aria-label="展开全部分支" onClick={() => setCollapsed([])}>
          <RotateCcw size={16} />
        </button>
      </div>
    </div>
  )
}

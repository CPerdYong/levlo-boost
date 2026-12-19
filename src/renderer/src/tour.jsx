// 新手教程：欢迎页之后的几步导览，每一步高亮界面上的一个地方并说明怎么用。
// 每一步都可以「跳过教程」；Esc = 跳过，← / → 上一步 / 下一步。
// 要高亮的地方在 App.jsx 里用 data-tour="…" 标出来；找不到（比如游戏库还是空的）就把说明放在屏幕中间。
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useT, keyLabel } from './i18n.jsx'

export const TOUR_STEPS = [
  { id: 'library', target: 'library' },
  { id: 'filters', target: 'filters' },
  { id: 'search', target: 'search' },
  { id: 'play', target: 'play' },
  { id: 'more', target: 'more' },
  { id: 'settings', target: 'settings' },
  { id: 'playing', target: null }
]

const PAD = 8 // 高亮框比目标大一圈
const GAP = 14 // 说明卡片和高亮框之间的距离
const CARD_W = 360

function rectOf(target) {
  if (!target) return null
  const el = document.querySelector(`[data-tour="${target}"]`)
  if (!el) return null
  const r = el.getBoundingClientRect()
  if (!r.width || !r.height) return null
  // 不超出窗口（游戏列比窗口还宽）
  const x1 = Math.max(4, r.left - PAD)
  const y1 = Math.max(4, r.top - PAD)
  const x2 = Math.min(window.innerWidth - 4, r.right + PAD)
  const y2 = Math.min(window.innerHeight - 4, r.bottom + PAD)
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

/** 说明卡片放在高亮框下面；下面放不下就放上面；都放不下就放在屏幕中间。左右不超出窗口 */
function cardPos(rect, cardH) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  if (!rect) return { left: Math.max(16, (vw - CARD_W) / 2), top: Math.max(16, (vh - cardH) / 2) }
  const left = Math.min(Math.max(16, rect.x + rect.w / 2 - CARD_W / 2), vw - CARD_W - 16)
  if (rect.y + rect.h + GAP + cardH <= vh - 16) return { left, top: rect.y + rect.h + GAP }
  if (rect.y - GAP - cardH >= 16) return { left, top: rect.y - GAP - cardH }
  return { left: Math.max(16, (vw - CARD_W) / 2), top: Math.max(16, vh - cardH - 24) }
}

export function Tour({ hudKey, onDone }) {
  const t = useT()
  const [i, setI] = useState(0)
  const [rect, setRect] = useState(null)
  const [cardH, setCardH] = useState(200)
  const cardRef = useRef(null)
  const nextRef = useRef(null)
  const step = TOUR_STEPS[i]
  const last = i === TOUR_STEPS.length - 1

  const next = useCallback(() => (last ? onDone() : setI((n) => n + 1)), [last, onDone])
  const back = useCallback(() => setI((n) => Math.max(0, n - 1)), [])

  // 找到这一步要高亮的地方；窗口大小变了、游戏库加载完，都重新量一次
  useLayoutEffect(() => {
    const measure = () => setRect(rectOf(step.target))
    measure()
    const id = setInterval(measure, 400)
    window.addEventListener('resize', measure)
    return () => {
      clearInterval(id)
      window.removeEventListener('resize', measure)
    }
  }, [step.target])

  useLayoutEffect(() => {
    if (cardRef.current) setCardH(cardRef.current.offsetHeight)
  }, [i, rect])

  useEffect(() => {
    nextRef.current?.focus()
  }, [i])

  // 教程打开时，键盘只给教程用（主界面的方向键、打字搜索不会动）
  useEffect(() => {
    const h = (e) => {
      if (e.key === 'Escape') onDone()
      else if (e.key === 'ArrowRight') next()
      else if (e.key === 'ArrowLeft') back()
      else if (e.key === 'Tab') {
        // 焦点留在说明卡片里
        const els = [...(cardRef.current?.querySelectorAll('button') || [])]
        if (!els.length) return
        const at = els.indexOf(document.activeElement)
        e.preventDefault()
        els[(at + (e.shiftKey ? -1 : 1) + els.length) % els.length].focus()
        e.stopPropagation()
        return
      } else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', h, true)
    return () => window.removeEventListener('keydown', h, true)
  }, [next, back, onDone])

  const pos = cardPos(rect, cardH)
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body">
      {rect ? (
        <div className="tour-spot" style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }} />
      ) : (
        <div className="tour-dim" />
      )}
      <div className="tour-card" ref={cardRef} style={{ left: pos.left, top: pos.top, width: CARD_W }}>
        <div className="tour-progress" aria-hidden="true">
          {TOUR_STEPS.map((s, n) => (
            <span key={s.id} className={n === i ? 'on' : n < i ? 'done' : ''} />
          ))}
        </div>
        <p className="tour-count">{t('tour.step', { n: i + 1, total: TOUR_STEPS.length })}</p>
        <h3 id="tour-title">{t(`tour.${step.id}.title`)}</h3>
        <p id="tour-body">{t(`tour.${step.id}.body`, { key: keyLabel(hudKey || 'CommandOrControl+Shift+H') })}</p>
        <div className="tour-actions">
          <button className="btn ghost small tour-skip" onClick={onDone}>
            {t('tour.skip')}
          </button>
          <span className="tour-grow" />
          {i > 0 && (
            <button className="btn ghost small" onClick={back}>
              {t('tour.back')}
            </button>
          )}
          <button className="btn small primary" ref={nextRef} onClick={next}>
            {last ? t('tour.done') : t('tour.next')}
          </button>
        </div>
      </div>
    </div>
  )
}

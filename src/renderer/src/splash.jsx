// 启动动画（约 3.5 秒）：光晕亮起 → 箭头从上面冲下来，沿着 L 右边往下、在底部掉头（U 形），再顺着 L 左边冲上去，
// 走过的地方画出 L，落到顶上压一下、飞出像素火花 → EV 滑入 →
// LEVLO BOOST 一个字一个字出现 → XP 条一格一格填满、扫过一道光 → “LEVEL UP YOUR SETUP” → 向前放大淡出到游戏库
// - 最后一格 XP 等游戏库准备好才亮（最多 5 秒）
// - 点一下或按任意键马上跳过
// - Windows 关了“动画效果”（prefers-reduced-motion）→ 不动，只短暂显示一下标志
// - 只在 Levlo 真正启动时播放；从托盘打开窗口不会重新加载页面，所以不会再播
// - 设置 → 窗口 可以关掉（同时记在 localStorage，下次启动一开始就知道要不要播）
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { L, E, V, XpBar } from './brand.jsx'

const KEY = 'levlo.splash'
export function splashWanted() {
  try {
    return localStorage.getItem(KEY) !== '0'
  } catch {
    return true
  }
}
export function rememberSplash(on) {
  try {
    localStorage.setItem(KEY, on === false ? '0' : '1')
  } catch {
    /* 存不了也没关系 */
  }
}

// 时间（毫秒）
const XP_START = 1720 // 第一格
const XP_STEP = 210 // 每格间隔
const XP_LAST = XP_START + 4 * XP_STEP // 第五格最早什么时候亮
const AFTER_FULL = 1000 // 填满后停一下：扫光 + 标语
const MAX_MS = 5000 // 游戏库再慢也不会更久
const OUT_MS = 650 // 淡出

// 箭头走的路线（标志的坐标）：从上面 (541.5, TOP) 往下到 L 右边那一截的中线，
// 在底部绕一个半圆掉头（圆心 (362, 688)，半径 179.5），再沿 L 左边往上，停在箭头最后的位置（底边中点 (182.5, 228)）
const TOP = -100
const CX = 362
const CY = 688
const R = 179.5
const DOWN = CY - TOP
const ARC = Math.PI * R
const UP = CY - 228
const TRACK_LEN = DOWN + ARC + UP
export const TRACK = `M${CX + R} ${TOP} V${CY} A${R} ${R} 0 0 1 ${CX - R} ${CY} V228`

// 走到路线的第 d 个单位时箭头在哪、朝哪（角度：0 = 向右，90 = 向下，270 = 向上）
export function poseAt(d) {
  if (d <= DOWN) return { x: CX + R, y: TOP + d, a: 90 }
  if (d <= DOWN + ARC) {
    const t = (d - DOWN) / R
    return { x: CX + R * Math.cos(t), y: CY + R * Math.sin(t), a: 90 + (t * 180) / Math.PI }
  }
  return { x: CX - R, y: CY - Math.min(UP, d - DOWN - ARC), a: 270 }
}
const at = (f) => {
  const { x, y, a } = poseAt(f * TRACK_LEN)
  return `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${a.toFixed(1)}deg)`
}

// 箭头（朝右画，底边中点在 0,0；走路线时自己转方向）——跟标志里的箭头一样大
const HEAD = 'M0 -152.5 L193 0 L0 152.5 Z'
const HEAD_AT_REST = 'translate(182.5 228) rotate(-90)'

// 时间（毫秒）：什么时候出发、走多久；落地 = 两个加起来
const GO = 300
const RUN = 1500
const LAND = GO + RUN
// 速度（按走过路线的比例）：慢慢出来 → 稳稳往下 → 掉头时慢一点，看得清是 U 形 → 往上冲 → 最后一下刹住
// 大约：往下 0.7 秒，掉头 0.5 秒，往上 0.3 秒
const PACE = [
  [0, 0.5],
  [0.12, 1],
  [0.435, 1],
  [0.59, 0.72],
  [0.746, 1],
  [0.86, 1.8],
  [0.94, 1.6],
  [1, 0.22]
]
const speedAt = (f) => {
  let i = 1
  while (i < PACE.length - 1 && PACE[i][0] < f) i++
  const [f0, s0] = PACE[i - 1]
  const [f1, s1] = PACE[i]
  return s0 + ((s1 - s0) * (f - f0)) / (f1 - f0)
}
// 走到第 k/n 段时用了多少比例的时间
export function paceTimes(n) {
  const out = [0]
  let t = 0
  for (let k = 1; k <= n; k++) {
    t += (1 / n) * (2 / (speedAt((k - 1) / n) + speedAt(k / n)))
    out.push(t)
  }
  return out.map((x) => x / t)
}
// 残影：晚多少毫秒、多透明
const GHOSTS = [
  [55, 0.42],
  [110, 0.22]
]

// 箭头尖上飞出的像素火花：[x, y]（相对箭头尖，单位是标志的坐标）、大小
const SPARKS = [
  [-300, -120, 52],
  [300, -100, 46],
  [-190, -290, 38],
  [210, -270, 42],
  [-360, 40, 34],
  [370, 50, 38],
  [0, -360, 48],
  [-110, -380, 28],
  [120, -360, 30]
]

const WORD = ['L', 'E', 'V', 'L', 'O']
const SUB = ['B', 'O', 'O', 'S', 'T']

export function Splash({ ready, onDone }) {
  const still = useRef(
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ).current
  const [filled, setFilled] = useState(still ? 5 : 0)
  const [full, setFull] = useState(still)
  const [leaving, setLeaving] = useState(false)
  // 跳过时用更快的淡出
  const [quick, setQuick] = useState(false)
  const t0 = useRef(performance.now())
  const fullAt = useRef(null)
  const head = useRef(null)
  const ghosts = useRef([])
  const trail = useRef(null)

  // 箭头沿路线走，L 跟在后面画出来（同一个时间和缓动，所以永远对得上）
  useLayoutEffect(() => {
    if (still || !head.current || typeof head.current.animate !== 'function') return
    const N = 90
    const when = paceTimes(N)
    const frames = (alpha, fadeOut) =>
      when.map((u, k) => {
        const f = k / N
        let o = Math.min(1, f / 0.06) * alpha
        if (fadeOut) o *= Math.min(1, (1 - f) / 0.12)
        return { offset: u, transform: at(f), opacity: o }
      })
    const timing = { delay: GO, duration: RUN, fill: 'both' }
    const list = [head.current.animate(frames(1, false), timing)]
    ghosts.current.forEach((g, n) => {
      if (g) list.push(g.animate(frames(GHOSTS[n][1], true), { ...timing, delay: GO + GHOSTS[n][0] }))
    })
    if (trail.current) list.push(trail.current.animate(when.map((u, k) => ({ offset: u, strokeDashoffset: 1 - k / N })), timing))
    return () => list.forEach((a) => a.cancel())
  }, [still])

  // 前四格按时间亮
  useEffect(() => {
    if (still) return
    const ids = [1, 2, 3, 4].map((n) => setTimeout(() => setFilled((f) => Math.max(f, n)), XP_START + (n - 1) * XP_STEP))
    return () => ids.forEach(clearTimeout)
  }, [still])

  // 第五格：动画走到这一格，而且游戏库准备好了
  useEffect(() => {
    if (!ready || still) return
    const id = setTimeout(
      () => {
        setFilled(5)
        setFull(true)
        fullAt.current = performance.now()
      },
      Math.max(0, XP_LAST - (performance.now() - t0.current))
    )
    return () => clearTimeout(id)
  }, [ready, still])

  // 填满后停一下再走；关了动画效果的话短暂显示就走
  useEffect(() => {
    if (still) {
      if (!ready) return
      const id = setTimeout(() => setLeaving(true), Math.max(0, 400 - (performance.now() - t0.current)))
      return () => clearTimeout(id)
    }
    if (!full) return
    const id = setTimeout(() => setLeaving(true), AFTER_FULL)
    return () => clearTimeout(id)
  }, [full, ready, still])

  // 无论如何最多 MAX_MS
  useEffect(() => {
    const id = setTimeout(() => {
      setFilled(5)
      setLeaving(true)
    }, MAX_MS)
    return () => clearTimeout(id)
  }, [])

  useEffect(() => {
    if (!leaving) return
    const id = setTimeout(onDone, still ? 150 : quick ? 250 : OUT_MS)
    return () => clearTimeout(id)
  }, [leaving, still, quick, onDone])

  // 点一下或按任意键：跳过（这一下不会传到主界面，比如不会开始搜索）
  useEffect(() => {
    const skip = (e) => {
      e.preventDefault()
      e.stopPropagation()
      setFilled(5)
      setQuick(true)
      setLeaving(true)
    }
    window.addEventListener('keydown', skip, true)
    window.addEventListener('pointerdown', skip, true)
    return () => {
      window.removeEventListener('keydown', skip, true)
      window.removeEventListener('pointerdown', skip, true)
    }
  }, [])

  return (
    <div className={`splash${leaving ? ' leaving' : ''}${quick ? ' quick' : ''}${still ? ' still' : ''}${full ? ' full' : ''}`} aria-hidden="true">
      <div className="splash-glow" />
      <div className="splash-inner">
        <div className="splash-ring" />
        <svg className="splash-mark" viewBox="-200 -230 1350 1190" width="250" height="220">
          <defs>
            {/* 箭头走过的地方才露出 L */}
            <mask id="sp-reveal" maskUnits="userSpaceOnUse" x="-200" y="-230" width="1350" height="1190">
              <path ref={trail} d={TRACK} fill="none" stroke="#fff" strokeWidth="400" pathLength="1" strokeDasharray="1 1" strokeDashoffset="0" />
            </mask>
          </defs>
          <g className="sp-l" mask="url(#sp-reveal)">
            <path d={L} fill="var(--brand-l)" />
          </g>
          {/* 箭头的残影 */}
          {GHOSTS.map((_, n) => (
            <g key={n} ref={(el) => (ghosts.current[n] = el)} className="sp-ghost" transform={HEAD_AT_REST}>
              <path d={HEAD} fill="var(--brand-l)" stroke="var(--brand-l)" strokeWidth="44" strokeLinejoin="round" />
            </g>
          ))}
          <g ref={head} className="sp-head" transform={HEAD_AT_REST}>
            <g className="sp-head-in" style={{ animationDelay: `${LAND}ms` }}>
              <path d={HEAD} fill="var(--brand-l)" stroke="var(--brand-l)" strokeWidth="44" strokeLinejoin="round" />
            </g>
          </g>
          <g className="sp-sparks">
            {SPARKS.map(([x, y, s], n) => (
              <rect
                key={n}
                x={182.5 - s / 2}
                y={35 - s / 2}
                width={s}
                height={s}
                fill={n % 2 ? 'var(--spark)' : 'var(--brand-l)'}
                style={{ '--sx': `${x}px`, '--sy': `${y}px`, animationDelay: `${(LAND - 30 + n * 30) / 1000}s` }}
              />
            ))}
          </g>
          <g className="sp-ev">
            <path d={E} fill="var(--brand-ev)" />
            <path d={V} fill="var(--brand-ev)" />
          </g>
        </svg>
        <div className="splash-word">
          {WORD.map((c, n) => (
            <span key={`w${n}`} style={{ '--i': n }}>
              {c}
            </span>
          ))}
          <span className="gap" />
          {SUB.map((c, n) => (
            <span key={`s${n}`} className="brand-sub" style={{ '--i': n + 6 }}>
              {c}
            </span>
          ))}
        </div>
        <div className="splash-xp-row">
          <XpBar filled={filled} className="splash-xp" />
          <span className="splash-motto">LEVEL UP YOUR SETUP</span>
        </div>
      </div>
    </div>
  )
}

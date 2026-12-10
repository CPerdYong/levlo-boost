// 界面语言：设置里选的语言（auto = 跟随 Windows）→ t('key', { 参数 })
import React, { createContext, useContext, useEffect, useMemo } from 'react'
import { resolveLang, translate, translateMsg, localeTag } from '../../shared/i18n.js'

const Ctx = createContext(null)

export function makeT(pref) {
  const sys = navigator.language
  const lang = resolveLang(pref, sys)
  const t = (k, p) => translate(lang, k, p)
  t.lang = lang
  t.tag = localeTag(lang, sys)
  /** 主进程发来的消息：字符串、{ k, p } 或它们的列表 */
  t.msg = (m) => translateMsg(lang, m)
  /** 名单用的分隔符（中文用顿号） */
  t.list = (arr) => (arr || []).join(translate(lang, 'list.sep'))
  return t
}

export function I18nProvider({ pref, children }) {
  const t = useMemo(() => makeT(pref), [pref])
  useEffect(() => {
    document.documentElement.lang = t.tag
  }, [t])
  return <Ctx.Provider value={t}>{children}</Ctx.Provider>
}

export function useT() {
  return useContext(Ctx) || makeT('auto')
}

/** CommandOrControl+Shift+H → Ctrl+Shift+H */
export const keyLabel = (k) => (k || '').replace('CommandOrControl', 'Ctrl').replace('Control', 'Ctrl')

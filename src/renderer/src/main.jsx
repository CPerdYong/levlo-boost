import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { Hud } from './metrics.jsx'
import './styles.css'

// 同一个页面两种用途：主界面，以及游戏内小窗（#hud）
const isHud = window.location.hash === '#hud'
createRoot(document.getElementById('root')).render(isHud ? <Hud /> : <App />)

/**
 * 极简呼吸感暗色主题样式表 (v1.3 减负清爽版)
 * 设计原则：
 * 1. 去边框化：取消多层嵌套描边，用柔和明度差区分层级
 * 2. 克制用色：全屏仅保留主文字白、辅助静默灰、定位蓝、提醒琥珀、就绪绿
 * 3. 表格式对齐与留白：加大内边距与行距，一眼扫完「谁 · 换什么 · 在哪拿」
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KCSmartStyles = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CSS_TEXT = `
.kcsp-root {
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif;
  background: #0f141b;
  color: #e6edf3;
  height: 100%;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
  font-size: 13px;
  line-height: 1.5;
}
.kcsp-root * {
  box-sizing: border-box;
}
.kcsp-scroll {
  overflow-y: auto;
  min-height: 0;
}
.kcsp-scroll::-webkit-scrollbar {
  width: 5px;
  height: 5px;
}
.kcsp-scroll::-webkit-scrollbar-track {
  background: transparent;
}
.kcsp-scroll::-webkit-scrollbar-thumb {
  background: rgba(139, 148, 158, 0.25);
  border-radius: 999px;
}
.kcsp-scroll::-webkit-scrollbar-thumb:hover {
  background: rgba(139, 148, 158, 0.45);
}

/* ==================== 38px 极简安静顶栏 ==================== */
.kcsp-topbar {
  flex: 0 0 38px;
  background: #141b24;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  padding: 0 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.kcsp-nav-group {
  display: flex;
  align-items: center;
  gap: 4px;
}
.kcsp-nav-item {
  cursor: pointer;
  border: none;
  background: transparent;
  color: #8b949e;
  font-size: 13px;
  font-weight: 500;
  padding: 5px 11px;
  border-radius: 6px;
  transition: color 0.15s, background 0.15s;
  white-space: nowrap;
}
.kcsp-nav-item:hover {
  color: #e6edf3;
  background: rgba(255, 255, 255, 0.04);
}
.kcsp-nav-item.active {
  color: #ffffff;
  background: rgba(56, 139, 253, 0.18);
  font-weight: 600;
}

.kcsp-top-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #8b949e;
  min-width: 0;
  flex-shrink: 1;
}
.kcsp-seg {
  display: inline-flex;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 6px;
  padding: 2px;
}
.kcsp-seg-btn {
  cursor: pointer;
  border: none;
  background: transparent;
  color: #8b949e;
  font-size: 12px;
  padding: 2px 9px;
  border-radius: 4px;
  transition: all 0.14s;
  white-space: nowrap;
}
.kcsp-seg-btn:hover {
  color: #e6edf3;
}
.kcsp-seg-btn.active {
  background: #223042;
  color: #ffffff;
  font-weight: 600;
}

.kcsp-quiet-select {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: #c9d1d9;
  border-radius: 6px;
  padding: 3px 8px;
  font-size: 12px;
  outline: none;
  cursor: pointer;
}
.kcsp-quiet-select:hover {
  border-color: rgba(255, 255, 255, 0.18);
}

.kcsp-dot-live {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #3fb950;
  margin-right: 5px;
}
.kcsp-dot-demo {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #58a6ff;
  margin-right: 5px;
}

.kcsp-text-btn {
  cursor: pointer;
  border: none;
  background: rgba(255, 255, 255, 0.06);
  color: #c9d1d9;
  font-size: 12px;
  padding: 3px 9px;
  border-radius: 5px;
  transition: background 0.14s;
  white-space: nowrap;
}
.kcsp-text-btn:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}
.kcsp-text-btn.warn {
  background: rgba(210, 153, 34, 0.16);
  color: #e3b341;
}
.kcsp-text-btn.danger {
  background: rgba(248, 81, 73, 0.18);
  color: #ff7b72;
}

/* ==================== 主体工作区 ==================== */
.kcsp-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* 模式 A：清爽黄金双栏（左 210px 极简海图单 + 右宽敞留白工作区） */
.kcsp-split-a {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: 215px minmax(0, 1fr);
  overflow: hidden;
}
@media (max-width: 640px) {
  .kcsp-split-a {
    grid-template-columns: 170px minmax(0, 1fr);
  }
}
.kcsp-sidebar {
  background: #121820;
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.kcsp-sidebar-filter {
  flex: 0 0 auto;
  padding: 8px 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.kcsp-filter-chip {
  cursor: pointer;
  border: none;
  background: transparent;
  color: #6e7681;
  font-size: 12px;
  padding: 2px 6px;
  border-radius: 4px;
}
.kcsp-filter-chip.on {
  background: rgba(56, 139, 253, 0.16);
  color: #79c0ff;
  font-weight: 600;
}
.kcsp-sidebar-list {
  flex: 1 1 auto;
  padding: 6px;
}
.kcsp-map-item {
  cursor: pointer;
  padding: 7px 10px;
  border-radius: 6px;
  margin-bottom: 2px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  transition: background 0.12s;
}
.kcsp-map-item:hover {
  background: rgba(255, 255, 255, 0.04);
}
.kcsp-map-item.selected {
  background: rgba(56, 139, 253, 0.16);
}
.kcsp-map-code {
  font-weight: 700;
  font-size: 12.5px;
  color: #79c0ff;
  min-width: 34px;
}
.kcsp-map-item.selected .kcsp-map-code {
  color: #ffffff;
}
.kcsp-map-name {
  flex: 1;
  font-size: 12.5px;
  color: #c9d1d9;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.kcsp-map-item.selected .kcsp-map-name {
  color: #ffffff;
  font-weight: 600;
}
.kcsp-map-count {
  font-size: 11.5px;
  color: #7d8590;
  white-space: nowrap;
}
.kcsp-map-count.limited {
  color: #f778ba;
  font-weight: 600;
}
.kcsp-map-item.selected .kcsp-map-count {
  color: #e3b341;
  font-weight: 600;
}
.kcsp-map-item.selected .kcsp-map-count.limited {
  color: #ff9bce;
}

/* 右侧主内容画布（充足留白，最大阅读宽度舒适居中） */
.kcsp-main-pane {
  padding: 12px 18px 16px;
}
.kcsp-main-inner {
  max-width: 860px;
}

/* 模式 B：单图极简宽屏（顶部下拉选图 + 下方左右舒展对开） */
.kcsp-modeb-header {
  flex: 0 0 auto;
  padding: 8px 16px;
  background: #121820;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.kcsp-target-select {
  background: #19222e;
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #ffffff;
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 13px;
  font-weight: 600;
  min-width: 280px;
  max-width: 480px;
  outline: none;
  cursor: pointer;
}
.kcsp-modeb-columns {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  overflow: hidden;
}
@media (max-width: 760px) {
  .kcsp-modeb-columns {
    grid-template-columns: 1fr;
  }
}
.kcsp-modeb-left {
  padding: 12px 18px;
  border-right: 1px solid rgba(255, 255, 255, 0.06);
}
.kcsp-modeb-right {
  padding: 12px 16px;
  background: #11171f;
}

/* ==================== 内容标题与温和提示条 ==================== */
.kcsp-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}
.kcsp-h2 {
  font-size: 15px;
  font-weight: 700;
  color: #f0f6fc;
  margin: 0;
}
.kcsp-subtle-pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.kcsp-tag {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.05);
  color: #9da7b3;
}
.kcsp-tag.ok {
  background: rgba(63, 185, 80, 0.12);
  color: #56d364;
}
.kcsp-tag.warn {
  background: rgba(210, 153, 34, 0.15);
  color: #e3b341;
}

.kcsp-notice {
  padding: 7px 12px;
  border-radius: 6px;
  background: rgba(210, 153, 34, 0.1);
  color: #e3b341;
  font-size: 12.5px;
  margin-bottom: 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.kcsp-notice.danger {
  background: rgba(248, 81, 73, 0.12);
  color: #ff7b72;
}
.kcsp-notice.ready {
  padding: 14px 16px;
  background: rgba(46, 160, 67, 0.12);
  color: #56d364;
  font-weight: 600;
  font-size: 13.5px;
}

/* ==================== 极简三列对齐待换表（核心减负区！） ==================== */
.kcsp-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: #7d8590;
  margin: 10px 0 6px;
}
.kcsp-clean-group {
  background: #151c25;
  border-radius: 8px;
  padding: 4px 12px;
  margin-bottom: 8px;
}
.kcsp-ship-group-title {
  font-size: 12.5px;
  font-weight: 700;
  color: #9da7b3;
  padding: 6px 0 3px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}
.kcsp-clean-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
}
.kcsp-clean-row:last-child {
  border-bottom: none;
}
.kcsp-row-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}
.kcsp-slot-pill {
  font-size: 11.5px;
  color: #7d8590;
  min-width: 38px;
  font-variant-numeric: tabular-nums;
}
.kcsp-item-main {
  font-size: 13px;
  font-weight: 600;
  color: #f0f6fc;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.kcsp-item-main.danger {
  color: #ff7b72;
}
.kcsp-row-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.kcsp-where {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 5px;
  background: rgba(56, 139, 253, 0.12);
  color: #79c0ff;
  white-space: nowrap;
}
.kcsp-where.other {
  background: rgba(210, 153, 34, 0.14);
  color: #e3b341;
}
.kcsp-where.self {
  background: rgba(163, 113, 247, 0.14);
  color: #d2a8ff;
}
.kcsp-where.danger {
  background: rgba(248, 81, 73, 0.16);
  color: #ff7b72;
}

/* ==================== 清爽 6 舰阵容卡 ==================== */
.kcsp-roster-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 8px;
}
.kcsp-roster-card {
  background: #151c25;
  border-radius: 8px;
  padding: 9px 12px;
}
.kcsp-roster-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-bottom: 6px;
  margin-bottom: 5px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}
.kcsp-roster-eq {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 2.5px 0;
  font-size: 12px;
  color: #c9d1d9;
}

/* 模式 B 右栏极简舰娘速览行 */
.kcsp-mini-roster-row {
  cursor: pointer;
  background: #161e28;
  border-radius: 6px;
  padding: 6px 10px;
  margin-bottom: 5px;
}
.kcsp-mini-roster-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

/* ==================== 任务与查仓库干净列表 ==================== */
.kcsp-toolbar {
  flex: 0 0 auto;
  padding: 8px 16px;
  background: #121820;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.kcsp-search {
  background: #18202b;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  color: #e6edf3;
  padding: 4px 10px;
  font-size: 12.5px;
  width: 280px;
  max-width: 100%;
  outline: none;
}
.kcsp-search:focus {
  border-color: #58a6ff;
}
.kcsp-list-wrap {
  padding: 10px 16px;
}
.kcsp-list-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px;
  background: #151c25;
  border-radius: 7px;
  margin-bottom: 5px;
}
.kcsp-list-row.done {
  opacity: 0.45;
}

/* 大奖雷达可折叠行 */
.kcsp-hv-card {
  background: #151c25;
  border-radius: 7px;
  margin-bottom: 5px;
  padding: 8px 12px;
  cursor: pointer;
  transition: background 0.12s;
}
.kcsp-hv-card:hover {
  background: #19222d;
}
.kcsp-hv-card.done {
  opacity: 0.45;
}
.kcsp-hv-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.kcsp-hv-detail {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.05);
  font-size: 12px;
  color: #9da7b3;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.kcsp-ship-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.kcsp-ship-chip {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.05);
  color: #e6edf3;
}
.kcsp-ship-chip span {
  color: #79c0ff;
  margin-left: 5px;
}

/* 所在服务器 5 档战果线超紧凑单行横排卡片条（适配 360px+ 窄栏零折行） */
.kcsp-tier-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin: 0 0 5px;
  font-size: 12px;
  line-height: 1.3;
  white-space: nowrap;
}
.kcsp-tier-head-left {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}
.kcsp-tier-head-right {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}
.kcsp-tier-strip {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 5px;
  margin-bottom: 8px;
}
.kcsp-tier-card {
  background: #151c25;
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 6px;
  padding: 4px 5px;
  cursor: pointer;
  transition: background 0.14s, border-color 0.14s;
  min-width: 0;
  overflow: hidden;
}
.kcsp-tier-card:hover {
  background: #19222d;
  border-color: rgba(88, 166, 255, 0.35);
}
.kcsp-tier-card.active {
  background: rgba(56, 139, 253, 0.15);
  border-color: rgba(88, 166, 255, 0.68);
}
.kcsp-tier-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 2px;
  font-size: 11px;
  line-height: 1.2;
  color: #8b949e;
  white-space: nowrap;
}
.kcsp-tier-top strong {
  color: #c9d1d9;
  font-weight: 600;
}
.kcsp-tier-delta {
  font-size: 10px;
  color: #79c0ff;
  font-variant-numeric: tabular-nums;
}
.kcsp-tier-val {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 3px;
  margin: 2px 0 3px;
  line-height: 1.25;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.kcsp-tier-num {
  font-size: 14px;
  font-weight: 700;
  color: #f0f6fc;
}
.kcsp-tier-gap {
  padding: 1px 3px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.25;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
  background: rgba(255, 255, 255, 0.04);
  color: #9da7b3;
}
.kcsp-tier-gap.above {
  background: rgba(46, 160, 67, 0.16);
  color: #56d364;
}
.kcsp-tier-gap.close {
  background: rgba(210, 153, 34, 0.16);
  color: #e3b341;
}
.kcsp-tier-gap.behind {
  background: rgba(248, 81, 73, 0.14);
  color: #ff7b72;
}

/* 弹窗 */
.kcsp-modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 16px;
}
.kcsp-modal {
  background: #161f2b;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  width: 100%;
  max-width: 560px;
  padding: 16px;
}
.kcsp-textarea {
  width: 100%;
  height: 140px;
  background: #0e141b;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  color: #c9d1d9;
  font-family: monospace;
  font-size: 12px;
  padding: 8px;
  margin: 8px 0;
}

/* ==================== 限时活动顶栏胶囊 & 道具账本 ==================== */
.kcsp-nav-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  margin-left: 4px;
  vertical-align: middle;
  background: #58a6ff;
}
.kcsp-nav-dot.warn {
  background: #e3b341;
}
.kcsp-nav-dot.danger {
  background: #ff7b72;
}
.kcsp-event-pill {
  cursor: pointer;
  border: 1px solid rgba(88, 166, 255, 0.28);
  background: rgba(56, 139, 253, 0.13);
  color: #a5d6ff;
  font-size: 11.5px;
  font-weight: 600;
  padding: 2.5px 9px;
  border-radius: 999px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 240px;
  min-width: 0;
  flex-shrink: 1;
  font-variant-numeric: tabular-nums;
  transition: background 0.14s, border-color 0.14s;
}
.kcsp-event-pill:hover {
  background: rgba(56, 139, 253, 0.22);
  border-color: rgba(88, 166, 255, 0.55);
}
.kcsp-event-pill.warn {
  border-color: rgba(210, 153, 34, 0.42);
  background: rgba(210, 153, 34, 0.16);
  color: #f0c674;
}
.kcsp-event-pill.danger,
.kcsp-event-pill.expired {
  border-color: rgba(248, 81, 73, 0.48);
  background: rgba(248, 81, 73, 0.18);
  color: #ffa198;
}
.kcsp-event-pill.done,
.kcsp-event-pill.must_done {
  border-color: rgba(63, 185, 80, 0.35);
  background: rgba(46, 160, 67, 0.15);
  color: #7ee787;
}
.kcsp-ev-toast {
  flex: 0 0 auto;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  font-size: 12px;
  background: #172434;
  border-bottom: 1px solid rgba(88, 166, 255, 0.28);
  color: #c9d1d9;
}
.kcsp-ev-toast.warn {
  background: #282112;
  border-bottom-color: rgba(210, 153, 34, 0.38);
  color: #f0c674;
}
.kcsp-ev-toast.danger {
  background: #2b1619;
  border-bottom-color: rgba(248, 81, 73, 0.45);
  color: #ffa198;
}
.kcsp-ev-toast.success {
  background: #12261a;
  border-bottom-color: rgba(63, 185, 80, 0.4);
  color: #7ee787;
}
.kcsp-ev-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 10px;
}
@media (max-width: 720px) {
  .kcsp-ev-kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.kcsp-ev-kpi {
  background: #151c25;
  border-radius: 8px;
  padding: 8px 11px;
  min-width: 0;
}
.kcsp-ev-kpi-label {
  font-size: 11px;
  color: #8b949e;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  margin-bottom: 2px;
}
.kcsp-ev-kpi-val {
  font-size: 17px;
  font-weight: 700;
  color: #f0f6fc;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.kcsp-ev-kpi-sub {
  font-size: 11px;
  color: #9da7b3;
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}
.kcsp-ev-bar {
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
  margin-top: 5px;
}
.kcsp-ev-bar-fill {
  height: 100%;
  border-radius: 999px;
  background: #58a6ff;
  transition: width 0.2s;
}
.kcsp-ev-bar-fill.ok {
  background: #3fb950;
}
.kcsp-ev-bar-fill.warn {
  background: #e3b341;
}
.kcsp-ev-bar-fill.danger {
  background: #f85149;
}
.kcsp-ev-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  font-size: 12.5px;
}
.kcsp-ev-row:last-child {
  border-bottom: none;
}
.kcsp-ev-row.done {
  opacity: 0.48;
}
.kcsp-ev-row.skip {
  opacity: 0.42;
}
.kcsp-ev-row-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}
.kcsp-ev-row-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}
.kcsp-ev-check {
  cursor: pointer;
  width: 20px;
  height: 20px;
  border-radius: 5px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(255, 255, 255, 0.03);
  color: transparent;
  font-size: 12px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  flex-shrink: 0;
}
.kcsp-ev-check.on {
  border-color: #3fb950;
  background: rgba(46, 160, 67, 0.22);
  color: #56d364;
}
.kcsp-ev-stepper {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 5px;
  padding: 1px 2px;
  flex-shrink: 0;
}
.kcsp-ev-step-btn {
  cursor: pointer;
  border: none;
  background: transparent;
  color: #c9d1d9;
  width: 18px;
  height: 18px;
  border-radius: 3px;
  font-size: 13px;
  line-height: 1;
  padding: 0;
}
.kcsp-ev-step-btn:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
}
.kcsp-ev-prio {
  cursor: pointer;
  border: none;
  font-size: 11px;
  font-weight: 600;
  padding: 1.5px 7px;
  border-radius: 999px;
}
.kcsp-ev-prio.must {
  background: rgba(56, 139, 253, 0.16);
  color: #79c0ff;
}
.kcsp-ev-prio.optional {
  background: rgba(210, 153, 34, 0.14);
  color: #e3b341;
}
.kcsp-ev-prio.skip {
  background: rgba(255, 255, 255, 0.06);
  color: #7d8590;
}
.kcsp-ev-addbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 7px 0 3px;
}
.kcsp-ev-input {
  background: #0e141b;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 5px;
  color: #e6edf3;
  font-size: 12px;
  padding: 3.5px 7px;
  outline: none;
}
.kcsp-ev-input:focus {
  border-color: #58a6ff;
}
.kcsp-ev-del {
  cursor: pointer;
  border: none;
  background: transparent;
  color: #6e7681;
  font-size: 13px;
  padding: 1px 4px;
  border-radius: 4px;
}
.kcsp-ev-del:hover {
  color: #ff7b72;
  background: rgba(248, 81, 73, 0.12);
}
.kcsp-ev-grid2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 8px 0;
}
@media (max-width: 640px) {
  .kcsp-ev-grid2 {
    grid-template-columns: 1fr;
  }
}
.kcsp-ev-field {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 11.5px;
  color: #8b949e;
}
.kcsp-ev-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  font-size: 12.5px;
}
.kcsp-ev-toggle-row:last-child {
  border-bottom: none;
}
.kcsp-notice.info {
  background: rgba(56, 139, 253, 0.1);
  color: #a5d6ff;
}

/* ==================== 出击统筹：可折叠多吃任务明细 & 替补标记 ==================== */
.kcsp-batch-card {
  background: #151c25;
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 8px;
  margin-bottom: 10px;
  overflow: hidden;
}
.kcsp-batch-bar {
  cursor: pointer;
  width: 100%;
  border: none;
  background: transparent;
  color: #e6edf3;
  padding: 7px 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
  font-size: 12.5px;
  transition: background 0.14s;
}
.kcsp-batch-bar:hover {
  background: rgba(255, 255, 255, 0.035);
}
.kcsp-batch-bar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.kcsp-batch-bar-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  font-size: 11.5px;
  color: #8b949e;
}
.kcsp-batch-body {
  padding: 6px 12px 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.05);
  background: #121821;
  font-size: 12px;
}
.kcsp-batch-intro {
  color: #9da7b3;
  line-height: 1.5;
  margin-bottom: 6px;
}
.kcsp-batch-cap-warn {
  color: #e3b341;
  font-size: 11.5px;
  margin-bottom: 6px;
}
.kcsp-batch-group-title {
  font-size: 11px;
  color: #7d8590;
  margin: 7px 0 3px;
}
.kcsp-batch-qrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 3.5px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.035);
}
.kcsp-batch-qrow:last-child {
  border-bottom: none;
}
.kcsp-batch-qrow-left {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1;
}
.kcsp-batch-qrow-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  font-size: 11px;
  color: #8b949e;
  white-space: nowrap;
}
.kcsp-period-badge {
  font-size: 10.5px;
  font-weight: 600;
  padding: 0.5px 5px;
  border-radius: 4px;
  color: #fff;
  flex-shrink: 0;
}
.kcsp-fb-badge {
  font-size: 10.5px;
  font-weight: 600;
  padding: 0 5px;
  border-radius: 4px;
  background: rgba(210, 153, 34, 0.18);
  color: #e3b341;
  margin-left: 5px;
  flex-shrink: 0;
}
.kcsp-sync-strip {
  flex: 0 0 auto;
  padding: 6px 14px;
  background: #111923;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  color: #9da7b3;
}
.kcsp-sync-strip.notice {
  background: rgba(31, 111, 235, 0.1);
  border-bottom-color: rgba(56, 139, 253, 0.25);
  color: #c9d1d9;
}
.kcsp-sync-strip.warn {
  background: rgba(210, 153, 34, 0.1);
  border-bottom-color: rgba(210, 153, 34, 0.25);
  color: #e3b341;
}
.kcsp-sync-btn-primary {
  background: rgba(56, 139, 253, 0.18) !important;
  color: #79c0ff !important;
  font-weight: 600;
}
.kcsp-sync-btn-primary:hover {
  background: rgba(56, 139, 253, 0.28) !important;
  color: #a5d6ff !important;
}
.kcsp-sync-btn-primary:disabled {
  opacity: 0.55;
  cursor: wait;
}
.kcsp-sync-detail {
  margin-top: 6px;
  padding: 7px 10px;
  border-radius: 6px;
  background: #0d141d;
  border: 1px solid rgba(255, 255, 255, 0.05);
  font-size: 11.5px;
  color: #9da7b3;
  line-height: 1.55;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.kcsp-sync-map-pill {
  cursor: pointer;
  border: 1px solid rgba(56, 139, 253, 0.28);
  background: rgba(56, 139, 253, 0.12);
  color: #79c0ff;
  border-radius: 4px;
  padding: 0 5px;
  font-size: 10.5px;
  font-weight: 600;
}
.kcsp-sync-map-pill:hover {
  background: rgba(56, 139, 253, 0.24);
  color: #fff;
}
.kcsp-sync-map-pill.limited {
  border-color: rgba(247, 120, 186, 0.45);
  background: rgba(219, 97, 162, 0.16);
  color: #ff9bce;
}
.kcsp-sync-map-pill.limited:hover {
  background: rgba(219, 97, 162, 0.3);
  color: #fff;
}
.kcsp-sync-tag-new {
  font-size: 10px;
  font-weight: 600;
  padding: 0 5px;
  border-radius: 4px;
  background: rgba(56, 139, 253, 0.16);
  color: #79c0ff;
  flex-shrink: 0;
}
.kcsp-badge-limited {
  font-size: 10.5px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  background: #c93c7e;
  color: #fff;
  flex-shrink: 0;
  letter-spacing: 0.2px;
}
.kcsp-badge-perm {
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(56, 139, 253, 0.16);
  color: #79c0ff;
  flex-shrink: 0;
}
.kcsp-badge-expiry {
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(247, 120, 186, 0.15);
  color: #ff9bce;
  border: 1px solid rgba(247, 120, 186, 0.32);
  flex-shrink: 0;
}
.kcsp-badge-expiry.danger {
  background: rgba(218, 54, 51, 0.24);
  color: #ffa198;
  border-color: rgba(248, 81, 73, 0.55);
  font-weight: 700;
}
.kcsp-badge-expiry.warn {
  background: rgba(210, 153, 34, 0.2);
  color: #f0c674;
  border-color: rgba(210, 153, 34, 0.45);
}
.kcsp-badge-expiry.muted {
  background: rgba(110, 118, 129, 0.18);
  color: #8b949e;
  border-color: rgba(110, 118, 129, 0.3);
}
.kcsp-step-pill {
  font-size: 10.5px;
  font-weight: 700;
  padding: 0 5px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.09);
  color: #e6edf3;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}
.kcsp-step-pill.limited {
  background: rgba(247, 120, 186, 0.22);
  color: #ffb3d9;
}
.kcsp-sync-group {
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-left: 3px solid #6e7681;
  border-radius: 7px;
  margin-bottom: 7px;
  overflow: hidden;
  background: #101720;
}
.kcsp-sync-group.limited {
  border-color: rgba(247, 120, 186, 0.28);
  border-left: 3px solid #f778ba;
}
.kcsp-sync-group.permanent {
  border-color: rgba(56, 139, 253, 0.22);
  border-left: 3px solid #388bfd;
}
.kcsp-sync-group.live {
  border-color: rgba(210, 153, 34, 0.28);
  border-left: 3px solid #d29922;
}
.kcsp-sync-group-head {
  padding: 4px 9px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(255, 255, 255, 0.025);
  font-size: 11.5px;
}
.kcsp-sync-group.limited .kcsp-sync-group-head {
  background: rgba(219, 97, 162, 0.11);
}
.kcsp-sync-group.permanent .kcsp-sync-group-head {
  background: rgba(56, 139, 253, 0.08);
}
.kcsp-sync-group.live .kcsp-sync-group-head {
  background: rgba(210, 153, 34, 0.09);
}
.kcsp-sync-toolbar {
  flex: 0 0 auto;
  padding: 5px 12px;
  background: #121820;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.kcsp-sync-split {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1.02fr) minmax(0, 0.98fr);
  overflow: hidden;
}
@media (max-width: 680px) {
  .kcsp-sync-split {
    grid-template-columns: 1fr;
  }
}
.kcsp-sync-left {
  padding: 8px 10px;
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  min-width: 0;
}
.kcsp-sync-right {
  padding: 10px 14px;
  background: #11171f;
  min-width: 0;
}
.kcsp-sync-row {
  padding: 5px 9px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12px;
  transition: background 0.12s;
}
.kcsp-sync-row:last-child {
  border-bottom: none;
}
.kcsp-sync-row:hover {
  background: rgba(255, 255, 255, 0.04);
}
.kcsp-sync-row.limited:hover {
  background: rgba(219, 97, 162, 0.08);
}
.kcsp-sync-row.selected {
  background: rgba(56, 139, 253, 0.16);
}
.kcsp-sync-row.limited.selected {
  background: rgba(219, 97, 162, 0.18);
}
.kcsp-sync-row.done {
  opacity: 0.52;
}
.kcsp-sync-row-flat {
  padding: 6px 10px;
  background: #141c26;
  border-radius: 6px;
  margin-bottom: 4px;
  border-left: 3px solid transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12px;
  transition: background 0.12s;
}
.kcsp-sync-row-flat.limited {
  border-left-color: #f778ba;
}
.kcsp-sync-row-flat:hover {
  background: #192432;
}
.kcsp-sync-row-flat.selected {
  background: rgba(56, 139, 253, 0.18);
}
.kcsp-sync-row-flat.limited.selected {
  background: rgba(219, 97, 162, 0.2);
}
.kcsp-sync-row-flat.done {
  opacity: 0.52;
}
.kcsp-sync-pane-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.kcsp-sync-pane-box {
  padding: 8px 10px;
  border-radius: 6px;
  background: #161f2b;
  border: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 12px;
  line-height: 1.55;
  color: #c9d1d9;
}
.kcsp-sync-pane-box.req {
  border-left: 3px solid #388bfd;
  background: rgba(56, 139, 253, 0.07);
}
.kcsp-sync-pane-box.req.limited {
  border-left-color: #f778ba;
  background: rgba(219, 97, 162, 0.08);
}
.kcsp-sync-pane-box.reward {
  border-left: 3px solid #3fb950;
  background: rgba(63, 185, 80, 0.06);
}
.kcsp-sync-pane-label {
  font-size: 11px;
  font-weight: 600;
  color: #8b949e;
  margin-bottom: 3px;
}
.kcsp-sync-footer {
  margin-top: 8px;
  padding: 6px 4px 2px;
  border-top: 1px solid rgba(255, 255, 255, 0.05);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  color: #7d8590;
}
.kcsp-batch-qrow.limited {
  border-left: 2px solid #f778ba;
  padding-left: 7px;
  background: rgba(219, 97, 162, 0.045);
}
.kcsp-text-btn.limited {
  background: rgba(219, 97, 162, 0.18);
  color: #ff9bce;
  font-weight: 600;
}
.kcsp-text-btn.limited:hover {
  background: rgba(219, 97, 162, 0.3);
  color: #fff;
}
`;

  return { CSS_TEXT };
});

/**
 * Warm Editorial Minimalism styles for standalone offline reports.
 * Source of truth: `docs/DESIGN_SYSTEM.md`.
 *
 * Zero external fonts, scripts, images, or CDN links. No shadows or gradients.
 */
export const REPORT_CSS = `
:root,
[data-theme="light"] {
  --bg-page: #FAF9F5;
  --bg-surface: #F3F0EA;
  --ink-primary: #191919;
  --ink-secondary: #5C5A55;
  --accent: #D97757;
  --border-hairline: #E5E0D8;
  --ink-on-accent: #FAF9F5;
  --status-used: #2E5A44;
  --status-warn: #9A5B25;
  --status-critical: #B4412D;
  --status-muted: #5C5A55;
}

[data-theme="dark"] {
  --bg-page: #141413;
  --bg-surface: #1E1D1B;
  --ink-primary: #FAF9F5;
  --ink-secondary: #B5AFA6;
  --accent: #D97757;
  --border-hairline: #2E2C28;
  --ink-on-accent: #141413;
  --status-used: #6FA88A;
  --status-warn: #DF9E5E;
  --status-critical: #E07058;
  --status-muted: #9E9890;
}

:root {
  --font-display: "Instrument Serif", "Newsreader", Georgia, "Times New Roman", serif;
  --font-sans: "Inter", "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

* {
  box-sizing: border-box;
}

html {
  background: var(--bg-page);
  color: var(--ink-primary);
  color-scheme: light dark;
}

body {
  margin: 0;
  background: var(--bg-page);
  color: var(--ink-primary);
  font-family: var(--font-sans);
  font-size: 15px;
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}

::selection {
  background: var(--accent);
  color: var(--ink-on-accent);
}

button,
input,
select {
  font: inherit;
}

button:focus-visible,
input:focus-visible,
select:focus-visible,
summary:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.page {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: 40px clamp(18px, 4vw, 56px) 64px;
}

.mono {
  font-family: var(--font-mono);
  font-size: 0.74rem;
  letter-spacing: -0.01em;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.subsection-title {
  margin: 22px 0 0;
  font-family: var(--font-display);
  font-size: 1.12rem;
  letter-spacing: -0.01em;
}

.masthead {
  border-bottom: 1px solid var(--ink-primary);
  padding-bottom: 24px;
}

.masthead-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
}

.brand {
  display: flex;
  align-items: flex-start;
  gap: 18px;
}

.mark {
  flex: none;
  color: var(--ink-primary);
}

.eyebrow {
  margin: 0 0 8px;
  font-family: var(--font-mono);
  font-size: 0.67rem;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--ink-secondary);
}

h1,
h2,
h3,
h4 {
  font-family: var(--font-display);
  font-weight: 400;
  letter-spacing: -0.02em;
}

h1 {
  margin: 0;
  font-size: clamp(2.2rem, 5vw, 3.5rem);
  line-height: 0.95;
}

.report-title {
  margin: 10px 0 0;
  font-family: var(--font-display);
  font-size: clamp(1.25rem, 2.5vw, 1.7rem);
  line-height: 1.15;
  letter-spacing: -0.015em;
  color: var(--ink-secondary);
}

.theme-toggle {
  flex: none;
  border: 1px solid var(--border-hairline);
  border-radius: 0;
  background: var(--bg-surface);
  color: var(--ink-primary);
  padding: 8px 12px;
  font-family: var(--font-mono);
  font-size: 0.66rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;
}

.theme-toggle:hover {
  border-color: var(--ink-primary);
}

.meta-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 18px;
  margin-top: 22px;
  font-family: var(--font-mono);
  font-size: 0.67rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink-secondary);
}

.meta-strip strong {
  color: var(--ink-primary);
  font-weight: 500;
}

.badge {
  display: inline-block;
  border: 1px solid var(--border-hairline);
  padding: 2px 7px;
  color: var(--ink-primary);
}

.badge--offline {
  border-color: var(--accent);
  color: var(--accent);
}

.report-section {
  margin-top: 44px;
}

.section-head {
  display: flex;
  align-items: baseline;
  gap: 14px;
  margin: 0 0 16px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--ink-primary);
}

.section-index {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  color: var(--accent);
}

.section-head h2 {
  margin: 0;
  font-size: clamp(1.55rem, 3vw, 2.1rem);
  line-height: 1.05;
}

.section-note {
  max-width: 76ch;
  margin: 0 0 16px;
  color: var(--ink-secondary);
  font-size: 0.84rem;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(126px, 1fr));
  margin: 0;
  border-top: 1px solid var(--border-hairline);
  border-left: 1px solid var(--border-hairline);
}

.kpi-card {
  border-right: 1px solid var(--border-hairline);
  border-bottom: 1px solid var(--border-hairline);
  padding: 15px 15px 13px;
  background: var(--bg-page);
  break-inside: avoid;
}

.kpi-label {
  margin: 0;
  font-family: var(--font-sans);
  font-size: 0.64rem;
  font-weight: 500;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--ink-secondary);
}

.kpi-value {
  margin: 8px 0 4px;
  font-family: var(--font-display);
  font-size: 2.15rem;
  line-height: 1;
  letter-spacing: -0.02em;
}

.kpi-note {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 0.59rem;
  line-height: 1.4;
  color: var(--ink-secondary);
}

.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin-bottom: 16px;
}

.control-field {
  display: flex;
  align-items: center;
  gap: 8px;
}

.controls label {
  font-family: var(--font-mono);
  font-size: 0.63rem;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--ink-secondary);
}

.controls input[type="search"],
.controls select {
  min-height: 34px;
  border: 1px solid var(--border-hairline);
  border-radius: 0;
  background: var(--bg-page);
  color: var(--ink-primary);
  padding: 6px 9px;
  font-family: var(--font-sans);
  font-size: 0.8rem;
}

.controls input[type="search"] {
  min-width: 230px;
  flex: 1 1 240px;
  max-width: 340px;
}

.controls .control-button {
  min-height: 34px;
  border: 1px solid var(--border-hairline);
  border-radius: 0;
  background: var(--bg-surface);
  color: var(--ink-primary);
  padding: 6px 10px;
  font-family: var(--font-mono);
  font-size: 0.63rem;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  cursor: pointer;
}

.controls .control-button:hover {
  border-color: var(--ink-primary);
}

.control-count {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 0.65rem;
  color: var(--ink-secondary);
}

.table-wrap {
  overflow-x: auto;
  border: 1px solid var(--border-hairline);
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.8rem;
}

thead th {
  padding: 10px 12px;
  border-bottom: 1px solid var(--ink-primary);
  background: var(--bg-surface);
  color: var(--ink-secondary);
  font-family: var(--font-mono);
  font-size: 0.6rem;
  font-weight: 500;
  letter-spacing: 0.07em;
  text-align: left;
  text-transform: uppercase;
  white-space: nowrap;
}

tbody td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--border-hairline);
  vertical-align: top;
}

tbody tr:last-child td {
  border-bottom: 0;
}

.package-name {
  font-family: var(--font-mono);
  font-size: 0.76rem;
  overflow-wrap: anywhere;
}

.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.cell-label {
  font-family: var(--font-mono);
  font-size: 0.56rem;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--ink-secondary);
}

.status {
  display: inline-block;
  font-family: var(--font-mono);
  font-size: 0.61rem;
  letter-spacing: 0.04em;
  white-space: nowrap;
  border-bottom: 1px solid currentColor;
}

.status--used {
  color: var(--status-used);
}

.status--config {
  color: var(--ink-secondary);
}

.status--internal {
  color: var(--status-muted);
}

.status--unused {
  color: var(--status-warn);
}

.status--phantom {
  color: var(--status-critical);
}

.status--indeterminate {
  color: var(--status-warn);
}

.detail-row td {
  padding-top: 2px;
  padding-bottom: 10px;
  background: var(--bg-surface);
}

.proof-details summary {
  cursor: pointer;
  padding: 4px 0;
  font-family: var(--font-mono);
  font-size: 0.64rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink-secondary);
}

.proof-details summary:hover {
  color: var(--ink-primary);
}

.details-content {
  display: block;
  padding: 8px 0 4px;
}

.proof-block {
  margin-top: 10px;
}

.proof-block h4 {
  margin: 0 0 6px;
  font-family: var(--font-mono);
  font-size: 0.59rem;
  font-weight: 500;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--ink-secondary);
}

.evidence-list,
.path-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.evidence-list li {
  padding: 4px 0;
  border-top: 1px solid var(--border-hairline);
  font-size: 0.71rem;
  overflow-wrap: anywhere;
  break-inside: avoid;
}

.evidence-list li:first-child {
  border-top: 0;
}

.evidence-meta {
  color: var(--ink-secondary);
}

.path-list li {
  font-family: var(--font-mono);
  font-size: 0.68rem;
  overflow-wrap: anywhere;
}

.empty {
  margin: 0;
  padding: 14px 0;
  color: var(--ink-secondary);
  font-size: 0.8rem;
}

.ratio-svg {
  display: block;
  width: 100%;
  height: 20px;
  margin-bottom: 16px;
  border: 1px solid var(--border-hairline);
  background: var(--bg-page);
}

.ratio-legend {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px 22px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.79rem;
}

.ratio-legend li {
  display: flex;
  align-items: baseline;
  gap: 9px;
  padding-top: 8px;
  border-top: 1px solid var(--border-hairline);
}

.swatch {
  display: inline-block;
  flex: none;
  width: 11px;
  height: 11px;
  border: 1px solid var(--border-hairline);
}

.swatch--ink {
  background: #191919;
}

.swatch--accent {
  background: #D97757;
}

.swatch--hairline {
  background: #E5E0D8;
}

.ratio-value {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 0.67rem;
  color: var(--ink-secondary);
}

.metric-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 7px 18px;
  margin: 16px 0 0;
  color: var(--ink-secondary);
  font-family: var(--font-mono);
  font-size: 0.64rem;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.metric-strip strong {
  color: var(--ink-primary);
  font-weight: 500;
}

.severity {
  font-family: var(--font-mono);
  font-size: 0.61rem;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.severity--warning {
  color: var(--status-warn);
}

.severity--info {
  color: var(--ink-secondary);
}

.limits-list {
  margin: 16px 0 0;
  padding: 0 0 0 18px;
  color: var(--ink-secondary);
  font-size: 0.79rem;
}

.limits-list li {
  margin: 5px 0;
}

.proof-card {
  padding: 14px 0;
  border-top: 1px solid var(--border-hairline);
  break-inside: avoid;
}

.proof-card:last-child {
  border-bottom: 1px solid var(--border-hairline);
}

.proof-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 7px 12px;
}

.proof-status {
  font-family: var(--font-mono);
  font-size: 0.63rem;
  letter-spacing: 0.05em;
}

.proof-status--reachable {
  color: var(--status-critical);
}

.proof-status--unreachable {
  color: var(--status-used);
}

.proof-status--indeterminate {
  color: var(--status-warn);
}

.proof-card p {
  margin: 6px 0 0;
  font-size: 0.79rem;
}

.callchain {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  overflow-wrap: anywhere;
}

.impact-card {
  padding: 14px 0;
  border-top: 1px solid var(--border-hairline);
  break-inside: avoid;
}

.impact-card:last-child {
  border-bottom: 1px solid var(--border-hairline);
}

.impact-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 7px 12px;
}

.impact-status {
  font-family: var(--font-mono);
  font-size: 0.63rem;
  letter-spacing: 0.05em;
}

.impact-status--removed {
  color: var(--status-critical);
}

.impact-status--signature {
  color: var(--status-warn);
}

.impact-status--type {
  color: var(--status-warn);
}

.impact-status--added {
  color: var(--status-used);
}

.impact-usage-label {
  display: block;
  margin: 10px 0 0;
}

.impact-usage-list {
  margin-top: 6px;
}

.impact-empty {
  margin: 8px 0 0;
  padding: 0;
}

.masthead-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.lang-switch {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--border-hairline);
  background: var(--bg-surface);
  padding: 2px 4px;
  font-family: var(--font-mono);
  font-size: 0.66rem;
  letter-spacing: 0.08em;
}

.lang-button {
  border: 0;
  background: transparent;
  color: var(--ink-secondary);
  padding: 5px 6px;
  font-family: inherit;
  font-size: inherit;
  letter-spacing: inherit;
  cursor: pointer;
}

.lang-button:hover {
  color: var(--ink-primary);
}

.lang-button.is-active {
  background: var(--ink-primary);
  color: var(--bg-page);
}

.lang-sep {
  color: var(--border-hairline);
  user-select: none;
}

.view-switcher {
  display: inline-flex;
  margin-bottom: 14px;
  border: 1px solid var(--border-hairline);
  background: var(--bg-page);
}

.view-tab {
  border: 0;
  border-right: 1px solid var(--border-hairline);
  border-radius: 0;
  background: transparent;
  color: var(--ink-secondary);
  padding: 9px 16px;
  font-family: var(--font-mono);
  font-size: 0.65rem;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  cursor: pointer;
}

.view-tab:last-child {
  border-right: 0;
}

.view-tab:hover {
  color: var(--ink-primary);
}

.view-tab.is-active {
  background: var(--ink-primary);
  color: var(--bg-page);
}

.view-panel {
  min-width: 0;
}

.graph-panel {
  margin-top: 4px;
}

.graph-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-bottom: 12px;
}

.graph-filter-group {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.graph-filter {
  border: 1px solid var(--border-hairline);
  border-radius: 0;
  background: var(--bg-page);
  color: var(--ink-secondary);
  padding: 6px 8px;
  font-family: var(--font-mono);
  font-size: 0.57rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: pointer;
}

.graph-filter:hover {
  border-color: var(--ink-primary);
  color: var(--ink-primary);
}

.graph-filter.is-active {
  border-color: var(--ink-primary);
  background: var(--bg-surface);
  color: var(--ink-primary);
}

.graph-search {
  flex: 1 1 180px;
  min-width: 150px;
  max-width: 270px;
  min-height: 32px;
  border: 1px solid var(--border-hairline);
  border-radius: 0;
  background: var(--bg-page);
  color: var(--ink-primary);
  padding: 5px 9px;
  font-family: var(--font-sans);
  font-size: 0.78rem;
}

.graph-zoom-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-left: auto;
}

.control-button {
  min-height: 32px;
  border: 1px solid var(--border-hairline);
  border-radius: 0;
  background: var(--bg-surface);
  color: var(--ink-primary);
  padding: 6px 10px;
  font-family: var(--font-mono);
  font-size: 0.61rem;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  cursor: pointer;
}

.control-button:hover:not(:disabled) {
  border-color: var(--ink-primary);
}

.control-button:disabled {
  color: var(--ink-secondary);
  cursor: default;
  opacity: 0.55;
}

.graph-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(230px, 28%);
  border: 1px solid var(--border-hairline);
  background: var(--bg-page);
}

.graph-stage {
  position: relative;
  min-width: 0;
  overflow: hidden;
  background: var(--bg-page);
}

.graph-columns {
  display: grid;
  grid-template-columns: 22.5% 24.5% 26.5% 26.5%;
  padding: 10px 6px 8px;
  border-bottom: 1px solid var(--border-hairline);
  background: var(--bg-surface);
  color: var(--ink-secondary);
  font-family: var(--font-mono);
  font-size: 0.55rem;
  letter-spacing: 0.07em;
  text-align: center;
  text-transform: uppercase;
}

.graph-columns span {
  padding: 0 4px;
  overflow-wrap: anywhere;
}

.route-graph-svg {
  display: block;
  width: 100%;
  height: auto;
  min-height: 300px;
  touch-action: none;
  cursor: grab;
  user-select: none;
}

.route-graph-svg.is-panning {
  cursor: grabbing;
}

.graph-node {
  cursor: pointer;
}

.graph-node:focus {
  outline: none;
}

.graph-node:focus-visible .graph-node-rect {
  stroke: var(--accent);
  stroke-width: 2.5;
}

.graph-node-rect {
  fill: var(--bg-page);
  stroke: var(--ink-secondary);
  stroke-width: 1.2;
}

.graph-node--workspace .graph-node-rect {
  fill: var(--bg-surface);
  stroke: var(--ink-primary);
}

.graph-node--evidence .graph-node-rect {
  fill: var(--bg-surface);
  stroke: var(--border-hairline);
}

.graph-node--relation .graph-node-rect,
.graph-node--no-proof .graph-node-rect {
  fill: var(--bg-surface);
  stroke: var(--border-hairline);
  stroke-dasharray: 2 3;
}

.graph-node--cycle .graph-node-rect,
.graph-node--dependency.graph-node--cycle .graph-node-rect {
  stroke: var(--accent);
}

.graph-node--duplicate .graph-node-rect {
  stroke-width: 2;
}

.graph-node--used .graph-node-rect {
  stroke: var(--status-used);
}

.graph-node--config .graph-node-rect {
  stroke: var(--ink-secondary);
}

.graph-node--internal .graph-node-rect {
  stroke: var(--status-muted);
}

.graph-node--unused .graph-node-rect {
  stroke: var(--status-warn);
  stroke-dasharray: 5 3;
}

.graph-node--phantom .graph-node-rect {
  stroke: var(--status-critical);
  stroke-dasharray: 3 3;
}

.graph-node--indeterminate .graph-node-rect {
  stroke: var(--status-warn);
  stroke-dasharray: 1 3;
}

.graph-node-label {
  fill: var(--ink-primary);
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 500;
  pointer-events: none;
}

.graph-node-sub {
  fill: var(--ink-secondary);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  pointer-events: none;
}

.graph-node--relation .graph-node-label,
.graph-node--cycle .graph-node-label,
.graph-node--no-proof .graph-node-label {
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 400;
}

.graph-tag {
  fill: var(--accent);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  pointer-events: none;
}

.graph-edge {
  fill: none;
  stroke: var(--ink-secondary);
  stroke-width: 1.25;
  marker-end: url(#arrow-used);
}

.graph-edge--used {
  stroke: var(--status-used);
  marker-end: url(#arrow-used);
}

.graph-edge--config {
  stroke: var(--ink-secondary);
  stroke-dasharray: 2 4;
  marker-end: url(#arrow-config);
}

.graph-edge--internal {
  stroke: var(--status-muted);
  stroke-width: 1;
  marker-end: url(#arrow-internal);
}

.graph-edge--unused {
  stroke: var(--status-warn);
  stroke-dasharray: 6 4;
  marker-end: url(#arrow-unused);
}

.graph-edge--phantom {
  stroke: var(--status-critical);
  stroke-dasharray: 3 3;
  marker-end: url(#arrow-phantom);
}

.graph-edge--indeterminate {
  stroke: var(--status-warn);
  stroke-dasharray: 1 4;
  marker-end: url(#arrow-indeterminate);
}

.graph-edge--cycle {
  stroke: var(--accent);
  marker-end: url(#arrow-cycle);
}

.graph-edge--active {
  stroke: var(--accent);
  stroke-width: 2.2;
  marker-end: url(#arrow-active);
}

.graph-edge--muted {
  opacity: 0.14;
}

.graph-node--active .graph-node-rect {
  stroke-width: 1.8;
}

.graph-node--selected .graph-node-rect {
  stroke: var(--accent);
  stroke-width: 2.6;
}

.graph-node--muted {
  opacity: 0.28;
}

.marker-fill--used {
  fill: var(--status-used);
}

.marker-fill--config {
  fill: var(--ink-secondary);
}

.marker-fill--internal {
  fill: var(--status-muted);
}

.marker-fill--unused {
  fill: var(--status-warn);
}

.marker-fill--phantom {
  fill: var(--status-critical);
}

.marker-fill--indeterminate {
  fill: var(--status-warn);
}

.marker-fill--cycle,
.marker-fill--active {
  fill: var(--accent);
}

.graph-legend {
  position: absolute;
  left: 10px;
  bottom: 10px;
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  max-width: calc(100% - 20px);
  margin: 0;
  padding: 6px 8px;
  border: 1px solid var(--border-hairline);
  background: var(--bg-page);
  list-style: none;
  font-family: var(--font-mono);
  font-size: 0.52rem;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--ink-secondary);
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.legend-line {
  display: inline-block;
  width: 20px;
  height: 0;
  border-top: 2px solid var(--ink-secondary);
}

.legend-line--active {
  border-top-color: var(--accent);
  border-top-width: 3px;
}

.legend-line--used {
  border-top-color: var(--status-used);
}

.legend-line--config {
  border-top-style: dotted;
  border-top-color: var(--ink-secondary);
}

.legend-line--unused {
  border-top-style: dashed;
  border-top-color: var(--status-warn);
}

.legend-line--phantom {
  border-top-style: dashed;
  border-top-color: var(--status-critical);
}

.legend-line--indeterminate {
  border-top-style: dotted;
  border-top-color: var(--status-warn);
}

.legend-line--internal {
  border-top-width: 1px;
  border-top-color: var(--status-muted);
}

.legend-line--cycle {
  border-top-style: dashed;
  border-top-color: var(--accent);
}

.graph-empty {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 1;
  margin: 0;
  padding: 8px 12px;
  border: 1px solid var(--border-hairline);
  background: var(--bg-page);
  transform: translate(-50%, -50%);
  text-align: center;
}

.graph-inspector {
  min-width: 0;
  border-left: 1px solid var(--border-hairline);
  background: var(--bg-surface);
  padding: 14px;
}

.graph-inspector h3 {
  margin: 0 0 6px;
  font-family: var(--font-display);
  font-size: 1.12rem;
  font-weight: 400;
}

.graph-inspector-hint {
  margin: 0;
  color: var(--ink-secondary);
  font-size: 0.76rem;
}

.graph-inspector-body {
  min-width: 0;
}

.inspector-grid {
  margin: 0;
}

.inspector-row {
  padding: 7px 0;
  border-top: 1px solid var(--border-hairline);
}

.inspector-row dt {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 0.54rem;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--ink-secondary);
}

.inspector-row dd {
  margin: 3px 0 0;
  font-size: 0.74rem;
  overflow-wrap: anywhere;
}

.inspector-row dd.mono {
  font-size: 0.66rem;
}

.inspector-row dd.status {
  display: inline-block;
  border-bottom: 0;
  margin-top: 4px;
}

.inspector-list {
  margin: 4px 0 0;
  padding: 0 0 0 14px;
  font-family: var(--font-mono);
  font-size: 0.63rem;
  overflow-wrap: anywhere;
}

.inspector-list li {
  margin: 2px 0;
}

.inspector-empty {
  color: var(--ink-secondary);
  font-size: 0.72rem;
}

.inspector-jump {
  width: 100%;
  margin-top: 12px;
}

.graph-pagination {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 10px;
}

.graph-page-info {
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.03em;
  color: var(--ink-secondary);
}

.finding-row--highlight td {
  background: var(--bg-surface);
  border-top: 1px solid var(--accent);
  border-bottom: 1px solid var(--accent);
}

@media (max-width: 760px) {
  .masthead-top {
    flex-wrap: wrap;
  }

  .masthead-actions {
    justify-content: flex-start;
  }

  .graph-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .graph-inspector {
    border-left: 0;
    border-top: 1px solid var(--border-hairline);
  }

  .graph-zoom-controls {
    margin-left: 0;
  }

  .graph-search {
    max-width: none;
  }
}

.footer {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 20px;
  margin-top: 54px;
  padding-top: 16px;
  border-top: 1px solid var(--ink-primary);
  color: var(--ink-secondary);
  font-size: 0.72rem;
}

.footer p {
  margin: 0;
}

[hidden] {
  display: none !important;
}

@media print {
  @page {
    margin: 16mm 14mm;
  }

  :root,
  [data-theme="light"],
  [data-theme="dark"] {
    --bg-page: #FAF9F5;
    --bg-surface: #F3F0EA;
    --ink-primary: #191919;
    --ink-secondary: #5C5A55;
    --accent: #D97757;
    --border-hairline: #E5E0D8;
    --ink-on-accent: #FAF9F5;
    --status-used: #2E5A44;
    --status-warn: #9A5B25;
    --status-critical: #B4412D;
    --status-muted: #5C5A55;
    color-scheme: light;
  }

  html,
  body {
    background: #FAF9F5 !important;
    color: #191919 !important;
  }

  .page {
    max-width: none;
    padding: 0;
  }

  .theme-toggle,
  .lang-switch,
  .view-switcher,
  .controls,
  .graph-panel {
    display: none !important;
  }

  .view-panel--table,
  .view-panel--table[hidden] {
    display: block !important;
  }

  .kpi-card,
  .finding-row,
  .detail-row,
  .proof-details,
  .evidence-list li,
  .proof-card,
  .impact-card,
  .footer {
    break-inside: avoid;
  }

  details > summary {
    display: none;
  }

  details::details-content {
    display: block !important;
    content-visibility: visible !important;
  }

  details > .details-content {
    display: block !important;
  }

  tr[hidden] {
    display: table-row !important;
  }
}
`;

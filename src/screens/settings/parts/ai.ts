// The on-device AI as Notes & AI shows it, read from src/ai/ (its README.md). Required inside a try,
// so a build where src/ai/ isn't in yet still opens the page (Metro's optional dependency, on in
// Expo's and React Native's Metro config) and the models read as not here.
export type Ai = typeof import('../../../ai')
export type ModelState = import('../../../ai').ModelState

let found: Ai | null = null
try {
  const mod = require('../../../ai')
  if (mod && typeof mod.useAi === 'function') found = mod as Ai
} catch {}

export const ai = found

const NONE: ModelState = {
  state: 'none',
  loading: false,
  available: false,
  percentage: null,
  downloaded: null,
  total: null,
  waiting: false,
  error: null,
  memory: null
}

export function useModel(): ModelState {
  return ai ? ai.useModel() : NONE
}

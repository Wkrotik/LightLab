import type { RenderSettings, Scene } from './types'
import { simulateScene, type SimulationResult } from './simulate'

interface SimulationRequest {
  id: number
  scene: Scene
  settings: RenderSettings
}

interface SimulationResponse {
  id: number
  result: SimulationResult
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<SimulationRequest>) => void) | null
  postMessage: (message: SimulationResponse) => void
}

scope.onmessage = (event) => {
  const { id, scene, settings } = event.data
  const result = simulateScene(scene, settings)
  scope.postMessage({ id, result })
}

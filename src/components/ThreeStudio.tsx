import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Maximize2, Orbit } from 'lucide-react'
import { useStore } from '../store/useStore'
import { getCompiledScene, type SelectionType } from '../render2d/hit'
import { sourceRGB } from '../engine/spectrum'
import type { Light, Scene, SceneObject } from '../engine/types'
import type { CompiledObject, CompiledScene } from '../engine/geometry'
import type { ScreenProfile } from '../engine/types'

const S = 0.001
const MM = 1 / S

interface ThreeState {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  composer: EffectComposer
  bloom: UnrealBloomPass
  content: THREE.Group
  rays: THREE.Group
  fixtures: THREE.Group
  groups: Map<string, THREE.Group>
  screenMats: Map<string, THREE.MeshStandardMaterial>
  box: THREE.BoxHelper | null
  raycaster: THREE.Raycaster
  pointer: THREE.Vector2
  drag: DragState | null
}

interface DragState {
  type: SelectionType
  id: string
  group: THREE.Group
  start: { x: number; y: number }
  origin: { x: number; y: number }
  position: { x: number; y: number }
}

function disposeTree(root: THREE.Object3D) {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const material = (mesh as THREE.Mesh).material
    const list = Array.isArray(material) ? material : material ? [material] : []
    for (const mat of list) {
      const anyMat = mat as THREE.MeshStandardMaterial & { map?: THREE.Texture | null }
      if (anyMat.map) anyMat.map.dispose()
      mat.dispose()
    }
  })
}

function clearGroup(group: THREE.Group) {
  for (const child of [...group.children]) {
    group.remove(child)
    disposeTree(child)
  }
}

function rgb(color: { r: number; g: number; b: number }) {
  return new THREE.Color(color.r, color.g, color.b)
}

function makeLabel(text: string, accent = '#9fdcff') {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 96
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.font = '500 26px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(3,7,13,.72)'
  const metrics = ctx.measureText(text)
  const w = Math.min(500, metrics.width + 28)
  ctx.beginPath()
  ctx.roundRect((512 - w) / 2, 22, w, 46, 9)
  ctx.fill()
  ctx.strokeStyle = 'rgba(150,210,245,.22)'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.fillStyle = accent
  ctx.fillText(text, 256, 46)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false })
  const sprite = new THREE.Sprite(material)
  sprite.scale.set(110, 20.6, 1)
  sprite.renderOrder = 20
  return sprite
}

function frameScene(state: ThreeState, scene: Scene) {
  const compiled = getCompiledScene(scene)
  const b = compiled.bounds
  const cx = ((b.minX + b.maxX) / 2) * S
  const cy = ((b.minY + b.maxY) / 2) * S
  const width = Math.max(0.2, (b.maxX - b.minX) * S)
  const height = Math.max(0.2, (b.maxY - b.minY) * S)
  const tan = Math.tan((state.camera.fov * Math.PI) / 360)
  const aspect = Math.max(0.5, state.camera.aspect || 1)
  const distance = Math.max(height / 2 / tan, width / 2 / (tan * aspect), 0.5) * 1.22
  const direction = new THREE.Vector3(0.46, 0.34, 1).normalize()
  state.camera.position.set(cx + direction.x * distance, cy + direction.y * distance, direction.z * distance)
  state.controls.target.set(cx, cy, 0)
  state.controls.update()
}

function materialFor(object: SceneObject): THREE.Material {
  const m = object.material
  const color = new THREE.Color(m.color)
  switch (m.cls) {
    case 'mirror':
      return new THREE.MeshStandardMaterial({
        color,
        metalness: Math.min(1, 0.78 + m.reflectivity * 0.2),
        roughness: Math.max(0.03, m.roughness),
        envMapIntensity: 1.3,
        side: THREE.DoubleSide,
      })
    case 'dielectric':
      return new THREE.MeshPhysicalMaterial({
        color,
        metalness: 0,
        roughness: Math.max(0.02, m.roughness),
        transmission: 0.82,
        thickness: Math.max(0.01, object.thickness * S * 1.6),
        ior: m.ior,
        transparent: true,
        opacity: 0.8,
        envMapIntensity: 1.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    case 'filter':
      return new THREE.MeshPhysicalMaterial({
        color,
        transparent: true,
        opacity: 0.48,
        roughness: Math.max(0.04, m.roughness),
        metalness: 0,
        transmission: 0.4,
        thickness: 0.004,
        emissive: color,
        emissiveIntensity: 0.08,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    case 'diffuser':
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.94,
        metalness: 0,
        transparent: true,
        opacity: 0.58,
        emissive: color,
        emissiveIntensity: 0.05,
        side: THREE.DoubleSide,
      })
    case 'screen':
      return new THREE.MeshStandardMaterial({
        color: new THREE.Color('#6d7782'),
        roughness: 0.86,
        metalness: 0,
        emissive: new THREE.Color('#4e7f9e'),
        emissiveIntensity: 0.02,
        side: THREE.DoubleSide,
      })
    case 'splitter':
    case 'polarizer':
      return new THREE.MeshPhysicalMaterial({
        color,
        transparent: true,
        opacity: 0.4,
        roughness: 0.08,
        metalness: 0.1,
        transmission: 0.3,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    default:
      return new THREE.MeshStandardMaterial({
        color,
        roughness: Math.max(0.15, m.roughness),
        metalness: m.cls === 'opaque' ? 0.15 : 0.05,
        side: THREE.DoubleSide,
      })
  }
}

function addObjectShape(group: THREE.Group, object: SceneObject, compiled: CompiledObject) {
  const material = materialFor(object)
  const outlineColor = object.material.cls === 'mirror' ? '#9dd9ff' : object.material.cls === 'screen' ? '#b9c8d8' : '#5f8eb0'
  const depth = Math.max(8, Math.min(46, (object.thickness || 16) * 0.9))

  if (compiled.polygons.length) {
    for (const polygon of compiled.polygons) {
      if (polygon.length < 3) continue
      const shape = new THREE.Shape()
      shape.moveTo(polygon[0].x, polygon[0].y)
      for (let i = 1; i < polygon.length; i += 1) shape.lineTo(polygon[i].x, polygon[i].y)
      shape.closePath()
      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelSize: 1.6,
        bevelThickness: 1.6,
        bevelSegments: 2,
        curveSegments: 36,
      })
      geometry.translate(0, 0, -depth / 2)
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = material.transparent !== true
      mesh.receiveShadow = true
      group.add(mesh)

      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry, 28),
        new THREE.LineBasicMaterial({ color: outlineColor, transparent: true, opacity: 0.28, depthWrite: false }),
      )
      group.add(edges)
    }
  } else {
    const thickness = object.material.cls === 'mirror' ? 3.2 : object.material.cls === 'screen' ? 5 : 4
    const panelDepth = object.material.cls === 'screen' ? 80 : Math.max(10, Math.min(80, (object.thickness || 12) * 2))
    for (const segment of compiled.segments) {
      const dx = segment.b.x - segment.a.x
      const dy = segment.b.y - segment.a.y
      const length = Math.hypot(dx, dy)
      if (length < 0.001) continue
      const geometry = new THREE.BoxGeometry(length, thickness, panelDepth)
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set((segment.a.x + segment.b.x) / 2, (segment.a.y + segment.b.y) / 2, 0)
      mesh.rotation.z = Math.atan2(dy, dx)
      mesh.castShadow = !material.transparent || object.material.cls === 'filter'
      mesh.receiveShadow = true
      group.add(mesh)
    }
  }

  if (object.kind === 'prism') {
    const glow = new THREE.Mesh(
      new THREE.CircleGeometry(10, 24),
      new THREE.MeshBasicMaterial({ color: '#d8c3a4', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }),
    )
    glow.position.copy(new THREE.Vector3(object.position.x, object.position.y, depth / 2 + 1))
    group.add(glow)
  }

  const entityGroup = group
  entityGroup.userData.entity = { type: 'object' as SelectionType, id: object.id }

}

function addBeamCone(
  parent: THREE.Group,
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  length: number,
  startRadius: number,
  endRadius: number,
  color: THREE.Color,
  opacity: number,
) {
  const geometry = new THREE.CylinderGeometry(Math.max(endRadius, 0.0005), Math.max(startRadius, 0.0005), length, 28, 1, true)
  geometry.translate(0, length / 2, 0)
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.copy(origin)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize())
  parent.add(mesh)
}

function addFixture(parent: THREE.Group, light: Light, quality: string, groups: Map<string, THREE.Group>, showLabels: boolean) {
  const group = new THREE.Group()
  group.userData.entity = { type: 'light' as SelectionType, id: light.id }
  groups.set(light.id, group)
  const color = rgb(sourceRGB(light))
  const px = light.position.x * S
  const py = light.position.y * S
  const pz = light.z * S
  const dir = new THREE.Vector3(Math.cos((light.rotation * Math.PI) / 180), Math.sin((light.rotation * Math.PI) / 180), 0)
  const angle = Math.max(0.02, Math.min(1.35, ((light.beamAngle || 30) * Math.PI) / 360))
  const enabled = light.enabled ? 1 : 0
  const intensity = Math.max(0.1, light.intensity)
  const shadows = quality === 'precise' || quality === 'ultra'

  const fixtureMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#0e1a2a'),
    metalness: 0.75,
    roughness: 0.3,
    emissive: color,
    emissiveIntensity: enabled ? 0.35 : 0,
  })
  const body = new THREE.Mesh(new THREE.CylinderGeometry(7 * S, 9 * S, 26 * S, 18), fixtureMat)
  body.rotation.x = Math.PI / 2
  body.position.set(px, py, pz)
  group.add(body)
  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(6.5 * S, 24),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: enabled ? 0.95 : 0.08, blending: THREE.AdditiveBlending }),
  )
  lens.position.set(px, py, pz + 13 * S)
  group.add(lens)

  const target = new THREE.Object3D()
  target.position.set((light.position.x + dir.x * 500) * S, (light.position.y + dir.y * 500) * S, 0)
  parent.add(target)

  const kind = light.kind
  if (!light.enabled) {
    parent.add(group)
    return
  }

  if (kind === 'point' || kind === 'rgb') {
    const cols: THREE.Color[] = kind === 'rgb' ? light.channels.map((c, i) => new THREE.Color(i === 0 ? '#ff4059' : i === 1 ? '#42ff9c' : '#4d6bff').multiplyScalar(Math.max(0.15, c))) : [color]
    const n = cols.length
    cols.forEach((c, i) => {
      const pl = new THREE.PointLight(c, intensity * 0.32, 0, 2)
      pl.position.set(px + (i - (n - 1) / 2) * 0.012, py, pz + 0.06)
      pl.castShadow = shadows && i === 0
      if (pl.castShadow) {
        pl.shadow.mapSize.set(512, 512)
        pl.shadow.bias = -0.0015
      }
      group.add(pl)
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(4.5 * S, 16, 16),
        new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
      )
      glow.position.set(px + (i - (n - 1) / 2) * 0.012, py, pz)
      group.add(glow)
    })
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: radialTexture(cols[0]),
        color: cols[0],
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    halo.position.set(px, py, pz - 0.002)
    halo.scale.setScalar(0.05)
    group.add(halo)
  } else if (kind === 'spot' || kind === 'laser' || kind === 'parallel') {
    const spot = new THREE.SpotLight(color, intensity * (kind === 'laser' ? 4.2 : 2.6), 0, angle, 0.55, 1.4)
    spot.position.set(px, py, pz + 0.035)
    spot.target = target
    spot.castShadow = shadows
    if (spot.castShadow) {
      spot.shadow.mapSize.set(1024, 1024)
      spot.shadow.bias = -0.001
      spot.shadow.camera.near = 0.02
      spot.shadow.camera.far = 2.4
    }
    group.add(spot)
    const length = kind === 'laser' ? 1.05 : 0.9
    const width = kind === 'laser' ? 0.0035 : Math.max(0.006, ((light.beamWidth || 6) * S) / 2)
    const endRadius = kind === 'parallel' ? width : Math.max(width, Math.tan(angle * 0.5) * length)
    const beamOrigin = new THREE.Vector3(px, py, pz + 0.01)
    if (kind !== 'parallel') {
      addBeamCone(group, beamOrigin, dir, length, kind === 'laser' ? 0.0018 : width, endRadius, color, kind === 'laser' ? 0.3 : 0.06)
      addBeamCone(parent, beamOrigin, dir, length, kind === 'laser' ? 0.0032 : width * 2, endRadius * 1.06, color, kind === 'laser' ? 0.07 : 0.015)
    }
  } else if (kind === 'area') {
    const width = Math.max(20, light.width) * S
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.008, width, 0.012),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 }),
    )
    bar.position.set(px, py, pz)
    group.add(bar)
    for (let i = 0; i < 4; i += 1) {
      const pl = new THREE.PointLight(color, intensity * 0.09, 0, 2)
      pl.position.set(px + 0.03, py + (i - 1.5) * (width / 4), pz)
      group.add(pl)
    }
  } else if (kind === 'directional' || kind === 'sun') {
    const dl = new THREE.DirectionalLight(color, (kind === 'sun' ? 2.5 : 1.9) * intensity * 0.42)
    dl.position.set(px + dir.x * 0.65, py + dir.y * 0.65, 0.65)
    dl.target = target
    dl.castShadow = true
    dl.shadow.mapSize.set(quality === 'draft' ? 512 : 1536, quality === 'draft' ? 512 : 1536)
    dl.shadow.camera.left = -0.9
    dl.shadow.camera.right = 0.9
    dl.shadow.camera.top = 0.9
    dl.shadow.camera.bottom = -0.9
    dl.shadow.camera.near = 0.01
    dl.shadow.camera.far = 2.5
    dl.shadow.bias = -0.001
    group.add(dl)
  }

  if (showLabels) {
    const label = makeLabel(light.name, '#ffd79a')
    if (label) {
      label.scale.set(0.11, 0.0206, 1)
      label.position.set(px, py + 0.052, pz + 0.018)
      group.add(label)
    }
  }
  parent.add(group)
}

function radialTexture(color: THREE.Color) {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    grad.addColorStop(0, 'rgba(255,255,255,.95)')
    grad.addColorStop(0.18, 'rgba(255,255,255,.55)')
    grad.addColorStop(0.5, 'rgba(120,190,255,.14)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 128, 128)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  void color
  return texture
}

function buildContent(
  state: ThreeState,
  scene: Scene,
  settings: { quality: string; showLabels: boolean; exposure: number; bloom: number },
  summaryProfiles: Record<string, ScreenProfile>,
) {
  clearGroup(state.content)
  clearGroup(state.fixtures)
  state.groups.clear()
  state.screenMats.clear()

  const compiled: CompiledScene = getCompiledScene(scene)
  for (const object of scene.objects) {
    if (!object.visible) continue
    const co = compiled.objects.find((c) => c.object.id === object.id)
    if (!co) continue
    const group = new THREE.Group()
    group.userData.entity = { type: 'object' as SelectionType, id: object.id }
    addObjectShape(group, object, co)
    state.groups.set(object.id, group)
    state.content.add(group)

    const mat = [...collectMaterials(group)].find((m): m is THREE.MeshStandardMaterial => (m as THREE.MeshStandardMaterial).isMeshStandardMaterial)
    const profile = summaryProfiles[object.id]
    if (mat && object.kind === 'screen') {
      const peak = profile ? Math.min(1, profile.peak) : 0
      mat.emissiveIntensity = 0.02 + Math.min(1, peak) * 0.32
      mat.emissive = new THREE.Color(profile?.samples[Math.floor(profile.samples.length / 2)]?.color ? rgb(profile.samples[Math.floor(profile.samples.length / 2)].color) : '#9fd7ff')
    }

    if (settings.showLabels) {
      const label = makeLabel(object.name)
      if (label) {
        label.position.set(object.position.x, object.position.y + object.height / 2 + 46, 18)
        group.add(label)
      }
    }
  }

  for (const light of scene.lights) {
    addFixture(state.fixtures, light, settings.quality, state.groups, settings.showLabels)
  }

  for (const probe of scene.probes) {
    const group = new THREE.Group()
    group.userData.entity = { type: 'probe' as SelectionType, id: probe.id }
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.005, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#8fbf9c', transparent: true, opacity: 0.9 }),
    )
    marker.position.set(probe.position.x * S, probe.position.y * S, 0.01)
    group.add(marker)
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.009, 0.011, 28),
      new THREE.MeshBasicMaterial({ color: '#8fbf9c', transparent: true, opacity: 0.4, side: THREE.DoubleSide }),
    )
    ring.position.set(probe.position.x * S, probe.position.y * S, 0.008)
    group.add(ring)
    if (settings.showLabels) {
      const label = makeLabel(probe.label, '#8dffc8')
      if (label) {
        label.scale.set(0.065, 0.0122, 1)
        label.position.set(probe.position.x * S, probe.position.y * S + 0.026, 0.018)
        group.add(label)
      }
    }
    state.groups.set(probe.id, group)
    state.fixtures.add(group)
  }
  state.content.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    if ((mesh.material as THREE.Material)?.transparent) return
    mesh.castShadow = true
    mesh.receiveShadow = true
  })
}

function* collectMaterials(root: THREE.Object3D): Generator<THREE.Material> {
  const stack: THREE.Object3D[] = [root]
  while (stack.length) {
    const node = stack.pop()
    if (!node) continue
    if ((node as THREE.Mesh).isMesh) {
      const mat = (node as THREE.Mesh).material
      if (Array.isArray(mat)) yield* mat
      else if (mat) yield mat
    }
    stack.push(...node.children)
  }
}

function buildRays(state: ThreeState, trace: ReturnType<typeof useStore.getState>['trace']) {
  clearGroup(state.rays)
  if (!trace) return
  const positions: number[] = []
  const colors: number[] = []
  const endpoints: number[] = []
  const endpointColors: number[] = []
  const limited = trace.paths.slice(0, 3600)
  for (const path of limited) {
    const color = new THREE.Color(path.color.r, path.color.g, path.color.b)
    const fade = Math.min(1, Math.max(0.15, path.intensity))
    for (let i = 0; i < path.points.length - 1; i += 1) {
      const a = path.points[i]
      const b = path.points[i + 1]
      positions.push(a.x, a.y, 44, b.x, b.y, 44)
      colors.push(color.r * fade, color.g * fade, color.b * fade, color.r * fade, color.g * fade, color.b * fade)
      const a2 = path.points[i + 1]
      void a2
    }
    const last = path.points[path.points.length - 1]
    if (last) {
      endpoints.push(last.x, last.y, 44)
      endpointColors.push(color.r, color.g, color.b)
    }
  }
  if (positions.length) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    const lines = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    state.rays.add(lines)
  }
  if (endpoints.length) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(endpoints, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(endpointColors, 3))
    const points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        vertexColors: true,
        size: 0.007,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    )
    state.rays.add(points)
  }

  const hits: number[] = []
  const hitColors: number[] = []
  for (const hit of trace.screenHits.slice(0, 5000)) {
    hits.push(hit.point.x, hit.point.y, 46)
    hitColors.push(hit.color.r, hit.color.g, hit.color.b)
  }
  if (hits.length) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(hits, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(hitColors, 3))
    const points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        vertexColors: true,
        size: 0.005,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    state.rays.add(points)
  }
}

export function ThreeStudio() {
  const mountRef = useRef<HTMLDivElement>(null)
  const stateRef = useRef<ThreeState | null>(null)
  const scene = useStore((s) => s.scene)
  const settings = useStore((s) => s.settings)
  const trace = useStore((s) => s.trace)
  const summary = useStore((s) => s.summary)
  const selectedType = useStore((s) => s.selectedType)
  const selectedId = useStore((s) => s.selectedId)
  const experimentId = useStore((s) => s.experimentId)
  const select = useStore((s) => s.select)
  const updateObject = useStore((s) => s.updateObject)
  const updateLight = useStore((s) => s.updateLight)

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.setSize(mount.clientWidth, mount.clientHeight)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.domElement.style.touchAction = 'none'
    mount.appendChild(renderer.domElement)

    const three = new THREE.Scene()
    three.background = new THREE.Color('#0b0d0f')
    three.fog = new THREE.FogExp2(0x0b0d0f, 0.16)

    const camera = new THREE.PerspectiveCamera(39, Math.max(0.1, mount.clientWidth / Math.max(1, mount.clientHeight)), 0.01, 30)
    camera.position.set(0.48, 0.42, 0.92)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.set(0, 0.02, 0)
    controls.enableDamping = true
    controls.dampingFactor = 0.075
    controls.minDistance = 0.28
    controls.maxDistance = 2.8
    controls.maxPolarAngle = Math.PI * 0.88
    controls.update()

    const pmrem = new THREE.PMREMGenerator(renderer)
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    three.environment = envTexture
    three.environmentIntensity = 0.5
    pmrem.dispose()

    const hemi = new THREE.HemisphereLight(0xb8c0c8, 0x0b0d0f, 0.85)
    three.add(hemi)
    const rim = new THREE.DirectionalLight(0xe0c9a4, 1.0)
    rim.position.set(-0.8, 0.9, 0.7)
    three.add(rim)

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 2.5),
      new THREE.MeshStandardMaterial({ color: 0x111417, roughness: 0.62, metalness: 0.3 }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.31
    floor.receiveShadow = true
    three.add(floor)

    const grid = new THREE.GridHelper(2.6, 32, 0x3c444b, 0x23282d)
    grid.position.y = -0.308
    ;(grid.material as THREE.Material).transparent = true
    ;(grid.material as THREE.Material).opacity = 0.5
    three.add(grid)

    const backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.6),
      new THREE.MeshStandardMaterial({ color: 0x101316, roughness: 1, metalness: 0, transparent: true, opacity: 0.65 }),
    )
    backdrop.position.set(0, 0.32, -0.55)
    three.add(backdrop)

    const content = new THREE.Group()
    content.scale.setScalar(S)
    three.add(content)
    const rays = new THREE.Group()
    rays.scale.setScalar(S)
    three.add(rays)
    const fixtures = new THREE.Group()
    three.add(fixtures)

    const composer = new EffectComposer(renderer)
    composer.setSize(mount.clientWidth, mount.clientHeight)
    composer.addPass(new RenderPass(three, camera))
    const bloom = new UnrealBloomPass(new THREE.Vector2(mount.clientWidth, mount.clientHeight), 0.55, 0.6, 0.72)
    composer.addPass(bloom)
    composer.addPass(new OutputPass())

    const state: ThreeState = {
      renderer,
      scene: three,
      camera,
      controls,
      composer,
      bloom,
      content,
      rays,
      fixtures,
      groups: new Map(),
      screenMats: new Map(),
      box: null,
      raycaster: new THREE.Raycaster(),
      pointer: new THREE.Vector2(),
      drag: null,
    }
    stateRef.current = state
    frameScene(state, scene)

    const pointerPosition = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect()
      state.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
    }
    const findEntity = (hit: THREE.Intersection): { type: SelectionType; id: string } | null => {
      let node: THREE.Object3D | null = hit.object
      while (node) {
        if (node.userData.entity) return node.userData.entity as { type: SelectionType; id: string }
        node = node.parent
      }
      return null
    }
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
    const intersection = new THREE.Vector3()

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      pointerPosition(event)
      state.raycaster.setFromCamera(state.pointer, camera)
      const hits = state.raycaster.intersectObjects([state.content, state.fixtures], true)
      const hit = hits.find((h) => findEntity(h))
      if (!hit) {
        useStore.getState().clearSelection()
        return
      }
      const entity = findEntity(hit)
      if (!entity) return
      select(entity.type, entity.id)
      if (entity.type === 'probe') return
      const group = state.groups.get(entity.id)
      const item = entity.type === 'object' ? scene.objects.find((o) => o.id === entity.id) : scene.lights.find((l) => l.id === entity.id)
      if (!group || !item) return
      if (entity.type === 'object' && (item as SceneObject).locked) return
      if (!state.raycaster.ray.intersectPlane(plane, intersection)) return
      state.drag = {
        type: entity.type,
        id: entity.id,
        group,
        start: { x: intersection.x * MM, y: intersection.y * MM },
        origin: { x: item.position.x, y: item.position.y },
        position: { x: item.position.x, y: item.position.y },
      }
      controls.enabled = false
      renderer.domElement.setPointerCapture(event.pointerId)
    }

    const onPointerMove = (event: PointerEvent) => {
      pointerPosition(event)
      if (!state.drag) {
        state.raycaster.setFromCamera(state.pointer, camera)
        const hits = state.raycaster.intersectObjects([state.content, state.fixtures], true)
        renderer.domElement.style.cursor = hits.some((h) => findEntity(h)) ? 'grab' : 'default'
        return
      }
      state.raycaster.setFromCamera(state.pointer, camera)
      if (!state.raycaster.ray.intersectPlane(plane, intersection)) return
      const x = state.drag.origin.x + (intersection.x * MM - state.drag.start.x)
      const y = state.drag.origin.y + (intersection.y * MM - state.drag.start.y)
      const step = useStore.getState().settings.snapToGrid ? useStore.getState().settings.gridStep : 1
      state.drag.position = { x: Math.round(x / step) * step, y: Math.round(y / step) * step }
      state.drag.group.position.set(state.drag.position.x - state.drag.origin.x, state.drag.position.y - state.drag.origin.y, 0)
      renderer.domElement.style.cursor = 'grabbing'
    }

    const onPointerUp = (event: PointerEvent) => {
      if (!state.drag) {
        controls.enabled = true
        return
      }
      const drag = state.drag
      state.drag = null
      controls.enabled = true
      renderer.domElement.style.cursor = 'default'
      if (event.pointerId !== undefined && renderer.domElement.hasPointerCapture(event.pointerId)) {
        renderer.domElement.releasePointerCapture(event.pointerId)
      }
      if (drag.type === 'object') updateObject(drag.id, { position: drag.position })
      else if (drag.type === 'light') updateLight(drag.id, { position: drag.position })
    }

    const onScreenshot = () => {
      composer.render()
      renderer.domElement.toBlob((blob) => {
        if (!blob) {
          useStore.getState().toast('Could not capture the 3D view', 'warn')
          return
        }
        const sceneName = useStore
          .getState()
          .scene.name.toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
        const link = document.createElement('a')
        link.href = URL.createObjectURL(blob)
        link.download = `${sceneName || 'lightlab'}-3d.png`
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 1000)
        useStore.getState().toast('3D screenshot exported', 'success')
      }, 'image/png')
    }

    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerup', onPointerUp)
    renderer.domElement.addEventListener('pointercancel', onPointerUp)
    window.addEventListener('lightsim:screenshot', onScreenshot)

    const resize = () => {
      const width = mount.clientWidth
      const height = mount.clientHeight
      if (!width || !height) return
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height)
      composer.setSize(width, height)
      bloom.setSize(width, height)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(mount)

    let lastFps = performance.now()
    let frames = 0
    const startedAt = performance.now()
    renderer.setAnimationLoop(() => {
      controls.update()
      const elapsed = (performance.now() - startedAt) / 1000
      if (state.box) state.box.update()
      state.rays.children.forEach((child, i) => {
        const mat = (child as THREE.LineSegments).material as THREE.LineBasicMaterial | undefined
        if (mat && 'opacity' in mat) mat.opacity = (i % 2 === 0 ? 0.64 : 0.36) + Math.sin(elapsed * 0.8 + i) * 0.02
      })
      composer.render()
      frames += 1
      const now = performance.now()
      if (now - lastFps > 700) {
        useStore.getState().setFps(Math.round((frames * 1000) / (now - lastFps)))
        frames = 0
        lastFps = now
      }
    })

    return () => {
      observer.disconnect()
      renderer.setAnimationLoop(null)
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      renderer.domElement.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('lightsim:screenshot', onScreenshot)
      clearGroup(content)
      clearGroup(rays)
      state.box?.geometry.dispose()
      ;(state.box?.material as THREE.Material | undefined)?.dispose()
      envTexture.dispose()
      composer.dispose()
      controls.dispose()
      renderer.dispose()
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement)
      stateRef.current = null
    }
    // store actions are stable for the lifetime of the app
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const state = stateRef.current
    if (!state) return
    state.renderer.toneMappingExposure = 0.85 + settings.exposure * 0.22
    state.bloom.strength = settings.bloom * 0.9
  }, [settings.exposure, settings.bloom])

  useEffect(() => {
    const state = stateRef.current
    if (!state) return
    buildContent(state, scene, settings, summary?.screenProfiles ?? {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, settings.quality, settings.showLabels, summary?.screenProfiles])

  useEffect(() => {
    const state = stateRef.current
    if (!state) return
    buildRays(state, trace)
  }, [trace])

  useEffect(() => {
    const state = stateRef.current
    if (!state) return
    if (state.box) {
      state.scene.remove(state.box)
      state.box.geometry.dispose()
      ;(state.box.material as THREE.Material).dispose()
      state.box = null
    }
    if (!selectedId || !selectedType) return
    const group = state.groups.get(selectedId)
    if (!group) return
    const box = new THREE.BoxHelper(group, 0xd3a054)
    ;(box.material as THREE.LineBasicMaterial).transparent = true
    ;(box.material as THREE.LineBasicMaterial).opacity = 0.85
    box.renderOrder = 10
    state.box = box
    state.scene.add(box)
  }, [selectedType, selectedId, scene, summary])

  useEffect(() => {
    const state = stateRef.current
    if (!state) return
    frameScene(state, useStore.getState().scene)
  }, [experimentId])

  const fit = () => {
    const state = stateRef.current
    if (!state) return
    frameScene(state, useStore.getState().scene)
  }

  return (
    <div className="three-wrap" ref={mountRef}>
      <div className="three-overlay">
        <div className="three-badge">
          <span className="three-dot" /> 3D STUDIO
        </div>
        <div className="three-hints">
          <span><Orbit size={10} /> orbit</span>
          <span>drag objects</span>
          <span>wheel zoom</span>
        </div>
        <button type="button" className="hud-btn" onClick={fit} title="Reset 3D camera">
          <Maximize2 size={11} />
        </button>
      </div>
      <div className="three-label">
        STEREO VIEW <span>·</span> rays traced in the optical plane <span>·</span> extruded geometry
      </div>
    </div>
  )
}

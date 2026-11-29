<template>
  <div class="entity-graph">
    <!-- Toolbar -->
    <div class="eg-toolbar">
      <t-input
        v-model="searchTerm"
        :placeholder="t('knowledgeBase.entityGraph.searchPlaceholder')"
        clearable
        class="eg-search"
        @enter="handleSearch"
        @clear="handleSearch"
      >
        <template #prefix-icon><t-icon name="search" /></template>
      </t-input>
      <t-button theme="default" :loading="loading" @click="handleSearch">
        {{ t('knowledgeBase.entityGraph.query') }}
      </t-button>
      <div class="eg-spacer" />
      <t-tag v-if="result" theme="default" variant="light">
        {{ t('knowledgeBase.entityGraph.entityCount', { n: entities.length }) }}
      </t-tag>
      <t-tag v-if="result" theme="default" variant="light">
        {{ t('knowledgeBase.entityGraph.relationCount', { n: relations.length }) }}
      </t-tag>
      <t-button theme="default" variant="outline" size="small" @click="resetViewport" :disabled="!entities.length">
        <template #icon><t-icon name="refresh" /></template>
        {{ t('knowledgeBase.entityGraph.resetView') }}
      </t-button>
    </div>

    <!-- Graph canvas -->
    <div class="eg-canvas-wrap">
      <div ref="canvasRef" class="eg-canvas" />

      <!-- Empty / loading states -->
      <div v-if="!entities.length && !loading" class="eg-empty">
        <t-icon name="relation" size="40px" class="eg-empty-icon" />
        <p class="eg-empty-title">{{ t('knowledgeBase.entityGraph.emptyTitle') }}</p>
        <p class="eg-empty-desc">{{ t('knowledgeBase.entityGraph.emptyDesc') }}</p>
      </div>
      <div v-if="loading" class="eg-empty">
        <t-loading size="large" />
        <p class="eg-empty-desc">{{ t('knowledgeBase.entityGraph.loading') }}</p>
      </div>

      <!-- Truncation hint -->
      <div v-if="result?.meta?.truncated" class="eg-truncated">
        <t-icon name="info-circle" />
        {{ t('knowledgeBase.entityGraph.truncated', { reasons: result.meta.truncation_reasons.join(', ') }) }}
      </div>
    </div>

    <!-- Detail drawer -->
    <t-drawer
      v-model:visible="drawerVisible"
      :header="selectedEntity?.name || ''"
      size="420px"
      :footer="false"
    >
      <div v-if="selectedEntity" class="eg-detail">
        <div class="eg-detail-block">
          <h4>{{ t('knowledgeBase.entityGraph.attributes') }}</h4>
          <ul v-if="selectedEntity.attributes?.length" class="eg-attr-list">
            <li v-for="(a, i) in selectedEntity.attributes" :key="i">{{ a }}</li>
          </ul>
          <p v-else class="eg-muted">{{ t('knowledgeBase.entityGraph.noAttributes') }}</p>
        </div>
        <div class="eg-detail-block">
          <h4>{{ t('knowledgeBase.entityGraph.relatedRelations', { n: selectedRelations.length }) }}</h4>
          <div v-for="r in selectedRelations" :key="r.id" class="eg-rel-row">
            <span class="eg-rel-name">{{ nameOf(r.source_id) }}</span>
            <t-tag size="small" theme="primary" variant="light">{{ r.type }}</t-tag>
            <span class="eg-rel-name">{{ nameOf(r.target_id) }}</span>
          </div>
          <p v-if="!selectedRelations.length" class="eg-muted">{{ t('knowledgeBase.entityGraph.noRelations') }}</p>
        </div>
        <div class="eg-detail-block" v-if="selectedChunks.length">
          <h4>{{ t('knowledgeBase.entityGraph.sourceChunks') }}</h4>
          <div v-for="c in selectedChunks" :key="c.id" class="eg-chunk">
            <div class="eg-chunk-title">{{ c.title }}</div>
            <div class="eg-chunk-body">{{ c.content }}</div>
          </div>
        </div>
      </div>
    </t-drawer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { MessagePlugin } from 'tdesign-vue-next'
import { searchEntityGraph, type EntityGraphResult, type EntityGraphEntity, type EntityGraphRelation } from '@/api/knowledge/entityGraph'
import {
  stepGraphLayout, graphNodeRadius, graphPointBounds, initialGraphViewport,
  type ForceNode, type GraphLink, type GraphPoint,
} from '../wiki/wikiGraphLayout'

const props = defineProps<{ knowledgeBaseId: string }>()
const { t } = useI18n()

const searchTerm = ref('')
const loading = ref(false)
const result = ref<EntityGraphResult | null>(null)
const canvasRef = ref<HTMLElement | null>(null)
const drawerVisible = ref(false)
const selectedEntity = ref<EntityGraphEntity | null>(null)

const entities = computed(() => result.value?.entities ?? [])
const relations = computed(() => result.value?.relationships ?? [])

const nameById = computed(() => {
  const m = new Map<string, string>()
  for (const e of entities.value) m.set(e.id, e.name)
  return m
})
const nameOf = (id: string) => nameById.value.get(id) ?? id.slice(0, 8)

const selectedRelations = computed<EntityGraphRelation[]>(() => {
  const id = selectedEntity.value?.id
  if (!id) return []
  return relations.value.filter(r => r.source_id === id || r.target_id === id)
})
const selectedChunks = computed(() => {
  const e = selectedEntity.value
  if (!e || !result.value) return []
  const ids = new Set(e.source_chunk_ids ?? [])
  const sameDoc = (c: { knowledge_id: string }) => c.knowledge_id === e.knowledge_id
  return result.value.source_chunks.filter(c => ids.has(c.id) || sameDoc(c)).slice(0, 5)
})

// ─── Rendering state ───
let svg: SVGSVGElement | null = null
let animFrame = 0
let nodes: ForceNode[] = []
let links: GraphLink[] = []
let viewport = { scale: 1, x: 0, y: 0 }
let dragging: { node: ForceNode; startX: number; startY: number; moved: boolean } | null = null
let panning: { startX: number; startY: number; originX: number; originY: number } | null = null
let nodeEls = new Map<string, SVGGElement>()
let edgeEls: SVGLineElement[] = []
let rootG: SVGGElement | null = null

const NODE_COLORS = ['#0052d9', '#2ba471', '#e37318', '#0594fa', '#d54941', '#8c6ed4']
function colorFor(name: string) {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return NODE_COLORS[h % NODE_COLORS.length]
}

function applyTransform() {
  if (rootG) rootG.setAttribute('transform', `translate(${viewport.x},${viewport.y}) scale(${viewport.scale})`)
}

function nodeRadius(n: ForceNode) {
  return graphNodeRadius(n.linkCount)
}

/** Build nodes/links from the API payload and run the force simulation. */
function buildGraph(data: EntityGraphResult) {
  const entityList = data.entities
  const idSet = new Set(entityList.map(e => e.id))
  const degree = new Map<string, number>()
  for (const r of data.relationships) {
    if (!idSet.has(r.source_id) || !idSet.has(r.target_id)) continue
    degree.set(r.source_id, (degree.get(r.source_id) ?? 0) + 1)
    degree.set(r.target_id, (degree.get(r.target_id) ?? 0) + 1)
  }
  // Seed positions on a circle so the simulation has no stacked nodes.
  const count = Math.max(1, entityList.length)
  const radius = Math.max(140, count * 14)
  nodes = entityList.map((e, i) => {
    const angle = (i / count) * Math.PI * 2
    return {
      slug: e.id, x: Math.cos(angle) * radius, y: Math.sin(angle) * radius,
      vx: 0, vy: 0, linkCount: degree.get(e.id) ?? 0, pinned: false,
    }
  })
  const alive = new Set(nodes.map(n => n.slug))
  links = data.relationships
    .filter(r => alive.has(r.source_id) && alive.has(r.target_id))
    .map(r => ({ source: r.source_id, target: r.target_id }))
}

function render() {
  const host = canvasRef.value
  if (!host) return
  host.innerHTML = ''
  nodeEls = new Map()
  edgeEls = []
  if (!nodes.length) { svg = null; rootG = null; return }

  const width = host.clientWidth || 900
  const height = host.clientHeight || 560

  svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.style.width = '100%'
  svg.style.height = '100%'
  svg.style.cursor = 'grab'
  svg.style.userSelect = 'none'
  host.appendChild(svg)

  rootG = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  svg.appendChild(rootG)

  const edgeLayer = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  const nodeLayer = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  rootG.appendChild(edgeLayer)
  rootG.appendChild(nodeLayer)

  for (const l of links) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
    line.setAttribute('stroke', '#aeb5c0')
    line.setAttribute('stroke-width', '1')
    line.setAttribute('stroke-opacity', '0.5')
    edgeLayer.appendChild(line)
    edgeEls.push(line)
  }

  const byId = new Map(entities.value.map(e => [e.id, e]))
  for (const n of nodes) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    g.style.cursor = 'pointer'
    const r = nodeRadius(n)
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    circle.setAttribute('r', String(r))
    circle.setAttribute('fill', colorFor(byId.get(n.slug)?.name ?? ''))
    circle.setAttribute('fill-opacity', '0.85')
    circle.setAttribute('stroke', '#fff')
    circle.setAttribute('stroke-width', '1.5')
    g.appendChild(circle)

    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    const name = byId.get(n.slug)?.name ?? ''
    label.textContent = name.length > 14 ? name.slice(0, 13) + '…' : name
    label.setAttribute('font-size', '11')
    label.setAttribute('fill', '#1f2329')
    label.setAttribute('text-anchor', 'middle')
    label.setAttribute('dy', String(r + 13))
    label.style.pointerEvents = 'none'
    g.appendChild(label)

    g.addEventListener('click', () => openEntity(n.slug))
    g.addEventListener('mousedown', (ev: MouseEvent) => {
      ev.stopPropagation()
      dragging = { node: n, startX: ev.clientX, startY: ev.clientY, moved: false }
    })
    nodeLayer.appendChild(g)
    nodeEls.set(n.slug, g)
  }

  // Fit the seeded layout into view.
  fitView(width, height)
  // Run a short synchronous settle so the first paint is already readable.
  for (let i = 0; i < 120; i++) stepGraphLayout(nodes, links, new Map(), 1 - i / 140)
  drawPositions()
  applyTransform()

  // Then let it cool down over a few frames.
  let alpha = 0.35
  const tick = () => {
    if (alpha <= 0.01) { animFrame = 0; return }
    stepGraphLayout(nodes, links, new Map(), alpha)
    drawPositions()
    alpha *= 0.92
    animFrame = requestAnimationFrame(tick)
  }
  animFrame = requestAnimationFrame(tick)
}

function drawPositions() {
  for (const n of nodes) {
    const g = nodeEls.get(n.slug)
    if (g) g.setAttribute('transform', `translate(${n.x},${n.y})`)
  }
  const byId = new Map(nodes.map(n => [n.slug, n]))
  links.forEach((l, i) => {
    const s = byId.get(l.source), tg = byId.get(l.target)
    const line = edgeEls[i]
    if (!s || !tg || !line) return
    line.setAttribute('x1', String(s.x)); line.setAttribute('y1', String(s.y))
    line.setAttribute('x2', String(tg.x)); line.setAttribute('y2', String(tg.y))
  })
}

function fitView(width: number, height: number) {
  if (!nodes.length) return
  const pts = nodes.map(n => ({ x: n.x, y: n.y }))
  const bounds = graphPointBounds(pts)
  const vp = initialGraphViewport(pts, width, height)
  viewport = { scale: vp.scale, x: vp.x, y: vp.y }
  void bounds
}

function resetViewport() {
  const host = canvasRef.value
  if (!host) return
  fitView(host.clientWidth || 900, host.clientHeight || 560)
  applyTransform()
}

// ─── Pan / zoom / drag ───
function onWheel(ev: WheelEvent) {
  ev.preventDefault()
  const factor = ev.deltaY < 0 ? 1.12 : 1 / 1.12
  const next = Math.min(3, Math.max(0.15, viewport.scale * factor))
  const rect = (ev.currentTarget as SVGElement).getBoundingClientRect()
  const mx = ev.clientX - rect.left
  const my = ev.clientY - rect.top
  viewport.x = mx - (mx - viewport.x) * (next / viewport.scale)
  viewport.y = my - (my - viewport.y) * (next / viewport.scale)
  viewport.scale = next
  applyTransform()
}

function onMouseDown(ev: MouseEvent) {
  panning = { startX: ev.clientX, startY: ev.clientY, originX: viewport.x, originY: viewport.y }
}

function onMouseMove(ev: MouseEvent) {
  if (dragging) {
    const dx = (ev.clientX - dragging.startX) / viewport.scale
    const dy = (ev.clientY - dragging.startY) / viewport.scale
    if (Math.abs(dx) + Math.abs(dy) > 2) dragging.moved = true
    dragging.node.x += dx
    dragging.node.y += dy
    dragging.startX = ev.clientX
    dragging.startY = ev.clientY
    drawPositions()
    return
  }
  if (panning) {
    viewport.x = panning.originX + (ev.clientX - panning.startX)
    viewport.y = panning.originY + (ev.clientY - panning.startY)
    applyTransform()
  }
}

function onMouseUp() {
  if (dragging) {
    // A tiny drag is a click; keep the node pinned only on a real drag.
    if (dragging.moved) dragging.node.pinned = true
    dragging = null
  }
  panning = null
}

function bindPointer() {
  const el = svg
  if (!el) return
  el.addEventListener('wheel', onWheel, { passive: false })
  el.addEventListener('mousedown', onMouseDown)
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('mouseup', onMouseUp)
}
function unbindPointer() {
  const el = svg
  if (el) {
    el.removeEventListener('wheel', onWheel)
    el.removeEventListener('mousedown', onMouseDown)
  }
  window.removeEventListener('mousemove', onMouseMove)
  window.removeEventListener('mouseup', onMouseUp)
}

function openEntity(id: string) {
  const e = entities.value.find(x => x.id === id)
  if (!e) return
  selectedEntity.value = e
  drawerVisible.value = true
}

async function handleSearch() {
  const term = searchTerm.value.trim()
  if (!term) {
    MessagePlugin.warning(t('knowledgeBase.entityGraph.needQuery'))
    return
  }
  loading.value = true
  try {
    const data = await searchEntityGraph(props.knowledgeBaseId, term)
    result.value = data
    buildGraph(data)
    await nextTick()
    unbindPointer()
    render()
    bindPointer()
    if (!data.entities.length) {
      MessagePlugin.info(t('knowledgeBase.entityGraph.noMatch', { term }))
    }
  } catch (err: any) {
    console.error('entity graph search failed', err)
    MessagePlugin.error(t('knowledgeBase.entityGraph.queryFailed'))
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  // Load a broad default term so the view is not empty on first open.
  searchTerm.value = t('knowledgeBase.entityGraph.defaultQuery')
  handleSearch()
})

onBeforeUnmount(() => {
  if (animFrame) cancelAnimationFrame(animFrame)
  unbindPointer()
})

watch(() => props.knowledgeBaseId, () => {
  result.value = null
  nodes = []
  links = []
  if (searchTerm.value) handleSearch()
})
</script>

<style lang="less" scoped>
.entity-graph {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  height: 100%;
  min-height: 0;
  padding: 16px 24px;
  gap: 12px;
}
.eg-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.eg-search { width: 260px; }
.eg-spacer { flex: 1; }
.eg-canvas-wrap {
  position: relative;
  flex: 1;
  min-height: 380px;
  border: 1px solid var(--td-component-stroke);
  border-radius: var(--app-radius-md);
  background: var(--td-bg-color-container);
  overflow: hidden;
}
.eg-canvas { width: 100%; height: 100%; }
.eg-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  pointer-events: none;
  text-align: center;
}
.eg-empty-icon { color: var(--td-text-color-placeholder); }
.eg-empty-title { font-size: var(--app-text-lg); font-weight: 500; margin: 0; }
.eg-empty-desc {
  font-size: var(--app-text-md);
  color: var(--td-text-color-secondary);
  margin: 0;
  max-width: 460px;
  line-height: 1.6;
}
.eg-truncated {
  position: absolute;
  left: 12px;
  bottom: 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  font-size: var(--app-text-sm);
  color: var(--td-text-color-secondary);
  background: var(--td-bg-color-secondarycontainer);
  border-radius: var(--app-radius-md);
}
.eg-detail { display: flex; flex-direction: column; gap: 20px; }
.eg-detail-block h4 {
  margin: 0 0 10px;
  font-size: var(--app-text-md);
  font-weight: 600;
  color: var(--td-text-color-primary);
}
.eg-attr-list { margin: 0; padding-left: 18px; }
.eg-attr-list li {
  font-size: var(--app-text-md);
  line-height: 1.7;
  color: var(--td-text-color-secondary);
}
.eg-rel-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  font-size: var(--app-text-md);
  flex-wrap: wrap;
}
.eg-rel-name { color: var(--td-text-color-primary); }
.eg-chunk {
  padding: 10px;
  margin-bottom: 8px;
  background: var(--td-bg-color-secondarycontainer);
  border-radius: var(--app-radius-md);
}
.eg-chunk-title {
  font-size: var(--app-text-sm);
  font-weight: 600;
  margin-bottom: 6px;
}
.eg-chunk-body {
  font-size: var(--app-text-sm);
  color: var(--td-text-color-secondary);
  line-height: 1.6;
  white-space: pre-wrap;
  max-height: 140px;
  overflow: auto;
}
.eg-muted {
  font-size: var(--app-text-md);
  color: var(--td-text-color-placeholder);
  margin: 0;
}
</style>

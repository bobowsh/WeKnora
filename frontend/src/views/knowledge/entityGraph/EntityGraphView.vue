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
    </div>

    <!-- Graph canvas + legend overlay (mirrors the wiki graph toolbar) -->
    <div class="eg-canvas-wrap">
      <div ref="canvasRef" class="eg-canvas eg-graph-canvas-host" />

      <!-- Legend overlay: same chrome as the wiki graph -->
      <div v-if="graphReady || (!loading && graphData !== null)" class="eg-legend" :class="{ 'legend-shifted': drawerVisible }">
        <div class="legend-items">
          <div v-for="tag in entityTypeList" :key="tag" class="legend-item clickable"
            :class="{ disabled: entityTypeFilter.has(tag) }" @click="toggleEntityType(tag)">
            <span class="legend-dot" :style="{ background: colorForType(tag) }"></span>
            {{ tag }}
          </div>
        </div>
        <div class="legend-divider"></div>
        <div class="legend-actions">
          <button v-if="unlinkedSlugs.size > 0" type="button" class="legend-action eg-unlinked-toggle"
            :aria-pressed="showUnlinkedNodes" @click="toggleUnlinkedNodes">
            <span class="legend-action-icon"><t-icon :name="showUnlinkedNodes ? 'browse-off' : 'browse'" /></span>
            <span>{{ t(showUnlinkedNodes ? 'knowledgeBase.entityGraph.hideUnlinked' : 'knowledgeBase.entityGraph.showUnlinked', { count: unlinkedSlugs.size }) }}</span>
          </button>
          <div class="legend-action" @click="fitGraphToView">
            <span class="legend-action-icon"><t-icon name="focus" /></span>
            <span>{{ t('knowledgeBase.entityGraph.fitView') }}</span>
          </div>
          <div class="legend-action" @click="toggleArrows">
            <span class="legend-action-icon"><t-icon :name="showArrows ? 'browse-off' : 'browse'" /></span>
            <span>{{ showArrows ? t('knowledgeBase.entityGraph.hideArrows') : t('knowledgeBase.entityGraph.showArrows') }}</span>
          </div>
        </div>
        <div class="eg-detail-control">
          <div class="legend-detail-label">
            <span>{{ t('knowledgeBase.entityGraph.graphDetailLevel') }}</span>
            <span class="legend-detail-value">{{ graphDetailLabel }}</span>
          </div>
          <t-slider v-model="graphDetailLevel" :min="0" :max="GRAPH_DETAIL_MAX" :step="1"
            :marks="graphDetailMarks" :label="graphDetailLabel" />
          <div class="legend-detail-hint">{{ t('knowledgeBase.entityGraph.graphDetailHint') }}</div>
        </div>
        <div class="eg-status-card">
          <div class="status-card-header">
            <t-icon :name="graphStatusCard.icon" />
            <span class="status-card-title">{{ graphStatusCard.title }}</span>
          </div>
          <div class="status-card-primary" :title="graphStatusCard.primary">{{ graphStatusCard.primary }}</div>
          <div v-if="graphStatusCard.secondary" class="status-card-secondary">{{ graphStatusCard.secondary }}</div>
        </div>
        <div class="eg-nav-hint">{{ t('knowledgeBase.entityGraph.navigationHint') }}</div>
      </div>

      <!-- Empty / loading states -->
      <div v-if="!entities.length && !loading && !graphReady" class="eg-empty">
        <t-icon name="relation" size="40px" class="eg-empty-icon" />
        <p class="eg-empty-title">{{ t('knowledgeBase.entityGraph.emptyTitle') }}</p>
        <p class="eg-empty-desc">{{ t('knowledgeBase.entityGraph.emptyDesc') }}</p>
      </div>
      <div v-if="loading && !graphReady" class="eg-empty">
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
      size="480px"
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
            <span class="eg-rel-name eg-rel-link" @click="focusEntity(r.source_id === selectedEntity?.id ? r.target_id : r.source_id)">
              {{ nameOf(r.source_id === selectedEntity?.id ? r.target_id : r.source_id) }}
            </span>
            <t-tag size="small" theme="primary" variant="light">{{ r.type }}</t-tag>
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
import { ref, shallowRef, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { MessagePlugin } from 'tdesign-vue-next'
import { searchEntityGraph, type EntityGraphResult, type EntityGraphEntity, type EntityGraphRelation } from '@/api/knowledge/entityGraph'
import {
  buildGraphLayout, stepGraphLayout, graphNodeRadius, graphClusterOutline,
  graphLandmarkTitle, graphPointBounds, initialGraphViewport,
  graphDetailSlugs, GRAPH_DETAIL_MAX,
  type ForceNode, type GraphLink, type GraphCluster, type LayoutPlacement, type GraphBounds,
} from '../wiki/wikiGraphLayout'

const props = defineProps<{ knowledgeBaseId: string }>()
const { t } = useI18n()

const searchTerm = ref('')
const loading = ref(false)
const result = ref<EntityGraphResult | null>(null)
const canvasRef = ref<HTMLElement | null>(null)
const drawerVisible = ref(false)
const selectedEntity = ref<EntityGraphEntity | null>(null)
const showArrows = ref(true)
const showUnlinkedNodes = ref(true)

// ─── Overview detail level (same slider as wiki graph) ───
// 0 = landmarks only, 1/2 = within spanning-tree depth, MAX = everything.
const graphDetailLevel = ref(GRAPH_DETAIL_MAX)
const graphDetailMarks = computed<Record<number, string>>(() => ({
  0: t('knowledgeBase.entityGraph.graphDetailOverview'),
  1: t('knowledgeBase.entityGraph.graphDetailOneHop'),
  2: t('knowledgeBase.entityGraph.graphDetailTwoHops'),
  [GRAPH_DETAIL_MAX]: t('knowledgeBase.entityGraph.graphDetailAll'),
}))
const graphDetailLabel = computed(() => graphDetailMarks.value[graphDetailLevel.value])
const graphDetailClusters = shallowRef<GraphCluster[]>([])
const graphDetailPlacements = shallowRef(new Map<string, LayoutPlacement>())

const entities = computed(() => result.value?.entities ?? [])
const relations = computed(() => result.value?.relationships ?? [])
const graphData = computed(() => result.value)

// ─── Unlinked-node toggle ───
const unlinkedSlugs = computed(() => {
  const endpoints = new Set(relations.value.flatMap(r => [r.source_id, r.target_id]))
  const degreeById = new Map<string, number>()
  for (const e of entities.value) degreeById.set(e.id, 0)
  for (const r of relations.value) {
    degreeById.set(r.source_id, (degreeById.get(r.source_id) ?? 0) + 1)
    degreeById.set(r.target_id, (degreeById.get(r.target_id) ?? 0) + 1)
  }
  return new Set(entities.value.filter(e => (degreeById.get(e.id) ?? 0) === 0 && !endpoints.has(e.id)).map(e => e.id))
})

function toggleUnlinkedNodes() {
  showUnlinkedNodes.value = !showUnlinkedNodes.value
  if (!showUnlinkedNodes.value && selectedSlug.value && unlinkedSlugs.value.has(selectedSlug.value)) {
    selectedSlug.value = null
    graphHighlightSlug.value = null
    drawerVisible.value = false
    selectedEntity.value = null
  }
  renderGraph()
}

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

const graphStatusCard = computed(() => {
  const r = result.value
  if (!r) return { icon: 'info-circle', title: '', primary: '', secondary: '' }
  return {
    icon: 'info-circle',
    title: t('knowledgeBase.entityGraph.statusOverviewTitle'),
    primary: t('knowledgeBase.entityGraph.statusOverviewPrimary', { returned: r.entities.length, total: r.relationships.length }),
    secondary: r.meta.truncated ? t('knowledgeBase.entityGraph.statusTruncatedHint') : t('knowledgeBase.entityGraph.statusQueryHint', { term: r.query }),
  }
})

function focusEntity(id: string) {
  const node = graphNodes.find(n => n.slug === id)
  if (node) {
    selectedSlug.value = id
    applyHighlight(id)
    if (graphPanZoomRef) {
      const container = canvasRef.value
      if (container) {
        graphPanZoomRef.flyTo(
          container.clientWidth / 2 - node.x * graphPanZoomRef.getScale() - 240,
          container.clientHeight / 2 - node.y * graphPanZoomRef.getScale()
        )
      }
    }
    drawerVisible.value = true
    selectedEntity.value = entities.value.find(x => x.id === id) ?? null
  }
}

// ─── Graph Rendering (ported from WikiBrowser.vue's pipeline) ───
interface GNode {
  x: number; y: number; vx: number; vy: number
  slug: string; title: string; type: string
  linkCount: number; pinned: boolean
  familiar: boolean
  labelWidth: number
}

let graphNodes: GNode[] = []
let graphEdges: GraphLink[] = []
let graphLayout: { placements: Map<string, LayoutPlacement>; clusters: GraphCluster[]; sections: any[] } | null = null
let graphLayoutBounds: GraphBounds | null = null
let graphClusterEls: { group: SVGGElement; cluster: GraphCluster; anchorSlug: string; labelWidth: number; priority: number }[] = []
let graphContourEls: { path: SVGPathElement; cluster: GraphCluster; scale?: number; positions?: number[] }[] = []
let graphSectionEls: { text: SVGTextElement; top: number }[] = []
let graphImportantSlugs = new Set<string>()
let graphFocusedSlugs = new Set<string>()
let graphHoverSuppressedUntil = 0
let graphSvg: SVGSVGElement | null = null
let graphRootG: SVGGElement | null = null
let graphAnimFrame = 0
let refreshGraphLabels = () => {}
let graphEdgeMarkersVisible = true
let disposeGraphPanZoom = () => {}
let graphHoverLeaveTimer: ReturnType<typeof setTimeout> | null = null
let graphPanZoomRef: {
  setScale: (s: number) => void
  setTranslate: (x: number, y: number) => void
  apply: () => void
  flyTo: (x: number, y: number, s?: number, duration?: number) => void
  getScale: () => number
  getTranslate: () => { x: number; y: number }
} | null = null
let graphNodeElsRef: { g: SVGGElement; circle: SVGCircleElement; text: SVGTextElement; activeRing: SVGCircleElement; node: GNode }[] = []
let graphEdgeElsRef: { line: SVGLineElement; source: string; target: string; bidir: boolean }[] = []
let graphAdjacencyRef = new Map<string, Set<string>>()
const graphReady = ref(false)
const graphLoading = ref(false)
const selectedSlug = ref<string | null>(null)
const graphHighlightSlug = ref<string | null>(null)
const graphGroups = ref<{ key: string; name: string; count: number }[]>([])
let graphGroupFocusers = new Map<string, () => void>()
const graphFocusGroup = ref<{ key: string; name: string } | null>(null)
let graphFocusReturnViewport: { scale: number; x: number; y: number } | null = null

// Color map for relation types (same palette as the wiki type colors).
const nodeColorMap: Record<string, string> = {
  summary: '#0052d9', entity: '#2ba471', concept: '#e37318',
  synthesis: '#0594fa', comparison: '#d54941', index: '#8c8c8c',
}
const graphEdgeColor = '#aeb5c0'
const graphEdgeWidth = '0.8'
const graphEdgeOpacity = '0.42'

// Entity type = first attribute (the extraction tag, e.g. 产品型号 / 失效现象).
// Colors follow the wiki type palette style: one hue per tag.
const entityTypePalette = ['#0052d9', '#2ba471', '#e37318', '#0594fa', '#d54941', '#8c6ed4', '#0aa574', '#ed7b50', '#4f5ed7', '#c27fd0']
const entityTypeColor = new Map<string, string>()
function typeOf(e: EntityGraphEntity | undefined): string {
  return e?.attributes?.[0] ?? '未分类'
}
function colorForType(tag: string): string {
  let c = entityTypeColor.get(tag)
  if (!c) {
    c = entityTypePalette[entityTypeColor.size % entityTypePalette.length]
    entityTypeColor.set(tag, c)
  }
  return c
}
// Ordered unique tag list for the legend, over the currently loaded entities.
const entityTypeList = computed<string[]>(() => {
  const set = new Set<string>()
  for (const e of entities.value) set.add(typeOf(e))
  return [...set]
})
const entityTypeFilter = ref<Set<string>>(new Set())

function toggleEntityType(tag: string) {
  const next = new Set(entityTypeFilter.value)
  if (next.has(tag)) next.delete(tag)
  else next.add(tag)
  entityTypeFilter.value = next
  graphHighlightSlug.value = null
  renderGraph()
}

function colorFor(name: string) {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  const palette = ['#0052d9', '#2ba471', '#e37318', '#0594fa', '#d54941', '#8c6ed4', '#0aa574', '#ed7b50']
  return palette[h % palette.length]
}

function renderGraph(opts: RenderGraphOpts = {}) {
  const container = canvasRef.value
  const data = graphData.value
  if (!container) return
  if (graphAnimFrame) { cancelAnimationFrame(graphAnimFrame); graphAnimFrame = 0 }
  if (graphHoverLeaveTimer) { clearTimeout(graphHoverLeaveTimer); graphHoverLeaveTimer = null }
  const previousViewport = opts.preserveLayout && graphPanZoomRef
    ? { scale: graphPanZoomRef.getScale(), ...graphPanZoomRef.getTranslate() } : undefined
  disposeGraphPanZoom()
  refreshGraphLabels = () => {}
  graphPanZoomRef = null
  graphSvg = null
  graphRootG = null
  graphLayoutBounds = null
  graphClusterEls = []
  graphContourEls = []
  graphSectionEls = []
  graphFocusedSlugs.clear()
  graphFocusGroup.value = null
  graphFocusReturnViewport = null
  graphHighlightSlug.value = null
  graphGroups.value = []
  graphGroupFocusers = new Map()
  graphReady.value = false
  if (!data || !entities.value.length) {
    container.innerHTML = ''
    graphNodes = []
    graphNodeElsRef = []
    graphEdgeElsRef = []
    graphAdjacencyRef = new Map()
    return
  }

  // Client-side entity-type filter + unlinked-node toggle.
  const typeFilteredRelations = entityTypeFilter.value.size > 0
    ? relations.value.filter(r => {
        const st = typeOf(entities.value.find(e => e.id === r.source_id))
        const tt = typeOf(entities.value.find(e => e.id === r.target_id))
        return !entityTypeFilter.value.has(st) && !entityTypeFilter.value.has(tt)
      })
    : relations.value
  const showUnlinked = showUnlinkedNodes.value
  const keptIds = new Set<string>()
  for (const r of typeFilteredRelations) { keptIds.add(r.source_id); keptIds.add(r.target_id) }
  const visibleEntities = entities.value.filter(e => keptIds.has(e.id) || (showUnlinked && unlinkedSlugs.value.has(e.id)))
  const visibleRelations = typeFilteredRelations.filter(r => keptIds.has(r.source_id) && keptIds.has(r.target_id))

  const width = container.clientWidth || 800
  const height = container.clientHeight || 600

  const priorCoords = new Map<string, { x: number; y: number; pinned: boolean }>()
  if (opts.preserveLayout) {
    for (const n of graphNodes) priorCoords.set(n.slug, { x: n.x, y: n.y, pinned: n.pinned })
  }

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.style.width = '100%'
  svg.style.height = '100%'
  svg.style.cursor = 'grab'
  svg.style.userSelect = 'none'
  container.innerHTML = ''
  container.appendChild(svg)
  graphSvg = svg

  const rootG = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  rootG.setAttribute('class', 'graph-root')
  svg.appendChild(rootG)
  graphRootG = rootG

  const edgeG = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  edgeG.setAttribute('pointer-events', 'none')
  rootG.appendChild(edgeG)
  const nodeG = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  rootG.appendChild(nodeG)

  // Degree per node over the *visible* edges; use it as link_count for the layout.
  const degree = new Map<string, number>()
  for (const r of visibleRelations) {
    degree.set(r.source_id, (degree.get(r.source_id) ?? 0) + 1)
    degree.set(r.target_id, (degree.get(r.target_id) ?? 0) + 1)
  }
  const layoutInput = visibleEntities.map(e => ({
    slug: e.id, link_count: degree.get(e.id) ?? 0, title: e.name,
  }))
  const layoutEdges = visibleRelations.map(r => ({ source: r.source_id, target: r.target_id }))
  const layout = buildGraphLayout(layoutInput, layoutEdges, width, height, opts.preserveLayout ? priorCoords : undefined)
  graphLayout = layout
  // Overview detail slider: draw only the level's slugs, same as wiki graph.
  graphDetailClusters.value = layout.clusters
  graphDetailPlacements.value = layout.placements
  const visibleSlugs = graphDetailSlugs(layout.clusters, layout.placements, graphDetailLevel.value)
  const renderInput = layoutInput.filter(e => visibleSlugs.has(e.slug))
  const renderEdges = layoutEdges.filter(e => visibleSlugs.has(e.source) && visibleSlugs.has(e.target))
  graphNodes = renderInput.map(e => {
    const p = layout.placements.get(e.slug)!
    const prior = priorCoords.get(e.slug)
    const node: GNode = {
      x: prior?.x ?? p.x, y: prior?.y ?? p.y, vx: 0, vy: 0,
      slug: e.slug, title: e.title, type: '',
      linkCount: e.link_count, pinned: prior?.pinned ?? !!p.stationary,
      familiar: false,
      labelWidth: Math.min(e.title.length, 15) * 11,
    }
    return node
  })
  graphEdges = renderEdges

  // Adjacency for highlight.
  const adjacency = new Map<string, Set<string>>()
  for (const edge of layoutEdges) {
    if (!adjacency.has(edge.source)) adjacency.set(edge.source, new Set())
    if (!adjacency.has(edge.target)) adjacency.set(edge.target, new Set())
    adjacency.get(edge.source)!.add(edge.target)
    adjacency.get(edge.target)!.add(edge.source)
  }
  graphAdjacencyRef = adjacency

  const regions = layout.sections
  if (regions.length) graphLayoutBounds = {
    left: Math.min(...regions.map((r: any) => r.left)), top: Math.min(...regions.map((r: any) => r.top)),
    right: Math.max(...regions.map((r: any) => r.right)), bottom: Math.max(...regions.map((r: any) => r.bottom)),
  }
  graphImportantSlugs = new Set([...graphNodes]
    .sort((a, b) => b.linkCount - a.linkCount)
    .slice(0, Math.max(1, Math.min(12, Math.ceil(graphNodes.length / 30))))
    .map(n => n.slug))

  // Cluster outlines + landmark captions.
  for (const cluster of layout.clusters) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.classList.add('graph-cluster-outline')
    path.setAttribute('fill', 'var(--td-bg-color-secondarycontainer)')
    path.setAttribute('data-cluster', cluster.representative)
    path.setAttribute('stroke', 'var(--td-component-border)')
    path.setAttribute('stroke-width', '1')
    path.setAttribute('vector-effect', 'non-scaling-stroke')
    path.setAttribute('pointer-events', 'visiblePainted')
    rootG.insertBefore(path, edgeG)
    graphContourEls.push({ path, cluster })
  }
  const clusterBySlug = new Map(layout.clusters.flatMap(c => c.slugs.map(slug => [slug, c.representative] as const)))
  let hoveredCluster: string | null = null
  const highlightCluster = (cluster: string | null) => {
    if (cluster === hoveredCluster) return
    hoveredCluster = cluster
    for (const { path, cluster: group } of graphContourEls) path.classList.toggle('is-hovered', group.representative === cluster)
  }
  // Delegation keeps the region highlighted while moving between its
  // background, nodes and labels. The background still accepts canvas pan.
  svg.addEventListener('mousemove', e => {
    const target = e.target as Element
    const slug = target.closest('[data-graph-node]')?.getAttribute('data-graph-node')
      ?? target.closest('[data-representative]')?.getAttribute('data-representative')
    highlightCluster(slug ? clusterBySlug.get(slug) ?? null
      : target.closest('[data-cluster]')?.getAttribute('data-cluster') ?? null)
  })
  svg.addEventListener('mouseleave', () => highlightCluster(null))

  const entityById = new Map(entities.value.map(e => [e.id, e]))
  for (const cluster of layout.clusters) {
    if (cluster.slugs.length < 5) continue
    const focus = () => {
      if (!graphPanZoomRef) return
      if (graphFocusGroup.value?.key === cluster.representative) { exitGraphFocus(); return }
      if (!graphFocusGroup.value) graphFocusReturnViewport = { scale: graphPanZoomRef.getScale(), ...graphPanZoomRef.getTranslate() }
      graphFocusGroup.value = { key: cluster.representative,
        name: graphLandmarkTitle(entityById.get(cluster.anchors[0]!)?.name ?? '') }
      graphFocusedSlugs = new Set(cluster.slugs)
      selectedSlug.value = null
      graphHighlightSlug.value = null
      drawerVisible.value = false
      selectedEntity.value = null
      graphHoverSuppressedUntil = performance.now() + 500
      clearHighlight()
      const availableWidth = Math.max(160, width - Math.min(240, width * 0.25))
      const members = new Set(cluster.slugs)
      const bounds = graphPointBounds(graphNodes.filter(n => members.has(n.slug)))
      const scale = Math.min(1.75, Math.max(0.4, Math.min(
        (availableWidth - 160) / Math.max(100, bounds.right - bounds.left),
        (height - 180) / Math.max(100, bounds.bottom - bounds.top))))
      graphPanZoomRef.flyTo(availableWidth / 2 - (bounds.left + bounds.right) / 2 * scale,
        height / 2 - (bounds.top + bounds.bottom) / 2 * scale, scale)
    }
    const addCaption = (anchorSlug: string, rank: number) => {
      const anchorEntity = entityById.get(anchorSlug)
      if (!anchorEntity) return
      const label = graphLandmarkTitle(anchorEntity.name)
      const caption = document.createElementNS('http://www.w3.org/2000/svg', 'g')
      caption.classList.add('graph-cluster-caption')
      caption.setAttribute('data-representative', anchorSlug)
      caption.setAttribute('role', 'button')
      caption.setAttribute('tabindex', '0')
      caption.setAttribute('aria-label', `${label} · ${t('knowledgeBase.entityGraph.focusGroup')}`)
      const title = document.createElementNS('http://www.w3.org/2000/svg', 'text')
      title.textContent = label.length > 20 ? label.slice(0, 20) + '…' : label
      title.setAttribute('text-anchor', 'middle')
      title.setAttribute('font-size', '13')
      title.setAttribute('font-weight', '600')
      title.setAttribute('fill', 'var(--td-text-color-primary)')
      // Pill shown while another group is focused, so names read as targets.
      const pill = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
      pill.classList.add('graph-caption-pill')
      caption.append(pill, title)
      rootG.appendChild(caption)
      const textWidth = title.getComputedTextLength() || title.textContent.length * 13
      pill.setAttribute('x', String(-textWidth / 2 - 12))
      pill.setAttribute('y', '-17')
      pill.setAttribute('width', String(textWidth + 24))
      pill.setAttribute('height', '24')
      pill.setAttribute('rx', '12')
      graphClusterEls.push({ group: caption, cluster, anchorSlug,
        labelWidth: textWidth + 24,
        priority: 100000 + cluster.slugs.length - rank })
      caption.addEventListener('click', e => { e.stopPropagation(); focus() })
      caption.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); focus() }
      })
    }
    cluster.anchors.forEach((slug, rank) => addCaption(slug, rank))
    graphGroupFocusers.set(cluster.representative, focus)
    graphGroups.value.push({ key: cluster.representative, count: cluster.slugs.length,
      name: graphLandmarkTitle(entityById.get(cluster.anchors[0]!)?.name ?? '') })
  }

  // Section captions.
  for (const section of regions) {
    const caption = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    caption.setAttribute('x', String((section as any).left + 16))
    caption.setAttribute('y', String((section as any).top + 20))
    caption.setAttribute('font-size', '13')
    caption.setAttribute('fill', 'var(--td-text-color-secondary)')
    caption.setAttribute('pointer-events', 'none')
    caption.textContent = t((section as any).kind === 'unlinked'
      ? 'knowledgeBase.entityGraph.unlinkedSection'
      : 'knowledgeBase.entityGraph.offscreenSection', { count: (section as any).count })
    rootG.insertBefore(caption, edgeG)
    graphSectionEls.push({ text: caption, top: (section as any).top })
  }

  const nodeMap = new Map<string, GNode>()
  const nodeRadius = (n: GNode) => graphNodeRadius(n.linkCount)

  // Arrow markers + shadow defs.
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs')
  const mkMarker = (id: string, pathD: string, color: string, refX: string) => {
    const m = document.createElementNS('http://www.w3.org/2000/svg', 'marker')
    m.setAttribute('id', id)
    m.setAttribute('viewBox', '0 0 10 6')
    m.setAttribute('refX', refX)
    m.setAttribute('refY', '3')
    m.setAttribute('markerWidth', '8')
    m.setAttribute('markerHeight', '6')
    m.setAttribute('orient', 'auto')
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    p.setAttribute('d', pathD)
    p.setAttribute('fill', color)
    m.appendChild(p)
    defs.appendChild(m)
  }
  mkMarker('arrow-end', 'M0,0 L10,3 L0,6 L2,3 Z', graphEdgeColor, '10')
  mkMarker('arrow-start', 'M10,0 L0,3 L10,6 L8,3 Z', graphEdgeColor, '0')
  mkMarker('arrow-end-hl', 'M0,0 L10,3 L0,6 L2,3 Z', '#0052d9', '10')
  mkMarker('arrow-start-hl', 'M10,0 L0,3 L10,6 L8,3 Z', '#0052d9', '0')
  const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter')
  filter.setAttribute('id', 'node-shadow')
  filter.innerHTML = '<feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#000" flood-opacity="0.15"/>'
  defs.appendChild(filter)
  svg.appendChild(defs)

  // Edges with bidirectional dedup.
  const edgePairSet = new Set(layoutEdges.map(e => `${e.source}→${e.target}`))
  const processedPairs = new Set<string>()
  for (const edge of layoutEdges) {
    const pairKey = [edge.source, edge.target].sort().join('↔')
    if (processedPairs.has(pairKey)) continue
    processedPairs.add(pairKey)
    const bidir = edgePairSet.has(`${edge.target}→${edge.source}`)
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
    line.setAttribute('stroke', graphEdgeColor)
    line.setAttribute('stroke-width', graphEdgeWidth)
    line.setAttribute('stroke-opacity', graphEdgeOpacity)
    line.setAttribute('stroke-linecap', 'round')
    if (showArrows.value) line.setAttribute('marker-end', 'url(#arrow-end)')
    line.style.transition = 'stroke 0.2s, stroke-width 0.2s, stroke-opacity 0.2s'
    if (bidir && showArrows.value) line.setAttribute('marker-start', 'url(#arrow-start)')
    edgeG.appendChild(line)
    graphEdgeElsRef.push({ line, source: edge.source, target: edge.target, bidir })
  }

  // Nodes.
  const nodeColorById = new Map<string, string>()
  for (const e of entities.value) nodeColorById.set(e.id, colorForType(typeOf(e)))
  for (const n of graphNodes) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    g.style.cursor = 'pointer'
    g.setAttribute('data-graph-node', n.slug)
    const r = nodeRadius(n)
    const color = nodeColorById.get(n.slug) || '#8c8c8c'

    const activeRing = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    activeRing.setAttribute('r', String(r + 5))
    activeRing.setAttribute('fill', 'none')
    activeRing.setAttribute('stroke', color)
    activeRing.setAttribute('stroke-width', '2')
    activeRing.style.opacity = '0'
    activeRing.style.transition = 'opacity 0.2s'
    activeRing.classList.add('node-active-ring')
    g.appendChild(activeRing)

    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    circle.setAttribute('r', String(r))
    circle.setAttribute('fill', color)
    circle.setAttribute('stroke', '#fff')
    circle.setAttribute('stroke-width', '1.5')
    circle.classList.add('node-circle')
    circle.style.transition = 'r 0.2s, stroke-width 0.2s, opacity 0.2s'
    g.appendChild(circle)

    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    text.setAttribute('text-anchor', 'middle')
    text.setAttribute('dy', String(r + 14))
    text.setAttribute('font-size', '11')
    text.setAttribute('fill', 'var(--td-text-color-secondary)')
    text.setAttribute('pointer-events', 'none')
    text.style.textShadow = '0 1px 3px var(--td-bg-color-container), 0 -1px 3px var(--td-bg-color-container), 1px 0 3px var(--td-bg-color-container), -1px 0 3px var(--td-bg-color-container)'
    text.textContent = n.title.length > 14 ? n.title.substring(0, 14) + '…' : n.title
    g.appendChild(text)

    // Hover highlight with debounce (same as wiki).
    g.addEventListener('mouseenter', () => {
      if (performance.now() < graphHoverSuppressedUntil) return
      if (graphHoverLeaveTimer) { clearTimeout(graphHoverLeaveTimer); graphHoverLeaveTimer = null }
      if (!selectedSlug.value) {
        if (graphHighlightSlug.value === n.slug) return
        graphHighlightSlug.value = n.slug
        applyHighlight(n.slug)
      } else if (selectedSlug.value !== n.slug) {
        if (graphHighlightSlug.value === n.slug) return
        graphHighlightSlug.value = n.slug
        applyHighlight(selectedSlug.value, n.slug)
      }
    })
    g.addEventListener('mouseleave', () => {
      if (graphHoverLeaveTimer) clearTimeout(graphHoverLeaveTimer)
      graphHoverLeaveTimer = setTimeout(() => {
        graphHoverLeaveTimer = null
        if (!selectedSlug.value) {
          graphHighlightSlug.value = null
          clearHighlight()
        } else {
          graphHighlightSlug.value = null
          applyHighlight(selectedSlug.value)
        }
      }, 60)
    })

    g.addEventListener('click', (e) => {
      e.stopPropagation()
      selectedSlug.value = n.slug
      applyHighlight(n.slug)
      if (graphPanZoomRef) {
        const c = canvasRef.value
        if (c) graphPanZoomRef.flyTo(c.clientWidth / 2 - n.x * graphPanZoomRef.getScale() - 240,
          c.clientHeight / 2 - n.y * graphPanZoomRef.getScale())
      }
      openEntity(n.slug)
    })
    setupDrag(g, n, nodeMap, graphEdgeElsRef, graphNodeElsRef, nodeRadius)
    nodeG.appendChild(g)
    graphNodeElsRef.push({ g, circle, text, activeRing, node: n })
    nodeMap.set(n.slug, n)
  }

  for (const { text, node } of graphNodeElsRef) node.labelWidth = text.getComputedTextLength() || node.labelWidth
  for (const { text } of graphNodeElsRef) text.style.display = 'none'

  // Pan & zoom on SVG background.
  const initialFocus = layout.clusters[0] ?? graphNodes[0]
  const availableWidth = Math.max(160, width - (drawerVisible.value ? 480 : Math.min(240, width * 0.25)))
  setupPanZoom(svg, rootG, previousViewport ?? initialGraphViewport(graphNodes, availableWidth, height, initialFocus))

  // Force simulation cool-down.
  const retained = new Set(opts.preserveLayout ? priorCoords.keys() : [])
  let alpha = 1.0
  let frame = 0
  function tick() {
    alpha *= 0.985
    if (alpha < 0.02) { refreshGraphLabels(); graphAnimFrame = 0; return }
    stepGraphLayout(graphNodes, layoutEdges, layout.placements, alpha, retained)
    for (const { g, node } of graphNodeElsRef) g.setAttribute('transform', `translate(${node.x},${node.y})`)
    for (const e of graphEdgeElsRef) {
      const s = nodeMap.get(e.source), tg = nodeMap.get(e.target)
      if (s && tg) setEdgePositions(e.line, s, tg, nodeRadius)
    }
    if (++frame % 6 === 0) refreshGraphLabels()
    graphAnimFrame = requestAnimationFrame(tick)
  }
  for (const { g, node } of graphNodeElsRef) g.setAttribute('transform', `translate(${node.x},${node.y})`)
  for (const e of graphEdgeElsRef) {
    const s = nodeMap.get(e.source), tg = nodeMap.get(e.target)
    if (s && tg) setEdgePositions(e.line, s, tg, nodeRadius)
  }
  if (graphNodes.length) graphAnimFrame = requestAnimationFrame(tick)
  graphReady.value = true
  if (selectedSlug.value && nodeMap.has(selectedSlug.value)) applyHighlight(selectedSlug.value)
  refreshGraphLabels()
  // First render of a fresh query fits the whole graph, matching the wiki
  // overview. Incremental re-renders (detail slider / preserveLayout) keep
  // the user's current viewport.
  if (!opts.preserveLayout && !previousViewport && graphNodes.length) {
    void nextTick(() => fitGraphToView())
  }
}

// ─── Edge positions ───
function setEdgePositions(line: SVGLineElement, s: GNode, tg: GNode, nodeRadius: (n: GNode) => number) {
  const dx = tg.x - s.x, dy = tg.y - s.y
  const dist = Math.hypot(dx, dy) || 1
  const ux = dx / dist, uy = dy / dist
  const margin = graphEdgeMarkersVisible ? 4 : 0
  const rS = nodeRadius(s) + margin
  const rT = nodeRadius(tg) + margin
  line.setAttribute('x1', String(s.x + ux * rS))
  line.setAttribute('y1', String(s.y + uy * rS))
  line.setAttribute('x2', String(tg.x - ux * rT))
  line.setAttribute('y2', String(tg.y - uy * rT))
}

// ─── Drag ───
function setupDrag(
  g: SVGGElement, node: GNode,
  nodeMap: Map<string, GNode>,
  edgeEls: { line: SVGLineElement; source: string; target: string; bidir: boolean }[],
  nodeEls: { g: SVGGElement; circle: SVGCircleElement; text: SVGTextElement; activeRing: SVGCircleElement; node: GNode }[],
  nodeRadius: (n: GNode) => number,
) {
  let dragging = false
  let startX = 0, startY = 0
  let pointerStartX = 0, pointerStartY = 0, moved = false

  function getPoint(e: MouseEvent | Touch) {
    const svg = graphSvg
    if (!svg) return { x: e.clientX, y: e.clientY }
    const pt = svg.createSVGPoint()
    pt.x = e.clientX; pt.y = e.clientY
    const rootG = svg.querySelector('.graph-root') as SVGGElement
    const ctm = rootG?.getCTM()?.inverse()
    if (ctm) {
      const svgP = pt.matrixTransform(ctm)
      return { x: svgP.x, y: svgP.y }
    }
    return { x: e.clientX, y: e.clientY }
  }

  function onStart(e: MouseEvent) {
    if (e.button !== 0) return
    e.stopPropagation()
    dragging = true
    moved = false
    pointerStartX = e.clientX; pointerStartY = e.clientY
    node.pinned = true
    const p = getPoint(e)
    startX = p.x - node.x
    startY = p.y - node.y
    g.querySelector('.node-circle')?.setAttribute('stroke-width', '2.5')
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onEnd)
  }

  function onMove(e: MouseEvent) {
    if (!dragging) return
    if (Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY) > 4) moved = true
    const p = getPoint(e)
    node.x = p.x - startX
    node.y = p.y - startY
    node.vx = 0; node.vy = 0
    g.setAttribute('transform', `translate(${node.x},${node.y})`)
    refreshGraphLabels()
    for (const edge of edgeEls) {
      if (edge.source === node.slug || edge.target === node.slug) {
        const sn = nodeMap.get(edge.source)
        const tn = nodeMap.get(edge.target)
        if (sn && tn) setEdgePositions(edge.line, sn, tn, nodeRadius)
      }
    }
  }

  function onEnd() {
    dragging = false
    g.querySelector('.node-circle')?.setAttribute('stroke-width', '1.5')
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('mouseup', onEnd)
  }

  g.addEventListener('mousedown', onStart)
  g.addEventListener('click', e => {
    if (moved) { e.preventDefault(); e.stopImmediatePropagation(); moved = false }
  }, true)
}

// ─── Pan & Zoom (ported verbatim) ───
function setupPanZoom(svg: SVGSVGElement, rootG: SVGGElement, viewport?: { scale: number; x: number; y: number }) {
  let scale = viewport?.scale ?? 1
  let translateX = viewport?.x ?? 0, translateY = viewport?.y ?? 0
  let panning = false
  let panStartX = 0, panStartY = 0
  let dragStartX = 0, dragStartY = 0
  let labelFrame = 0
  let labelScale: number | undefined

  function scheduleLabelsUpdate() {
    if (labelFrame) return
    labelFrame = requestAnimationFrame(() => {
      labelFrame = 0
      updateLabelsVisibility()
    })
  }

  function applyTransform() {
    rootG.setAttribute('transform', `translate(${translateX},${translateY}) scale(${scale})`)
    if (scale !== labelScale) scheduleLabelsUpdate()
  }

  function updateLabelsVisibility() {
    labelScale = scale
    rootG.classList.toggle('hide-edge-markers', scale < 0.8)
    const markersVisible = showArrows.value && scale >= 0.8
    if (markersVisible !== graphEdgeMarkersVisible) {
      graphEdgeMarkersVisible = markersVisible
      const bySlug = new Map(graphNodes.map(n => [n.slug, n]))
      for (const e of graphEdgeElsRef) {
        const s = bySlug.get(e.source), tg = bySlug.get(e.target)
        if (s && tg) setEdgePositions(e.line, s, tg, n => graphNodeRadius(n.linkCount))
      }
    }
    for (const { text, top } of graphSectionEls) {
      const fontSize = String(13 / scale), y = String(top - 12 / scale)
      if (text.getAttribute('font-size') !== fontSize) text.setAttribute('font-size', fontSize)
      if (text.getAttribute('y') !== y) text.setAttribute('y', y)
    }
    const positionsBySlug = new Map(graphNodes.map(n => [n.slug, n]))
    for (const contour of graphContourEls) {
      const { path, cluster } = contour
      const members = cluster.slugs.flatMap(slug => positionsBySlug.has(slug) ? [positionsBySlug.get(slug)!] : [])
      // Panning and hover do not change geometry. Rebuild only after zoom or
      // node movement, keeping the more detailed contour cheap to interact with.
      if (contour.scale !== scale || contour.positions?.length !== members.length * 2
        || members.some((n, i) => contour.positions![i * 2] !== n.x || contour.positions![i * 2 + 1] !== n.y)) {
        path.setAttribute('d', graphClusterOutline(members.map(n => ({ ...n, radius: graphNodeRadius(n.linkCount) })), scale))
        contour.scale = scale
        contour.positions = members.flatMap(n => [n.x, n.y])
      }
      path.classList.toggle('is-dimmed', graphFocusedSlugs.size > 0 && !graphFocusedSlugs.has(cluster.representative))
    }
    const groupLabels = graphClusterEls.flatMap(({ group, cluster, anchorSlug, labelWidth, priority }) => {
      const anchor = positionsBySlug.get(anchorSlug)
      // While a group is focused, every other group keeps exactly its name,
      // at any zoom, as the way to switch to it.
      const outside = graphFocusedSlugs.size > 0 && !graphFocusedSlugs.has(cluster.representative)
      group.classList.toggle('is-outside-focus', outside)
      const shown = !!anchor && (outside ? anchorSlug === cluster.anchors[0] : scale < 1.2)
      if (!shown || !anchor) return []
      const labelX = anchor.x
      const labelY = anchor.y + graphNodeRadius(anchor.linkCount) + 18 / scale
      const x = labelX * scale, y = labelY * scale
      group.setAttribute('transform', `translate(${labelX},${labelY}) scale(${1 / scale})`)
      return [{ slug: `anchor:${anchorSlug}`, priority,
        required: outside || anchor.slug === selectedSlug.value || anchor.slug === graphHighlightSlug.value,
        left: x - labelWidth / 2 - 8, right: x + labelWidth / 2 + 8, top: y - 16, bottom: y + 5 }]
    })
    const captionedSlugs = new Set(groupLabels.map(label => label.slug.slice('anchor:'.length)))
    const candidates = graphNodeElsRef.flatMap(({ node }) => {
      const required = node.slug === selectedSlug.value || node.slug === graphHighlightSlug.value
      // The representative caption replaces its ordinary label at overview
      // scales, including hover/selection, so the page name appears only once.
      if (captionedSlugs.has(node.slug)) return []
      // Reveal names after a modest zoom from the overview. Screen-space
      // collision filtering below controls clutter, regardless of graph size.
      // Entity graphs are sparser than wiki link graphs, so reveal names at a
      // much smaller fit scale; collision filtering still hides overlaps.
      const showDetail = scale >= 0.12 || (graphFocusedSlugs.has(node.slug) && scale >= 0.08)
      const landmark = graphImportantSlugs.has(node.slug) && (groupLabels.length === 0 || scale >= 0.1)
      if (!required && !showDetail && !landmark) return []
      const halfWidth = node.labelWidth * 12 / 11 / 2 + 5
      const baseline = (node.y + graphNodeRadius(node.linkCount)) * scale + 16
      return [{ slug: node.slug, priority: node.linkCount, required,
        left: node.x * scale - halfWidth, right: node.x * scale + halfWidth,
        top: baseline - 15, bottom: baseline + 4 }]
    })
    const visible = visibleGraphLabels([...groupLabels, ...candidates])
    for (const { group, anchorSlug } of graphClusterEls) {
      const shown = visible.has(`anchor:${anchorSlug}`)
      const display = shown ? '' : 'none', tabIndex = shown ? '0' : '-1'
      if (group.style.display !== display) group.style.display = display
      if (group.getAttribute('tabindex') !== tabIndex) group.setAttribute('tabindex', tabIndex)
    }
    for (const { text, node } of graphNodeElsRef) {
      const shown = visible.has(node.slug)
      const display = shown ? '' : 'none'
      if (text.style.display !== display) text.style.display = display
      if (!shown) continue
      // Only visible labels need screen-pixel sizing. Check attributes so
      // hover/layout refreshes at the same zoom do not trigger SVG layout.
      const fontSize = String(12 / scale), dy = String(graphNodeRadius(node.linkCount) + 16 / scale)
      if (text.getAttribute('font-size') !== fontSize) text.setAttribute('font-size', fontSize)
      if (text.getAttribute('dy') !== dy) text.setAttribute('dy', dy)
    }
  }
  refreshGraphLabels = scheduleLabelsUpdate

  let animId = 0
  graphPanZoomRef = {
    setScale: (s: number) => { scale = s },
    setTranslate: (x: number, y: number) => { translateX = x; translateY = y },
    apply: applyTransform,
    getScale: () => scale,
    getTranslate: () => ({ x: translateX, y: translateY }),
    flyTo: (tx: number, ty: number, s?: number, duration = 400) => {
      cancelAnimationFrame(animId)
      const startX = translateX, startY = translateY, startScale = scale
      const targetScale = s || scale
      const startTime = performance.now()
      const animate = (time: number) => {
        let t = (time - startTime) / duration
        if (t > 1) t = 1
        const ease = 1 - Math.pow(1 - t, 3)
        translateX = startX + (tx - startX) * ease
        translateY = startY + (ty - startY) * ease
        scale = startScale + (targetScale - startScale) * ease
        applyTransform()
        if (t < 1) animId = requestAnimationFrame(animate)
      }
      animId = requestAnimationFrame(animate)
    }
  }

  svg.addEventListener('wheel', (e) => {
    e.preventDefault()
    cancelAnimationFrame(animId)
    const zoomFactor = e.deltaY > 0 ? 0.92 : 1.08
    const newScale = Math.max(0.005, Math.min(5, scale * zoomFactor))
    const rect = svg.getBoundingClientRect()
    const cx = e.clientX - rect.left
    const cy = e.clientY - rect.top
    translateX = cx - (cx - translateX) * (newScale / scale)
    translateY = cy - (cy - translateY) * (newScale / scale)
    scale = newScale
    applyTransform()
  }, { passive: false })

  svg.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return
    if (!(e.target as Element).closest('[data-graph-node], .graph-cluster-caption')) {
      cancelAnimationFrame(animId)
      panning = true
      panStartX = e.clientX - translateX
      panStartY = e.clientY - translateY
      dragStartX = e.clientX
      dragStartY = e.clientY
      svg.style.cursor = 'grabbing'
    }
  })

  const onMouseMove = (e: MouseEvent) => {
    if (!panning) return
    translateX = e.clientX - panStartX
    translateY = e.clientY - panStartY
    applyTransform()
  }

  const onMouseUp = (e: MouseEvent) => {
    if (panning) {
      panning = false
      svg.style.cursor = 'grab'
      const dx = e.clientX - dragStartX
      const dy = e.clientY - dragStartY
      if (Math.abs(dx) < 5 && Math.abs(dy) < 5) {
        if (!(e.target as Element).closest('[data-graph-node], .graph-cluster-caption')) {
          if (selectedSlug.value || drawerVisible.value) {
            selectedSlug.value = null
            drawerVisible.value = false
            selectedEntity.value = null
            clearHighlight()
          } else exitGraphFocus()
        }
      }
    }
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !graphFocusGroup.value || drawerVisible.value) return
    if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable="true"]')) return
    exitGraphFocus()
  }
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('mouseup', onMouseUp)
  window.addEventListener('keydown', onKeyDown)
  disposeGraphPanZoom = () => {
    cancelAnimationFrame(animId)
    cancelAnimationFrame(labelFrame)
    window.removeEventListener('mousemove', onMouseMove)
    window.removeEventListener('mouseup', onMouseUp)
    window.removeEventListener('keydown', onKeyDown)
  }
}

// ─── Hover Highlight ───
function applyHighlight(
  slug: string | null,
  hoverSlug?: string
) {
  if (!slug) { clearHighlight(); return }
  refreshGraphLabels()
  const adjacency = graphAdjacencyRef
  const neighbors = adjacency.get(slug) || new Set<string>()
  const hoverNeighbors = hoverSlug ? (adjacency.get(hoverSlug) || new Set()) : new Set()
  const getRadius = (n: GNode) => graphNodeRadius(n.linkCount)

  for (const { g, circle, activeRing, node } of graphNodeElsRef) {
    const r = getRadius(node)
    if (node.slug === slug) {
      circle.setAttribute('r', String(r + 3))
      circle.setAttribute('stroke-width', '2.5')
      g.style.opacity = '1'
    } else if (hoverSlug && node.slug === hoverSlug) {
      circle.setAttribute('r', String(r + 3))
      circle.setAttribute('stroke-width', '2.5')
      g.style.opacity = '1'
    } else if (neighbors.has(node.slug) || (hoverSlug && hoverNeighbors.has(node.slug))) {
      circle.setAttribute('r', String(r))
      circle.setAttribute('stroke-width', '1.5')
      g.style.opacity = '1'
    } else {
      circle.setAttribute('r', String(r))
      circle.setAttribute('stroke-width', '1.5')
      g.style.opacity = '0.2'
    }
    activeRing.style.opacity = node.slug === selectedSlug.value ? '1' : '0'
  }
  const colorOfEntity = (id: string) => {
    const e = entities.value.find(x => x.id === id)
    return e ? colorForType(typeOf(e)) : '#0052d9'
  }
  for (const e of graphEdgeElsRef) {
    if (e.source === slug || e.target === slug || (hoverSlug && (e.source === hoverSlug || e.target === hoverSlug))) {
      e.line.setAttribute('stroke-opacity', '0.85')
      e.line.setAttribute('stroke-width', '1.5')
      const focusSlug = (hoverSlug && (e.source === hoverSlug || e.target === hoverSlug)) ? hoverSlug : slug
      e.line.setAttribute('stroke', colorOfEntity(focusSlug))
      setEdgeMarkers(e, '-hl')
    } else {
      e.line.setAttribute('stroke', graphEdgeColor)
      e.line.setAttribute('stroke-opacity', '0.08')
      e.line.setAttribute('stroke-width', graphEdgeWidth)
      setEdgeMarkers(e)
    }
  }
}

function setEdgeMarkers(e: { line: SVGLineElement; bidir: boolean }, suffix = '') {
  if (!showArrows.value) {
    e.line.removeAttribute('marker-end')
    e.line.removeAttribute('marker-start')
    return
  }
  e.line.setAttribute('marker-end', `url(#arrow-end${suffix})`)
  if (e.bidir) e.line.setAttribute('marker-start', `url(#arrow-start${suffix})`)
  else e.line.removeAttribute('marker-start')
}

function clearHighlight() {
  if (selectedSlug.value) {
    applyHighlight(selectedSlug.value)
    return
  }
  refreshGraphLabels()
  const getRadius = (n: GNode) => graphNodeRadius(n.linkCount)
  for (const { g, circle, activeRing, node } of graphNodeElsRef) {
    circle.setAttribute('r', String(getRadius(node)))
    circle.setAttribute('stroke-width', '1.5')
    g.style.opacity = graphFocusedSlugs.size && !graphFocusedSlugs.has(node.slug) ? '0.12' : '1'
    activeRing.style.opacity = '0'
  }
  for (const e of graphEdgeElsRef) {
    e.line.setAttribute('stroke', graphEdgeColor)
    e.line.setAttribute('stroke-width', graphEdgeWidth)
    const outsideFocus = graphFocusedSlugs.size && (!graphFocusedSlugs.has(e.source) || !graphFocusedSlugs.has(e.target))
    e.line.setAttribute('stroke-opacity', outsideFocus ? '0.05' : graphEdgeOpacity)
    setEdgeMarkers(e)
  }
}

function toggleArrows() {
  showArrows.value = !showArrows.value
  for (const e of graphEdgeElsRef) {
    if (showArrows.value) {
      e.line.setAttribute('marker-end', 'url(#arrow-end)')
      if (e.bidir) e.line.setAttribute('marker-start', 'url(#arrow-start)')
    } else {
      e.line.removeAttribute('marker-end')
      e.line.removeAttribute('marker-start')
    }
  }
  refreshGraphLabels()
}

function exitGraphFocus() {
  if (!graphFocusGroup.value) return
  graphFocusedSlugs.clear()
  graphFocusGroup.value = null
  const back = graphFocusReturnViewport
  graphFocusReturnViewport = null
  clearHighlight()
  if (back && graphPanZoomRef) graphPanZoomRef.flyTo(back.x, back.y, back.scale, 500)
}

function fitGraphToView() {
  graphFocusedSlugs.clear()
  graphFocusReturnViewport = null
  if (!graphReady.value || !graphPanZoomRef || !canvasRef.value || graphNodes.length === 0) return
  clearHighlight()
  const container = canvasRef.value
  const width = container.clientWidth
  const height = container.clientHeight
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const node of graphNodes) {
    minX = Math.min(minX, node.x); minY = Math.min(minY, node.y)
    maxX = Math.max(maxX, node.x); maxY = Math.max(maxY, node.y)
  }
  if (graphLayoutBounds) {
    minX = Math.min(minX, graphLayoutBounds.left); minY = Math.min(minY, graphLayoutBounds.top)
    maxX = Math.max(maxX, graphLayoutBounds.right); maxY = Math.max(maxY, graphLayoutBounds.bottom)
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
  const padding = 100
  const boxWidth = Math.max(maxX - minX, 100), boxHeight = Math.max(maxY - minY, 100)
  const sidebarWidth = drawerVisible.value ? 480 : Math.min(240, width * 0.25)
  const availableWidth = Math.max(160, width - sidebarWidth)
  const scaleX = Math.max(100, availableWidth - padding * 2) / boxWidth
  const scaleY = Math.max(100, height - padding * 2) / boxHeight
  const targetScale = Math.max(0.005, Math.min(2, Math.min(scaleX, scaleY)))
  const targetTx = availableWidth / 2 - cx * targetScale
  const targetTy = height / 2 - cy * targetScale
  graphPanZoomRef.flyTo(targetTx, targetTy, targetScale, 600)
}

function openEntity(id: string) {
  const e = entities.value.find(x => x.id === id)
  if (!e) return
  selectedEntity.value = e
  drawerVisible.value = true
}

async function handleSearch() {
  // An empty query is a valid whole-KB overview (backend returns every entity).
  const term = searchTerm.value.trim()
  loading.value = true
  try {
    const data = await searchEntityGraph(props.knowledgeBaseId, term)
    result.value = data
    entityTypeFilter.value = new Set()
    selectedSlug.value = null
    drawerVisible.value = false
    selectedEntity.value = null
    await nextTick()
    renderGraph()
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
  // Start with the full KB overview so the graph looks like the wiki graph.
  searchTerm.value = ''
  handleSearch()
})

onBeforeUnmount(() => {
  if (graphAnimFrame) cancelAnimationFrame(graphAnimFrame)
  disposeGraphPanZoom()
})

watch(() => props.knowledgeBaseId, () => {
  result.value = null
  graphNodes = []
  graphEdges = []
  if (searchTerm.value) handleSearch()
})

// Detail slider changes only the rendered slice; reuse the existing layout
// coordinates by preserving them across the re-render.
watch(graphDetailLevel, () => {
  renderGraph({ preserveLayout: true })
})

// GNode[] extends GraphPoint so the shared wiki initialGraphViewport export
// accepts our node array directly.
interface RenderGraphOpts { preserveLayout?: boolean }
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
.eg-graph-canvas-host :deep(.graph-cluster-outline) {
  fill-opacity: 0.45;
  stroke-opacity: 0;
  transition: fill-opacity var(--app-motion-fast) ease, stroke-opacity var(--app-motion-fast) ease, opacity var(--app-motion-fast) ease;

  &.is-hovered {
    fill-opacity: 0.8;
    stroke-opacity: 0.8;
  }

  &.is-dimmed {
    opacity: 0.3;
  }

  &.is-dimmed.is-hovered {
    opacity: 1;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
}
.eg-graph-canvas-host :deep(.hide-edge-markers line) {
  marker-start: none;
  marker-end: none;
}
.eg-graph-canvas-host :deep(.graph-cluster-caption) {
  cursor: zoom-in;
  outline: none;

  text {
    paint-order: stroke;
    stroke: var(--td-bg-color-container);
    stroke-width: 4px;
    stroke-linejoin: round;
  }

  .graph-caption-pill {
    display: none;
  }

  &:hover text,
  &:focus-visible text {
    fill: var(--td-brand-color);
    text-decoration: underline;
  }
}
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
.eg-rel-link { cursor: pointer; }
.eg-rel-link:hover { color: var(--td-brand-color); text-decoration: underline; }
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

/* ─── Legend overlay (ported from wiki graph) ─── */
.eg-legend {
  position: absolute;
  top: 16px;
  right: 16px;
  width: 256px;
  max-width: calc(100% - 32px);
  box-sizing: border-box;
  background: var(--td-bg-color-container);
  border: 1px solid var(--td-component-stroke);
  border-radius: var(--app-radius-sm);
  padding: 10px 12px;
  box-shadow: var(--td-shadow-1);
  display: flex;
  flex-direction: column;
  gap: 12px;
  z-index: 10;
  opacity: 0.95;
  transition: right var(--app-motion-slow) cubic-bezier(0.645, 0.045, 0.355, 1);
}
.eg-legend.legend-shifted {
  right: calc(480px + 16px);
}
.legend-items {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.legend-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--app-text-xs);
  color: var(--td-text-color-secondary);

  &.clickable {
    cursor: pointer;
    transition: all var(--app-motion-fast);

    &:hover {
      color: var(--td-text-color-primary);
    }
  }

  &.disabled {
    color: var(--td-text-color-placeholder);
    text-decoration: line-through;
    opacity: 0.5;
  }
}
.legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  display: inline-block;
  flex-shrink: 0;
}
.legend-divider {
  height: 1px;
  background: var(--td-component-stroke);
  margin: 0 -12px;
}
.legend-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.legend-action {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--app-text-xs);
  line-height: 14px;
  color: var(--td-text-color-secondary);
  cursor: pointer;
  user-select: none;
  transition: all var(--app-motion-fast);

  &:hover {
    color: var(--td-brand-color);

    .legend-action-icon {
      color: var(--td-brand-color);
    }
  }
}
.legend-action-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}
.eg-unlinked-toggle {
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  font: inherit;
  color: inherit;
  text-align: left;
}
.eg-detail-control {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  min-width: 0;

  .legend-detail-label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: var(--app-text-xs);
    line-height: 14px;
    color: var(--td-text-color-secondary);
  }

  .legend-detail-value {
    color: var(--td-text-color-primary);
    font-variant-numeric: tabular-nums;
  }

  .legend-detail-hint {
    font-size: var(--app-text-xs);
    line-height: 16px;
    color: var(--td-text-color-placeholder);
  }

  :deep(.t-slider) {
    width: 100%;
  }

  :deep(.t-slider__container) {
    margin-bottom: 24px;
  }

  :deep(.t-slider__mark-text) {
    font-size: var(--app-text-xs);
    color: var(--td-text-color-secondary);
  }
}
.eg-status-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: 100%;
  padding-top: 8px;
  border-top: 1px dashed var(--td-component-stroke);
  user-select: none;

  .status-card-header {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: var(--app-text-xs);
    line-height: 14px;
    color: var(--td-text-color-placeholder);

    .t-icon {
      font-size: var(--app-text-sm);
    }
  }

  .status-card-title {
    font-weight: 500;
  }

  .status-card-primary {
    font-size: var(--app-text-sm);
    line-height: 16px;
    color: var(--td-text-color-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .status-card-secondary {
    font-size: var(--app-text-xs);
    line-height: 14px;
    color: var(--td-text-color-secondary);
    overflow-wrap: anywhere;
  }
}
.eg-nav-hint {
  font-size: var(--app-text-xs);
  line-height: 14px;
  color: var(--td-text-color-placeholder);
  user-select: none;
}
</style>

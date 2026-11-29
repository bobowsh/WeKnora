import { post } from '@/utils/request'

// ─── Entity-Relationship Graph (knowledge base graph-search) ───
// Backend: POST /api/v1/knowledge-bases/:id/graph-search
// Returns a bounded read-only view of one authorized KB graph.
// Distinct from the Wiki page-link graph (/knowledgebase/:id/wiki/graph).

export interface EntityGraphEntity {
  id: string
  name: string
  knowledge_id: string
  attributes?: string[]
  source_chunk_ids?: string[]
}

export interface EntityGraphRelation {
  id: string
  source_id: string
  target_id: string
  type: string
  source_chunk_ids?: string[]
}

export interface EntityGraphSourceChunk {
  id: string
  knowledge_id: string
  title: string
  content: string
  chunk_index: number
  start_at: number
  end_at: number
  content_truncated?: boolean
  title_truncated?: boolean
}

export interface EntityGraphMeta {
  truncated: boolean
  truncation_reasons: string[]
  max_nodes: number
  max_relations: number
  max_source_chunks: number
}

export interface EntityGraphResult {
  knowledge_base_id: string
  query: string
  entities: EntityGraphEntity[]
  relationships: EntityGraphRelation[]
  source_chunks: EntityGraphSourceChunk[]
  meta: EntityGraphMeta
}

/**
 * Query the entity-relationship graph of one knowledge base.
 * The query matches entity names by case-sensitive substring; an empty query
 * is not accepted by the backend, so callers should pass a real term.
 */
export function searchEntityGraph(
  kbId: string,
  query: string,
  limits: { maxNodes?: number; maxRelations?: number; maxSourceChunks?: number } = {},
): Promise<EntityGraphResult> {
  return post(`/api/v1/knowledge-bases/${kbId}/graph-search`, {
    query,
    max_nodes: limits.maxNodes ?? 100,
    max_relations: limits.maxRelations ?? 200,
    max_source_chunks: limits.maxSourceChunks ?? 20,
  }).then((res: any) => {
    // Backend wraps its payload as { success: true, data: {...} }.
    const payload = res?.data ?? res
    return {
      knowledge_base_id: payload?.knowledge_base_id ?? kbId,
      query: payload?.query ?? query,
      entities: payload?.entities ?? [],
      relationships: payload?.relationships ?? [],
      source_chunks: payload?.source_chunks ?? [],
      meta: payload?.meta ?? {
        truncated: false, truncation_reasons: [],
        max_nodes: 100, max_relations: 200, max_source_chunks: 20,
      },
    } as EntityGraphResult
  })
}

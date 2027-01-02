/**
 * Atlas Vector Search index for the `chunks` collection.
 * - numDimensions must equal the embedding size (EMBED_DIMENSIONS); Atlas
 *   rejects queries whose vector length differs.
 * - botId (and documentId) are "filter" fields so every $vectorSearch can be
 *   pre-filtered to a single bot: tenants never see each other's chunks.
 * - cosine similarity; vectors are L2-normalised, so cosine == dot product.
 */
export interface VectorIndexDefinition {
  fields: (
    | { type: "vector"; path: string; numDimensions: number; similarity: "cosine" | "dotProduct" | "euclidean" }
    | { type: "filter"; path: string }
  )[];
}

export function vectorIndexDefinition(dimensions: number): VectorIndexDefinition {
  return {
    fields: [
      { type: "vector", path: "embedding", numDimensions: dimensions, similarity: "cosine" },
      { type: "filter", path: "botId" },
      { type: "filter", path: "documentId" },
    ],
  };
}

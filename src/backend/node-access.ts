/** Typed access to node properties that exist only on some node types. The single place that casts. */
export type LooseNode = Record<string, unknown>;

export function asLoose(node: SceneNode): LooseNode {
  return node as unknown as LooseNode;
}

/** Id of the variable bound to a node field (for fields with several bindings, the first). */
export function boundVariableId(node: SceneNode, field: string): string | undefined {
  const bound = (asLoose(node).boundVariables as Record<string, { id?: string } | Array<{ id?: string }>> | undefined)?.[field];
  return (Array.isArray(bound) ? bound[0] : bound)?.id;
}

export type NodeKind = "chapter" | "point";
export type NodeStatus = "todo" | "learning" | "mastered";
export type Confidence = "high" | "medium" | "low";

export type TreeNode = {
  id: string;
  parentId: string | null;
  kind: NodeKind;
  title: string;
  sort: number;
  status: NodeStatus;
  kpCount: number;
};

export type TopicData = {
  topic: { id: string; name: string; goal: string; level: string; deadline: string | null };
  nodes: TreeNode[];
  stats: { pending: number; processing: number };
  aiMode: "anthropic" | "mock";
};

export const STATUS_TEXT: Record<NodeStatus, string> = { todo: "未开始", learning: "学习中", mastered: "已掌握" };
export const STATUS_DOT: Record<NodeStatus, string> = {
  todo: "bg-slate-300",
  learning: "bg-amber-400",
  mastered: "bg-emerald-500",
};
export const CONFIDENCE: Record<Confidence, { text: string; cls: string }> = {
  high: { text: "把握高", cls: "bg-emerald-100 text-emerald-800" },
  medium: { text: "把握中", cls: "bg-amber-100 text-amber-800" },
  low: { text: "把握低", cls: "bg-slate-200 text-slate-700" },
};

/** 链接到原文，并高亮出处段落 */
export function sourceLink(sourceId: string, idxs: number[]) {
  return `/sources/${sourceId}?hl=${idxs.join(",")}#p${idxs[0] ?? 1}`;
}

/** 按大纲顺序（深度优先）排好的节点列表，带层级 */
export function flattenTree(nodes: TreeNode[]): (TreeNode & { depth: number })[] {
  const out: (TreeNode & { depth: number })[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const n of nodes.filter((x) => x.parentId === parentId)) {
      out.push({ ...n, depth });
      walk(n.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** 知识点下拉选项：「章节 / 知识点」 */
export function pointOptions(nodes: TreeNode[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return flattenTree(nodes)
    .filter((n) => n.kind === "point")
    .map((n) => ({ id: n.id, label: n.parentId ? `${byId.get(n.parentId)?.title} / ${n.title}` : n.title }));
}

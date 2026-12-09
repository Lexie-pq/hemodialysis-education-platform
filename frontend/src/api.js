export async function api(path, method = 'GET', payload) {
  const response = await fetch('/api' + path, {
    method,
    headers: payload ? { 'Content-Type': 'application/json' } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof data?.detail === 'string' ? data.detail : '操作未完成，请检查输入后重试。';
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data;
}

export const modes = {
  offline: '历史结果回放',
  local_rag: '本地证据检索',
  ragflow: '远程 RAGFlow',
};

export const reviewStatuses = {
  pending: '待审阅',
  approved: '已通过',
  needs_review: '需要复核',
  not_applicable: '暂无可审阅内容',
};

export const categories = [
  { id: 'potassium', short: '钾', title: '血钾管理', description: '高钾相关的饮食问题' },
  { id: 'phosphorus', short: '磷', title: '血磷管理', description: '控磷相关的饮食问题' },
  { id: 'nutrition', short: '营', title: '营养与饮食管理', description: '透析饮食与营养评估' },
];

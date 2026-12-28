export async function api(path, method = 'GET', payload) {
  const response = await fetch('/api' + path, {
    method,
    headers: payload ? { 'Content-Type': 'application/json' } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (response.status === 401 && path !== '/auth/login')
    window.dispatchEvent(new Event('expired'));
  if (response.status === 429) throw new Error('操作过于频繁，请稍后再试。');
  if (!response.ok) {
    const message =
      typeof data?.detail === 'string'
        ? data.detail
        : '操作未完成，请检查输入后重试。';
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data;
}

export const feedbackLabels = {
  unhelpful: '没有帮助',
  helpful: '有帮助',
  unclear: '没看懂',
  explain: '希望护士解释',
  other: '其他意见',
};

export const modes = {
  offline: '历史结果回放',
  local_rag: '本地证据检索',
  ragflow: '远程 RAGFlow',
};

export const reviewStatuses = {
  replied: '已回复',
  pending: '待审阅',
  approved: '已通过',
  needs_review: '需要复核',
  not_applicable: '暂无可审阅内容',
};

export const categories = [
  {
    id: 'potassium',
    short: '钾',
    title: '血钾管理',
    description: '高钾相关的饮食问题',
  },
  {
    id: 'phosphorus',
    short: '磷',
    title: '血磷管理',
    description: '控磷相关的饮食问题',
  },
  {
    id: 'nutrition',
    short: '营',
    title: '营养与饮食管理',
    description: '透析饮食与营养评估',
  },
];

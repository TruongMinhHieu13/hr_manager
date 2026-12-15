import { apiFetch } from './auth/fetchInterceptor';
import {
  EmployeeUniformSize,
  UniformAdjustment,
  UniformAllocation,
  UniformCampaign,
  UniformCampaignEmployee,
  UniformCategory,
  UniformDashboardData,
  UniformIssuance,
  UniformItem,
  UniformNorm,
  UniformNormPreviewRow,
  UniformReportsData,
  UniformSize,
} from './uniformTypes';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await apiFetch(`${API_BASE}${url}`, options);
  const text = await res.text();
  if (!text) {
    throw new Error(`Không nhận được phản hồi từ máy chủ API (HTTP ${res.status}). Vui lòng kiểm tra backend server.`);
  }
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Phản hồi không hợp lệ từ máy chủ (HTTP ${res.status}).`);
  }
  if (!res.ok || !json.success) {
    throw new Error((json.error as string) || `Lỗi máy chủ (HTTP ${res.status})`);
  }
  return json as T;
}

export const uniformApi = {
  // Categories
  async getCategories(): Promise<UniformCategory[]> {
    const data = await requestJson<{ categories: UniformCategory[] }>('/uniforms/categories');
    return data.categories;
  },
  async createCategory(payload: { code: string; name: string; description?: string; orderIndex?: number }): Promise<UniformCategory> {
    const data = await requestJson<{ category: UniformCategory }>('/uniforms/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return data.category;
  },

  // Items
  async getItems(params?: { search?: string; categoryId?: string; status?: string }): Promise<UniformItem[]> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.categoryId) qs.set('categoryId', params.categoryId);
    if (params?.status) qs.set('status', params.status);
    const data = await requestJson<{ items: UniformItem[] }>(`/uniforms/items?${qs.toString()}`);
    return data.items;
  },
  async createItem(payload: Partial<UniformItem>): Promise<UniformItem> {
    const data = await requestJson<{ item: UniformItem }>('/uniforms/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return data.item;
  },
  async updateItem(id: string, payload: Partial<UniformItem>): Promise<UniformItem> {
    const data = await requestJson<{ item: UniformItem }>(`/uniforms/items/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return data.item;
  },
  async toggleItemStatus(id: string, status: 'active' | 'inactive'): Promise<void> {
    await requestJson(`/uniforms/items/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
  },
  async deleteItem(id: string): Promise<void> {
    await requestJson(`/uniforms/items/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  async importItems(items: Array<Record<string, unknown>>): Promise<{ inserted: number; updated: number; errors: string[] }> {
    return requestJson('/uniforms/items/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
  },

  // Sizes
  async getSizes(params?: { itemId?: string; categoryId?: string; status?: string; search?: string }): Promise<UniformSize[]> {
    const qs = new URLSearchParams();
    if (params?.itemId) qs.set('itemId', params.itemId);
    if (params?.categoryId) qs.set('categoryId', params.categoryId);
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const data = await requestJson<{ sizes: UniformSize[] }>(`/uniforms/sizes?${qs.toString()}`);
    return data.sizes;
  },
  async createSize(payload: Partial<UniformSize>): Promise<UniformSize> {
    const data = await requestJson<{ size: UniformSize }>('/uniforms/sizes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return data.size;
  },
  async updateSize(id: string, payload: Partial<UniformSize>): Promise<UniformSize> {
    const data = await requestJson<{ size: UniformSize }>(`/uniforms/sizes/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return data.size;
  },
  async toggleSizeStatus(id: string, status: 'active' | 'inactive'): Promise<void> {
    await requestJson(`/uniforms/sizes/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
  },
  async deleteSize(id: string): Promise<void> {
    await requestJson(`/uniforms/sizes/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  async bulkDeleteSizes(ids: string[]): Promise<{ deletedCount: number; skippedCount: number; skippedNames: string[] }> {
    return requestJson('/uniforms/sizes/bulk-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
  },

  // Employee Sizes
  async getEmployeeSizes(params?: { employeeId?: string; itemId?: string; department?: string; search?: string }): Promise<EmployeeUniformSize[]> {
    const qs = new URLSearchParams();
    if (params?.employeeId) qs.set('employeeId', params.employeeId);
    if (params?.itemId) qs.set('itemId', params.itemId);
    if (params?.department) qs.set('department', params.department);
    if (params?.search) qs.set('search', params.search);
    const data = await requestJson<{ employeeSizes: EmployeeUniformSize[] }>(`/uniforms/employee-sizes?${qs.toString()}`);
    return data.employeeSizes;
  },
  async upsertEmployeeSize(payload: { employeeId: string; itemId: string; sizeId?: string | null; sizeName: string; note?: string }): Promise<void> {
    await requestJson('/uniforms/employee-sizes', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  async bulkUpsertEmployeeSizes(entries: Array<{ employeeId: string; itemId: string; sizeId?: string | null; sizeName: string; note?: string }>): Promise<{ savedCount: number }> {
    return requestJson('/uniforms/employee-sizes/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entries }),
    });
  },

  // Norms
  async getNorms(): Promise<UniformNorm[]> {
    const data = await requestJson<{ norms: UniformNorm[] }>('/uniforms/norms');
    return data.norms;
  },
  async createNorm(payload: Partial<UniformNorm>): Promise<UniformNorm> {
    const data = await requestJson<{ norm: UniformNorm }>('/uniforms/norms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return data.norm;
  },
  async updateNorm(id: string, payload: Partial<UniformNorm>): Promise<UniformNorm> {
    const data = await requestJson<{ norm: UniformNorm }>(`/uniforms/norms/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return data.norm;
  },
  async toggleNormStatus(id: string, status: 'active' | 'inactive'): Promise<void> {
    await requestJson(`/uniforms/norms/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
  },
  async deleteNorm(id: string): Promise<void> {
    await requestJson(`/uniforms/norms/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  async previewNorm(payload: { normId?: string; refDate?: string; includeResigned?: boolean }): Promise<{ totalMatched: number; preview: UniformNormPreviewRow[] }> {
    return requestJson('/uniforms/norms/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  async getNormHistory(id: string): Promise<Array<{ id: string; action: string; actorName: string; summary: string; createdAt: string }>> {
    const data = await requestJson<{ history: Array<{ id: string; action: string; actorName: string; summary: string; createdAt: string }> }>(
      `/uniforms/norms/${encodeURIComponent(id)}/history`
    );
    return data.history;
  },

  // Campaigns
  async getCampaigns(params?: { year?: number; status?: string; campaignType?: string; search?: string }): Promise<UniformCampaign[]> {
    const qs = new URLSearchParams();
    if (params?.year) qs.set('year', String(params.year));
    if (params?.status) qs.set('status', params.status);
    if (params?.campaignType) qs.set('campaignType', params.campaignType);
    if (params?.search) qs.set('search', params.search);
    const data = await requestJson<{ campaigns: UniformCampaign[] }>(`/uniforms/campaigns?${qs.toString()}`);
    return data.campaigns;
  },
  async createCampaign(payload: Partial<UniformCampaign> & { autoGenerate?: boolean }): Promise<{ campaignId: string; code: string }> {
    return requestJson('/uniforms/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  async previewCampaignEmployees(payload: {
    campaignType: string;
    scopeType: string;
    scopeConfig?: UniformCampaign['scopeConfig'];
    startDate: string;
  }): Promise<{
    totalMatched: number;
    employees: Array<{
      employeeId: string;
      msnv: string;
      fullName: string;
      department: string;
      subDepartment?: string;
      jobTitle: string;
      normCode: string;
      normName: string;
      items: string;
    }>;
  }> {
    return requestJson('/uniforms/campaigns/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  async getCampaignDetail(id: string): Promise<{
    campaign: UniformCampaign;
    employees: UniformCampaignEmployee[];
    allocations: UniformAllocation[];
    issuances: UniformIssuance[];
  }> {
    return requestJson(`/uniforms/campaigns/${encodeURIComponent(id)}`);
  },
  async updateCampaignStatus(id: string, status: UniformCampaign['status']): Promise<void> {
    await requestJson(`/uniforms/campaigns/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
  },
  async deleteCampaign(id: string): Promise<{ returnedQty?: number }> {
    return requestJson(`/uniforms/campaigns/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
  async generateCampaignAllocations(id: string): Promise<{ addedEmployees: number; addedAllocations: number }> {
    return requestJson(`/uniforms/campaigns/${encodeURIComponent(id)}/generate`, { method: 'POST' });
  },
  async addManualAllocation(
    campaignId: string,
    payload: { employeeId: string; itemId: string; sizeId?: string | null; sizeName?: string; plannedQty: number; note?: string }
  ): Promise<void> {
    await requestJson(`/uniforms/campaigns/${encodeURIComponent(campaignId)}/allocations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  async updateAllocation(
    allocId: string,
    payload: { plannedQty?: number; sizeId?: string | null; sizeName?: string; status?: string; note?: string }
  ): Promise<void> {
    await requestJson(`/uniforms/allocations/${encodeURIComponent(allocId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  async bulkUpdateAllocationSize(allocationIds: string[], sizeName: string): Promise<{ updated: number }> {
    return requestJson('/uniforms/allocations/bulk-size', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allocationIds, sizeName }),
    });
  },
  async deleteAllocation(allocId: string): Promise<void> {
    await requestJson(`/uniforms/allocations/${encodeURIComponent(allocId)}`, { method: 'DELETE' });
  },
  async importCampaignAllocations(
    campaignId: string,
    rows: Array<{ msnv: string; itemCode: string; plannedQty: number; sizeName?: string; note?: string }>
  ): Promise<{ imported: number; errors: string[] }> {
    return requestJson(`/uniforms/campaigns/${encodeURIComponent(campaignId)}/import-allocations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows }),
    });
  },

  // Issuances & Adjustments
  async getIssuances(params?: Record<string, string>): Promise<UniformIssuance[]> {
    const qs = new URLSearchParams(params || {});
    const data = await requestJson<{ issuances: UniformIssuance[] }>(`/uniforms/issuances?${qs.toString()}`);
    return data.issuances;
  },
  async createIssuance(payload: {
    allocationId?: string | null;
    campaignId?: string | null;
    employeeId?: string;
    itemId?: string;
    sizeId?: string | null;
    sizeName?: string;
    issuedQty: number;
    transactionType?: string;
    issuanceDate?: string;
    issuedBy?: string;
    receiverName?: string;
    reason?: string;
    note?: string;
  }): Promise<{ issuance: UniformIssuance }> {
    return requestJson('/uniforms/issuances', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  async batchIssue(payload: {
    items: Array<{ allocationId: string; qty?: number; sizeName?: string; reason?: string }>;
    issuanceDate?: string;
    issuedBy?: string;
    note?: string;
  }): Promise<{
    processed: number;
    partialCount?: number;
    partialDetails?: string[];
    skippedCount?: number;
    skippedDetails?: string[];
  }> {
    return requestJson('/uniforms/issuances/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  async createAdjustment(payload: {
    issuanceId: string;
    adjustmentType: 'return' | 'correction_decrease' | 'correction_increase';
    quantityDelta: number;
    reason: string;
    adjustmentDate?: string;
    note?: string;
  }): Promise<void> {
    await requestJson('/uniforms/adjustments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  // Employee History
  async getEmployeeUniformHistory(employeeId: string): Promise<{
    sizes: Array<{ id: string; itemId: string; itemCode: string; itemName: string; itemType: string; sizeId?: string; sizeName: string; updatedBy?: string; note?: string; updatedAt: string }>;
    allocations: Array<{ id: string; campaignId: string; campaignCode: string; campaignName: string; itemName: string; unit: string; sizeName: string; normQuantity: number; plannedQty: number; issuedQty: number; shortageQty: number; status: string }>;
    issuances: UniformIssuance[];
    adjustments: UniformAdjustment[];
  }> {
    return requestJson(`/uniforms/employees/${encodeURIComponent(employeeId)}/history`);
  },

  // Dashboard & Reports
  async getDashboard(): Promise<UniformDashboardData> {
    return requestJson('/uniforms/dashboard');
  },
  async getReports(params?: Record<string, string>): Promise<UniformReportsData> {
    const qs = new URLSearchParams(params || {});
    return requestJson(`/uniforms/reports?${qs.toString()}`);
  },
};

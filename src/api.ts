import { apiFetch } from './auth/fetchInterceptor';
import {
  AppSettings,
  CardTemplate,
  Department,
  Division,
  DocumentTemplate,
  Employee,
  ImportHistory,
  ParentDepartment,
  PrintHistory,
  SubDepartment,
  ResignationApplication,
  RenewContractPayload,
  ContractRecord,
  AppointmentDecision,
  ExpiredDispatchAlert,
  MovementLogItem,
  PositionHistoryItem,
  UserRole,
  OnboardingCandidate,
  OnboardingDocumentType,
  OnboardingCandidateDocument,
  OnboardingCallLog,
  OnboardingStatusLog,
  OnboardingSummary,
  OnboardingCccdCheckResult,
  TrainingPlan,
  TrainingPlanSummary,
} from './types';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export interface WorkspaceResponse {
  success: boolean;
  data: {
    employees: Employee[];
    divisions?: Division[];
    departments: Department[];
    subDepartments?: SubDepartment[];
    parentDepartments: ParentDepartment[];
    templates: CardTemplate[];
    importLogs: ImportHistory[];
    printLogs: PrintHistory[];
    settings: AppSettings | null;
  };
  error?: string;
}

export interface VietSunSyncPreview {
  success: boolean;
  apiUrl: string;
  pingMs: number;
  totalRemote: number;
  totalLocal: number;
  newCount: number;
  existingCount: number;
  onlyInLocalCount: number;
  remoteWithPhotosCount: number;
  sampleNewEmployees: Array<{
    msnv: string;
    fullName: string;
    department: string;
    joinDate?: string;
    hasPhoto?: boolean;
    syncAction: string;
  }>;
}

export const api = {
  async getWorkspace(){let e=await apiFetch(`${API_BASE}/workspace`);if(!e.ok)throw Error(`HTTP Error: ${e.status}`);let t=await e.json();if(!t.success)throw Error(t.error||`Lỗi tải workspace`);return t.data},

  async saveEmployee(e){let t=await(await apiFetch(`${API_BASE}/employees`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)})).json();if(!t.success)throw Error(t.error||`Lỗi lưu nhân viên`);return t.employee},

  async updateEmployee(e,t){let n=await(await apiFetch(`${API_BASE}/employees/${e}`,{method:`PUT`,headers:{"Content-Type":`application/json`},body:JSON.stringify(t)})).json();if(!n.success)throw Error(n.error||`Lỗi cập nhật nhân viên`);return n.employee},

  async getContracts(): Promise<ContractRecord[]> {
    const res = await apiFetch(`${API_BASE}/contracts`);
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || `Lỗi tải danh sách hợp đồng đã tạo (HTTP ${res.status})`);
    }
    return json.contracts || [];
  },

  async updateContract(
    id: string,
    updates: Partial<ContractRecord>
  ): Promise<{ success: boolean; contract: ContractRecord; employee?: Employee | null }> {
    const res = await apiFetch(`${API_BASE}/contracts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || `Lỗi cập nhật hợp đồng (HTTP ${res.status})`);
    }
    return json;
  },

  async deleteContract(id: string): Promise<void> {
    const res = await apiFetch(`${API_BASE}/contracts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || `Lỗi xóa hợp đồng (HTTP ${res.status})`);
    }
  },

  async getContractHistory(e){let t=await apiFetch(`${API_BASE}/contracts/${encodeURIComponent(e)}/history`),n=await t.json();if(!t.ok||!n.success)throw Error(n.error||`Lỗi tải lịch sử hợp đồng`);return n.contracts||[]},

  async getNextContractNumber(e=1){try{let t=await(await apiFetch(`${API_BASE}/contracts/next-number?count=${e}`)).json();return{nextContractNumber:t.nextContractNumber||`1080`,numbers:Array.isArray(t.numbers)?t.numbers:[t.nextContractNumber||`1080`]}}catch{return{nextContractNumber:`1080`,numbers:[`1080`]}}},

  async allocateContractNumbers(e){let t=await apiFetch(`${API_BASE}/contracts/allocate-numbers`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)}),n=await t.json();if(!t.ok||!n.success)throw Error(n.error||`Lỗi cấp số hợp đồng (HTTP ${t.status})`);return n},

  async toggleContractSigned(payload: {
    employeeIds: string[];
    isSigned: boolean;
    signDate?: string;
  }): Promise<{ success: boolean; message?: string; updatedEmployees: Employee[] }> {
    const res = await apiFetch(`${API_BASE}/contracts/toggle-signed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || `Lỗi cập nhật trạng thái ký hợp đồng (HTTP ${res.status})`);
    }
    return json;
  },

  async createContract(e){let t=await apiFetch(`${API_BASE}/contracts`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)}),n=await t.json();if(!t.ok||!n.success)throw Error(n.error||`Lỗi tạo hợp đồng mới`);return n},

  async renewContract(payload: RenewContractPayload): Promise<{
    success: boolean;
    employee: Employee;
    contract?: ContractRecord;
    message?: string;
  }> {
    const res = await apiFetch(`${API_BASE}/contracts/renew`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || `Lỗi tái ký hợp đồng (HTTP ${res.status})`);
    }
    return json;
  },

  async updateProbationSalary(e,t,n){let r=typeof t==`string`?{luongThuViec:t,ghiChuHopDong:n}:t,i=await(await apiFetch(`${API_BASE}/employees/${e}/probation-salary`,{method:`PATCH`,headers:{"Content-Type":`application/json`},body:JSON.stringify(r)})).json();if(!i.success)throw Error(i.error||`Lỗi cập nhật lương thử việc`);return i.employee},

  async batchUpdateProbationSalary(e,t){let n=await(await apiFetch(`${API_BASE}/employees/batch-probation-salary`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({ids:e,luongThuViec:t})})).json();if(!n.success)throw Error(n.error||`Lỗi cập nhật lương thử việc hàng loạt`);return n.employees},

  async batchUpdateSalaryRanks(e,t){let n=await(await apiFetch(`${API_BASE}/employees/batch-update-salary-ranks`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({items:e,contractType:t})})).json();if(!n.success)throw Error(n.error||`Lỗi cập nhật Lương / Bậc / Ngạch hàng loạt`);return n},

  async deleteEmployee(e){let t=await(await apiFetch(`${API_BASE}/employees/${e}`,{method:`DELETE`})).json();if(!t.success)throw Error(t.error||`Lỗi xóa nhân viên`)},

  async batchDeleteEmployees(e){let t=await(await apiFetch(`${API_BASE}/employees/batch-delete`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({ids:e})})).json();if(!t.success)throw Error(t.error||`Lỗi xóa nhiều nhân viên`)},

  async batchPrintEmployees(e){let t=await(await apiFetch(`${API_BASE}/employees/batch-print`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({ids:e})})).json();if(!t.success)throw Error(t.error||`Lỗi cập nhật trạng thái in`)},

  async batchUpsertEmployees(e,t){let n=await(await apiFetch(`${API_BASE}/employees/batch-upsert`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({employees:e,importMode:t})})).json();if(!n.success)throw Error(n.error||`Lỗi import nhân viên`);return{importedCount:n.importedCount||0,updatedCount:n.updatedCount||0}},

  async previewSyncVietSun(e){let t=e?`?apiUrl=${encodeURIComponent(e)}`:``,n=await apiFetch(`${API_BASE}/employees/sync-vietsun/preview${t}`);if(!n.ok)throw Error(`HTTP Error: ${n.status}`);let r=await n.json();if(!r.success)throw Error(r.error||`Lỗi đối soát dữ liệu API`);return r},

  async syncVietSunEmployees(e={}){let t=await apiFetch(`${API_BASE}/employees/sync-vietsun`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)});if(!t.ok)throw Error(`HTTP Error: ${t.status}`);let n=await t.json();if(!n.success)throw Error(n.error||`Lỗi đồng bộ API Việt Sun`);return n},

  async saveDivision(e){let t=await(await apiFetch(`${API_BASE}/divisions`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)})).json();if(!t.success)throw Error(t.error||`Lỗi lưu Khối`);return t.division},

  async updateDivision(e,t){let n=await(await apiFetch(`${API_BASE}/divisions/${e}`,{method:`PUT`,headers:{"Content-Type":`application/json`},body:JSON.stringify(t)})).json();if(!n.success)throw Error(n.error||`Lỗi cập nhật Khối`);return n.division},

  async deleteDivision(e){let t=await(await apiFetch(`${API_BASE}/divisions/${e}`,{method:`DELETE`})).json();if(!t.success)throw Error(t.error||`Lỗi xóa Khối`)},

  async reorderDivisions(e){let t=await(await apiFetch(`${API_BASE}/divisions/reorder`,{method:`PUT`,headers:{"Content-Type":`application/json`},body:JSON.stringify({orders:e})})).json();if(!t.success)throw Error(t.error||`Lỗi cập nhật thứ tự Khối`)},

  async saveDepartment(e){let t=await(await apiFetch(`${API_BASE}/departments`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)})).json();if(!t.success)throw Error(t.error||`Lỗi lưu Phòng ban`);return t.department},

  async updateDepartment(e,t){let n=await(await apiFetch(`${API_BASE}/departments/${e}`,{method:`PUT`,headers:{"Content-Type":`application/json`},body:JSON.stringify(t)})).json();if(!n.success)throw Error(n.error||`Lỗi cập nhật Phòng ban`);return n.department},

  async deleteDepartment(e){let t=await(await apiFetch(`${API_BASE}/departments/${e}`,{method:`DELETE`})).json();if(!t.success)throw Error(t.error||`Lỗi xóa Phòng ban`)},

  async deleteAllDepartments(){let e=await(await apiFetch(`${API_BASE}/departments`,{method:`DELETE`})).json();if(!e.success)throw Error(e.error||`Lỗi xóa tất cả phòng ban`)},

  async reorderDepartments(e){let t=await(await apiFetch(`${API_BASE}/departments/reorder`,{method:`PUT`,headers:{"Content-Type":`application/json`},body:JSON.stringify({orders:e})})).json();if(!t.success)throw Error(t.error||`Lỗi cập nhật thứ tự phòng ban`)},

  async saveSubDepartment(e){let t=await(await apiFetch(`${API_BASE}/sub-departments`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)})).json();if(!t.success)throw Error(t.error||`Lỗi lưu Phòng ban con`);return t.subDepartment},

  async updateSubDepartment(e,t){let n=await(await apiFetch(`${API_BASE}/sub-departments/${e}`,{method:`PUT`,headers:{"Content-Type":`application/json`},body:JSON.stringify(t)})).json();if(!n.success)throw Error(n.error||`Lỗi cập nhật Phòng ban con`);return n.subDepartment},

  async deleteSubDepartment(e){let t=await(await apiFetch(`${API_BASE}/sub-departments/${e}`,{method:`DELETE`})).json();if(!t.success)throw Error(t.error||`Lỗi xóa Phòng ban con`)},

  async reorderSubDepartments(e){let t=await(await apiFetch(`${API_BASE}/sub-departments/reorder`,{method:`PUT`,headers:{"Content-Type":`application/json`},body:JSON.stringify({orders:e})})).json();if(!t.success)throw Error(t.error||`Lỗi cập nhật thứ tự phòng ban con`)},

  async saveParentDepartment(e){let t=await(await apiFetch(`${API_BASE}/parent-departments`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)})).json();if(!t.success)throw Error(t.error||`Lỗi lưu phòng ban cha`);return t.parentDepartment},

  async updateParentDepartment(e,t,n){let r=await(await apiFetch(`${API_BASE}/parent-departments/${e}`,{method:`PUT`,headers:{"Content-Type":`application/json`},body:JSON.stringify({name:t,oldName:n})})).json();if(!r.success)throw Error(r.error||`Lỗi cập nhật phòng ban cha`);return r.parentDepartment},

  async deleteParentDepartment(e){let t=await(await apiFetch(`${API_BASE}/parent-departments/${e}`,{method:`DELETE`})).json();if(!t.success)throw Error(t.error||`Lỗi xóa phòng ban cha`)},

  async deleteAllParentDepartments(){let e=await(await apiFetch(`${API_BASE}/parent-departments`,{method:`DELETE`})).json();if(!e.success)throw Error(e.error||`Lỗi xóa tất cả phòng ban cha`)},

  async reorderParentDepartments(e){let t=await(await apiFetch(`${API_BASE}/parent-departments/reorder`,{method:`PUT`,headers:{"Content-Type":`application/json`},body:JSON.stringify({orders:e})})).json();if(!t.success)throw Error(t.error||`Lỗi cập nhật thứ tự phòng ban cha`)},

  async saveTemplate(e){let t=await(await apiFetch(`${API_BASE}/templates`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)})).json();if(!t.success)throw Error(t.error||`Lỗi lưu mẫu thẻ`);return{id:t.id}},

  async deleteTemplate(e){let t=await(await apiFetch(`${API_BASE}/templates/${e}`,{method:`DELETE`})).json();if(!t.success)throw Error(t.error||`Lỗi xóa mẫu thẻ`)},

  async saveImportLog(e){let t=await(await apiFetch(`${API_BASE}/import-logs`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)})).json();if(!t.success)throw Error(t.error||`Lỗi lưu nhật ký import`);return t.log},

  async savePrintLog(e){let t=await(await apiFetch(`${API_BASE}/print-logs`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)})).json();if(!t.success)throw Error(t.error||`Lỗi lưu nhật ký in`);return t.log},

  async saveSettings(e){let t=await(await apiFetch(`${API_BASE}/settings`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)})).json();if(!t.success)throw Error(t.error||`Lỗi lưu cài đặt`);return t.settings},

  async clearAllHistory(){let e=await(await apiFetch(`${API_BASE}/history/clear`,{method:`POST`,headers:{"Content-Type":`application/json`}})).json();if(!e.success)throw Error(e.error||`Lỗi xóa lịch sử`)},

  async getDocumentTemplates(){let e=await(await apiFetch(`${API_BASE}/document-templates`)).json();if(!e.success)throw Error(e.error||`Lỗi tải danh sách mẫu văn bản`);return e.templates||[]},

  async saveDocumentTemplate(e){let t=await(await apiFetch(`${API_BASE}/document-templates`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)})).json();if(!t.success)throw Error(t.error||`Lỗi lưu mẫu văn bản`);return t.template},

  async deleteDocumentTemplate(e){let t=await(await apiFetch(`${API_BASE}/document-templates/${e}`,{method:`DELETE`})).json();if(!t.success)throw Error(t.error||`Lỗi xóa mẫu văn bản`)},

  async parseDocxFile(e){let t=await(await apiFetch(`${API_BASE}/document-templates/parse-docx`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({fileBase64:e})})).json();if(!t.success)throw Error(t.error||`Lỗi đọc file Word`);return{contentHtml:t.contentHtml,rawText:t.rawText}},

  async getResignationApplications(){let e=await(await apiFetch(`${API_BASE}/resignation-applications`)).json();if(!e.success)throw Error(e.error||`Lỗi tải danh sách đơn nghỉ việc`);return e.applications||[]},

  async saveResignationApplication(e){let t=await(await apiFetch(`${API_BASE}/resignation-applications`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)})).json();if(!t.success)throw Error(t.error||`Lỗi lưu đơn xin nghỉ việc`);return t.application},

  async deleteResignationApplication(e){let t=await(await apiFetch(`${API_BASE}/resignation-applications/${e}`,{method:`DELETE`})).json();if(!t.success)throw Error(t.error||`Lỗi xóa đơn xin nghỉ việc`);return t},

  async restoreEmployeeStatus(e){let t=await(await apiFetch(`${API_BASE}/employees/restore-status`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(e)})).json();if(!t.success)throw Error(t.error||`Lỗi khôi phục trạng thái nhân viên`);return t},

  async batchTerminateAndResign(e: Array<Record<string, unknown>>, mode: 'current' | 'pre_software' = 'current'){let t=await(await apiFetch(`${API_BASE}/employees/batch-terminate-and-resign`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({items:e,mode})})).json();if(!t.success)throw Error(t.error||`Lỗi xử lý import danh sách giảm`);return t;},

  // ===========================================================================
  // QUẢN LÝ BIẾN ĐỘNG NHÂN SỰ (THUYÊN CHUYỂN, BỔ NHIỆM, MIỄN NHIỆM, ĐIỀU ĐỘNG)
  // ===========================================================================
  async getAppointments(params?: {
    type?: string;
    search?: string;
    position?: string;
    department?: string;
    branch?: string;
    status?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<{ decisions: AppointmentDecision[]; expiredDispatches: ExpiredDispatchAlert[] }> {
    const qs = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v) qs.set(k, v);
      });
    }
    const res = await apiFetch(`${API_BASE}/appointments${qs.toString() ? `?${qs.toString()}` : ''}`);
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi tải danh sách biến động nhân sự');
    }
    return {
      decisions: json.decisions || [],
      expiredDispatches: json.expiredDispatches || [],
    };
  },

  async createAppointment(
    payload: Record<string, unknown>,
    userRole: UserRole = 'admin'
  ): Promise<{ decision: AppointmentDecision; message: string }> {
    const res = await apiFetch(`${API_BASE}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-role': userRole },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi tạo quyết định biến động');
    }
    return { decision: json.decision, message: json.message };
  },

  async updateAppointment(
    id: string,
    payload: Record<string, unknown>,
    userRole: UserRole = 'admin'
  ): Promise<{ decision: AppointmentDecision; message: string }> {
    const res = await apiFetch(`${API_BASE}/appointments/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-user-role': userRole },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi cập nhật biến động nhân sự');
    }
    return { decision: json.decision, message: json.message };
  },

  async submitAppointment(
    id: string,
    userRole: UserRole = 'admin'
  ): Promise<{ decision: AppointmentDecision; message: string }> {
    const res = await apiFetch(`${API_BASE}/appointments/${encodeURIComponent(id)}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-role': userRole },
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi gửi duyệt quyết định');
    }
    return { decision: json.decision, message: json.message };
  },

  async approveAppointment(
    id: string,
    approverName = '',
    userRole: UserRole = 'admin'
  ): Promise<{ decision: AppointmentDecision; message: string }> {
    const res = await apiFetch(`${API_BASE}/appointments/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-role': userRole },
      body: JSON.stringify({ approverName }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi phê duyệt quyết định');
    }
    return { decision: json.decision, message: json.message };
  },

  async cancelAppointment(
    id: string,
    cancelReason = '',
    userRole: UserRole = 'admin'
  ): Promise<{ decision: AppointmentDecision; message: string }> {
    const res = await apiFetch(`${API_BASE}/appointments/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-role': userRole },
      body: JSON.stringify({ cancelReason }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi hủy quyết định');
    }
    return { decision: json.decision, message: json.message };
  },

  async deleteAppointment(id: string, userRole: UserRole = 'admin'): Promise<void> {
    const res = await apiFetch(`${API_BASE}/appointments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'x-user-role': userRole },
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi xóa biến động nhân sự');
    }
  },

  async getMovementLogs(id: string): Promise<MovementLogItem[]> {
    const res = await apiFetch(`${API_BASE}/appointments/${encodeURIComponent(id)}/logs`);
    const json = await res.json();
    if (!res.ok || !json.success) return [];
    return json.logs || [];
  },

  async getPositionHistories(params?: {
    employeeId?: string;
    search?: string;
    movementType?: string;
  }): Promise<PositionHistoryItem[]> {
    const qs = new URLSearchParams();
    if (params?.employeeId) qs.set('employeeId', params.employeeId);
    if (params?.search) qs.set('search', params.search);
    if (params?.movementType) qs.set('movementType', params.movementType);
    const res = await apiFetch(`${API_BASE}/appointments/position-histories${qs.toString() ? `?${qs.toString()}` : ''}`);
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi tải lịch sử biến động');
    }
    return json.histories || [];
  },

  async getEmployeePositionHistory(employeeId: string): Promise<{
    employee: { id: string; msnv: string; fullName: string; department: string; donVi?: string; chucVu: string; congViec?: string; ngayVao: string };
    histories: PositionHistoryItem[];
    decisions: AppointmentDecision[];
    logs: MovementLogItem[];
  }> {
    const res = await apiFetch(`${API_BASE}/appointments/by-employee/${encodeURIComponent(employeeId)}`);
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi tải lịch sử biến động nhân sự');
    }
    return {
      employee: json.employee,
      histories: json.histories || [],
      decisions: json.decisions || [],
      logs: json.logs || [],
    };
  },

  getAppointmentAttachmentUrl(id: string, download = false): string {
    return `${API_BASE}/appointments/${encodeURIComponent(id)}/attachment${download ? '?download=1' : ''}`;
  },

  // ===========================================================================
  // HỘI NHẬP NHÂN SỰ (ONBOARDING WAITLIST)
  // ===========================================================================
  async getOnboardingDocumentTypes(): Promise<OnboardingDocumentType[]> {
    const res = await apiFetch(`${API_BASE}/onboarding/document-types`);
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi tải danh mục giấy tờ hội nhập');
    }
    return json.documentTypes || [];
  },

  async checkOnboardingCccd(cccd: string, excludeId?: string): Promise<OnboardingCccdCheckResult> {
    const qs = excludeId ? `?excludeId=${encodeURIComponent(excludeId)}` : '';
    const res = await apiFetch(`${API_BASE}/onboarding/check-cccd/${encodeURIComponent(cccd.trim())}${qs}`);
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi kiểm tra CCCD');
    }
    return json;
  },

  async getOnboardingCandidates(params?: {
    search?: string;
    status?: string;
    docStatus?: string;
    viTri?: string;
    fromDate?: string;
    toDate?: string;
    scheduleFilter?: string;
    trainingPlanId?: string;
  }): Promise<{ candidates: OnboardingCandidate[]; summary: OnboardingSummary }> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status) qs.set('status', params.status);
    if (params?.docStatus) qs.set('docStatus', params.docStatus);
    if (params?.viTri) qs.set('viTri', params.viTri);
    if (params?.fromDate) qs.set('fromDate', params.fromDate);
    if (params?.toDate) qs.set('toDate', params.toDate);
    if (params?.scheduleFilter) qs.set('scheduleFilter', params.scheduleFilter);
    if (params?.trainingPlanId) qs.set('trainingPlanId', params.trainingPlanId);
    const res = await apiFetch(`${API_BASE}/onboarding/candidates${qs.toString() ? `?${qs.toString()}` : ''}`);
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi tải danh sách chờ hội nhập');
    }
    return {
      candidates: json.candidates || [],
      summary: json.summary || {
        totalCount: 0,
        waitingCount: 0,
        convertedCount: 0,
        dueTodayCount: 0,
        overdueCount: 0,
        missingDocsCount: 0,
      },
    };
  },

  async getOnboardingCandidateDetail(id: string): Promise<{
    candidate: OnboardingCandidate;
    documents: OnboardingCandidateDocument[];
    callLogs: OnboardingCallLog[];
    statusLogs: OnboardingStatusLog[];
  }> {
    const res = await apiFetch(`${API_BASE}/onboarding/candidates/${encodeURIComponent(id)}`);
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi tải chi tiết hồ sơ ứng viên');
    }
    return {
      candidate: json.candidate,
      documents: json.documents || [],
      callLogs: json.callLogs || [],
      statusLogs: json.statusLogs || [],
    };
  },

  async createOnboardingCandidate(
    payload: Omit<Partial<OnboardingCandidate>, 'documents'> & {
      documents?: Array<{ docTypeId: string; isSubmitted: boolean; note?: string }>;
    },
    userRole: UserRole = 'admin'
  ): Promise<OnboardingCandidate> {
    const res = await apiFetch(`${API_BASE}/onboarding/candidates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': userRole,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi tạo hồ sơ chờ hội nhập');
    }
    return json.candidate;
  },

  async updateOnboardingCandidate(
    id: string,
    payload: Partial<OnboardingCandidate> & { statusReason?: string },
    userRole: UserRole = 'admin'
  ): Promise<OnboardingCandidate> {
    const res = await apiFetch(`${API_BASE}/onboarding/candidates/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': userRole,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi cập nhật hồ sơ ứng viên');
    }
    return json.candidate;
  },

  async deleteOnboardingCandidate(id: string, userRole: UserRole = 'admin'): Promise<void> {
    const res = await apiFetch(`${API_BASE}/onboarding/candidates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'x-user-role': userRole },
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi xóa hồ sơ ứng viên');
    }
  },

  async updateOnboardingDocuments(
    candidateId: string,
    documents: Array<{
      docTypeId: string;
      docName?: string;
      isSubmitted: boolean;
      note?: string;
      fileDataBase64?: string;
      fileName?: string;
      fileMime?: string;
      removeFile?: boolean;
    }>,
    updatedBy?: string,
    userRole: UserRole = 'admin'
  ): Promise<{ docStatus: string; documents: OnboardingCandidateDocument[] }> {
    const res = await apiFetch(`${API_BASE}/onboarding/candidates/${encodeURIComponent(candidateId)}/documents`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': userRole,
      },
      body: JSON.stringify({ documents, updatedBy }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi cập nhật giấy tờ hồ sơ');
    }
    return {
      docStatus: json.docStatus,
      documents: json.documents || [],
    };
  },

  getOnboardingDocFileUrl(docId: string, download = false): string {
    return `${API_BASE}/onboarding/documents/${encodeURIComponent(docId)}/file${download ? '?download=1' : ''}`;
  },

  async addOnboardingCallLog(
    candidateId: string,
    payload: {
      calledAt?: string;
      callerName: string;
      callResult: string;
      note?: string;
      nextContactDate?: string | null;
      updateNextContactDate?: boolean;
      newStatus?: string;
    },
    userRole: UserRole = 'admin'
  ): Promise<{ candidate: OnboardingCandidate; callLogs: OnboardingCallLog[] }> {
    const res = await apiFetch(`${API_BASE}/onboarding/candidates/${encodeURIComponent(candidateId)}/call-logs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': userRole,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi lưu lịch sử cuộc gọi');
    }
    return {
      candidate: json.candidate,
      callLogs: json.callLogs || [],
    };
  },

  async updateOnboardingSchedule(
    candidateId: string,
    nextContactDate: string | null,
    updatedBy?: string,
    userRole: UserRole = 'admin'
  ): Promise<OnboardingCandidate> {
    const res = await apiFetch(`${API_BASE}/onboarding/candidates/${encodeURIComponent(candidateId)}/schedule`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': userRole,
      },
      body: JSON.stringify({ nextContactDate, updatedBy }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi cập nhật lịch liên hệ');
    }
    return json.candidate;
  },

  async updateOnboardingStatus(
    candidateId: string,
    status: string,
    reason?: string,
    changedBy?: string,
    userRole: UserRole = 'admin'
  ): Promise<OnboardingCandidate> {
    const res = await apiFetch(`${API_BASE}/onboarding/candidates/${encodeURIComponent(candidateId)}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': userRole,
      },
      body: JSON.stringify({ status, reason, changedBy }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi cập nhật trạng thái ứng viên');
    }
    return json.candidate;
  },

  async getNextMsnv(): Promise<string> {
    const res = await apiFetch(`${API_BASE}/onboarding/next-msnv`);
    const json = await res.json();
    return json.nextMsnv || '91001';
  },

  async getOnboardingHeadcountSummary(): Promise<Array<{ department: string; activeCount: number }>> {
    const res = await apiFetch(`${API_BASE}/onboarding/headcount-summary`);
    const json = await res.json();
    return json.headcount || [];
  },

  async convertOnboardingToEmployee(
    candidateId: string,
    payload: {
      msnv: string;
      divisionId?: string;
      khoi?: string;
      departmentId?: string;
      phongBan: string;
      kyHieuPb?: string;
      subDepartmentId?: string;
      phongBanCon?: string;
      department: string;
      chucVu: string;
      congViec: string;
      joinDate: string;
      donVi?: string;
      tinhTrang?: string;
      loaiHd?: string;
      convertedBy?: string;
    },
    userRole: UserRole = 'admin'
  ): Promise<{ candidate: OnboardingCandidate; employee: Employee; message: string }> {
    const res = await apiFetch(`${API_BASE}/onboarding/candidates/${encodeURIComponent(candidateId)}/convert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': userRole,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi tiếp nhận nhân sự chính thức');
    }
    return json;
  },

  // ===========================================================================
  // KẾ HOẠCH ĐÀO TẠO (TRAINING PLANS)
  // ===========================================================================
  async getTrainingPlans(params?: {
    search?: string;
    status?: string;
  }): Promise<{ plans: TrainingPlan[]; summary: TrainingPlanSummary }> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status) qs.set('status', params.status);
    const res = await apiFetch(`${API_BASE}/training-plans${qs.toString() ? `?${qs.toString()}` : ''}`);
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi tải danh sách kế hoạch đào tạo');
    }
    return {
      plans: json.plans || [],
      summary: json.summary || { totalPlans: 0, totalTarget: 0, totalRecruited: 0, totalShortage: 0 },
    };
  },

  async getTrainingPlanDetail(id: string): Promise<{
    plan: TrainingPlan;
    candidates: Array<OnboardingCandidate & { isCounted: boolean }>;
  }> {
    const res = await apiFetch(`${API_BASE}/training-plans/${encodeURIComponent(id)}`);
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi tải chi tiết kế hoạch đào tạo');
    }
    return {
      plan: json.plan,
      candidates: json.candidates || [],
    };
  },

  async createTrainingPlan(
    payload: Partial<TrainingPlan>,
    userRole: UserRole = 'admin'
  ): Promise<TrainingPlan> {
    const res = await apiFetch(`${API_BASE}/training-plans`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': userRole,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi tạo kế hoạch đào tạo');
    }
    return json.plan;
  },

  async updateTrainingPlan(
    id: string,
    payload: Partial<TrainingPlan>,
    userRole: UserRole = 'admin'
  ): Promise<TrainingPlan> {
    const res = await apiFetch(`${API_BASE}/training-plans/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': userRole,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi cập nhật kế hoạch đào tạo');
    }
    return json.plan;
  },

  async deleteTrainingPlan(id: string, userRole: UserRole = 'admin'): Promise<void> {
    const res = await apiFetch(`${API_BASE}/training-plans/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'x-user-role': userRole },
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi xóa kế hoạch đào tạo');
    }
  },

  async assignCandidatesToTrainingPlan(
    planId: string,
    candidateIds: string[],
    userRole: UserRole = 'admin'
  ): Promise<TrainingPlan> {
    const res = await apiFetch(`${API_BASE}/training-plans/${encodeURIComponent(planId)}/assign-candidates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': userRole,
      },
      body: JSON.stringify({ candidateIds }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi thêm ứng viên vào kế hoạch đào tạo');
    }
    return json.plan;
  },

  async removeCandidateFromTrainingPlan(
    planId: string,
    candidateId: string,
    userRole: UserRole = 'admin'
  ): Promise<TrainingPlan> {
    const res = await apiFetch(`${API_BASE}/training-plans/${encodeURIComponent(planId)}/remove-candidate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': userRole,
      },
      body: JSON.stringify({ candidateId }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi loại bỏ ứng viên khỏi kế hoạch đào tạo');
    }
    return json.plan;
  },

  async deployTrainingPlan(
    planId: string,
    payload: {
      loaiHd: string;
      joinDate: string;
      donVi?: string;
      divisionId?: string;
      khoi?: string;
      departmentId?: string;
      phongBan?: string;
      subDepartmentId?: string;
      phongBanCon?: string;
      chucVu?: string;
      congViec?: string;
      deployedBy?: string;
    },
    userRole: UserRole = 'admin'
  ): Promise<{
    plan: TrainingPlan;
    deployedCount: number;
    deployedEmployees: Employee[];
    skippedCandidates: Array<{ id: string; fullName: string; reason: string }>;
    message: string;
  }> {
    const res = await apiFetch(`${API_BASE}/training-plans/${encodeURIComponent(planId)}/deploy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': userRole,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Lỗi triển khai kế hoạch hội nhập');
    }
    return json;
  },

  async exportEmployeePhotosZip(): Promise<{ blob: Blob; filename: string; count: number }> {
    const res = await apiFetch(`${API_BASE}/employees/export-photos`);
    if (!res.ok) {
      let message = `Lỗi xuất hình ảnh nhân viên (HTTP ${res.status})`;
      try {
        const errJson = await res.json();
        if (errJson?.error) message = errJson.error;
      } catch {
        // ignore non-JSON error
      }
      throw new Error(message);
    }
    const disposition = res.headers.get('Content-Disposition') || '';
    const filenameMatch = disposition.match(/filename="?([^"]+)"?/i);
    const filename = filenameMatch?.[1] || `Hinh_Nhan_Vien_${new Date().toISOString().slice(0, 10)}.zip`;
    const countHeader = Number(res.headers.get('X-Exported-Count') || '0');
    const blob = await res.blob();
    return {
      blob,
      filename,
      count: Number.isFinite(countHeader) ? countHeader : 0,
    };
  },

  // ===========================================================================
  // QUẢN LÝ DỮ LIỆU HỆ THỐNG & RESET DỰ ÁN (CHỈ ADMIN CHÍNH)
  // ===========================================================================
  async getSystemResetPreview() {
    const res = await apiFetch(`${API_BASE}/system-reset/preview`);
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || `Không thể phân tích dữ liệu hệ thống (HTTP ${res.status})`);
    }
    return json;
  },

  async verifyAndCreateSystemBackup(password: string, confirmationPhrase: string) {
    const res = await apiFetch(`${API_BASE}/system-reset/verify-and-backup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, confirmationPhrase }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || `Xác thực hoặc sao lưu SQL thất bại (HTTP ${res.status})`);
    }
    return json;
  },

  async downloadSystemBackupFile(fileName: string, resetToken: string): Promise<Blob> {
    const res = await apiFetch(
      `${API_BASE}/system-reset/download-backup/${encodeURIComponent(fileName)}?resetToken=${encodeURIComponent(resetToken)}`,
      {
        headers: {
          'x-reset-token': resetToken,
        },
      }
    );
    if (!res.ok) {
      let msg = `Không thể tải file backup (HTTP ${res.status})`;
      try {
        const err = await res.json();
        if (err?.error) msg = err.error;
      } catch {}
      throw new Error(msg);
    }
    return res.blob();
  },

  async executeSystemReset(resetToken: string, confirmedBackupDownloaded: boolean) {
    const res = await apiFetch(`${API_BASE}/system-reset/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetToken, confirmedBackupDownloaded }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || `Thực hiện Reset dữ liệu thất bại (HTTP ${res.status})`);
    }
    return json;
  },
};

export interface UniformCategory {
  id: string;
  code: string;
  name: string;
  description?: string;
  orderIndex: number;
  status: 'active' | 'inactive';
}

export interface UniformItem {
  id: string;
  code: string;
  name: string;
  categoryId?: string | null;
  categoryName?: string;
  itemType: string;
  unit: string;
  description?: string;
  imageUrl?: string;
  status: 'active' | 'inactive';
  note?: string;
  usageCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface UniformSize {
  id: string;
  code: string;
  name: string;
  itemId?: string | null;
  itemCode?: string;
  itemName?: string;
  unit?: string;
  categoryId?: string | null;
  categoryName?: string;
  stockQty?: number;
  issuedQty?: number;
  remainingQty?: number;
  orderIndex: number;
  description?: string;
  status: 'active' | 'inactive';
  usageCount?: number;
}

export interface EmployeeUniformSize {
  id: string;
  employeeId: string;
  msnv: string;
  fullName: string;
  department: string;
  jobTitle?: string;
  employeeStatus?: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  categoryId?: string;
  itemType?: string;
  sizeId?: string | null;
  sizeName: string;
  updatedBy?: string;
  note?: string;
  updatedAt?: string;
}

export interface UniformNormDetail {
  id?: string;
  normId?: string;
  itemId: string;
  itemCode?: string;
  itemName?: string;
  unit?: string;
  categoryId?: string;
  quantity: number;
  note?: string;
}

export interface UniformNorm {
  id: string;
  code: string;
  name: string;
  companyName?: string;
  divisionId?: string;
  divisionName?: string;
  departmentId?: string;
  departmentName?: string;
  subDepartmentId?: string;
  subDepartmentName?: string;
  subDepartmentIds?: string[];
  subDepartmentNames?: string[];
  jobTitle?: string;
  employeeGroup?: string;
  cycleType: 'yearly' | 'onboarding' | '6_months' | '2_years' | 'custom' | string;
  cycleMonths: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
  priority: number;
  conditionNote?: string;
  isExceptionAllowed: boolean;
  status: 'active' | 'inactive';
  version: number;
  details: UniformNormDetail[];
  conflictWith?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface UniformNormPreviewRow {
  employeeId: string;
  msnv: string;
  fullName: string;
  department: string;
  jobTitle: string;
  normId: string;
  normCode: string;
  normName: string;
  hasConflict: boolean;
  conflictNorms: string[];
  items: Array<{
    itemId: string;
    itemName: string;
    unit: string;
    quantity: number;
  }>;
}

export interface UniformCampaign {
  id: string;
  code: string;
  name: string;
  year: number;
  campaignType: 'periodic' | 'new_hire' | 'supplement' | 'replacement' | 'special' | string;
  scopeType: 'company' | 'branch' | 'department' | 'group' | 'selected' | string;
  scopeConfig?: {
    branch?: string;
    departmentId?: string;
    departmentName?: string;
    subDepartmentId?: string;
    subDepartmentName?: string;
    jobTitle?: string;
    employeeGroup?: string;
    employeeIds?: string[];
    excludedEmployeeIds?: string[];
    includeResigned?: boolean;
  };
  startDate: string;
  endDate?: string | null;
  expectedDate?: string | null;
  picName?: string;
  note?: string;
  status: 'draft' | 'in_progress' | 'completed' | 'cancelled';
  employeeCount?: number;
  totalPlanned?: number;
  totalIssued?: number;
  totalShortage?: number;
  missingSizeEmployees?: number;
  createdAt?: string;
}

export interface UniformCampaignEmployee {
  id: string;
  employeeId: string;
  msnv: string;
  fullName: string;
  department: string;
  jobTitle: string;
  joinDate: string;
  employeeStatus: string;
  appliedNormId?: string;
  appliedNormName?: string;
  hasSizeWarning: boolean;
  isManual: boolean;
  note?: string;
}

export interface UniformAllocation {
  id: string;
  campaignId: string;
  campaignEmployeeId: string;
  employeeId: string;
  msnv: string;
  fullName: string;
  department: string;
  jobTitle: string;
  joinDate: string;
  employeeStatus: string;
  appliedNormName?: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  categoryId?: string;
  sizeId?: string | null;
  sizeName: string;
  normQuantity: number;
  previouslyIssuedQty: number;
  remainingAllowanceQty: number;
  plannedQty: number;
  issuedQty: number;
  shortageQty: number;
  status: 'not_issued' | 'partial' | 'completed' | 'declined';
  isManual: boolean;
  note?: string;
}

export interface UniformIssuance {
  id: string;
  issuanceCode: string;
  campaignId?: string | null;
  campaignCode?: string;
  campaignName?: string;
  allocationId?: string | null;
  employeeId: string;
  msnv: string;
  fullName: string;
  department: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  sizeId?: string | null;
  sizeName: string;
  plannedQty: number;
  issuedQty: number;
  transactionType: 'campaign' | 'new_hire' | 'lost' | 'damaged' | 'size_change' | 'supplement' | 'special' | string;
  issuanceDate: string;
  issuedBy: string;
  receiverName: string;
  reason?: string;
  isOverNorm: boolean;
  note?: string;
  status: 'completed' | 'adjusted' | string;
  createdAt?: string;
}

export interface UniformAdjustment {
  id: string;
  issuanceId: string;
  allocationId?: string | null;
  employeeId: string;
  itemId: string;
  sizeName: string;
  adjustmentType: 'return' | 'correction_decrease' | 'correction_increase';
  quantityDelta: number;
  reason: string;
  adjustedBy: string;
  adjustmentDate: string;
  note?: string;
}

export interface UniformDashboardData {
  kpi: {
    totalCampaigns: number;
    activeCampaigns: number;
    completedCampaigns: number;
    totalPlanned: number;
    totalIssued: number;
    totalShortage: number;
    eligibleEmployees: number;
    receivedFullEmployees: number;
    receivedPartialEmployees: number;
    notReceivedEmployees: number;
    completionRate: number;
  };
  charts: {
    byTime: Array<{ month: string; issuedQty: number; txCount: number }>;
    byItem: Array<{ itemName: string; plannedQty: number; issuedQty: number; shortageQty: number }>;
    byDept: Array<{ department: string; plannedQty: number; issuedQty: number; shortageQty: number }>;
    bySize: Array<{ sizeName: string; issuedQty: number; plannedQty: number }>;
  };
}

export interface UniformReportsData {
  byItem: Array<{
    itemId: string;
    itemCode: string;
    itemName: string;
    unit: string;
    plannedQty: number;
    issuedQty: number;
    shortageQty: number;
    supplementQty: number;
    replacementQty: number;
  }>;
  bySize: Array<{
    itemName: string;
    sizeName: string;
    plannedQty: number;
    issuedQty: number;
    shortageQty: number;
  }>;
  byUnit: Array<{
    donVi: string;
    khoi: string;
    department: string;
    jobTitle: string;
    employeeCount: number;
    plannedQty: number;
    issuedQty: number;
    shortageQty: number;
  }>;
}

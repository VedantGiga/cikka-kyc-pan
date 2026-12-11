export type Role = 'KYC_VIEWER' | 'KYC_REVIEWER' | 'KYC_ADMIN'
export type PortalUser = {
  id: string; email: string; name: string; role: Role
  isActive?: boolean; lastLoginAt?: string | null; totpEnabled?: boolean
}
export type SubmissionStatus = 'NAME_PENDING' | 'PENDING_REVIEW' | 'REVIEWED' | 'EXPORTED' | 'VERIFIED' | 'ACTION_REQUIRED' | 'REJECTED'
export const SUBMISSION_STATUSES: SubmissionStatus[] = ['NAME_PENDING', 'PENDING_REVIEW', 'REVIEWED', 'EXPORTED', 'VERIFIED', 'ACTION_REQUIRED', 'REJECTED']
export type TracesResult = 'VALID' | 'INVALID' | 'INOPERATIVE' | 'NAME_MISMATCH' | 'DOB_MISMATCH' | 'UNKNOWN' | null
export type Submission = {
  id: string; userId: string; batchId: string; attempt: number
  firstName: string; lastName: string; fullName: string; dob: string
  panMasked: string; phoneMasked: string | null
  riskFlag: boolean; riskReasons: string[]
  status: SubmissionStatus; tracesResult: TracesResult; tracesReason: string | null
  submittedAt: string; reviewedAt: string | null; reviewedBy: string | null; exportedAt: string | null
  verifiedAt: string | null; bonusCreditedAt: string | null; notes: string | null
}
export type BatchStatus = 'OPEN' | 'CLOSED' | 'EXPORTED' | 'RECONCILED'
export type BatchCounts = {
  total: number; pendingReview: number; namePending?: number; reviewed: number; exported: number
  verified: number; actionRequired: number; rejected: number; flagged: number
}
export type Batch = {
  id: string; date: string; slot: 1 | 2 | 3 | 4; label: string
  windowStart: string; windowEnd: string; status: BatchStatus
  counts: BatchCounts
  exportedAt: string | null; exportedBy: string | null; lastResultAt: string | null
}
export type TimelineEvent = { at: string; action: string; actor: string | null; detail: string | null }
export type UploadSummary = {
  id: string; fileName: string; batchId: string | null; uploadedAt: string; uploadedBy: string
  rows: number; verified: number; failed: number; unmatched: number; alreadyProcessed: number
  errors: { row: number; message: string }[]
}
export type AuditItem = {
  id: string; at: string; actorEmail: string | null; action: string
  targetType: string | null; targetId: string | null; ip: string | null; detail: string | null
}
export type ExportItem = { id: string; batchId: string; scope: string; rowCount: number; createdAt: string; createdBy: string }

export type LoginResponse =
  | { step: 'totp'; challengeToken: string }
  | { step: 'totp_setup'; challengeToken: string; otpauthUrl: string; secret: string }

export type Stats = {
  totals: { pendingReview: number; namePending?: number; exported: number; verified: number; actionRequired: number; rejected: number; bonusCredited: number; flagged: number }
  deltas: { pendingReview: number; exported: number; verified: number; actionRequired: number }
  series: { date: string; submissions: number; verified: number }[]
  statusSplit: { status: SubmissionStatus; count: number }[]
  todayBatches: Batch[]
}

export type SubmissionQuery = {
  batchId?: string; status?: SubmissionStatus | ''; flagged?: boolean; q?: string
  from?: string; to?: string; page?: number; pageSize?: number; sort?: string
}
export type Paged<T> = { items: T[]; total: number; page: number; pageSize: number }
export type SubmissionAction = { action: 'review' | 'reject' | 'note'; reason?: string; note?: string }

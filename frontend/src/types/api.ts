export type AppRole = "patient" | "doctor" | "admin";
export type DataMode = "live" | "demo";
export type Language = "en" | "te" | "hi";

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  role: AppRole;
  user_id: string;
  email?: string | null;
  username?: string;
  full_name: string;
  mrd_no?: string | null;
  is_verified: boolean;
  preferred_language: Language;
}

export interface PatientVitalPoint {
  recorded_at: string;
  systolic_bp_mmhg: number | null;
  diastolic_bp_mmhg?: number | null;
  heart_rate_bpm: number | null;
  spo2_pct?: number | null;
  weight_kg?: number | null;
  bmi?: number | null;
  blood_glucose_mgdl?: number | null;
  hba1c_pct?: number | null;
  provenance?: string;
}

export interface LabResultItem {
  id: string;
  test_name: string;
  value_numeric: number;
  unit: string;
  reference_range?: string | null;
  measured_at: string;
  provenance?: string;
}

export interface RiskFactorItem {
  feature?: string;
  label: string;
  direction?: "increases_risk" | "decreases_risk" | "global_weight" | string;
  shap_value: number;
  contribution?: number;
  scope?: "local_shap" | "global_importance" | string;
}

export interface RiskAssessmentItem {
  id: string;
  prediction_id?: string;
  model_name?: string;
  model_version?: string;
  prediction_target: string;
  prediction_timeframe: string;
  risk_score: number | null;
  risk_category: "Low" | "Medium" | "High" | "Unavailable" | string;
  confidence_score?: number;
  assessed_at: string;
  limitations: string[];
  top_factors: RiskFactorItem[];
  explanation_type?: "local_shap" | "global_importance" | "unavailable" | string;
  explanation_note?: string;
  explanation_summary?: string;
  disclaimer: string;
}

export interface MissingFeatureItem {
  feature: string;
  label: string;
  category: string;
  impact_weight: number;
}

export interface DataQualityInfo {
  tier: string;
  completeness_pct: number;
  confidence_score?: number;
  review_required?: boolean;
  review_flags?: string[];
  missing_features?: MissingFeatureItem[];
  missing_feature_names?: string[];
  issues: string[];
  source?: string;
}

export interface PatientSummaryRow {
  patient_id: string;
  user_id?: string;
  patient_code: string;
  full_name: string;
  age: number | null;
  sex: string | null;
  residence_type?: string | null;
  assessment_type?: string | null;
  risk_score: number | null;
  risk_category: string;
  prediction_target?: string | null;
  priority_status: string;
  completeness_score: number;
  last_updated?: string;
  data_source?: "live" | "demo";
  record_source?: "parquet" | "merged" | "supabase";
}

export interface AssessmentTypeBucket {
  label: string;
  count: number;
  high: number;
}

export interface CohortSourcesInfo {
  parquet_loaded: boolean;
  parquet_rows: number;
  parquet_active_rows: number;
  parquet_patients: number;
  merged_patients: number;
  live_only_patients: number;
  total_merged_patients: number;
  parquet_error?: string | null;
  model_loaded: boolean;
  model_error?: string | null;
}

export interface DoctorOverviewData {
  summary_cards: {
    total_patients: number;
    high_risk: number;
    medium_risk: number;
    low_risk: number;
    unavailable: number;
  };
  risk_distribution: Array<{ name: string; value: number; color: string }>;
  assessments_by_type?: AssessmentTypeBucket[];
  deleted_count?: number;
  cohort_sources?: CohortSourcesInfo;
  priority_patients: Array<{
    patient_id: string;
    patient_code?: string;
    age?: number | null;
    assessment_type?: string | null;
    risk_score?: number | null;
    last_visit?: string | null;
    full_name: string;
    risk_category: string;
    priority_status: string;
  }>;
}

export interface PatientDetailWorkspace {
  patient: {
    patient_id: string;
    user_id?: string;
    patient_code: string;
    full_name: string;
    age: number | null;
    sex: string | null;
    residence_type: string | null;
    phone?: string | null;
    email?: string | null;
  };
  digital_twin: {
    profile_data: Record<string, any>;
    provenance_map: Record<string, string>;
    completeness_score: number;
  };
  data_quality: DataQualityInfo;
  vitals_history: PatientVitalPoint[];
  labs: LabResultItem[];
  risk_assessments: RiskAssessmentItem[];
  risk_trends: Array<{
    model_name: string;
    trend_status: string;
    delta_score: number | null;
    risk_score?: number;
    summary: string;
    recorded_at: string;
  }>;
  trace?: {
    direction: string;
    delta_total: number | null;
    total_encounters: number;
  };
  alerts: Array<{
    id: string;
    rule_code: string;
    severity: string;
    message: string;
    is_acknowledged: boolean;
    created_at: string;
  }>;
  triage: {
    priority_level: string;
    system_suggested?: string;
    triage_score?: number;
    reasons: string[];
    override_reason?: string | null;
    overridden_at?: string | null;
  };
  care_plans: Array<{
    id: string;
    clinical_notes: string;
    follow_up_instructions?: string | null;
    requested_tests?: string[];
    created_by?: string | null;
    created_at: string;
  }>;
  documents: Array<{
    id: string;
    file_name: string;
    document_type: string;
    extracted_confirmed?: boolean;
    shared_with_doctor_id?: string | null;
    storage_provider?: string;
    uploaded_at: string;
  }>;
  care_support: Array<{
    barrier_type?: string;
    resource_title: string;
    resource_details: string;
    verification_required: boolean;
  }>;
  medications?: Array<{
    id: string;
    name: string;
    dosage: string;
    schedule_time: string;
    prescribed_by?: string | null;
    recent_logs?: Array<{ status: string; logged_at: string }>;
  }>;
}

import { DoctorOverviewData, PatientDetailWorkspace, PatientSummaryRow, PatientVitalPoint } from "../types/api";

export interface ClaimRecord {
  id: string;
  claim_id: string;
  service_date: string;
  provider: string;
  diagnosis_codes: string[];
  procedure_code: string;
  claim_type: string;
  billed_amount_inr: number;
  paid_amount_inr: number;
  status: "Approved" | "Pending" | "Denied" | "Settled";
}

export interface EhrRecord {
  id: string;
  encounter_date: string;
  encounter_type: string;
  department: string;
  diagnosis: string;
  medications_prescribed: string[];
  vitals_snapshot: { bp: string; hr: number; temp_c: number; spo2: number };
  notes: string;
}

export interface BehavioralRecord {
  date: string;
  steps: number;
  active_minutes: number;
  sleep_hours: number;
  resting_hr: number;
  medication_adherence_pct: number;
}

export interface SdohProfile {
  income_quintile: number;
  housing_status: string;
  education_level: string;
  employment: string;
  nearest_clinic_km: number;
  transport_barrier: boolean;
  cost_barrier: boolean;
  social_support: string;
  food_security: string;
}

export interface RiskScoreBreakdownItem {
  source: "Claims" | "EHR" | "SDOH" | "Behavioral";
  label: string;
  contribution: number;
  direction: "increases" | "decreases";
}

export interface RiskScoreCalculation {
  timeframe: string;
  target_event: string;
  final_score: number;
  category: "Low" | "Medium" | "High";
  source_weights: Array<{ source: string; weight_pct: number; color: string }>;
  breakdown: RiskScoreBreakdownItem[];
  history: Array<{ date: string; score: number }>;
}

export interface DemoPatientRecord {
  summary: PatientSummaryRow;
  workspace: PatientDetailWorkspace;
  claims: ClaimRecord[];
  ehr: EhrRecord[];
  behavioral: BehavioralRecord[];
  sdoh: SdohProfile;
  riskCalculation: RiskScoreCalculation;
}

const FIRST_NAMES_F = [
  "Asha", "Lakshmi", "Meera", "Sunita", "Kavita", "Padma", "Anitha", "Priya", "Deepa", "Radha",
  "Sita", "Geetha", "Nirmala", "Rekha", "Sarita", "Vijaya", "Bhavani", "Usha", "Shanti", "Kalyani",
];
const FIRST_NAMES_M = [
  "Ramesh", "Suresh", "Venkatesh", "Rajesh", "Mahesh", "Anil", "Prakash", "Mohan", "Kiran", "Arjun",
  "Naresh", "Santosh", "Vijay", "Harish", "Gopal", "Dinesh", "Ravi", "Nagesh", "Srinivas", "Devendra",
];
const LAST_NAMES = [
  "Rao", "Reddy", "Sharma", "Patel", "Verma", "Nair", "Iyer", "Kumar", "Gupta", "Naidu",
  "Desai", "Kulkarni", "Joshi", "Mishra", "Chowdhury", "Singh", "Prasad", "Murthy", "Bhat", "Das",
];
const STATES = [
  "Telangana", "Andhra Pradesh", "Maharashtra", "Karnataka", "Tamil Nadu",
  "Uttar Pradesh", "West Bengal", "Gujarat", "Rajasthan", "Kerala",
];
const ASSESSMENTS = [
  { key: "lasi_glycemic_screening", label: "Glycemic Screening", target: "Elevated HbA1c Risk (>= 6.5%)" },
  { key: "lasi_bp_screening", label: "Blood Pressure Screening", target: "Elevated Blood Pressure Risk (>= 140/90 mmHg)" },
  { key: "lasi_spirometry_screening", label: "Spirometry Screening", target: "Airflow Obstruction Risk (FEV1/FVC < 70%)" },
  { key: "hdhi_in_hospital_mortality", label: "HDHI Cardiac Risk", target: "Inpatient Cardiac Deterioration Risk" },
];

function seededFloat(seed: number, step: number): number {
  const x = Math.sin(seed * 9301 + step * 49297 + 233) * 10000;
  return x - Math.floor(x);
}

function buildDemoRecord(index: number): DemoPatientRecord {
  const idNum = index + 1;
  const isFemale = index % 2 === 0;
  const first = isFemale
    ? FIRST_NAMES_F[index % FIRST_NAMES_F.length]
    : FIRST_NAMES_M[index % FIRST_NAMES_M.length];
  const last = LAST_NAMES[(index * 3 + 7) % LAST_NAMES.length];
  const fullName = `${first} ${last}`;
  const patientCode = `DEM-P-${String(idNum).padStart(3, "0")}`;
  const patientId = `demo-patient-${String(idNum).padStart(3, "0")}`;

  const age = 34 + Math.floor(seededFloat(idNum, 1) * 48); // 34..81
  const sex = isFemale ? "Female" : "Male";
  const isRural = seededFloat(idNum, 2) > 0.42;
  const residence = isRural ? "Rural" : "Urban";
  const stateName = STATES[index % STATES.length];

  const heightCm = Number((150 + seededFloat(idNum, 3) * 28).toFixed(1));
  const bmiBase = 19.5 + seededFloat(idNum, 4) * 13.5;
  const weightKg = Number(((bmiBase * (heightCm / 100) ** 2)).toFixed(1));
  const waistCm = Number((74 + seededFloat(idNum, 5) * 34).toFixed(1));
  const hipCm = Number((88 + seededFloat(idNum, 6) * 26).toFixed(1));

  const sbpBase = Math.round(108 + seededFloat(idNum, 7) * 56);
  const dbpBase = Math.round(68 + seededFloat(idNum, 8) * 30);
  const hrBase = Math.round(64 + seededFloat(idNum, 9) * 32);
  const hba1c = Number((5.1 + seededFloat(idNum, 10) * 3.8).toFixed(1));
  const glucose = Math.round(84 + (hba1c - 5.0) * 32 + seededFloat(idNum, 11) * 20);
  const hb = Number((10.4 + seededFloat(idNum, 12) * 4.5).toFixed(1));
  const cr = Number((0.7 + seededFloat(idNum, 13) * 0.9).toFixed(2));
  const urea = Math.round(18 + seededFloat(idNum, 14) * 26);
  const chol = Math.round(145 + seededFloat(idNum, 15) * 95);
  const trig = Math.round(95 + seededFloat(idNum, 16) * 140);
  const fev1 = Number((1.4 + seededFloat(idNum, 17) * 1.7).toFixed(2));
  const fvc = Number((fev1 / (0.63 + seededFloat(idNum, 18) * 0.22)).toFixed(2));
  const fev1Fvc = Number(((fev1 / fvc) * 100).toFixed(1));
  const pef = Math.round(220 + seededFloat(idNum, 19) * 230);

  const hasDm = hba1c >= 6.5 || seededFloat(idNum, 20) > 0.8;
  const hasHtn = sbpBase >= 140 || dbpBase >= 90 || seededFloat(idNum, 21) > 0.72;
  const hasHeart = age > 62 && seededFloat(idNum, 22) > 0.78;
  const hasCopd = fev1Fvc < 70;
  const smoking = !isFemale && seededFloat(idNum, 23) > 0.62 ? "current" : seededFloat(idNum, 24) > 0.8 ? "former" : "never";
  const activeWeekly = seededFloat(idNum, 25) > 0.35;
  const barrierCost = isRural && seededFloat(idNum, 26) > 0.55;
  const barrierTransport = isRural && seededFloat(idNum, 27) > 0.6;
  const mpce = 1 + Math.floor(seededFloat(idNum, 28) * 5);
  const edu = Math.floor(seededFloat(idNum, 29) * 9);

  // 6 monthly historical observations
  const vitalsHistory: PatientVitalPoint[] = Array.from({ length: 6 }, (_, mIdx) => {
    const dt = new Date(Date.now() - (5 - mIdx) * 30 * 86400000);
    const drift = (mIdx - 2.5) * (seededFloat(idNum, 30 + mIdx) - 0.45) * 4;
    const sbp = Math.round(Math.max(92, Math.min(200, sbpBase + drift)));
    const dbp = Math.round(Math.max(58, Math.min(120, dbpBase + drift * 0.5)));
    const hr = Math.round(Math.max(52, Math.min(125, hrBase + (seededFloat(idNum, 40 + mIdx) - 0.5) * 8)));
    const wt = Number((weightKg + (mIdx - 3) * 0.35).toFixed(1));
    const bmi = Number((wt / ((heightCm / 100) ** 2)).toFixed(1));
    return {
      recorded_at: dt.toISOString(),
      systolic_bp_mmhg: sbp,
      diastolic_bp_mmhg: dbp,
      heart_rate_bpm: hr,
      weight_kg: wt,
      bmi,
      blood_glucose_mgdl: Math.round(glucose + (mIdx - 2) * 3),
      hba1c_pct: Number((hba1c + (mIdx - 2) * 0.05).toFixed(1)),
      provenance: mIdx % 2 === 0 ? "doctor_verified" : "patient_reported",
    };
  });

  // Assign ~8% unavailable to reflect realistic incomplete records
  const isUnavailable = index % 13 === 12;
  const assessMeta = ASSESSMENTS[index % ASSESSMENTS.length];
  let riskScore: number | null = null;
  let riskCategory = "Unavailable";
  if (!isUnavailable) {
    const raw =
      18 +
      (age - 35) * 0.45 +
      (sbpBase >= 140 ? 18 : 0) +
      (hba1c >= 6.5 ? 22 : 0) +
      (fev1Fvc < 70 ? 16 : 0) +
      (smoking === "current" ? 10 : 0) +
      (bmiBase > 28 ? 8 : 0);
    riskScore = Math.round(Math.max(8, Math.min(93, raw)));
    riskCategory = riskScore >= 65 ? "High" : riskScore >= 35 ? "Medium" : "Low";
  }

  const priorityStatus =
    riskCategory === "High"
      ? "Urgent clinical review"
      : riskCategory === "Medium"
      ? "Priority review"
      : riskCategory === "Unavailable"
      ? "Follow-up recommended"
      : "Routine review";

  const completeness = isUnavailable ? 42 : Math.round(78 + seededFloat(idNum, 50) * 20);
  const lastVisitIso = vitalsHistory[vitalsHistory.length - 1].recorded_at;

  const summary: PatientSummaryRow = {
    patient_id: patientId,
    patient_code: patientCode,
    full_name: fullName,
    age,
    sex,
    residence_type: residence,
    assessment_type: assessMeta.label,
    risk_score: riskScore,
    risk_category: riskCategory,
    prediction_target: assessMeta.target,
    priority_status: priorityStatus,
    completeness_score: completeness,
    last_updated: lastVisitIso,
    data_source: "demo",
  };

  const alerts = [];
  if (sbpBase >= 145) {
    alerts.push({
      id: `${patientId}-alt-1`,
      rule_code: "ELEVATED_BP",
      severity: sbpBase >= 160 ? "high" : "medium",
      message: `Systolic blood pressure recorded at ${sbpBase}/${dbpBase} mmHg (synthetic demo alert).`,
      is_acknowledged: index % 4 === 0,
      created_at: lastVisitIso,
    });
  }
  if (hba1c >= 7.0) {
    alerts.push({
      id: `${patientId}-alt-2`,
      rule_code: "ELEVATED_HBA1C",
      severity: hba1c >= 8.0 ? "high" : "medium",
      message: `Demo HbA1c reading at ${hba1c}% requires glycemic follow-up.`,
      is_acknowledged: false,
      created_at: lastVisitIso,
    });
  }

  const careSupport = [];
  if (barrierCost) {
    careSupport.push({
      barrier_type: "financial",
      resource_title: "Ayushman Bharat / PM-JAY Screening Referral (Demo)",
      resource_details: "Verify eligibility for subsidized tertiary cardiac and diabetes follow-up.",
      verification_required: true,
    });
  }
  if (barrierTransport) {
    careSupport.push({
      barrier_type: "transportation",
      resource_title: "eSanjeevani Teleconsultation Option (Demo)",
      resource_details: "Reduce travel burden with scheduled rural teleconsultation follow-ups.",
      verification_required: true,
    });
  }

  // Claims data (utilization, costs, diagnosis codes)
  const claimCount = 2 + (index % 4);
  const CLAIM_PROVIDERS = ["City Care Hospital", "Sunrise Clinic", "Metro Multi-Specialty", "Lifeline Diagnostics"];
  const CLAIM_DIAGS = [["E119"], ["I10", "Z135"], ["J441"], ["E119", "I10"], ["N183"]];
  const CLAIM_PROCS = ["99213", "80053", "93000", "71046", "36415"];
  const claims: ClaimRecord[] = Array.from({ length: claimCount }, (_, c) => {
    const billed = 1200 + Math.round(seededFloat(idNum, 60 + c) * 48000);
    return {
      id: `${patientId}-claim-${c + 1}`,
      claim_id: `CLM-${String(idNum).padStart(3, "0")}-${c + 1}`,
      service_date: new Date(Date.now() - (c * 73 + 15) * 86400000).toISOString(),
      provider: CLAIM_PROVIDERS[(index + c) % CLAIM_PROVIDERS.length],
      diagnosis_codes: CLAIM_DIAGS[(index + c) % CLAIM_DIAGS.length],
      procedure_code: CLAIM_PROCS[(index + c) % CLAIM_PROCS.length],
      claim_type: c % 2 === 0 ? "Outpatient" : "Diagnostics",
      billed_amount_inr: billed,
      paid_amount_inr: Math.round(billed * (0.55 + seededFloat(idNum, 70 + c) * 0.35)),
      status: seededFloat(idNum, 80 + c) > 0.85 ? "Pending" : c === 0 ? "Approved" : "Settled",
    };
  });
  const claimsUtilization = claims.reduce((s, c) => s + c.billed_amount_inr, 0);

  // EHR records (clinical history, encounters, vitals)
  const EHR_DEPTS = ["General Medicine", "Cardiology", "Endocrinology", "Pulmonology"];
  const EHR_DIAGS = [
    "Type 2 Diabetes Mellitus - routine review",
    "Essential Hypertension - controlled",
    "Dyspnea on exertion, COPD surveillance",
    "Hyperlipidemia - lifestyle counseling",
  ];
  const ehr: EhrRecord[] = Array.from({ length: 3 }, (_, e) => ({
    id: `${patientId}-ehr-${e + 1}`,
    encounter_date: new Date(Date.now() - (e * 95 + 30) * 86400000).toISOString(),
    encounter_type: e === 0 ? "Outpatient Visit" : "Follow-up",
    department: EHR_DEPTS[(index + e) % EHR_DEPTS.length],
    diagnosis: EHR_DIAGS[(index + e) % EHR_DIAGS.length],
    medications_prescribed: hasDm && e === 0 ? ["Metformin 500mg BD"] : hasHtn ? ["Amlodipine 5mg OD"] : ["None"],
    vitals_snapshot: {
      bp: `${Math.round(sbpBase + (e - 1) * 4)}/${Math.round(dbpBase + (e - 1) * 2)}`,
      hr: hrBase + (e % 3),
      temp_c: Number((36.4 + seededFloat(idNum, 90 + e) * 0.8).toFixed(1)),
      spo2: 95 + Math.round(seededFloat(idNum, 100 + e) * 4),
    },
    notes: "Stable encounter. Continued current management plan with routine monitoring.",
  }));

  // Behavioral & lifestyle data (wearable inputs, adherence)
  const adherenceBase = 55 + Math.round(seededFloat(idNum, 110) * 45);
  const behavioral: BehavioralRecord[] = vitalsHistory.map((v, m) => ({
    date: v.recorded_at,
    steps: Math.round(2200 + seededFloat(idNum, 120 + m) * 8500 * (activeWeekly ? 1.15 : 0.65)),
    active_minutes: Math.round(8 + seededFloat(idNum, 130 + m) * (activeWeekly ? 42 : 14)),
    sleep_hours: Number((5.4 + seededFloat(idNum, 140 + m) * 3).toFixed(1)),
    resting_hr: Math.round(hrBase - 3 + seededFloat(idNum, 150 + m) * 7),
    medication_adherence_pct: Math.max(20, Math.min(100, adherenceBase + Math.round((seededFloat(idNum, 160 + m) - 0.5) * 14))),
  }));

  // SDOH profile (income, housing, education, access to care)
  const EDUCATION_LABELS = ["No formal schooling", "Primary", "Middle", "Secondary", "Senior Secondary", "Diploma", "Graduate", "Post-graduate"];
  const sdoh: SdohProfile = {
    income_quintile: mpce,
    housing_status: isRural ? "Own rural dwelling" : index % 5 === 0 ? "Rental urban housing" : "Own urban dwelling",
    education_level: EDUCATION_LABELS[Math.min(edu, EDUCATION_LABELS.length - 1)],
    employment: age < 62 ? (index % 7 === 0 ? "Informal sector" : "Employed") : "Not working / retired",
    nearest_clinic_km: isRural ? Number((3 + seededFloat(idNum, 170) * 22).toFixed(1)) : Number((0.5 + seededFloat(idNum, 170) * 3).toFixed(1)),
    transport_barrier: barrierTransport,
    cost_barrier: barrierCost,
    social_support: index % 3 === 0 ? "Lives with extended family" : index % 3 === 1 ? "Lives with spouse" : "Lives alone",
    food_security: mpce <= 2 ? "Marginal (occasional skipping)" : mpce <= 4 ? "Adequate" : "Secure",
  };

  // Risk Score Calculation (predictive modeling framework breakdown)
  const weightMap = [
    { source: "Claims", weight_pct: 30, color: "#1560BD" },
    { source: "EHR", weight_pct: 32, color: "#16A34A" },
    { source: "SDOH", weight_pct: 18, color: "#F59E0B" },
    { source: "Behavioral", weight_pct: 20, color: "#8B5CF6" },
  ];
  const breakdown: RiskScoreBreakdownItem[] = [
    { source: "Claims", label: "Utilization & cost trend", contribution: Number(((claimsUtilization % 900) / 90).toFixed(1)), direction: claimsUtilization > 60000 ? "increases" : "decreases" },
    { source: "Claims", label: "Diagnosis code comorbidity load", contribution: Number((claimCount * 1.3).toFixed(1)), direction: "increases" },
    { source: "EHR", label: "Clinical history severity", contribution: Number(((hasHtn ? 4 : 0) + (hasDm ? 5 : 0) + (hasHeart ? 6 : 0)).toFixed(1)), direction: hasHtn || hasDm || hasHeart ? "increases" : "decreases" },
    { source: "EHR", label: "Lab result abnormalities", contribution: Number((hba1c >= 6.5 ? 5.5 : 1.2).toFixed(1)), direction: hba1c >= 6.5 ? "increases" : "decreases" },
    { source: "SDOH", label: "Access to care barriers", contribution: Number(((barrierCost ? 2.8 : 0) + (barrierTransport ? 2.2 : 0) + (isRural ? 1.6 : 0)).toFixed(1)), direction: barrierCost || barrierTransport ? "increases" : "decreases" },
    { source: "SDOH", label: "Income & education gradient", contribution: Number(((5 - mpce) * 0.9).toFixed(1)), direction: mpce <= 2 ? "increases" : "decreases" },
    { source: "Behavioral", label: "Medication adherence pattern", contribution: Number(((100 - adherenceBase) / 10).toFixed(1)), direction: adherenceBase < 80 ? "increases" : "decreases" },
    { source: "Behavioral", label: "Wearable activity & sleep", contribution: Number((activeWeekly ? 1.4 : 3.6).toFixed(1)), direction: activeWeekly ? "decreases" : "increases" },
  ];
  const riskCalculation: RiskScoreCalculation = {
    timeframe: isUnavailable ? "Not available" : "Next 6 months",
    target_event: assessMeta.target,
    final_score: riskScore ?? 0,
    category: riskCategory === "Medium" ? "Medium" : riskCategory === "High" ? "High" : riskCategory === "Low" ? "Low" : "Medium",
    source_weights: weightMap,
    breakdown,
    history: vitalsHistory.map((v, m) => ({
      date: new Date(v.recorded_at).toLocaleDateString("en-IN", { month: "short" }),
      score: Math.max(5, Math.min(95, Math.round((riskScore ?? 45) + (m - 2.5) * -1.6))),
    })),
  };

  const workspace: PatientDetailWorkspace = {
    patient: {
      patient_id: patientId,
      patient_code: patientCode,
      full_name: fullName,
      age,
      sex,
      residence_type: residence,
      phone: `+91 98${String(10000000 + index * 7919).slice(0, 8)}`,
      email: `${first.toLowerCase()}.${last.toLowerCase()}${idNum}@demo.medivance.in`,
    },
    digital_twin: {
      profile_data: {
        age,
        sex,
        residence_type: residence,
        state: stateName,
        marital_status: age > 28 ? "Married" : "Single",
        education_level: edu,
        currently_working: age < 62,
        height_cm: heightCm,
        weight_kg: weightKg,
        bmi: Number(bmiBase.toFixed(1)),
        waist_cm: waistCm,
        hip_cm: hipCm,
        systolic_bp_mmhg: sbpBase,
        diastolic_bp_mmhg: dbpBase,
        heart_rate_bpm: hrBase,
        diag_hypertension: hasHtn,
        diag_diabetes: hasDm,
        diag_heart_disease: hasHeart,
        diag_stroke: false,
        diag_high_cholesterol: chol > 210,
        diag_ckd: cr > 1.35,
        smoking_status: smoking,
        alcohol_use: !isFemale && seededFloat(idNum, 52) > 0.7 ? "occasional" : "never",
        physically_active_weekly: activeWeekly,
        sleep_trouble_score: 1 + (index % 3),
        mpce_quintile: mpce,
        solid_cooking_fuel: isRural,
        has_health_insurance: !isRural || index % 3 === 0,
        barrier_cost: barrierCost,
        barrier_transport: barrierTransport,
        barrier_facility_access: isRural && index % 4 === 0,
        survey_outpatient_visits_12m: 1 + (index % 5),
        survey_hospitalizations_12m: hasHeart ? 1 : 0,
        fev1_liters: fev1,
        fvc_liters: fvc,
        fev1_fvc_ratio: fev1Fvc,
        pef_l_min: pef,
      },
      provenance_map: {
        age: "demo_synthetic",
        systolic_bp_mmhg: "demo_synthetic",
        diastolic_bp_mmhg: "demo_synthetic",
        heart_rate_bpm: "demo_synthetic",
        bmi: "demo_synthetic",
        survey_outpatient_visits_12m: "survey_utilization_demo",
      },
      completeness_score: completeness,
    },
    data_quality: {
      tier: completeness >= 85 ? "high" : completeness >= 60 ? "medium" : "insufficient",
      completeness_pct: completeness,
      issues: isUnavailable ? ["Missing recent laboratory panel and spirometry readings (Demo)."] : [],
    },
    vitals_history: vitalsHistory,
    labs: [
      { id: `${patientId}-lab1`, test_name: "hba1c_pct", value_numeric: hba1c, unit: "%", reference_range: "< 5.7%", measured_at: lastVisitIso, provenance: "demo_synthetic" },
      { id: `${patientId}-lab2`, test_name: "blood_glucose_mgdl", value_numeric: glucose, unit: "mg/dL", reference_range: "70-100 mg/dL", measured_at: lastVisitIso, provenance: "demo_synthetic" },
      { id: `${patientId}-lab3`, test_name: "haemoglobin_gdl", value_numeric: hb, unit: "g/dL", reference_range: "12.0-16.0 g/dL", measured_at: lastVisitIso, provenance: "demo_synthetic" },
      { id: `${patientId}-lab4`, test_name: "creatinine_mgdl", value_numeric: cr, unit: "mg/dL", reference_range: "0.6-1.2 mg/dL", measured_at: lastVisitIso, provenance: "demo_synthetic" },
      { id: `${patientId}-lab5`, test_name: "urea_mgdl", value_numeric: urea, unit: "mg/dL", reference_range: "15-40 mg/dL", measured_at: lastVisitIso, provenance: "demo_synthetic" },
      { id: `${patientId}-lab6`, test_name: "cholesterol_total", value_numeric: chol, unit: "mg/dL", reference_range: "< 200 mg/dL", measured_at: lastVisitIso, provenance: "demo_synthetic" },
      { id: `${patientId}-lab7`, test_name: "triglycerides_mgdl", value_numeric: trig, unit: "mg/dL", reference_range: "< 150 mg/dL", measured_at: lastVisitIso, provenance: "demo_synthetic" },
    ],
    risk_assessments: isUnavailable
      ? []
      : [
          {
            id: `${patientId}-pred-1`,
            model_name: assessMeta.key,
            model_version: "demo-synthetic-1.0",
            prediction_target: assessMeta.target,
            prediction_timeframe: "Synthetic 6-month demonstration baseline",
            risk_score: riskScore,
            risk_category: riskCategory,
            assessed_at: lastVisitIso,
            limitations: ["This is a sample profile shown for illustration. Real assessments appear once the clinic server is connected."],
            top_factors: [
              { label: "Blood pressure (mmHg)", direction: sbpBase >= 135 ? "increases_risk" : "decreases_risk", shap_value: Number(((sbpBase - 125) * 0.014).toFixed(3)) },
              { label: "Waist circumference (cm)", direction: waistCm > 90 ? "increases_risk" : "decreases_risk", shap_value: Number(((waistCm - 85) * 0.011).toFixed(3)) },
              { label: "Weekly physical activity", direction: activeWeekly ? "decreases_risk" : "increases_risk", shap_value: activeWeekly ? -0.14 : 0.16 },
              { label: "Smoking status", direction: smoking === "current" ? "increases_risk" : "decreases_risk", shap_value: smoking === "current" ? 0.21 : -0.06 },
              { label: "Blood sugar (HbA1c)", direction: hba1c >= 6.5 ? "increases_risk" : "decreases_risk", shap_value: Number(((hba1c - 5.7) * 0.09).toFixed(3)) },
            ],
            explanation_summary: `Sample score for illustration (${riskScore}/100, ${riskCategory} Risk).`,
            disclaimer: "Sample record for illustration only — not a real clinical record.",
          },
        ],
    risk_trends: isUnavailable
      ? []
      : [
          {
            model_name: assessMeta.key,
            trend_status: riskScore && riskScore > 60 ? "deteriorating" : "stable",
            delta_score: riskScore && riskScore > 60 ? 6.2 : -1.5,
            summary: riskScore && riskScore > 60 ? "Vitals drifted slightly upward over past 6 months." : "Measurements remained stable across 6 months.",
            recorded_at: lastVisitIso,
          },
        ],
    alerts,
    triage: {
      priority_level: priorityStatus,
      system_suggested: priorityStatus,
      reasons: riskCategory === "High" ? ["Elevated risk score & abnormal vitals"] : ["Routine schedule"],
    },
    care_plans: [
      {
        id: `${patientId}-cp-1`,
        clinical_notes: `Baseline chronic preventive check for ${fullName}.`,
        follow_up_instructions: "Continue home BP monitoring and review labs in 4 weeks.",
        requested_tests: ["Fasting Blood Glucose", "Lipid Profile"],
        created_at: lastVisitIso,
      },
    ],
    documents: [
      { id: `${patientId}-doc-1`, file_name: `${patientCode}_lab_panel.pdf`, document_type: "lab", uploaded_at: lastVisitIso },
    ],
    care_support: careSupport,
    medications: [
      ...(hasHtn ? [{ id: `${patientId}-med-1`, name: "Amlodipine", dosage: "5 mg", schedule_time: "Morning" }] : []),
      ...(hasDm ? [{ id: `${patientId}-med-2`, name: "Metformin", dosage: "500 mg", schedule_time: "After Dinner" }] : []),
    ],
  };

  return { summary, workspace, claims, ehr, behavioral, sdoh, riskCalculation };
}

export const DEMO_PATIENTS: DemoPatientRecord[] = Array.from({ length: 100 }, (_, i) => buildDemoRecord(i));

export function generateSingleDemoProfile(seedOffset = Math.floor(Math.random() * 900) + 101): DemoPatientRecord {
  return buildDemoRecord(seedOffset);
}

export function computeDemoDoctorOverview(records: DemoPatientRecord[]): DoctorOverviewData {
  const high = records.filter((r) => r.summary.risk_category === "High").length;
  const med = records.filter((r) => r.summary.risk_category === "Medium").length;
  const low = records.filter((r) => r.summary.risk_category === "Low").length;
  const unavail = records.filter((r) => r.summary.risk_category === "Unavailable").length;

  const priority = [...records]
    .sort((a, b) => (b.summary.risk_score ?? -1) - (a.summary.risk_score ?? -1))
    .slice(0, 5)
    .map((r) => ({
      patient_id: r.summary.patient_id,
      patient_code: r.summary.patient_code,
      age: r.summary.age,
      assessment_type: r.summary.assessment_type,
      risk_score: r.summary.risk_score,
      last_visit: r.summary.last_updated,
      full_name: r.summary.full_name,
      risk_category: r.summary.risk_category,
      priority_status: r.summary.priority_status,
    }));

  return {
    summary_cards: {
      total_patients: records.length,
      high_risk: high,
      medium_risk: med,
      low_risk: low,
      unavailable: unavail,
    },
    risk_distribution: [
      { name: "Low Risk", value: low, color: "#16A34A" },
      { name: "Medium Risk", value: med, color: "#F59E0B" },
      { name: "High Risk", value: high, color: "#DC2626" },
      { name: "Unavailable", value: unavail, color: "#94A3B8" },
    ],
    priority_patients: priority,
  };
}

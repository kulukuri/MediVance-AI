import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Please enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export const patientRegisterSchema = z.object({
  full_name: z.string().min(2, "Full name must be at least 2 characters."),
  email: z.string().email("Please enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
  age: z.coerce.number().int().min(18, "Minimum age is 18.").max(120, "Maximum age is 120.").optional().or(z.literal("")),
  sex: z.enum(["Female", "Male", "Other"]),
  residence_type: z.enum(["Urban", "Rural"]),
  phone: z.string().max(32).optional(),
  consent_clinical_monitoring: z.boolean().default(true),
});

export const doctorRegisterSchema = z.object({
  full_name: z.string().min(2, "Full name must be at least 2 characters."),
  email: z.string().email("Please enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
  registration_number: z.string().min(3, "Registration number is required."),
  specialization: z.string().min(2, "Specialization is required."),
  hospital_affiliation: z.string().max(200).optional(),
});

const optionalNum = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
    z.number().min(min, `${label} must be at least ${min}`).max(max, `${label} must be at most ${max}`).optional()
  );

export const healthWizardSchema = z.object({
  age: optionalNum(18, 120, "Age"),
  sex: z.enum(["Female", "Male", "Other"]).optional(),
  residence_type: z.enum(["Urban", "Rural"]).optional(),
  height_cm: optionalNum(100, 230, "Height"),
  weight_kg: optionalNum(20, 220, "Weight"),
  waist_cm: optionalNum(40, 200, "Waist"),
  hip_cm: optionalNum(45, 200, "Hip"),
  systolic_bp_mmhg: optionalNum(50, 260, "Systolic BP"),
  diastolic_bp_mmhg: optionalNum(30, 160, "Diastolic BP"),
  heart_rate_bpm: optionalNum(30, 220, "Heart Rate"),
  diag_hypertension: z.boolean().optional(),
  diag_diabetes: z.boolean().optional(),
  diag_heart_disease: z.boolean().optional(),
  diag_stroke: z.boolean().optional(),
  diag_high_cholesterol: z.boolean().optional(),
  diag_ckd: z.boolean().optional(),
  medications_reported: z.string().optional(),
  lab_hba1c_pct: optionalNum(3, 20, "HbA1c"),
  lab_glucose_mgdl: optionalNum(30, 700, "Blood Glucose"),
  lab_cholesterol_total: optionalNum(50, 600, "Total Cholesterol"),
  lab_fev1_fvc_ratio: optionalNum(10, 100, "FEV1/FVC"),
  smoking_status: z.enum(["never", "former", "current"]).optional(),
  alcohol_use: z.enum(["never", "occasional", "regular"]).optional(),
  physically_active_weekly: z.boolean().optional(),
  sleep_trouble_score: optionalNum(1, 4, "Sleep Trouble"),
  education_level: optionalNum(0, 9, "Education Level"),
  mpce_quintile: optionalNum(1, 5, "Income Quintile"),
  currently_working: z.boolean().optional(),
  solid_cooking_fuel: z.boolean().optional(),
  has_health_insurance: z.boolean().optional(),
  barrier_cost: z.boolean().optional(),
  barrier_transport: z.boolean().optional(),
  barrier_facility_access: z.boolean().optional(),
});

export type HealthWizardFormValues = z.infer<typeof healthWizardSchema>;

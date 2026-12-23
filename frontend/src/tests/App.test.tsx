import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import App from "../App";
import { ConfirmDialog, RiskBadge } from "../components/UIPrimitives";
import { AuthProvider } from "../context/AuthContext";
import { ModeProvider } from "../context/ModeContext";
import { PreferencesProvider } from "../context/PreferencesContext";
import { DEMO_PATIENTS } from "../data/demoPatients";
import { AdminOverview } from "../pages/admin/AdminOverview";
import { DoctorAnalytics } from "../pages/doctor/DoctorAnalytics";
import { DoctorOverview } from "../pages/doctor/DoctorOverview";
import { DoctorPatientDetail } from "../pages/doctor/DoctorPatientDetail";
import { DoctorPatients } from "../pages/doctor/DoctorPatients";
import { PatientHealth } from "../pages/patient/PatientHealth";
import { PatientHome } from "../pages/patient/PatientHome";
import { Route, Routes } from "react-router-dom";
import { useDataMode } from "../context/ModeContext";
import { api } from "../services/api";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PreferencesProvider>
        <ModeProvider>
          <AuthProvider>
            <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{ui}</MemoryRouter>
          </AuthProvider>
        </ModeProvider>
      </PreferencesProvider>
    </QueryClientProvider>
  );
}

describe("MediVance AI Frontend", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage?.clear();
  });

  it("renders full-screen glassmorphism landing page with MediVance AI branding, doctor portrait, and role links", () => {
    window.history.pushState({}, "", "/");
    render(
      <QueryClientProvider client={new QueryClient()}>
        <App />
      </QueryClientProvider>
    );
    expect(screen.getByRole("heading", { name: /Intelligent Healthcare\./i })).toBeInTheDocument();
    expect(screen.getByText(/A Healthier Tomorrow\./i)).toBeInTheDocument();
    expect(screen.getByText(/Predict Early\. Prevent Better\./i)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Indian female physician/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Continue as Patient/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Continue as Doctor/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Admin Login/i })).toBeInTheDocument();
    expect(screen.getByText(/AI Risk Prediction/i)).toBeInTheDocument();
    expect(screen.getByText(/Clear Risk Explanations/i)).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Switch language to te/i));
    expect(screen.getByRole("button", { name: /రోగిగా కొనసాగండి/i })).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Switch language to hi/i));
    expect(screen.getByRole("button", { name: /रोगी के रूप में जारी रखें/i })).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Switch language to en/i));
  });

  it("generates 100 consistent synthetic Indian demo profiles", () => {
    expect(DEMO_PATIENTS).toHaveLength(100);
    expect(DEMO_PATIENTS[0].summary.patient_code).toBe("DEM-P-001");
    expect(DEMO_PATIENTS[0].workspace.vitals_history).toHaveLength(6);
    expect(DEMO_PATIENTS[0].workspace.labs.length).toBeGreaterThanOrEqual(5);
  });

  it("navigates to Patient Portal and toggles between Sign In and Create Account", () => {
    window.history.pushState({}, "", "/auth/patient");
    render(
      <QueryClientProvider client={new QueryClient()}>
        <App />
      </QueryClientProvider>
    );
    expect(screen.getByRole("heading", { name: /Patient Portal/i })).toBeInTheDocument();
    expect(screen.getByText(/Remember Me/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Forgot Password\?/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Create Account$/i }));
    expect(screen.getByPlaceholderText(/Asha Rao/i)).toBeInTheDocument();
  });

  it("handles ConfirmDialog actions and RiskBadge variants", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <div>
        <RiskBadge category="High" />
        <RiskBadge category="Unavailable" />
        <ConfirmDialog open title="Confirm Action" description="Proceed?" onConfirm={onConfirm} onCancel={onCancel} />
      </div>
    );
    expect(screen.getByText("High Risk")).toBeInTheDocument();
    expect(screen.getByText("Assessment Unavailable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Confirm$/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("renders PatientHome 4 vital cards, trends, and risk gauge", async () => {
    vi.spyOn(api, "get")
      .mockResolvedValueOnce({
        patient_name: "Asha Rao",
        risk_assessment: {
          id: "r1",
          risk_score: 28,
          risk_category: "Low",
          prediction_target: "Glycemic Risk",
          assessed_at: "2026-12-15T10:00:00Z",
          follow_up_message: "Keep monitoring your regular readings.",
        },
        blood_pressure: { systolic: 118, diastolic: 78, unit: "mmHg" },
        heart_rate: { bpm: 72, unit: "bpm" },
        next_appointment: null,
      })
      .mockResolvedValueOnce({ vitals: [], labs: [], risk_trends: [] })
      .mockResolvedValueOnce([]);

    renderWithProviders(<PatientHome />);

    await waitFor(() => {
      expect(screen.getByText(/Asha Rao/i)).toBeInTheDocument();
    });
    expect(screen.getByText("118/78")).toBeInTheDocument();
    expect(screen.getByText("72")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Update Health/i })).toBeInTheDocument();
  });

  it("shows single measurement notice instead of artificial trend line when fewer than 2 readings exist", async () => {
    vi.spyOn(api, "get")
      .mockResolvedValueOnce({
        patient_name: "Asha Rao",
        risk_assessment: null,
        blood_pressure: { systolic: 124, diastolic: 80, unit: "mmHg" },
        heart_rate: { bpm: 74, unit: "bpm" },
        next_appointment: null,
      })
      .mockResolvedValueOnce({
        vitals: [{ recorded_at: "2026-12-16T08:00:00Z", systolic_bp_mmhg: 124, diastolic_bp_mmhg: 80, heart_rate_bpm: 74, bmi: 23.4 }],
        labs: [],
        risk_trends: [],
      })
      .mockResolvedValueOnce([]);

    renderWithProviders(<PatientHome />);

    await waitFor(() => {
      expect(screen.getByText(/Single Recorded Measurement/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Insufficient history for a trend chart/i)).toBeInTheDocument();
  });

  it("renders DoctorOverview 4 summary cards, assessment chart, and priority table", async () => {
    vi.spyOn(api, "get")
      .mockResolvedValueOnce({
        summary_cards: { total_patients: 12, high_risk: 2, medium_risk: 4, low_risk: 5, unavailable: 1 },
        risk_distribution: [
          { name: "Low Risk", value: 5, color: "#16A34A" },
          { name: "Medium Risk", value: 4, color: "#F59E0B" },
          { name: "High Risk", value: 2, color: "#DC2626" },
        ],
        priority_patients: [
          { patient_id: "p1", full_name: "Ramesh Kumar", risk_category: "High", priority_status: "Urgent clinical review" },
        ],
      })
      .mockResolvedValueOnce([]);

    renderWithProviders(<DoctorOverview />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Doctor Overview/i })).toBeInTheDocument();
    });
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("Ramesh Kumar")).toBeInTheDocument();
    expect(screen.getByText(/Patient Assessments by Type/i)).toBeInTheDocument();
  });

  it("renders AdminOverview metrics", async () => {
    vi.spyOn(api, "get")
      .mockResolvedValueOnce({
        total_users: 25,
        verified_doctors: 4,
        pending_doctors: 1,
        system_status: { database: "healthy", kafka_mode: "outbox_standby" },
        model_status: { registered_count: 4, production_count: 0, pending_review_count: 4 },
        recent_activity: [],
      })
      .mockResolvedValueOnce([{ role: "patient" }, { role: "patient" }, { role: "doctor" }]);

    renderWithProviders(<AdminOverview />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /System Overview/i })).toBeInTheDocument();
    });
    expect(screen.getByText("25")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("renders PatientHealth 8-step wizard and navigates steps", async () => {
    vi.spyOn(api, "get").mockResolvedValueOnce({
      age: 54,
      sex: "Female",
      residence_type: "Rural",
      systolic_bp_mmhg: 128,
      diastolic_bp_mmhg: 82,
    });

    renderWithProviders(<PatientHealth />);

    await waitFor(() => {
      expect(screen.getByText(/Step 1 of 8/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    expect(screen.getByText(/Step 2 of 8/i)).toBeInTheDocument();
  });

  it("renders DoctorPatients TanStack table with 100 sample profiles and search filtering", async () => {
    const DemoToggleDoctorPatients: React.FC = () => {
      const { setMode } = useDataMode();
      return (
        <div>
          <button type="button" onClick={() => setMode("demo")}>
            Enable Demo
          </button>
          <DoctorPatients />
        </div>
      );
    };

    vi.spyOn(api, "get").mockResolvedValue([]);
    renderWithProviders(<DemoToggleDoctorPatients />);
    fireEvent.click(screen.getByRole("button", { name: /Enable Demo/i }));

    await waitFor(() => {
      expect(screen.getByText(/DEM-P-001/i)).toBeInTheDocument();
    });
    const searchInput = screen.getByPlaceholderText(/Search Patient ID, code, or name/i);
    fireEvent.change(searchInput, { target: { value: "DEM-P-015" } });
    await waitFor(() => {
      expect(screen.getAllByText(/DEM-P-015/i).length).toBeGreaterThan(0);
    });
  });

  it("renders DoctorPatientDetail tabs in sample-data mode", async () => {
    vi.spyOn(api, "get").mockImplementation((path: string) => {
      if (path.includes("/doctor/patients/demo-patient-001")) {
        return Promise.resolve(DEMO_PATIENTS[0].workspace);
      }
      return Promise.resolve([]);
    });
    const DemoTwinHarness: React.FC = () => {
      const { setMode } = useDataMode();
      return (
        <div>
          <button type="button" onClick={() => setMode("demo")}>
            Enable Demo
          </button>
          <Routes>
            <Route path="/doctor/patients/:patientId" element={<DoctorPatientDetail />} />
          </Routes>
        </div>
      );
    };

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PreferencesProvider>
          <ModeProvider>
            <AuthProvider>
              <MemoryRouter
                initialEntries={["/doctor/patients/demo-patient-001"]}
                future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
              >
                <DemoTwinHarness />
              </MemoryRouter>
            </AuthProvider>
          </ModeProvider>
        </PreferencesProvider>
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Enable Demo/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/DEM-P-001/i).length).toBeGreaterThan(0);
    });

    // Far-right header risk indicator displays score out of 100 and opens Risk Assessment tab on click
    const riskIndicatorBtn = screen.getByRole("button", { name: /Open Risk Assessment tab/i });
    expect(riskIndicatorBtn).toBeInTheDocument();
    expect(riskIndicatorBtn.textContent).toMatch(/\/ 100/);

    expect(screen.getByRole("button", { name: /^Laboratory Results$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Why This Score$/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Living Conditions$/i }));
    expect(screen.getByText(/Income Level/i)).toBeInTheDocument();
    // Header risk indicator remains visible across all tabs
    expect(screen.getByRole("button", { name: /Open Risk Assessment tab/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Open Risk Assessment tab/i }));
    expect(screen.getByText(/Supported Outcome Assessments/i)).toBeInTheDocument();

    // Switching demo patient updates header score dynamically (e.g. demo-patient-002)
    fireEvent.change(screen.getByLabelText(/Switch sample patient/i), { target: { value: "demo-patient-002" } });
    await waitFor(() => {
      expect(screen.getAllByText(/DEM-P-002/i).length).toBeGreaterThan(0);
    });
  });

  it("renders DoctorAnalytics with cohort and demo population charts", async () => {
    vi.spyOn(api, "get").mockImplementation((path: string) => {
      if (path === "/api/v1/doctor/dataset-analytics") {
        return Promise.resolve({
          pipeline_flow: [{ step: "Raw Datasets", detail: "LASI + HDHI" }],
          cohorts: [
            {
              key: "hdhi_in_hospital_mortality",
              label: "HDHI In-Hospital Mortality",
              source: "HDHI Admission Data",
              rows: 14845,
              positive_count: 1094,
              positive_rate_pct: 7.37,
              n_features: 54,
              baseline_roc_auc: 0.94,
              calibrated_roc_auc: 0.9966,
              pr_auc: 0.96,
              brier_score: 0.017,
              accuracy: 97.78,
              recall: 0.94,
              precision: 0.92,
              top_features: [{ feature: "ef", label: "EF %", mean_abs_shap: 0.35 }],
              calibration_points: [{ predicted_pct: 10, observed_pct: 10 }],
            },
          ],
        });
      }
      return Promise.resolve([]);
    });

    const DemoAnalyticsHarness: React.FC = () => {
      const { setMode } = useDataMode();
      return (
        <div>
          <button type="button" onClick={() => setMode("demo")}>
            Enable Demo
          </button>
          <DoctorAnalytics />
        </div>
      );
    };

    renderWithProviders(<DemoAnalyticsHarness />);
    fireEvent.click(screen.getByRole("button", { name: /Enable Demo/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Clinical & Dataset Analytics/i })).toBeInTheDocument();
    });
    expect(screen.getByText(/Age Group Risk Stack/i)).toBeInTheDocument();
  });

  it("redirects safely instead of calling backend with a sample patient id", async () => {
    const spy = vi.spyOn(api, "get").mockResolvedValue([]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PreferencesProvider>
          <ModeProvider>
            <AuthProvider>
              <MemoryRouter
                initialEntries={["/doctor/patients/demo-patient-001"]}
                future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
              >
                <Routes>
                  <Route path="/doctor/patients/:patientId" element={<DoctorPatientDetail />} />
                </Routes>
              </MemoryRouter>
            </AuthProvider>
          </ModeProvider>
        </PreferencesProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/No active patient selected/i)).toBeInTheDocument();
    });
    expect(spy).toHaveBeenCalledWith("/api/v1/doctor/patients");
    expect(spy).not.toHaveBeenCalledWith("/api/v1/doctor/patients/demo-patient-001");
  });
});

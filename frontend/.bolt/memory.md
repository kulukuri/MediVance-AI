# Project memory

## Product intent & audience

- RISKWISE-AI: healthcare AI platform for risk prediction across three roles: patients (portal: home, health, appointments, medications, reports, history, profile, risk details/risk assessment, My Claims), doctors (overview, patients list/detail, alerts, appointments, analytics, reports, messages, settings, plus Claims/EHR/Living Conditions/Daily Activity analytics pages), admins (users, models, audit logs, infrastructure).
- Source repo: github.com/meghanapappala/RISKWISE-AI (inspected over the web only, not cloned).
- Risk score per member, auto-classified low/medium/high for care-team prioritization, with visualizations.
- **Risk classification is based on health conditions only** — not claims, costs, or money.
- **Age is not a risk factor** in "Why This Score?" explanations; only modifiable/clinical factors (blood pressure, waist circumference, weekly physical activity, smoking status, blood sugar).
- Demo dataset: 100 sample patients; serves as data layer when the Python backend is unavailable.

## Brand personality & voice

- Trust, clarity, safety-first clinical tone.
- Hard rule: **zero technical jargon anywhere in the UI** — no "Demo/Live Mode", "Digital Twin", "Explainable AI"/"XAI"/"SHAP", "What-If Simulator" (now "What-If Preview"), "SDOH" (now "Living Conditions"), "Workspace", team/model names/versions. Prefer "Why This Score", "What Increased or Lowered the Risk".
- Plain-language explanations; avoid money/claims framing for risk determination; avoid age as an explanatory factor.

## Visual design & UX direction

- React + TypeScript + Vite; landing page, sign-in with role selector, role-specific dashboards with sidebar navigation.
- Charts via recharts (plain-language labels).
- Doctor sidebar has four analytics sections, each a dedicated chart page from the demo dataset.
- Role-based visibility: data-domain views are clinician-facing; patients see their own claims in a friendly "My Claims" view; sensitive social/lifestyle data shown to patients gently contextualized.
- Patient portal top-right: profile card (name + username) opening a panel with personal details, risk level with score out of 100, and link to the full profile page. (Age appears as demographic detail, not as a risk factor.)
- **Patient full profile page rebuilt** to show complete patient details in one place: personal details + risk level (with "See why this score" link to Risk Assessment), My Claims summary (claims submitted, total billed, insurance covered, patient share, link to all claim statements), Living Conditions (income, housing, education, employment, clinic distance, social support, food security), Daily Habits (steps, sleep, medication adherence), health-monitoring consent toggle, dark/light mode switch.
- **Removed from the patient full profile page**: language selector, text size settings, and the messaging panel.
- Patient Risk Assessment: "Why This Score?" lists factors as "Raises your risk" / "Lowers your risk", plus a short plain-language note that risk group is decided by health conditions only.
- Real-time flows via WebSockets (frontend likely consumes for alerts/status).

## Decisions, constraints & rationale

- Preview runs frontend only; Python backend not running — API calls fail, mutations don't persist. Sign-in falls back to a sample-data session when backend is unreachable.
- **Sign-in uses username, not email**, for all three roles. In preview any username works; with backend, username or email accepted.
- **Display name derives from username** (e.g. "asha.rao" → "Asha Rao"); a registered full name takes priority.
- Patient "My Claims" page: summary cards, monthly billed-vs-insurance-paid chart, claim list; no diagnosis-code tables or provider-level cost analytics.
- Patients list: "Open Workspace" renamed to "View"; "Completeness" column removed; "Condition Driving Risk" column added.
- Password strength enforced: min 8 chars with uppercase, lowercase, number; rejects repeated characters, sequences, common passwords — friendly errors. Keep auth references; store no credentials.
- Jargon cleanup applied across landing, footer, doctor pages, settings, reports, patient pages, sample-data messages, research view, headers.
- Doctor "Research Summaries" tab still references population study names in data labels (offered to simplify).
- ML side (backend, not UI-facing): HDHI/LASI models with calibration/evaluation/registration, CSV datasets, MLOps, Docker; README essentially empty.

## Open questions & assumptions

- Should doctor "Research Summaries" data labels be simplified to plain language?
- Should patient claims view link claims to risk factors in explanations, or stay cost/coverage only?
- Whether to clone the repo into the workspace, bring the frontend in, or fill in the README — awaiting user choice.
- Whether to help set up the Python server locally for full persistence (offered).
- Should analytics/patient claims pages read live backend records once connected instead of demo data?
- How username-based sign-in maps to actual patient records when the backend is connected.
- Whether age should also be removed from backend/ML scoring logic, or only from UI explanations.
- With messaging panel removed from the patient profile, does the patient still need any way to contact the care team elsewhere in the portal?
- Assumed: user owns or has rights to this repo.
- Unclear: target deployment environment, design system/tokens, keep vs. redesign existing styling; exact time-frame definitions for risk predictions; how health-conditions-only scoring maps to HDHI/LASI models.
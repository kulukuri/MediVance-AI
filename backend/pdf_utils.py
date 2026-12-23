from __future__ import annotations

import io
from typing import Any


def _pdf_escape(text: str) -> str:
    return (
        str(text or "")
        .encode("latin-1", "replace")
        .decode("latin-1")
        .replace("\\", "\\\\")
        .replace("(", "\\(")
        .replace(")", "\\)")
    )


def build_patient_pdf(detail: dict[str, Any]) -> bytes:
    """Generate a clinical summary PDF using reportlab if available, or a valid minimal PDF fallback."""
    patient = detail.get("patient") or {}
    prof = (detail.get("digital_twin") or {}).get("profile_data") or {}
    ra = (detail.get("risk_assessments") or [{}])[0] if detail.get("risk_assessments") else {}
    dq = detail.get("data_quality") or {}
    triage = detail.get("triage") or {}
    labs = detail.get("labs") or []
    alerts = detail.get("alerts") or []
    care_plans = detail.get("care_plans") or []
    care_support = detail.get("care_support") or []

    lines: list[str] = [
        "MediVance AI / RiskWise AI - Clinical Summary Report",
        "=" * 62,
        f"Patient: {patient.get('full_name', 'N/A')}  |  MRD: {patient.get('patient_id', 'N/A')}",
        f"Age: {patient.get('age', 'N/A')}  |  Sex: {patient.get('sex', 'N/A')}  |  Residence: {patient.get('residence_type', 'N/A')}",
        f"Total Visits: {prof.get('total_visits', 0)}  |  Latest Outcome: {prof.get('outcome', 'N/A')}",
        "",
        "MOSAIC Risk Assessment",
        "-" * 40,
        f"Risk Score: {ra.get('risk_score', 'Unavailable')} / 100 ({ra.get('risk_category', 'Unavailable')})",
        f"Model: {ra.get('model_name', 'MOSAIC_XGBoost_Regularized_ADT')}",
        f"Explanation Mode: {ra.get('explanation_type', 'unavailable')}",
        "",
        "TRUST Data Quality & Confidence",
        "-" * 40,
        f"Tier: {dq.get('tier', 'Low')}  |  Completeness: {dq.get('completeness_pct', 0)}%  |  Confidence: {dq.get('confidence_score', 0)}%",
    ]
    missing = dq.get("missing_feature_names") or []
    if missing:
        lines.append(f"Missing inputs: {', '.join(missing[:6])}")

    lines.extend([
        "",
        "TRIAGE Priority",
        "-" * 40,
        f"Priority: {triage.get('priority_level', 'Routine review')}  |  Score: {triage.get('triage_score', 0)}",
    ])
    if triage.get("override_reason"):
        lines.append(f"Override reason: {triage['override_reason']}")

    if labs:
        lines.extend(["", "Recent Laboratories", "-" * 40])
        for lb in labs[:10]:
            lines.append(f"- {lb.get('test_name')}: {lb.get('value_numeric')} {lb.get('unit', '')} ({lb.get('measured_at', '')})")

    if alerts:
        lines.extend(["", "SHADOW Alerts", "-" * 40])
        for al in alerts[:6]:
            lines.append(f"- [{str(al.get('severity', '')).upper()}] {al.get('message', '')}")

    if care_support:
        lines.extend(["", "CAREBRIDGE Support Recommendations", "-" * 40])
        for cs in care_support[:6]:
            lines.append(f"- {cs.get('resource_title')}: {cs.get('resource_details', '')}")

    if care_plans:
        lines.extend(["", "Care Plans", "-" * 40])
        for cp in care_plans[:4]:
            lines.append(f"- {cp.get('clinical_notes', '')}")

    lines.extend([
        "",
        "Disclaimer: For clinical decision support only; not a standalone diagnosis.",
    ])

    try:  # pragma: no cover
        from reportlab.lib.pagesizes import A4
        from reportlab.pdfgen import canvas

        buf = io.BytesIO()
        c = canvas.Canvas(buf, pagesize=A4)
        width, height = A4
        y = height - 48
        c.setFont("Helvetica-Bold", 14)
        c.drawString(42, y, lines[0])
        y -= 24
        c.setFont("Helvetica", 9.5)
        for line in lines[2:]:
            if y < 48:
                c.showPage()
                y = height - 48
                c.setFont("Helvetica", 9.5)
            c.drawString(42, y, line[:105])
            y -= 13
        c.save()
        return buf.getvalue()
    except Exception:
        # Pure-Python valid PDF 1.4 fallback
        text_ops = ["BT", "/F1 10 Tf", "40 770 Td", "13 TL"]
        for line in lines[:52]:
            text_ops.append(f"({_pdf_escape(line[:98])}) Tj T*")
        text_ops.append("ET")
        stream_data = "\n".join(text_ops).encode("latin-1", "replace")

        objects: list[bytes] = [
            b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
            b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
            b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
            f"4 0 obj << /Length {len(stream_data)} >> stream\n".encode("ascii") + stream_data + b"\nendstream endobj\n",
            b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
        ]
        out = io.BytesIO()
        out.write(b"%PDF-1.4\n")
        offsets = [0]
        for obj in objects:
            offsets.append(out.tell())
            out.write(obj)
        xref_pos = out.tell()
        out.write(f"xref\n0 {len(offsets)}\n".encode("ascii"))
        out.write(b"0000000000 65535 f \n")
        for off in offsets[1:]:
            out.write(f"{off:010d} 00000 n \n".encode("ascii"))
        out.write(
            f"trailer << /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
        )
        return out.getvalue()

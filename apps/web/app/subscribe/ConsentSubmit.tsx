"use client";
// Consent box and Subscribe button: the button stays disabled until the box is ticked (CEO, 19 Dec).
import { useState } from "react";

const gold = "#c9a227", black = "#111111";
const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function ConsentSubmit({ consentText }: { consentText: string }) {
  const [agreed, setAgreed] = useState(false);
  return (
    <>
      <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 20, fontSize: 15, lineHeight: 1.5, color: "#1f2937", cursor: "pointer" }}>
        <input type="checkbox" name="consent" value="yes" required checked={agreed} onChange={(e) => setAgreed(e.target.checked)}
          style={{ marginTop: 4, width: 18, height: 18, accentColor: black }} />
        <span>{consentText}</span>
      </label>
      <button type="submit" disabled={!agreed} aria-disabled={!agreed}
        title={agreed ? undefined : "Tick the box above to subscribe"}
        style={{ marginTop: 22, width: "100%", background: agreed ? black : "#cfcac0", color: agreed ? gold : "#6b6657", border: 0, borderRadius: 6,
          padding: "14px 18px", fontSize: 16, fontWeight: 700, fontFamily: font, cursor: agreed ? "pointer" : "not-allowed" }}>
        Subscribe
      </button>
    </>
  );
}

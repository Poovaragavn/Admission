export interface DeliveryResult {
  status: "not_configured" | "sent" | "failed" | "skipped";
  detail?: string;
}

export async function sendEmailIfConfigured(params: {
  enabledByOrg: boolean;
  to: string;
  subject: string;
  html: string;
}): Promise<DeliveryResult> {
  if (!params.enabledByOrg) {
    return { status: "skipped", detail: "Disabled in organization settings" };
  }
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    return { status: "not_configured", detail: "RESEND_API_KEY or EMAIL_FROM missing" };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return { status: "failed", detail: errText.slice(0, 200) };
    }
    return { status: "sent" };
  } catch (err) {
    return { status: "failed", detail: err instanceof Error ? err.message : "Network error" };
  }
}

export async function sendWhatsAppIfConfigured(params: {
  enabledByOrg: boolean;
  toPhone: string;
  message: string;
}): Promise<DeliveryResult> {
  if (!params.enabledByOrg) {
    return { status: "skipped", detail: "Disabled in organization settings" };
  }
  const token = process.env.WHATSAPP_API_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) {
    return {
      status: "not_configured",
      detail: "WHATSAPP_API_TOKEN or WHATSAPP_PHONE_NUMBER_ID missing",
    };
  }

  try {
    const cleanPhone = params.toPhone.replace(/[^0-9]/g, "");
    const res = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: cleanPhone,
        type: "text",
        text: { body: params.message },
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      return { status: "failed", detail: errText.slice(0, 200) };
    }
    return { status: "sent" };
  } catch (err) {
    return { status: "failed", detail: err instanceof Error ? err.message : "Network error" };
  }
}

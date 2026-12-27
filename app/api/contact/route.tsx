import { Resend } from "resend";
import { NextResponse } from "next/server";
import ContactEmail from "../../components/ContactEmail";
import { CONTACT_LIMITS, EMAIL_PATTERN } from "@/lib/contact";
import { fromThisSite, rateLimiter } from "@/lib/requestGuard";

// Set this to an address on a verified Resend domain
const FROM_ADDRESS = "Portfolio <hello@jkzhou.ca>";
const TO_ADDRESS = "hello@jkzhou.ca";

// Every accepted request can send an email, so the limits are low
const overLimit = rateLimiter({ windowMs: 10 * 60_000, perClient: 5, everyone: 30 });
// Room for every field at its longest, in any script
const MAX_BODY = 40_000;

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function emailBody(props: { name: string; email: string; subject: string; message: string }) {
  return <ContactEmail {...props} />;
}

export async function POST(req: Request) {
  try {
    if (!fromThisSite(req)) return fail("not allowed", 403);
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return fail("message too long", 413);
    if (overLimit(req)) return fail("too many messages, try again later", 429);

    const apiKey = process.env.RESEND_API_KEY;

    if (!apiKey) {
      console.error("RESEND_API_KEY missing");
      return fail("email service not configured", 500);
    }

    const resend = new Resend(apiKey);

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return fail("invalid request", 400);

    const { name, email, subject, message, website } = body;

    // A field people never see. Bots that fill it in are told it worked.
    if (website) return NextResponse.json({ success: true });

    const fields = { name, email, subject, message };
    for (const [field, value] of Object.entries(fields)) {
      if (typeof value !== "string" || !value.trim()) return fail("name, email, subject, and message are required", 400);
      if (value.length > CONTACT_LIMITS[field as keyof typeof CONTACT_LIMITS]) return fail(`${field} is too long`, 400);
    }

    if (!EMAIL_PATTERN.test(email.trim())) return fail("invalid email address", 400);

    const { data, error } = await resend.emails.send({
      from: FROM_ADDRESS,
      to: TO_ADDRESS,
      replyTo: email.trim(),

      subject: `Contact form: ${subject.trim()}`,

      react: emailBody({
        name: name.trim(),
        email: email.trim(),
        subject: subject.trim(),
        message: message.trim(),
      }),
    });

    if (error) {
      console.error("Resend error:", error);
      return fail("failed to send email", 502);
    }

    return NextResponse.json({ success: true, id: data?.id });
  } catch (err) {
    console.error("Contact route error:", err);
    return fail("something went wrong", 500);
  }
}

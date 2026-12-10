import nodemailer from "nodemailer";

export const runtime = "nodejs";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeHeaderValue(value) {
  return value.replace(/[\r\n"]/g, "").trim();
}

// Har email ke beech thoda delay dene ke liye helper
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function POST(req) {
  let transporter;

  try {
    const body = await req.json();
    const {
      senderName,
      senderEmail,
      appPassword,
      recipients,
      subject,
      message,
    } = body ?? {};

    if (
      !senderName?.trim() ||
      !senderEmail?.trim() ||
      !appPassword?.trim() ||
      !recipients?.trim() ||
      !subject?.trim() ||
      !message?.trim()
    ) {
      return Response.json(
        { success: false, error: "Please fill all fields." },
        { status: 400 }
      );
    }

    const cleanSenderEmail = senderEmail.trim().toLowerCase();
    const cleanPassword = appPassword.replace(/\s+/g, "");
    const safeSenderName = sanitizeHeaderValue(senderName);
    const safeSubject = sanitizeHeaderValue(subject);

    const validRecipients = [
      ...new Set(
        recipients
          .split(/[\n,;]+/)
          .map((e) => e.trim().toLowerCase())
          .filter((e) => EMAIL_REGEX.test(e))
      ),
    ];

    if (validRecipients.length === 0) {
      return Response.json(
        { success: false, error: "No valid recipient email addresses found." },
        { status: 400 }
      );
    }

    // Ek hi connection reuse karein (burst parallel connections avoid karein)
    transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: {
        user: cleanSenderEmail,
        pass: cleanPassword,
      },
    });

    await transporter.verify();

    let sent = 0;
    const errors = [];

    // Promise.allSettled ke bajay ek-ek karke delay ke saath bhejein
    for (let i = 0; i < validRecipients.length; i++) {
      const recipient = validRecipients[i];
      const plainText = message.trim();

      // Plain text ke saath clean HTML version bhi bhejein
      const htmlBody = `
        <div style="font-family: Arial, sans-serif; font-size: 15px; line-height: 1.6; color: #222;">
          ${plainText.replace(/\n/g, "<br />")}
        </div>
      `;

      try {
        await transporter.sendMail({
          from: `"${safeSenderName}" <${cleanSenderEmail}>`,
          replyTo: cleanSenderEmail,
          to: recipient,
          subject: safeSubject,
          text: plainText,
          html: htmlBody,
          headers: {
            "X-Priority": "3",
          },
        });
        sent += 1;
      } catch (err) {
        errors.push({
          recipient,
          reason: err?.message || "Delivery failed",
        });
      }

      // Har email ke baad 1.5 - 2.5 second ka random gap (bot behavior kam dikhega)
      if (i < validRecipients.length - 1) {
        const delay = 1500 + Math.floor(Math.random() * 1000);
        await sleep(delay);
      }
    }

    return Response.json({
      success: sent > 0,
      sent,
      failed: validRecipients.length - sent,
      errors,
    });
  } catch (error) {
    console.error("SEND ERROR:", error);
    return Response.json(
      { success: false, error: error?.message || "Failed to send email." },
      { status: 500 }
    );
  } finally {
    if (transporter) {
      transporter.close();
    }
  }
}

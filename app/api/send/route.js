import nodemailer from "nodemailer";

export const runtime = "nodejs";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeHeaderValue(value) {
  return value.replace(/[\r\n"]/g, "").trim();
}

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
      typeof senderName !== "string" ||
      typeof senderEmail !== "string" ||
      typeof appPassword !== "string" ||
      typeof recipients !== "string" ||
      typeof subject !== "string" ||
      typeof message !== "string" ||
      !senderName.trim() ||
      !senderEmail.trim() ||
      !appPassword.trim() ||
      !recipients.trim() ||
      !subject.trim() ||
      !message.trim()
    ) {
      return Response.json(
        {
          success: false,
          error: "Please fill all fields.",
        },
        { status: 400 }
      );
    }

    const cleanSenderEmail = senderEmail.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanSenderEmail)) {
      return Response.json(
        {
          success: false,
          error: "Please enter a valid sender email address.",
        },
        { status: 400 }
      );
    }

    const rawList = [
      ...new Set(
        recipients
          .split(/[\n,;]+/)
          .map((email) => email.trim().toLowerCase())
          .filter(Boolean)
      ),
    ];

    const validRecipients = rawList.filter((email) => EMAIL_REGEX.test(email));
    const invalidRecipients = rawList.filter((email) => !EMAIL_REGEX.test(email));

    if (validRecipients.length === 0) {
      return Response.json(
        {
          success: false,
          error: "No valid recipient email addresses found.",
          invalidRecipients,
        },
        { status: 400 }
      );
    }

    const safeSenderName = sanitizeHeaderValue(senderName);
    const safeSubject = sanitizeHeaderValue(subject);
    const cleanPassword = appPassword.replace(/\s+/g, "");

    transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      pool: true,
      maxConnections: 3,
      maxMessages: 20,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: cleanSenderEmail,
        pass: cleanPassword,
      },
    });

    await transporter.verify();

    const results = await Promise.allSettled(
      validRecipients.map((recipient) =>
        transporter.sendMail({
          from: `"${safeSenderName}" <${cleanSenderEmail}>`,
          to: recipient,
          subject: safeSubject,
          text: message.trim(),
        })
      )
    );

    const errors = [];
    let sent = 0;

    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        sent += 1;
      } else {
        errors.push({
          recipient: validRecipients[index],
          reason: result.reason?.message || "Delivery failed",
        });
      }
    });

    const failed = results.length - sent;

    return Response.json({
      success: sent > 0,
      sent,
      failed,
      invalidRecipients,
      errors,
    });
  } catch (error) {
    console.error("SEND ERROR:", error);

    return Response.json(
      {
        success: false,
        error: error?.message || "Failed to send email.",
      },
      { status: 500 }
    );
  } finally {
    if (transporter) {
      transporter.close();
    }
  }
}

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
      sendAsBcc = true,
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
        {
          success: false,
          error: "Please fill all fields.",
        },
        { status: 400 }
      );
    }

    const cleanSenderEmail = senderEmail.trim().toLowerCase();
    const cleanPassword = appPassword.replace(/\s+/g, "");
    const safeSenderName = sanitizeHeaderValue(senderName);
    const safeSubject = sanitizeHeaderValue(subject);
    const plainText = message.trim();

    if (!EMAIL_REGEX.test(cleanSenderEmail)) {
      return Response.json(
        {
          success: false,
          error: "Please enter a valid sender email address.",
        },
        { status: 400 }
      );
    }

    const recipientList = [
      ...new Set(
        recipients
          .split(/[\n,;]+/)
          .map((email) => email.trim().toLowerCase())
          .filter((email) => EMAIL_REGEX.test(email))
      ),
    ];

    if (recipientList.length === 0) {
      return Response.json(
        {
          success: false,
          error: "No valid recipient email addresses found.",
        },
        { status: 400 }
      );
    }

    transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: cleanSenderEmail,
        pass: cleanPassword,
      },
    });

    await transporter.verify();

    const htmlBody = `
      <div style="font-family: Arial, sans-serif; font-size: 15px; line-height: 1.6; color: #1f2937;">
        ${plainText.replace(/\n/g, "<br />")}
      </div>
    `;

    // Agar sendAsBcc true hai toh ek mail mein BCC ke zariye jayega, warna ek-ek karke alag mail jayega
    if (sendAsBcc) {
      const info = await transporter.sendMail({
        from: `"${safeSenderName}" <${cleanSenderEmail}>`,
        replyTo: cleanSenderEmail,
        to: cleanSenderEmail,
        bcc: recipientList,
        subject: safeSubject,
        text: plainText,
        html: htmlBody,
      });

      return Response.json({
        success: true,
        mode: "bcc",
        sent: recipientList.length,
        failed: 0,
        messageId: info.messageId,
      });
    }

    let sent = 0;
    const errors = [];

    for (const recipient of recipientList) {
      try {
        await transporter.sendMail({
          from: `"${safeSenderName}" <${cleanSenderEmail}>`,
          replyTo: cleanSenderEmail,
          to: recipient,
          subject: safeSubject,
          text: plainText,
          html: htmlBody,
        });
        sent += 1;
      } catch (err) {
        errors.push({
          recipient,
          reason: err?.message || "Delivery failed",
        });
      }
    }

    return Response.json({
      success: sent > 0,
      mode: "individual",
      sent,
      failed: recipientList.length - sent,
      errors,
    });
  } catch (error) {
    console.error("NODEMAILER ERROR:", error);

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

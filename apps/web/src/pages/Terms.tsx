import { Link } from "react-router-dom";
import { LegalPage } from "../components/Site";
import { APP_NAME, PLAN_PRICES, SUPPORT_EMAIL } from "../config";
import { formatPaise } from "../lib/money";

// Plain-language terms. Have them checked by a lawyer before launch.
export default function Terms() {
  const email = <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;
  return (
    <LegalPage path="/terms"
      title="Terms of Use"
      updated="29 December 2026"
      summary={
        <>
          <strong>Short mein:</strong> app imaandari se use karo. Reminder sirf apne customers ko bhejo, aur unka data sambhal ke rakho.
          Free plan free hai; Lite aur Pro UPI se, payment check hone ke baad chalu.
        </>
      }
    >
      <h2>1. About these terms</h2>
      <p>
        By creating an account on {APP_NAME} or using it, you agree to these terms and to our{" "}
        <Link to="/privacy">Privacy Policy</Link>. If you do not agree, please do not use the app.
      </p>

      <h2>2. Who can use it</h2>
      <p>
        You must be 18 or older and use the app for a real business. Give correct details about yourself and your business.
      </p>

      <h2>3. Your account</h2>
      <p>
        Keep your password safe; you are responsible for what is done in your account. If you think someone else has used it, change
        your password and write to {email}. If you invite staff, you decide what role they get, and you are responsible for what they do in
        your shop; remove them when they stop working for you.
      </p>

      <h2>4. Your data and your customers</h2>
      <ul>
        <li>You own the data you add to the app, including your customers&apos; details.</li>
        <li>
          Save only people who are your customers, and let them know you keep their details for orders, service and reminders.
        </li>
        <li>Use this data only for your own business.</li>
      </ul>

      <h2>5. Reminders and messages</h2>
      <ul>
        <li>Send reminders only to your own customers, about their orders, services, AMC, dues or payments.</li>
        <li>No bulk promotions, no spam, and no messages to customers who asked you to stop.</li>
        <li>Follow WhatsApp&apos;s rules. You are responsible for the messages you send.</li>
      </ul>

      <h2>6. Fair use</h2>
      <p>Do not:</p>
      <ul>
        <li>break the law, or upload anything illegal, false or harmful;</li>
        <li>try to see or change another business&apos;s data;</li>
        <li>attack, overload or copy the service, or place fake orders;</li>
        <li>resell the app without our written permission.</li>
      </ul>

      <h2>7. Plans and payments</h2>
      <ul>
        <li>The Free plan costs nothing and has limits, shown on the pricing section of our home page.</li>
        <li>
          Lite costs {formatPaise(PLAN_PRICES.lite.monthly)} a month or {formatPaise(PLAN_PRICES.lite.yearly)} a year. Pro costs{" "}
          {formatPaise(PLAN_PRICES.pro.monthly)} a month or {formatPaise(PLAN_PRICES.pro.yearly)} a year.
        </li>
        <li>
          Lite and Pro are paid in advance by UPI, for 1 month (30 days) or 1 year (365 days). Your plan starts after we check the
          payment, within 24 hours.
        </li>
        <li>If a payment cannot be verified, we reject it and tell you why.</li>
        <li>Prices may change. A change never affects a period you have already paid for.</li>
        <li>When a plan ends, Free limits apply until you renew. Your data stays safe.</li>
        <li>
          Your customers pay you directly: to your UPI ID, or through your own Razorpay account under Razorpay&apos;s terms and fees. We
          never hold that money. Refunds and disputes are between you and your customer.
        </li>
        <li>For any payment problem, including a payment made by mistake, write to {email}.</li>
      </ul>

      <h2>8. The service</h2>
      <p>
        We work to keep the app running and your data safe, but it may sometimes be slow or unavailable, for example during maintenance
        or a problem at one of our providers. We may change or improve features. Where we can, we will tell you before removing an
        important one.
      </p>

      <h2>9. Stopping or closing an account</h2>
      <p>
        You can stop using the app at any time and ask us to delete your data (see the Privacy Policy). We may suspend or close an
        account that breaks these terms, after a warning where possible.
      </p>

      <h2>10. Responsibility</h2>
      <p>
        The app is provided as it is. We are not responsible for your business decisions, for the messages you send, or for money owed
        between you and your customers. As far as the law allows, our total responsibility to you is limited to what you paid us in the
        last 3 months.
      </p>

      <h2>11. Law</h2>
      <p>These terms are governed by the laws of India.</p>

      <h2>12. Contact</h2>
      <p>Questions about these terms: {email}.</p>
    </LegalPage>
  );
}

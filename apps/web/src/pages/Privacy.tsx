import { Link } from "react-router-dom";
import { LegalPage } from "../components/Site";
import { APP_NAME, SUPPORT_EMAIL } from "../config";

// Plain-language policy written with India's Digital Personal Data Protection Act, 2023 in mind.
// Have it checked by a lawyer before launch.
export default function Privacy() {
  const email = <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;
  return (
    <LegalPage path="/privacy"
      title="Privacy Policy"
      updated="29 December 2026"
      summary={
        <>
          <strong>Short mein:</strong> aapke customers ka data aapka hai. Hum use kabhi bechte ya share nahi karte. Reminder sirf aapke
          apne customers ko jaata hai, aur jo mana kare unhe nahi. Data delete karwana ho to {email} par likho.
        </>
      }
    >
      <h2>1. Who we are</h2>
      <p>
        {APP_NAME} (&quot;we&quot;, &quot;us&quot;) is an online tool for shops and service businesses in India. It keeps customer
        records, prepares WhatsApp reminders, takes orders and keeps track of payments and udhaar. For any question about this policy,
        write to {email}.
      </p>

      <h2>2. Who this policy covers</h2>
      <ul>
        <li>Business owners who use the app (&quot;you&quot;).</li>
        <li>The customers of those businesses, whose details a business saves in the app.</li>
        <li>People who place an order on a shop&apos;s public order page.</li>
      </ul>

      <h2>3. What data we collect</h2>
      <ul>
        <li>
          <strong>Your account:</strong> your email address and password. The password is stored only in a protected (hashed) form by
          our login provider; nobody can read it.
        </li>
        <li>
          <strong>Your business:</strong> name, public link, type, city, WhatsApp number, UPI ID, open or closed, your plan, and
          the profile you fill in (photos, owner name and photo if you add them, about, what you sell, address and map pin, opening hours, social links). Everything on your shop page is public. Your page can appear in
          Google; you can turn that off in Settings.
        </li>
        <li>
          <strong>Your customers (added by you):</strong> name, mobile number, address, notes, whether they opted out of reminders,
          and their orders, jobs, machines, reminders, payments and udhaar.
        </li>
        <li>
          <strong>Public orders:</strong> the name, mobile number, address or note, email (optional), UTR (if they pay by UPI)
          and items a customer enters when ordering from a
          shop&apos;s page. The order goes to that shop.
        </li>
        <li>
          <strong>Visits to a shop&apos;s page:</strong> to show the shop how many people looked at its page and products, the browser
          keeps a random number for that one shop, new every 90 days. Another shop gets a different number, so nobody can follow a person from shop to
          shop. We do not read anything about the phone (no fingerprinting). If the person orders from that shop, the shop can see when
          that customer last opened its page; not after the customer said STOP. Single visits are deleted after 90 days and only totals per day stay.
          Browsers that send &quot;Do Not Track&quot; or &quot;Global Privacy Control&quot; are not counted.
        </li>
        <li>
          <strong>Staff logins:</strong> if a business invites staff, their email address and role, and a log of what was changed in the
          shop and by whom. Only the owner sees this log.
        </li>
        <li>
          <strong>Online payments:</strong> if a shop connects its own Razorpay account, we keep its Razorpay keys in encrypted form,
          and for each payment the Razorpay payment number and amount. Card and UPI details are typed on Razorpay&apos;s page; we never see them.
        </li>
        <li>
          <strong>Plan payments:</strong> plan, amount, UTR or reference number, and the screenshot if you add one.
        </li>
        <li>
          <strong>Technical data:</strong> Cloudflare&apos;s security check (Turnstile) on signup, login and orders, to stop bots; and
          basic logs that keep the service running and safe, such as times and errors. We keep customer names and phone numbers out of
          these logs. Your login is saved in your browser so you stay logged in.
        </li>
      </ul>
      <p>We do not use advertising trackers and we do not show ads.</p>

      <h2>4. How we use it</h2>
      <p>
        Only to run the service: to show your data to you, take orders, prepare reminder messages, apply plan limits, check plan
        payments, keep the app secure and send emails about your account (like confirming your email or resetting a password). We do
        not use your data, or your customers&apos; data, for anything else.
      </p>

      <h2>5. Your customers&apos; data belongs to you</h2>
      <p>
        For the customer details you save, you are in charge. Under the Digital Personal Data Protection Act, 2023 (DPDP Act), your
        business is the &quot;Data Fiduciary&quot; for that data, and we process it only on your behalf. You decide what to save, and
        you can edit, export (CSV) or delete it at any time.
      </p>
      <ul>
        <li>We never sell your customers&apos; data or give it to other businesses.</li>
        <li>We never contact your customers ourselves.</li>
        <li>Inside a business, only the people the owner invited can see its data, and only what their role needs.</li>
        <li>Each business can see only its own data. This is enforced by rules in the database, not just by the app screens.</li>
        <li>
          Save only people who are your customers, and let them know you keep their details for orders, service and reminders.
        </li>
      </ul>

      <h2>6. Reminders and opt-out</h2>
      <p>
        The app never sends messages by itself. A reminder button opens WhatsApp on your phone with the message filled in, and you
        choose whether to send it. Reminders are meant only for your own customers. Every reminder message tells the customer they can
        reply STOP. When a customer asks to stop, mark them &quot;Reminder band (STOP)&quot;: the app then shows no WhatsApp button for them.
      </p>

      <h2>7. Who else handles the data</h2>
      <p>Only the companies that run the app for us, and only to provide it:</p>
      <ul>
        <li>Supabase: database, login and file storage.</li>
        <li>Cloudflare: website hosting, the order service and the security check.</li>
        <li>Zoho (ZeptoMail): sending emails about orders and payments to the shop and, if they gave an email address, to the customer.</li>
        <li>
          Razorpay, only for shops that connected it: taking the customer&apos;s payment. We pass on the order amount and, to fill in the form, the name,
          mobile number and email that the customer gave. The money goes to the shop, not to us.
        </li>
      </ul>
      <p>
        They may store or process data in data centres in or outside India, as the DPDP Act allows. When you send a reminder, the
        message goes through WhatsApp under WhatsApp&apos;s own terms. We share data with authorities only when Indian law requires
        it.
      </p>

      <h2>8. How long we keep data</h2>
      <p>
        We keep your data while your account is open. When you delete a customer, their reminders, jobs and machines are deleted too.
        Past orders stay in your order list, with the name and phone written on the order, so your sales records stay correct. A
        customer with payments recorded can&apos;t be deleted: mark them &quot;Opted out&quot; instead, or ask us. If the law
        requires it, we may keep records of plan payments (amount, date and reference) for our accounts.
      </p>

      <h2>9. Deleting your data</h2>
      <ul>
        <li>
          <strong>Business owners:</strong> email {email} from the email address of your account. We will delete your account, your
          business and all its customer data within 30 days and confirm by email.
        </li>
        <li>
          <strong>Customers of a business:</strong> please ask that business first. If you can&apos;t reach them, write to us and we
          will help.
        </li>
      </ul>

      <h2>10. Your rights</h2>
      <p>Under the DPDP Act you can ask for:</p>
      <ul>
        <li>a summary of the personal data we hold about you and how it is used,</li>
        <li>correction or update of your data,</li>
        <li>deletion of your data,</li>
        <li>a way to raise a complaint (grievance), and</li>
        <li>someone you nominate to use these rights for you if you cannot.</li>
      </ul>
      <p>
        Business owners can do most of this in the app (Settings, edit, export). For anything else, write to {email}. If you are not
        happy with our answer, you can complain to the Data Protection Board of India.
      </p>

      <h2>11. Security</h2>
      <p>
        All traffic uses HTTPS. Passwords are stored hashed. Payment screenshots are private. Our admins can see business names, plans
        and customer counts to run the service, but not your customers&apos; details. If there is a data breach, we will tell the
        affected businesses and the Data Protection Board of India, as the law requires.
      </p>

      <h2>12. Age</h2>
      <p>The app is for adults running a business. Please do not create an account if you are under 18.</p>

      <h2>13. Changes to this policy</h2>
      <p>
        If we change this policy, we will update the date at the top. For important changes we will also tell you in the app or by
        email.
      </p>

      <h2>14. Contact and grievances</h2>
      <p>
        Questions, complaints or deletion requests: {email}. See also the <Link to="/terms">Terms of Use</Link>.
      </p>
    </LegalPage>
  );
}

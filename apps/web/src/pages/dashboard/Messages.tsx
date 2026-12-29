import { useRef, useState } from "react";
import { MessagePreview } from "../../components/ReminderButton";
import { useToast } from "../../components/Toast";
import { Alert, Button, Heading, TextArea } from "../../components/ui";
import { hasService, hasShop, publicLink, updateBusiness, useCurrentBusiness } from "../../lib/business";
import { dbErrorMessage } from "../../lib/errors";
import { STOP } from "../../lib/reminders";
import { EXAMPLE, renderTemplate, TEMPLATE_IDS, TEMPLATES, templateSchema, templateText, VARIABLES, type SavedTemplates, type TemplateId } from "../../lib/templates";
import { BackToSettings } from "./Settings";

// The WhatsApp messages, in the shop's own words.
export default function Messages() {
  const { business } = useCurrentBusiness();
  const ids = TEMPLATE_IDS.filter((id) =>
    id === "service" || id === "amc" ? hasService(business.type) : id === "reorder" || id === "order" || id === "back" ? hasShop(business.type) : true,
  );
  return (
    <>
      <BackToSettings />
      <Heading title="WhatsApp messages" hint="Message apne shabdon mein likho. Customer ka naam, saaman aur date apne aap aa jaate hain." />
      <div className="space-y-3">
        {ids.map((id) => (
          <TemplateEditor key={id} id={id} />
        ))}
      </div>
    </>
  );
}

function TemplateEditor({ id }: { id: TemplateId }) {
  const { business, setBusiness } = useCurrentBusiness();
  const toast = useToast();
  const info = TEMPLATES[id];
  const saved = templateText(id, business.message_templates);
  const [text, setText] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const area = useRef<HTMLDivElement>(null);

  const parsed = templateSchema(id).safeParse(text);
  const problem = parsed.success ? "" : parsed.error.issues[0].message;
  const example = { ...EXAMPLE, shop: business.name, upi: business.upi_id, link: publicLink(business.slug), ...(id === "payment" && { item: "Udhaar" }) };
  const preview = renderTemplate(text, example) + (id === "order" || id === "paid" ? "" : `\n\n${STOP}`);

  // Puts {name} where the cursor is.
  function insert(name: string) {
    const box = area.current?.querySelector("textarea");
    const at = box?.selectionStart ?? text.length;
    const end = box?.selectionEnd ?? at;
    setText(`${text.slice(0, at)}{${name}}${text.slice(end)}`);
    const cursor = at + name.length + 2;
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(cursor, cursor);
    });
  }

  async function save(next: string | null) {
    setBusy(true);
    setError("");
    const templates: SavedTemplates = { ...business.message_templates };
    if (next === null || next === info.text) delete templates[id];
    else templates[id] = next;
    const { business: updated, error } = await updateBusiness(business.id, { message_templates: templates });
    setBusy(false);
    if (error || !updated) return setError(error ? dbErrorMessage(error) : "Save nahi hua. Phir try karo.");
    setBusiness(updated);
    setText(next ?? info.text);
    toast("Message save ho gaya.");
  }

  return (
    <details className="group rounded-2xl border border-gray-200 px-4">
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 py-2 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-lg font-semibold">{info.label}</span>
          <span className="block text-base text-gray-600">{info.hint}</span>
        </span>
        <span aria-hidden="true" className="text-2xl text-accent transition-transform group-open:rotate-45">
          +
        </span>
      </summary>
      <div ref={area} className="pt-2 pb-4">
        <TextArea label="Message" rows={9} value={text} onChange={(e) => setText(e.target.value)} error={problem} />
        <p className="mb-2 text-base font-medium">Jaankari jodo (button dabao):</p>
        <div className="mb-3 flex flex-wrap gap-2">
          {info.variables.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => insert(name)}
              title={VARIABLES[name]}
              className="min-h-12 rounded-full border border-gray-300 px-4 text-base font-medium hover:bg-gray-50"
            >
              {VARIABLES[name].split(",")[0]}
            </button>
          ))}
        </div>
        <p className="mb-4 text-sm text-gray-600">
          [ ] ke andar ka hissa tabhi jaata hai jab uski jaankari ho. Jaise pichli date na ho to wo line apne aap hat jaati hai.
        </p>
        <p className="mb-2 text-base font-medium">Customer ko aisa dikhega:</p>
        <MessagePreview text={preview} />
        {id !== "order" && id !== "paid" && <p className="mb-3 text-sm text-gray-600">Aakhri STOP wali line hamesha rehti hai, taaki customer mana kar sake.</p>}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" onClick={() => save(text.trim())} disabled={busy || !parsed.success || text.trim() === saved}>
            {busy ? "Save ho raha hai…" : "Save karo"}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => save(null)} disabled={busy || (saved === info.text && text === info.text)}>
            Pehle jaisa karo
          </Button>
        </div>
      </div>
    </details>
  );
}

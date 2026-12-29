// Logs carry only an event name and non-personal facts. Never a name, phone, address, IP
// address or request body, and an email address only masked (maskEmail in email.ts).
export function log(event: string, facts: Record<string, string | number> = {}) {
  console.log(JSON.stringify({ event, ...facts }));
}

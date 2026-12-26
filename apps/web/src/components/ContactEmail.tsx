/**
 * E-mail de contato do responsável pelo app. Vem da variável NEXT_PUBLIC_CONTACT_EMAIL no build
 * (apps/web/.env.local na máquina, segredo CONTACT_EMAIL no GitHub Actions): não fica no código.
 */
const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "";

export function ContactEmail() {
  if (!CONTACT_EMAIL) return <span>[e-mail de contato a definir]</span>;
  return (
    <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>
      {CONTACT_EMAIL}
    </a>
  );
}

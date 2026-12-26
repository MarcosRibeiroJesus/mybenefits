import Link from "next/link";
import { ContactEmail } from "@/components/ContactEmail";

export const metadata = { title: "Privacidade · MyBenefits" };

export default function Privacidade() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-6 py-12 text-sm leading-relaxed">
      <Link href="/" className="text-blue-300 underline">← Voltar</Link>
      <h1 className="text-2xl font-bold">Política de Privacidade</h1>
      <p className="text-muted">Versão beta · rascunho para revisão jurídica (LGPD) antes do lançamento público.</p>
      <h2 className="text-lg font-semibold">Dados que tratamos</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li><strong>Conta:</strong> e-mail e identificador de login (Amazon Cognito). Base legal: execução do serviço.</li>
        <li><strong>Cartões:</strong> banco, bandeira e categoria que você escolhe. Nunca número, CVV, validade ou senha.</li>
        <li><strong>Localização:</strong> só com seu consentimento, enviada na busca, usada para calcular o que está perto e descartada. Não guardamos histórico nem registramos a coordenada em logs.</li>
        <li><strong>Denúncias:</strong> motivo e benefício denunciado, ligados à sua conta para evitar duplicidade.</li>
      </ul>
      <h2 className="text-lg font-semibold">Com quem compartilhamos</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Amazon Web Services (hospedagem, banco de dados, login e busca de lugares). A busca de lugares recebe só a coordenada, sem dado de identificação.</li>
        <li>A pesquisa de benefícios por IA processa apenas páginas públicas dos emissores. Nenhum dado seu é enviado à IA.</li>
      </ul>
      <h2 className="text-lg font-semibold">Seus direitos</h2>
      <p>Você pode acessar, corrigir e excluir seus dados. A exclusão completa está em Perfil → Excluir conta e é imediata.</p>
      <h2 className="text-lg font-semibold">Retenção</h2>
      <p>Mantemos a conta enquanto você usar o app. Contadores técnicos de limite de uso expiram em até 3 dias e não guardam seu identificador em texto.</p>
      <h2 className="text-lg font-semibold">Contato do encarregado</h2>
      <p>
        E-mail: <ContactEmail />. [Preencher antes do lançamento: nome do encarregado de dados.]
      </p>
    </main>
  );
}

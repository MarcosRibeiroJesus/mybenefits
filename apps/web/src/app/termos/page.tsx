import Link from "next/link";
import { ContactEmail } from "@/components/ContactEmail";

export const metadata = { title: "Termos de Uso · MyBenefits" };

export default function Termos() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-6 py-12 text-sm leading-relaxed">
      <Link href="/" className="text-blue-300 underline">← Voltar</Link>
      <h1 className="text-2xl font-bold">Termos de Uso</h1>
      <p className="text-muted">Versão beta · rascunho para revisão jurídica antes do lançamento público.</p>
      <h2 className="text-lg font-semibold">1. O que é o MyBenefits</h2>
      <p>
        O MyBenefits é um aplicativo independente que reúne informações públicas sobre benefícios de cartões de crédito. <strong>Não é oficial</strong> e não tem
        vínculo, patrocínio ou aprovação de nenhum banco, emissor, bandeira ou programa de benefícios. Nomes e marcas citados pertencem aos seus donos e
        aparecem só para identificar os cartões.
      </p>
      <h2 className="text-lg font-semibold">2. Informação, não garantia</h2>
      <p>
        Os benefícios são resumidos automaticamente de fontes públicas, com link e data da consulta. Regras mudam sem aviso. Antes de usar um benefício,
        confirme as condições com o emissor. Quando não há fonte confiável, mostramos “não confirmado”. O MyBenefits não se responsabiliza por benefícios
        negados por terceiros.
      </p>
      <h2 className="text-lg font-semibold">3. O que você informa</h2>
      <p>
        Você informa apenas banco, bandeira e categoria dos cartões. Nunca informe número do cartão, CVV, validade, senha ou credencial bancária: o app não
        pede e não aceita esses dados.
      </p>
      <h2 className="text-lg font-semibold">4. Uso aceitável</h2>
      <p>Não use o app para automatizar consultas em massa, tentar burlar limites ou enviar conteúdo falso em denúncias e pedidos de cartão.</p>
      <h2 className="text-lg font-semibold">5. Conta</h2>
      <p>Você pode excluir sua conta a qualquer momento em Perfil. A exclusão apaga login, cartões e denúncias.</p>
      <h2 className="text-lg font-semibold">6. Contato</h2>
      <p>
        Dúvidas, correções de benefícios e pedidos sobre seus dados: 
        <ContactEmail />.
      </p>
    </main>
  );
}

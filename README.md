# MyBenefits

O que seus cartões te dão aqui: benefícios de cartões de vários bancos e bandeiras, por localização, com fonte oficial.
App independente, não é oficial de nenhum banco ou bandeira. Especificação completa em [docs/SPEC.md](docs/SPEC.md).

## Estrutura

| Pasta | O que tem |
|---|---|
| `packages/core` | Tipos, validação de benefícios, camadas, catálogo, busca "perto de mim", orquestração da pesquisa (sem dependência de AWS) |
| `apps/api` | API (Lambda) + worker de pesquisa com IA + servidor local de desenvolvimento |
| `apps/web` | Next.js (export estático), tema escuro, responsivo |
| `infra` | AWS CDK: S3+CloudFront, Cognito, API Gateway, Lambda, DynamoDB, SQS, EventBridge, Budgets |

## Rodar localmente (sem AWS, sem IA)

Requer Node 22.

```bash
npm install
npm run dev
```

- Web: http://localhost:3000. API: http://localhost:4000.
- O login é simulado: digite qualquer e-mail. Use `admin@local.test` para ver a tela de revisão.
- Em **Cartões**, escolha **Banco Demonstração** com qualquer bandeira e categoria. Esse cartão tem benefícios fictícios, marcados como "Demonstração".
- Em **Início**, use "Usar minha localização" ou digite **São Paulo**, **Rio de Janeiro**, **Brasília**, **Guarulhos** etc. Os lugares de demonstração aparecem perto do ponto buscado.
- Cartões reais do catálogo entram na fila, mas a pesquisa falha com a mensagem "IA desativada" enquanto `RESEARCH_PROVIDER=off`.

Configuração opcional: copie `apps/api/.env.example` para `apps/api/.env` e `apps/web/.env.example` para `apps/web/.env.local`.

### Testar pelo celular (rede local)

1. Reinicie `npm run dev` depois de atualizar o código (o `next.config.mjs` libera os IPs desta máquina para o modo de desenvolvimento).
2. No celular, na mesma rede Wi-Fi, abra `http://<IP-do-computador>:3000` (veja o IP com `ipconfig`, linha "Endereço IPv4").
3. O app troca sozinho `localhost` pelo IP na chamada à API (porta 4000), e a API local aceita origens da rede local.
4. Se a página abrir mas o login não, libere o Node.js no Firewall do Windows para redes privadas (portas 3000 e 4000).

O login simulado (`AUTH_MODE=dev`) funciona em HTTP. O login do Cognito exige HTTPS fora de `localhost`.

## Testes

```bash
npm test            # core (35) + api (26)
npm run typecheck   # core, api, web, infra
npm run build:web   # gera apps/web/out
npm run synth       # gera o CloudFormation (não publica nada)
```

## Fase 0: provar a IA com 3 cartões reais

Esta etapa usa a sua conta e gera custo (alguns dólares). Escolha uma das opções:

- **Conta do Claude Console:** rode `ant auth login` (ou defina `ANTHROPIC_API_KEY`) e use `RESEARCH_PROVIDER=anthropic`.
- **Claude Platform on AWS (fatura AWS):** crie o workspace, tenha credenciais AWS com `aws-external-anthropic:CreateInference` e use `RESEARCH_PROVIDER=aws` e `ANTHROPIC_AWS_WORKSPACE_ID=...`.

Depois rode:

```bash
npm run research -- --issuer itau --network visa --tier infinite
```

O resultado fica em `apps/api/.data/research-<cartão>.json`, com status, tempo, custo estimado e benefícios (fonte, trecho literal, selo). Audite cada benefício abrindo o link.

Para trocar o modelo de pesquisa, use `RESEARCH_MODEL=claude-sonnet-5-5`, que custa cerca de metade do padrão `claude-opus-5-5`.

### Relatório de custos das rodadas

Cada `npm run research` grava o consumo de cada chamada em `apps/api/.data/usage-ledger.jsonl`, a rodada em `apps/api/.data/runs.jsonl` e atualiza `docs/relatorio-fases.html` e `docs/relatorio-fases.md`. Use `--phase` e `--label` para nomear a rodada. Para só regenerar: `npm run report -w @mybenefits/api`.

As decisões do componente de IA e a documentação da Anthropic que embasa cada uma estão em `docs/ARQUITETURA-IA.md`.

## Publicar na AWS

Atenção: publicar cria recursos cobrados na sua conta AWS.

```bash
npm run build:web
cd infra
npx cdk bootstrap                       # uma vez por conta/região
npx cdk deploy -c budgetEmail=voce@exemplo.com -c claudeWorkspaceId=<id>
```

Contextos em `infra/cdk.json`:

- `budgetUsd`: padrão 30.
- `dailyAiBudgetUsd`: padrão 5.
- `researchModel`.
- `googleClientId` e `googleClientSecretName`: login com Google, opcional.
- `cognitoDomainPrefix`.

Sem `claudeWorkspaceId`, a pesquisa com IA fica desligada. Para virar revisor, adicione seu usuário ao grupo `admin` no Cognito.

## CI/CD (GitHub Actions)

| Workflow | Quando roda | O que faz |
|---|---|---|
| `CI` (`ci.yml`) | Todo pull request | Typecheck, testes, build do site e `cdk synth`. |
| `Deploy AWS` (`deploy.yml`) | Push na `main` ou manual | Roda o CI e, se passar, faz `cdk deploy` na região sa-east-1. É o único caminho de publicação. |
| `Destroy AWS` (`destroy.yml`) | Só manual | Emergência: apaga a stack no CloudFormation. Exige digitar `DESTRUIR`. Opcional: apagar também o DynamoDB e o Cognito (irreversível). |

**Como derrubar a infraestrutura às pressas:** GitHub → Actions → *Destroy AWS* → *Run workflow* → digite `DESTRUIR` → *Run*.
Pelo celular, no app do GitHub, o caminho é o mesmo. Por linha de comando: `gh workflow run destroy.yml -f confirm=DESTRUIR -f delete_data=false`.

**Acesso à AWS:** por OIDC (o GitHub recebe uma credencial temporária a cada execução; nenhuma chave da AWS fica guardada).
O papel IAM só pode ser assumido pelo ambiente `production` deste repositório (o GitHub envia a identificação imutável,
no formato `repo:<dono>@<id do dono>/<repo>@<id do repo>:environment:production`; o nome faz parte do texto, então
renomear o repositório ou a conta exige atualizar a política de confiança do papel na AWS antes do próximo deploy ou destroy) e só tem permissão de usar os papéis do bootstrap do CDK
e de apagar a stack e os dados do app.

**Configuração do repositório:**
- Variáveis: `AWS_DEPLOY_ROLE_ARN` (papel IAM do deploy) e `CLAUDE_WORKSPACE_ID` (workspace do Claude Platform on AWS; vazio deixa a IA desligada).
- Segredos: `BUDGET_EMAIL` (alerta de orçamento) e `CONTACT_EMAIL` (contato nos Termos e na Privacidade).
- Revisão de código: [CodeRabbit](https://github.com/apps/coderabbitai), configurado em `.coderabbit.yaml`.

**Dados privados fora do repositório:** na máquina, `infra/local.config.json` (veja `infra/local.config.example.json`) e
`apps/web/.env.local` (veja `apps/web/.env.example`). Os dois estão no `.gitignore`, assim como os resultados das pesquisas (`apps/api/.data/`)
e os relatórios de custo (`docs/relatorio-fases.*`).

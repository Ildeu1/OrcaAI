# Orça.AI V1.5 — Pacote único para um piloto hospedado

**Status:** candidato de implantação, testado localmente; **NÃO está publicado**. Uso com **5 a 10 contas convidadas, dados fictícios e sem pagamento**. Esta versão é uma base de testes, não uma autorização para vendas ou processamento de dados reais.

## O que mudou em relação à V1.4

- Interface mobile V1.4 preservada; ícones instaláveis e cache restrito aos arquivos públicos da interface.
- Novo modo `hosted_pilot` permite atender conexões HTTPS de uma plataforma de hospedagem, sem alterar sua instalação Windows.
- Impede iniciar o serviço hospedado sem HTTPS, domínio definido, volume de dados persistente e lista de e-mails convidados.
- Impede cadastrar ou entrar com e-mails fora da lista convidada.
- Cookies de sessão `Secure`, `HttpOnly`, `SameSite=Strict` e endpoint público mínimo `/healthz`.
- Cobrança Pix da Cakto desligada por padrão (`ORCA_CAKTO_LIVE=0`). Não utilizar credenciais de produção antes de testar os eventos reais.
- Código hospedável no Railway via Dockerfile, sem dependências externas do Node.

## Não toque na instalação que funciona no Windows

O pacote **não é um atualizador do Windows**. Sua V1.4 deve continuar funcionando na pasta existente. **Não copie seu `.env`, banco SQLite ou arquivos de backup para este pacote nem para o GitHub**. A versão hospedada começará com um banco vazio e contas novas de demonstração.

## Custo inicial: zero até autorizar a hospedagem

O pacote pode ser examinado sem contratar serviços. A opção recomendada para **piloto hospedado** é Railway com volume persistente. O plano Hobby tem preço-base divulgado de **US$ 5/mês**, abatido do consumo; os recursos podem exceder essa quantia. Há cobrança por CPU, RAM, tráfego e disco. Defina alerta/limite de orçamento na plataforma antes de publicar.

## Como publicar no Railway (somente quando aceitar o custo)

1. Crie **um repositório PRIVADO no GitHub** apenas com o conteúdo deste pacote, sem bancos e sem `.env`. O Dockerfile já evita copiar segredos locais para a imagem, mas o repositório também deve permanecer sem esses dados.
2. Em [railway.com](https://railway.com/), crie projeto e serviço **Deploy from GitHub Repo**. O Dockerfile na raiz será reconhecido. **Não copie dados do banco Windows**.
3. Crie e anexe **um Volume persistente montado em `/data`** antes de iniciar o piloto. Sem esse volume, o processo será bloqueado por segurança.
4. Em **Networking → Generate Domain**, gere o domínio HTTPS da plataforma. Copie o endereço `https://...up.railway.app` para configuração. Não use túnel Cloudflare/Tailscale para assinantes.
5. Em **Variables** do serviço, adicione os valores abaixo. O `PORT` costuma ser injetado pela Railway; não o force, a menos que seja necessário para a configuração do serviço.

| Variável | Valor |
|---|---|
| `ORCA_DEPLOY_MODE` | `hosted_pilot` |
| `ORCA_HTTPS` | `1` |
| `ORCA_DATA_ROOT` | `/data` |
| `ORCA_DB_PATH` | `/data/orcai.sqlite` |
| `ORCA_PUBLIC_ORIGIN` | `https://SEU-DOMINIO.up.railway.app` (sem `/` final, com domínio verdadeiro) |
| `ORCA_PILOT_EMAILS` | e-mails dos 5 a 10 convidados, separados por vírgula |
| `OPENAI_API_KEY` | nova chave restrita, **somente** no painel de variáveis; não compartilhar no chat |
| `ORCA_CAKTO_LIVE` | `0` |

6. Em **Healthcheck Path**, configure `/healthz` e aguarde o serviço ficar saudável. O aplicativo precisa escutar o endereço `0.0.0.0` e a porta fornecida pela Railway; o código já faz isso no modo hospedado.
7. Verifique `https://SEU-DOMINIO.up.railway.app/healthz`: deve retornar `{"ok":true}`. Depois, abra o aplicativo no celular em HTTPS.
8. No Windows, se quiser um diagnóstico público sem inserir credenciais, execute `node VALIDAR_PUBLICACAO.mjs https://SEU-DOMINIO.up.railway.app` a partir da pasta deste pacote.
9. Cadastre **somente** o primeiro e-mail convidado. Para habilitar o teste, use a CLI do Railway, em uma sessão remota do serviço (não rode no Windows, pois seria outro banco): `railway ssh -- node manage.mjs pilot "SEU_EMAIL" 7`. O acesso piloto não registra pagamento.
10. Com duas contas fictícias, teste voz, PDF, recibo após confirmação manual, logout, isolamento dos orçamentos, desconexão/reconexão e recuperação de dados. Faça um backup, restaure-o em ambiente separado e confira o resultado antes de considerar clientes reais.

**Nota:** o primeiro deploy pode falhar se tentar iniciar antes de configurar domínio e volume; isso é esperado pelo bloqueio de segurança. Configure o serviço e faça um novo deploy.

## Instalar na tela inicial do celular

- Android/Chrome: abra o endereço HTTPS, menu do navegador → **Instalar aplicativo** ou **Adicionar à tela inicial**.
- iPhone/Safari: Compartilhar → **Adicionar à Tela de Início**.
- O PWA mantém apenas a interface estática em cache; **não** guarda respostas da API em cache. **Internet é necessária** para login, IA e sincronização.

## Banco e segurança

O SQLite contém dados pessoais e hashes de senhas. Ele deve ficar apenas no volume `/data` com backups privados. Habilite backups automatizados do volume e **teste a restauração**. A Railway informa que discos sem volume são efêmeros e que backups estão disponíveis para volumes; custos e retenção variam.

O navegador também pode manter uma cópia local de orçamentos para contingência; em dispositivos compartilhados, o usuário deve sair da conta e limpar dados do aplicativo. Este piloto NÃO inclui verificação autônoma por e-mail, recuperação por e-mail, investigação de vulnerabilidades por terceiros ou validação contratual completa da Cakto. Esses pontos continuam obrigatórios antes da venda pública.

## Assinatura e oferta Black Friday — NÃO ATIVADAS

Preço comercial planejado: **R$ 24,90/mês** como referência e **R$ 19,90/mês** durante a Black Friday (redução real de cerca de **20,08%**). Pagamento exclusivamente Pix. O prazo da campanha e regras de renovação promocional ainda precisam ser definidos e divulgados. Nenhuma cobrança acontece neste pacote.

A lógica atual de webhooks da Cakto é preliminar e construída com eventos simulados. Antes da ativação, devem ser confirmados o formato real da assinatura, a correspondência segura de usuário e assinatura, a renovação, reembolso, cancelamento, retentativas, idempotência e conciliação com a conta Cakto. **Não mude `ORCA_CAKTO_LIVE` para `1` com clientes reais sem essa validação.**

## Critério de aprovação da V1.5

1. Endereço HTTPS fixo abre no celular fora do Wi-Fi da residência.
2. Login funciona em duas contas convidadas diferentes.
3. Não convidados não conseguem se cadastrar.
4. Orçamentos não aparecem na conta de outro usuário.
5. IA extrai quantidades e valores corretamente em testes controlados; confirmação manual antes de PDF.
6. PDF e recibo funcionam no Android e podem ser compartilhados.
7. Os dados persistem depois de reiniciar/deploy do serviço.
8. Backup restaurado em ambiente isolado, comprovando recuperação.
9. Nenhuma assinatura Pix foi processada durante o piloto.

**Não publique para vendas enquanto as 9 condições não estiverem verificadas.**

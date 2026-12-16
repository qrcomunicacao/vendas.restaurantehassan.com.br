# QR Food Analytics 4.0

Aplicação full-stack (Node.js + Express + React/Vite + MySQL/Hostinger) para análise comercial, importação mensal de relatórios CSV do Garçom Web (layout homologado de 20 colunas), prevenção transacional de duplicidade por período e gestão interna de usuários.

> **Padrão de Segurança, Performance e Deploy aplicado**: versão **2026-12-16**

---

## Variáveis de Ambiente (`.env`)

Configure exclusivamente no ambiente do servidor / painel da hospedagem (nunca com prefixo `VITE_`):

| Variável | Obrigatória | Descrição |
|---|---|---|
| `PORT` | Não (`3000`) | Porta HTTP do servidor Express |
| `NODE_ENV` | Sim em produção (`production`) | Ativa CSP estrita e entrega o build estático `dist/` |
| `MYSQL_HOST` | Sim para Hostinger | Host do banco MySQL |
| `MYSQL_PORT` | Não (`3306`) | Porta do MySQL |
| `MYSQL_DATABASE` | Sim para Hostinger | Nome completo do banco |
| `MYSQL_USER` | Sim para Hostinger | Usuário completo do banco |
| `MYSQL_PASSWORD` | Sim para Hostinger | Senha do banco |
| `MYSQL_SSL` | Opcional (`false`) | Use `true` caso o provedor exija TLS |
| `AUTH_SECRET` | Recomendada em produção | Segredo HMAC-SHA256 de assinatura dos tokens em memória |
| `SETUP_KEY` | Recomendada | Chave exigida no cadastro do primeiro administrador |
| `RESTAURANT_NAME` | Não | Nome exibido dentro do painel autenticado |
| `REPORT_COMPANY` | Não | Empresa validada no cabeçalho do CSV |

---

## Primeiro Acesso após o Deploy (Importante)

1. Assim que publicar a aplicação em produção, acesse a URL imediatamente **antes de divulgá-la**.
2. Cadastre o administrador principal na tela inicial de configuração (protegida por transação `SELECT COUNT(*) ... FOR UPDATE` + `SETUP_KEY`).
3. Após a criação do primeiro usuário, a rota `/api/auth/setup` é bloqueada permanentemente (`HTTP 403`).
4. Usuários adicionais (`admin`, `manager`, `viewer`) podem ser criados internamente na aba **Usuários** pelo administrador.

---

## Segurança MySQL Remoto (Hostinger hPanel)

- Durante testes a partir de ambientes externos, pode ser necessário liberar `%` em **Bancos de Dados → MySQL Remoto** no hPanel.
- **Pendência antes de considerar produção final**: caso o app Node.js rode no próprio servidor da Hostinger ou com IP fixo, remova o `%` amplo no hPanel e restrinja o acesso remoto apenas ao IP autorizado (`localhost` ou IP da instância).

---

## Backup e Exportação

- Usuários autenticados (`admin` e `manager`) podem baixar um **Backup JSON completo** (`GET /api/exports/backup.json`) diretamente na tela **Visão Geral**.
- Qualquer perfil autenticado pode exportar os lançamentos filtrados em CSV (`GET /api/exports/sales.csv`).
- Em hospedagem Hostinger, mantenha também rotinas periódicas via `mysqldump` ou snapshots automáticos do hPanel.

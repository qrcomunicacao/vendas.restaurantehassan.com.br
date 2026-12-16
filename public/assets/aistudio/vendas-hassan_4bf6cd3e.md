# QR Food Analytics 4.0 — Hostinger

Aplicação PHP 8.1+ e MySQL/MariaDB (InnoDB). Uma empresa por instalação. Não requer Node.js, Composer ou VPS.

## Instalação
1. No hPanel, crie o subdomínio desejado (ex.: food.qrcomunicacao.com.br), ative SSL e force HTTPS. Use PHP 8.2 ou superior com PDO MySQL e iconv.
2. Crie um banco e usuário MySQL exclusivos para a aplicação. Anote nome completo (com prefixo da Hostinger), usuário, senha e host indicado no hPanel. No phpMyAdmin selecione o banco vazio e importe `schema.sql`.
3. Extraia este ZIP na pasta pública do subdomínio (a raiz deve conter `index.php` e `style.css`). Inclua `.htaccess`, inclusive se estiver oculto. Não envie o ZIP para a pasta pública. O banco e usuário devem ser exclusivos desta aplicação.
4. Copie `config.example.php` para `config.php`. Edite host, database, user, password e setup_key. Use uma chave aleatória privada de pelo menos 24 caracteres. O campo report_company deve corresponder exatamente ao nome de empresa do CSV. Não compartilhe o config. O arquivo deve ficar protegido contra acesso HTTP; a configuração Apache/LiteSpeed fornecida bloqueia arquivos internos. Verifique que `/schema.sql` e `/config.php` retornam 403 (ou 404) antes de usar dados reais.
5. Abra o endereço HTTPS. Na primeira visita, digite a chave de instalação e crie seu e-mail e senha (mínimo 12 caracteres). A configuração inicial fica indisponível depois da criação do administrador. Entre com o e-mail e senha.
6. Em Importar, envie o CSV anual original `2026-03.csv` já fornecido pelo restaurante. Não está embutido neste pacote, para evitar distribuição desnecessária de dados comerciais. Confira a prévia e confirme.

Configuração PHP sugerida no hPanel: upload_max_filesize=16M, post_max_size=20M, memory_limit=256M, max_execution_time=120. A aplicação aceita CSV de até 15 MiB. O limite real também depende da hospedagem. Se o host bloquear as diretivas do .htaccess, ajuste a proteção com o suporte antes de publicar. Não use HTTP sem TLS.

## Todo mês
Exporte no Garçom Web a **Listagem de Venda Avulso** para o mês inteiro, sem filtros de produto, vendedor, mesa ou outros. Use exatamente os campos do CSV homologado (sem incluir Hora ou outras colunas nesta versão). Abra o painel, importe, valide e confirme. O período vem do cabeçalho interno do arquivo; o nome do arquivo não é usado para decidir as datas. Reimportar o mesmo período substitui as linhas existentes, sem duplicação; datas fora dele permanecem. Relatórios parciais por produto/vendedor não devem ser usados: os totais podem coincidir mesmo quando a seleção é parcial. Exporte novamente o intervalo completo para corrigir vendas tardias. Nenhum dado é removido até a confirmação; a substituição é transacional.

O sistema preserva linhas iguais quando são lançamentos legítimos; não tenta deduplicar por produto/data/mesa. Valores monetários são armazenados em centavos inteiros, quantidades em milésimos. Quantidades são separadas por unidade. A prévia usa a sessão PHP e pode expirar; nesse caso reenvie o arquivo. O histórico registra importações, mas não restaura dados substituídos. Faça backups regulares do MySQL pelo hPanel e guarde os CSV originais em local privado.

## Escopo e teste
- Login de administrador único, filtros, indicadores, vendas por mês/dia da semana, últimos 31 dias com lançamentos, vendedores, produtos, histórico.
- Teste do parser PHP com CSV real: 21.529 linhas, R$ 423.475,73 bruto, R$ 10.966,48 descontos, R$ 412.509,25 líquido de descontos, R$ 39.671,27 serviço, R$ 452.180,52 com serviço. Totais conferidos com rodapé.
- Não inclui dados de delivery, importação automática, ticket médio por pedido, integração MySQL local nem instalação remota. Não inclui conta de demonstração nem senhas prontas.
- Sintaxe PHP verificada; ambiente de geração não possui driver PDO MySQL ou servidor MySQL, portanto o fluxo completo de login/importação no banco deve ser homologado na Hostinger antes de produção. Comece com banco exclusivo vazio e faça backup antes de futuras importações.

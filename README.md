# Harmonia Instrumentos

Loja virtual de instrumentos com catálogo por categoria, contas de clientes, painel
administrativo e compras totalmente fictícias.

## Clonar o repositório

```powershell
git clone https://github.com/luquitoma/Repositorio-Curso-DSAIA.git
cd Repositorio-Curso-DSAIA
```

## Executar localmente

1. Instale Node.js 20.6+ e MySQL 8+.
2. Instale as dependências:

   ```powershell
   npm.cmd install
   ```

3. Crie o banco e os usuários MySQL dedicados (substitua as senhas de exemplo por
   credenciais fortes; não reutilize nem salve essas senhas no repositório):

   ```powershell
   mysql -u root -p
   ```

   ```sql
   CREATE DATABASE instrument_store CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
   CREATE USER 'instrument_store_app'@'localhost' IDENTIFIED BY 'use-a-unique-app-password';
   GRANT SELECT, INSERT, UPDATE, DELETE ON instrument_store.* TO 'instrument_store_app'@'localhost';
   CREATE USER 'instrument_store_migrator'@'localhost' IDENTIFIED BY 'use-a-unique-migration-password';
   GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES
     ON instrument_store.* TO 'instrument_store_migrator'@'localhost';
   ```

4. Copie `.env.example` para `.env` e preencha as credenciais do aplicativo e do migrador.
   `MAX_SANDBOX_CREDIT_CENTS` controla o limite por crédito fictício; o padrão é 1.000.000
   centavos (R$ 10.000,00). O migrador precisa apenas dos privilégios DDL/DML listados acima;
   o usuário usado em execução mantém somente privilégios DML.
5. Aplique o schema e os dados iniciais versionados:

   ```powershell
   npm.cmd run migrate
   ```

   O comando mantém o histórico em `schema_migrations`; pode ser executado novamente com
   segurança. Como alternativa para uma instalação manual, `database/schema.sql` contém o
   schema e a carga inicial.
6. Inicie:

   ```powershell
   npm.cmd start
   ```

6. Abra `http://localhost:3000`.

Para criar o primeiro administrador, cadastre uma conta pela interface e promova apenas essa
conta com acesso restrito ao banco:

```sql
UPDATE users SET role = 'admin' WHERE email = 'email-cadastrado@example.com';
```

O painel administrativo fica disponível em `#/admin`. Administradores podem criar e editar
categorias e produtos, controlar disponibilidade e arquivar produtos sem apagar os dados
referenciados por pedidos anteriores. Conflitos de slug são rejeitados.

O sandbox gera apenas saldo demonstrativo (limite configurável em centavos); não existe
pagamento, saque, transferência, conversão ou entrega real. Compras usam uma chave de
idempotência por tentativa, e saldo, pedido, item e movimentação são persistidos na mesma
transação MySQL. As sessões expiram após 12 horas e o cookie é `HttpOnly`, `SameSite=Lax`
e `Secure` em produção.

## Hospedar na Vercel

O frontend em `public/` e publicado como conteudo estatico, e `api/[...path].js`
encaminha as requisicoes `/api/*` para o servidor Node. As sessoes ficam no MySQL
para continuarem validas entre diferentes instancias serverless.

1. Crie um banco MySQL 8 em um provedor acessivel pela Vercel e permita conexoes de rede.
2. Importe o repositorio na Vercel, mantendo a raiz do projeto como diretorio raiz.
3. Cadastre nas variaveis de ambiente da Vercel `MYSQL_HOST`, `MYSQL_PORT`,
   `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD` e `MAX_SANDBOX_CREDIT_CENTS`.
   Use as credenciais DML do usuario de aplicacao. Nao configure a senha do migrador
   no deploy da aplicacao.
4. Antes do primeiro deploy, configure localmente as variaveis do migrador no `.env`
   e execute `npm run migrate` contra o banco hospedado. Isso cria o schema e a tabela
   de sessoes persistentes.
5. Faca o deploy. A Vercel detecta os arquivos estaticos e a funcao Node; nao e necessario
   comando de build.

Execute `npm run migrate` contra o banco hospedado antes de publicar versoes com novas
migracoes. O servidor local continua iniciando com `npm start` usando o `.env`.

## Qualidade

```powershell
npm.cmd test
```

O projeto segue a constituição em `.specify/memory/constitution.md`: módulos por domínio
em `src/features/`, componentes visuais separados de serviços e nenhuma biblioteca externa
de UI ou gerenciamento de estado.

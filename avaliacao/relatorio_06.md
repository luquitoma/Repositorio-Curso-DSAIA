# Relatório — Harmonia Instrumentos — semana 6

## Viabilidade

- Grupo: Dupla 01
- Integrantes: Gabriel Faria Cintra de Jesus e Lucas Machado de Almeida
- Repositório: https://github.com/luquitoma/Repositorio-Curso-DSAIA
- README: https://github.com/luquitoma/Repositorio-Curso-DSAIA/blob/main/README.md
- Veredito: Atende a validação do fluxo e o README

O PDF traz `npm test` com dez testes de segurança, autenticação, validação, cadastro, catálogo e compra, todos aprovados em cerca de 855 ms. As capturas `checklist 1.png` e `checklist 2.png` acompanham o envio. O README cobre clone, Node, MySQL, `.env`, migrate, `npm start`, hospedagem e `npm.cmd test`. A aplicação está no ar na Vercel, e o texto confirma que o caminho principal não tem bloqueio.

## SWOT

### Forças

A evidência não é “testamos a aplicação”. Há comando, contagem de testes e prints. O README sozinho leva do clone ao teste. O repositório tem `test/auth.test.js`, `test/client-utils.test.js` e `test/invariants.test.js`.

### Fraquezas

O relato não registra um clone limpo feito por terceira pessoa. A dependência de MySQL e credenciais continua fora do que um clone seco resolve sozinho.

### Oportunidades

Registrar uma vez o checklist a partir de um ambiente limpo fecha a última lacuna do enunciado.

### Ameaças

Tratar a Vercel como prova de que o README basta, sem o passo do terceiro. O enunciado pede as duas coisas: o fluxo validado e a reprodução pelo documento.

## Stack técnica

**Parecer: Sem mudança.** Node, MySQL e os testes em `node --test` continuam. Não há biblioteca nova neste relatório.

## Recomendação

**Mantenham o `npm test` no README e, se der, registrem um clone limpo antes de tratar a instalação como reproduzida por qualquer pessoa.**

A validação do recorte e o README estão no nível pedido.

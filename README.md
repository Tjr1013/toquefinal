# Gestão Toque Final

Aplicação de gestão para boutique com cadastro de clientes, vendas, estoque, promissórias, consignados, agenda, financeiro, relatórios e auditoria.

## Desenvolvimento e validação

- `npm install` instala as dependências web e do servidor.
- `npm run dev` inicia a aplicação local.
- `npm test` executa testes unitários e o teste de bloqueio das rotas de IA.
- `npm run lint` valida os tipos da aplicação e do servidor.
- `npm run build` gera o bundle web.
- `npm run test:rules:emulator` executa os testes Firestore no emulador usando um projeto `demo-*`; isso não publica nem valida regras em produção.
- As Functions são compiladas com `npm --prefix functions run build` e têm runtime configurado para Node 20. O Firebase CLI 16 usado nos testes requer Node 22 ou superior.

## Segurança e acesso

- As rotas `/api/ai/*` exigem token Firebase válido, sessão não revogada, e-mail verificado e uma conta proprietária autorizada.
- Configure `GEMINI_API_KEY` apenas como segredo do servidor. Não coloque essa chave em variáveis `VITE_*` nem no código do navegador.
- O servidor precisa de credenciais de serviço Firebase capazes de verificar revogação de tokens.
- O acesso de funcionárias aos dados empresariais permanece bloqueado até existir um workspace compartilhado com autorização e projeções de dados no servidor.
- Mensagens geradas por IA são rascunhos; não configure envio automático sem provedor oficial, consentimento e aprovação humana.

## Exportações e cópias

- Exportações JSON/Excel podem conter dados pessoais e financeiros; armazene os arquivos em local protegido.
- O cofre AES-256-GCM permite exportar e validar um arquivo criptografado. A validação não restaura os dados para o Firestore.
- O hash local de contagens registra somente quantidades de registros: não verifica o conteúdo dos documentos e não é um backup recuperável.
- A restauração automatizada e o teste de recuperação ainda precisam ser implementados antes de tratar essas exportações como uma estratégia completa de recuperação.

## Publicação

As alterações locais não significam que regras ou Functions estejam publicadas. Antes de liberar dados reais, implante no projeto Firebase autorizado, valide a configuração de identidade do servidor e execute testes de acesso no ambiente de destino.

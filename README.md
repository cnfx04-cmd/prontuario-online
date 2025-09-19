# Prontuário Online — Atualizado

Este projeto contém as seguintes melhorias:

- Papéis/Permissões: administrativo, medico, admin.
  - Administrativo: pode acessar apenas a ficha de cadastro (dados pessoais) dos pacientes.
  - Médico: acesso completo ao histórico, registro de consultas, geração de relatórios e visualização de cotas.
  - Administrador: acesso total e administração de usuários e cotas.

- PDF: endpoints para gerar PDF do histórico do paciente e relatório mensal.

- Cotas por especialidade: tabela `specialty_quotas` com quotas mensais.

## Como usar

1. Backend:
   - `cd backend`
   - `npm install`
   - Copiar `.env.example` para `.env` e ajustar JWT_SECRET
   - `npm run migrate` (cria banco, admin e cotas iniciais)
   - `npm start`

2. Frontend:
   - `cd frontend`
   - `npm install`
   - `npm run dev`

Admin padrão criado: admin@admin.com / admin123

Observação: para que a impressão automática via PDF funcione no servidor, a dependência `pdfkit` é utilizada (sem necessidade de executáveis externos). Em produção, recomenda-se melhorar templates e layouts para PDF.

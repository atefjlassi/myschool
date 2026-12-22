import { templateFile } from '@/features/student-import/template';

/** GET /bff/student-imports/template: an empty Excel file with the expected columns. Not personal data. */
export function GET() {
  return new Response(new Uint8Array(templateFile()), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="modele-eleves.xlsx"`,
    },
  });
}

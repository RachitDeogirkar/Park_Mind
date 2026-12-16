/**
 * Minimal zero-dependency PDF 1.4 generator for PARKMIND municipal analytics exports.
 * Produces a valid single-page or multi-line ASCII PDF document downloadable as `.pdf`.
 */

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function downloadAnalyticsPdf(title: string, lines: string[], filename: string): void {
  const cleanLines = [title, `Generated: ${new Date().toISOString()}`, '', ...lines].slice(0, 48);

  const contentParts: string[] = ['BT', '/F1 10 Tf', '42 760 Td', '14 TL'];
  cleanLines.forEach((line, idx) => {
    const escaped = escapePdfText(line.slice(0, 95));
    if (idx === 0) {
      contentParts.push(`/F1 13 Tf (${escaped}) Tj /F1 9.5 Tf`);
    } else {
      contentParts.push(`T* (${escaped}) Tj`);
    }
  });
  contentParts.push('ET');
  const streamData = contentParts.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamData.length} >>\nstream\n${streamData}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

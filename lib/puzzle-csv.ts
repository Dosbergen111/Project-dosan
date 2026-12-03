export type CsvRecord = { line: number; values: string[] };

export function parseCsv(text: string): { records?: CsvRecord[]; error?: string } {
  const rows: CsvRecord[] = [];
  let values: string[] = [];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;
  const input = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (inQuotes) {
      if (character === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += character;
        if (character === "\n") line += 1;
      }
      continue;
    }

    if (character === '"' && field.length === 0) {
      inQuotes = true;
    } else if (character === ",") {
      values.push(field);
      field = "";
    } else if (character === "\r" || character === "\n") {
      values.push(field);
      field = "";
      if (values.some((value) => value.trim() !== "")) rows.push({ line: rowLine, values });
      values = [];
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      line += 1;
      rowLine = line;
    } else {
      field += character;
    }
  }
  if (inQuotes) return { error: `Незакрытая кавычка в строке ${rowLine}.` };
  values.push(field);
  if (values.some((value) => value.trim() !== "")) rows.push({ line: rowLine, values });
  return { records: rows };
}

export function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

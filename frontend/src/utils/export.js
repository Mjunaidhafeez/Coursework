export const fileSafe = (value) => String(value || "export").toLowerCase().replace(/[^a-z0-9-_]+/g, "-");

export const csvSafe = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;

export const downloadTextFile = (fileName, content, mimeType) => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
};

const htmlSafe = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;");

const tableSections = ({ rows, groups }) => (
  groups?.length ? groups : [{ label: "", rows: rows || [] }]
);

const sectionBanner = (section, columnCount) => {
  if (section.banner?.length) return section.banner;
  if (section.label) return [{ text: section.label, colspan: columnCount }];
  return [];
};

const bannerCsvCells = (banner) => {
  const cells = [];
  banner.forEach((cell) => {
    const span = cell.colspan || 1;
    cells.push(cell.text ?? "");
    for (let index = 1; index < span; index += 1) cells.push("");
  });
  return cells;
};

export const downloadCsvFile = ({ filePrefix, title, subtitle, headers, rows, groups }) => {
  const lines = [];
  if (title) lines.push(csvSafe(title));
  if (subtitle) lines.push(csvSafe(subtitle));
  if (title || subtitle) lines.push("");
  lines.push(headers.map(csvSafe).join(","));
  tableSections({ rows, groups }).forEach((section) => {
    const banner = sectionBanner(section, headers.length);
    if (banner.length) lines.push(bannerCsvCells(banner).map(csvSafe).join(","));
    (section.rows || []).forEach((row) => lines.push(row.map(csvSafe).join(",")));
  });
  downloadTextFile(`${fileSafe(filePrefix)}.csv`, lines.join("\n"), "text/csv;charset=utf-8");
};

export const exportTable = ({ kind, filePrefix, title, subtitle, headers, rows, groups, columns }) => {
  if (kind === "pdf") {
    printTablePdf({ title, subtitle, headers, rows, groups, columns });
    return;
  }
  downloadCsvFile({ filePrefix, title, subtitle, headers, rows, groups });
};

export const printTablePdf = ({ title, headers, rows, subtitle, groups, columns }) => {
  const headerRow = headers.map((header, index) => `<th class="${columns?.[index]?.wrap ? "wrap" : ""}">${htmlSafe(header)}</th>`).join("");
  const colgroup = columns?.length
    ? `<colgroup>${columns.map((column) => `<col style="${column?.width ? `width:${column.width}` : ""}">`).join("")}</colgroup>`
    : "";
  const bodyRows = tableSections({ rows, groups }).map((section) => {
    const bannerCells = sectionBanner(section, headers.length);
    const banner = bannerCells.length
      ? `<tr class="group">${bannerCells.map((cell) => `<td colspan="${cell.colspan || 1}" class="${cell.wrap ? "wrap" : ""}">${htmlSafe(cell.text ?? "")}</td>`).join("")}</tr>`
      : "";
    const body = (section.rows || []).map((row) => (
      `<tr>${row.map((cell, index) => `<td class="${columns?.[index]?.wrap ? "wrap" : ""}">${htmlSafe(cell ?? "-")}</td>`).join("")}</tr>`
    )).join("");
    return banner + body;
  }).join("");
  const pop = window.open("", "_blank", "width=1200,height=820");
  if (!pop) return;
  pop.document.write(`
    <html>
      <head>
        <title>${htmlSafe(title || "Export")}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 14px; }
          h2 { margin: 0 0 8px; }
          .meta { margin: 0 0 12px; color: #334155; font-size: 13px; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; table-layout: auto; }
          th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; white-space: nowrap; }
          th.wrap, td.wrap { white-space: normal; }
          th { background: #eff6ff; }
          tr.group td { background: #e2e8f0; font-weight: 700; white-space: normal; }
        </style>
      </head>
      <body>
        ${title ? `<h2>${htmlSafe(title)}</h2>` : ""}
        ${subtitle ? `<p class="meta">${htmlSafe(subtitle)}</p>` : ""}
        <table>
          ${colgroup}
          <thead><tr>${headerRow}</tr></thead>
          <tbody>${bodyRows}</tbody>
        </table>
      </body>
    </html>
  `);
  pop.document.close();
  pop.focus();
  pop.print();
};

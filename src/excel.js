const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');

/**
 * Reads the existing Excel file to extract all processed Reddit Post IDs to prevent duplicates.
 * @param {string} filePath
 * @returns {Promise<Set<string>>}
 */
async function loadProcessedPostIds(filePath) {
  const ids = new Set();
  try {
    if (!fs.existsSync(filePath)) {
      return ids;
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    const worksheet = workbook.getWorksheet('Staged Replies');
    if (!worksheet) return ids;

    worksheet.eachRow((row, rowNumber) => {
      // Skip header row
      if (rowNumber > 1) {
        const cellValue = row.getCell(3).value; // Column 3: Post ID
        if (cellValue) {
          const id = typeof cellValue === 'object' && cellValue.text ? cellValue.text : String(cellValue);
          if (id) {
            ids.add(id.trim());
          }
        }
      }
    });
  } catch (error) {
    console.error(`Warning: Failed to read existing post IDs from Excel: ${error.message}`);
  }
  return ids;
}

/**
 * Appends new candidate records to the Excel worksheet.
 * @param {string} filePath
 * @param {Array<Object>} records
 */
async function appendStagedReplies(filePath, records) {
  if (!records || records.length === 0) return;

  const workbook = new ExcelJS.Workbook();
  let worksheet;

  const fileExists = fs.existsSync(filePath);
  if (fileExists) {
    try {
      await workbook.xlsx.readFile(filePath);
      worksheet = workbook.getWorksheet('Staged Replies');
    } catch (error) {
      console.warn(`Could not read existing Excel file. A new one will be created: ${error.message}`);
    }
  }

  if (!worksheet) {
    worksheet = workbook.addWorksheet('Staged Replies', {
      views: [{ state: 'frozen', ySplit: 1 }] // Freeze header row
    });

    // Define column headers
    worksheet.columns = [
      { header: 'Timestamp', key: 'timestamp', width: 22 },
      { header: 'Subreddit', key: 'subreddit', width: 15 },
      { header: 'Post ID', key: 'postId', width: 14 },
      { header: 'Post URL', key: 'postUrl', width: 35 },
      { header: 'Title', key: 'title', width: 35 },
      { header: 'Author', key: 'author', width: 16 },
      { header: 'Matched Phrase', key: 'matchedPhrase', width: 20 },
      { header: 'Self-Promo Allowed', key: 'selfPromo', width: 20 },
      { header: 'Rule Reason', key: 'ruleReason', width: 45 },
      { header: 'Reply Variant 1', key: 'v1', width: 55 },
      { header: 'Reply Variant 2', key: 'v2', width: 55 },
      { header: 'Reply Variant 3', key: 'v3', width: 55 },
      { header: 'Max Similarity', key: 'similarity', width: 15 },
      { header: 'Status', key: 'status', width: 20 }
    ];

    // Format headers
    const headerRow = worksheet.getRow(1);
    headerRow.height = 30;
    headerRow.eachCell((cell) => {
      cell.font = { name: 'Segoe UI', bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1F497D' } // Premium Deep Navy Blue
      };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = {
        bottom: { style: 'medium', color: { argb: 'FF000000' } },
        right: { style: 'thin', color: { argb: 'FFD9D9D9' } }
      };
    });
  }

  for (const record of records) {
    const row = worksheet.addRow({
      timestamp: record.timestamp,
      subreddit: record.subreddit,
      postId: record.postId,
      postUrl: { text: record.postUrl, hyperlink: record.postUrl },
      title: record.title,
      author: record.author,
      matchedPhrase: record.matchedPhrase,
      selfPromo: record.selfPromo,
      ruleReason: record.ruleReason,
      v1: record.v1,
      v2: record.v2,
      v3: record.v3,
      similarity: typeof record.similarity === 'number' ? parseFloat(record.similarity.toFixed(3)) : record.similarity,
      status: 'PENDING'
    });

    // Substantial row height to easily review replies
    row.height = 90;

    // Formatting specific cells
    
    // Timestamp, Subreddit, Post ID, Author, Matched Phrase: Centered vertically and horizontally
    const centerCols = [1, 2, 3, 6, 7];
    for (const col of centerCols) {
      row.getCell(col).alignment = { horizontal: 'center', vertical: 'middle' };
    }

    // Post URL: Make it a blue clickable hyperlink
    const urlCell = row.getCell(4);
    urlCell.font = { name: 'Segoe UI', underline: true, color: { argb: 'FF0563C1' } };
    urlCell.alignment = { vertical: 'middle', horizontal: 'left' };

    // Self-Promo Allowed: Color green/red
    const promoCell = row.getCell(8);
    promoCell.alignment = { horizontal: 'center', vertical: 'middle' };
    if (record.selfPromo === 'YES') {
      promoCell.font = { name: 'Segoe UI', bold: true, color: { argb: 'FF38761D' } }; // Soft Forest Green
    } else {
      promoCell.font = { name: 'Segoe UI', bold: true, color: { argb: 'FF990000' } }; // Soft Dark Red
    }

    // Similarity Score formatting
    const simCell = row.getCell(13);
    simCell.alignment = { horizontal: 'center', vertical: 'middle' };
    if (typeof record.similarity === 'number' && record.similarity > 0.5) {
      simCell.font = { name: 'Segoe UI', bold: true, color: { argb: 'FFCC0000' } }; // Alert Red
    } else {
      simCell.font = { name: 'Segoe UI', color: { argb: 'FF595959' } }; // Gray
    }

    // Status Cell: Dropdown validation + orange bold styling
    const statusCell = row.getCell(14);
    statusCell.alignment = { horizontal: 'center', vertical: 'middle' };
    statusCell.font = { name: 'Segoe UI', bold: true, color: { argb: 'FFD68A00' } }; // Amber Orange for PENDING
    statusCell.dataValidation = {
      type: 'list',
      allowBlank: false,
      formulae: ['"PENDING,APPROVED_V1,APPROVED_V2,APPROVED_V3,REJECTED"'],
      showErrorMessage: true,
      errorTitle: 'Invalid Status Select',
      error: 'Please choose PENDING, APPROVED_V1, APPROVED_V2, APPROVED_V3, or REJECTED.'
    };

    // Text Wrap Columns (Title, Rules Reason, Reply Variants)
    const wrapCols = [5, 9, 10, 11, 12];
    for (const col of wrapCols) {
      row.getCell(col).alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
      row.getCell(col).font = { name: 'Segoe UI', size: 10 };
    }

    // Thin gridlines on all cells in the row
    row.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
        left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
        bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
        right: { style: 'thin', color: { argb: 'FFD9D9D9' } }
      };
    });
  }

  // Double check path and write file
  const absolutePath = path.resolve(filePath);
  const dir = path.dirname(absolutePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  await workbook.xlsx.writeFile(absolutePath);
}

module.exports = {
  loadProcessedPostIds,
  appendStagedReplies
};

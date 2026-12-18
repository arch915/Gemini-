/**
 * 國小英打冒險王 — Google 試算表自動紀錄腳本 (Google Apps Script)
 * 目標試算表 ID：1Ao94MJhTM8tu68GCODLGc9QfvzXF0XydaInopfc3nz4
 * 欄位格式：時間 | 使用者 | 分數
 */

const SPREADSHEET_ID = '1Ao94MJhTM8tu68GCODLGc9QfvzXF0XydaInopfc3nz4';

function getTargetSheet_() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = ss.getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['時間', '使用者', '分數']);
    const header = sheet.getRange(1, 1, 1, 3);
    header.setFontWeight('bold');
    header.setBackground('#FFF3CD');
    header.setHorizontalAlignment('center');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const sheet = getTargetSheet_();
    return jsonResponse_({
      status: 'ok',
      message: 'Google 試算表連線成功！',
      sheetName: sheet.getName(),
      rowCount: sheet.getLastRow()
    });
  } catch (err) {
    return jsonResponse_({
      status: 'error',
      message: err.message
    });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const data = JSON.parse(raw);

    if (data.action === 'ping') {
      const sheet = getTargetSheet_();
      return jsonResponse_({
        status: 'ok',
        message: '連線測試成功！',
        sheetName: sheet.getName()
      });
    }

    const sheet = getTargetSheet_();
    const items = Array.isArray(data.records) ? data.records : [data];
    let added = 0;

    items.forEach(function (item) {
      if (!item || !item.user) return;
      const timeText = item.time || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy/MM/dd HH:mm:ss');
      const userText = String(item.user).trim();
      const scoreVal = Number(item.score) || 0;
      sheet.appendRow([timeText, userText, scoreVal]);
      added++;
    });

    return jsonResponse_({
      status: 'ok',
      added: added,
      message: '已成功寫入 ' + added + ' 筆成績！'
    });
  } catch (err) {
    return jsonResponse_({
      status: 'error',
      message: err.message
    });
  } finally {
    lock.releaseLock();
  }
}

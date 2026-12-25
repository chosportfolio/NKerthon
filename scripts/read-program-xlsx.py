"""Bounded reader for the public course change workbooks. No formula evaluation."""
from io import BytesIO
import json
import sys
from zipfile import ZipFile

import openpyxl

limit = 16 * 1024 * 1024
data = sys.stdin.buffer.read(limit + 1)
if len(data) > limit:
    raise ValueError('xlsx size')
with ZipFile(BytesIO(data)) as zipped:
    if len(zipped.infolist()) > 512 or sum(x.file_size for x in zipped.infolist()) > limit * 3:
        raise ValueError('xlsx contents')

book = openpyxl.load_workbook(BytesIO(data), read_only=True, data_only=False, keep_links=False)
sheets = []
budget = 100000
for sheet in book:
    if sheet.sheet_state != 'visible':
        continue
    if not sheet.max_column or not sheet.max_row or sheet.max_column > 64 or sheet.max_row > 5000:
        raise ValueError('worksheet dimensions')
    budget -= sheet.max_column * sheet.max_row
    if budget < 0:
        raise ValueError('cell count')
    rows = []
    for row in sheet.iter_rows():
        values = []
        for cell in row:
            s = '' if cell.value is None else str(cell.value).strip()
            values.append('?' if cell.data_type == 'f' or len(s) > 300 else s)
        if any(values):
            rows.append(values)
    sheets.append({'name': sheet.title.strip(), 'rows': rows})
book.close()
print(json.dumps(sheets, ensure_ascii=False))
